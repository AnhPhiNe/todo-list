/**
 * Logic thuần cho Thói quen: chuỗi ngày, ngày nghỉ hợp lệ, tiến độ tuần, bảng 12 tuần.
 *
 * Luật chuỗi ngày: mỗi thói quen có `perWeek` buổi mỗi tuần, nên mỗi tuần (thứ hai đến chủ nhật) được nghỉ
 * `7 - perWeek` ngày mà không mất chuỗi. Chuỗi đếm lùi từ hôm nay:
 * - ngày đã làm tính 1; ngày nghỉ hợp lệ nằm giữa hai ngày đã làm cũng được tính (cầu nối);
 * - ngày nghỉ nằm sau ngày làm gần nhất (chưa kịp làm tiếp) không được tính, nhưng vẫn tiêu hao ngày nghỉ của tuần đó;
 * - hôm nay chưa tick thì bỏ qua, chưa làm đứt chuỗi và không tiêu hao ngày nghỉ;
 * - quá số ngày nghỉ của một tuần thì chuỗi đứt.
 *
 * Bên trong dùng "số ngày kể từ 1/1/1970" (UTC) để tính nhanh, không phụ thuộc múi giờ hay giờ mùa hè.
 */
import { fmtClock, parseClock, type IsoDate } from './time';
import type { Habit } from '../store/types';

export type HabitLike = Pick<Habit, 'perWeek' | 'log'>;

export const MAX_NAME = 60;
export const MAX_HABITS = 30;
const MS_DAY = 86400000;

/* ---------- đổi qua lại giữa ngày chữ và số ngày ---------- */

export function dayNum(iso: IsoDate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / MS_DAY);
}

export function dayIso(n: number): IsoDate {
  return new Date(n * MS_DAY).toISOString().slice(0, 10);
}

/** Thứ trong tuần theo số ngày: 0 = thứ hai ... 6 = chủ nhật (1/1/1970 là thứ năm). */
const wdOf = (n: number) => (((n + 3) % 7) + 7) % 7;
/** Số thứ tự tuần (tuần bắt đầu từ thứ hai). */
const weekOf = (n: number) => Math.floor((n + 3) / 7);

const clampPer = (n: number) => Math.min(7, Math.max(1, Math.round(n) || 1));

/** Số ngày được nghỉ mỗi tuần mà không mất chuỗi. */
export function restPerWeek(perWeek: number): number {
  return 7 - clampPer(perWeek);
}

/** Tập các ngày đã làm (không lấy ngày sau hôm nay, bỏ khóa sai định dạng). */
function doneDays(h: HabitLike, todayN: number): Set<number> {
  const out = new Set<number>();
  for (const k of Object.keys(h.log)) {
    if (!h.log[k] || !/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const n = dayNum(k);
    if (n <= todayN) out.add(n);
  }
  return out;
}

const minOf = (s: Set<number>): number | null => {
  let m: number | null = null;
  for (const n of s) if (m === null || n < m) m = n;
  return m;
};

/* ---------- chuỗi ngày ---------- */

function streakEnding(done: ReadonlySet<number>, first: number, allow: number, end: number): number {
  let n = 0;
  let pend = 0;
  let seen = false;
  let wk = Number.NaN;
  let used = 0;
  for (let d = end; d >= first; d--) {
    const w = weekOf(d);
    if (w !== wk) {
      wk = w;
      used = 0;
    }
    if (done.has(d)) {
      if (seen) n += pend;
      n++;
      pend = 0;
      seen = true;
      continue;
    }
    if (d === end) continue; // ngày cuối chưa tick: chưa đứt chuỗi, chưa tính ngày nghỉ
    used++;
    if (used <= allow) {
      if (seen) pend++;
      continue;
    }
    break;
  }
  return n;
}

/** Chuỗi ngày hiện tại tính đến `today`. */
export function streak(h: HabitLike, today: IsoDate): number {
  const t = dayNum(today);
  const done = doneDays(h, t);
  const first = minOf(done);
  if (first === null) return 0;
  return streakEnding(done, first, restPerWeek(h.perWeek), t);
}

/** Chuỗi dài nhất từng đạt (tính trên toàn bộ lịch sử đến hôm nay). */
export function longestStreak(h: HabitLike, today: IsoDate): number {
  const t = dayNum(today);
  const done = doneDays(h, t);
  const first = minOf(done);
  if (first === null) return 0;
  const allow = restPerWeek(h.perWeek);
  let best = 0;
  for (const d of done) best = Math.max(best, streakEnding(done, first, allow, d));
  return best;
}

/* ---------- tuần ---------- */

export type DayState = 'done' | 'rest' | 'miss' | 'future';
export interface DayCell {
  date: IsoDate;
  state: DayState;
  isToday: boolean;
}

/**
 * Bảy ô của tuần bắt đầu từ `monday`. Ngày chưa làm đã qua dùng dần số ngày nghỉ của tuần (theo thứ tự từ đầu tuần)
 * và hiện là "nghỉ hợp lệ"; hết ngày nghỉ thì là "chưa làm". Hôm nay chưa làm luôn là "chưa làm" (chưa tính nghỉ).
 * Các ngày trước lần làm đầu tiên cũng là "chưa làm" nhưng không tiêu ngày nghỉ (thói quen lúc đó chưa bắt đầu).
 */
export function weekStates(h: HabitLike, monday: IsoDate, today: IsoDate): DayCell[] {
  const t = dayNum(today);
  const done = doneDays(h, t);
  const first = minOf(done);
  const allow = restPerWeek(h.perWeek);
  const m = dayNum(monday);
  let used = 0;
  const out: DayCell[] = [];
  for (let i = 0; i < 7; i++) {
    const d = m + i;
    let state: DayState;
    if (d > t) state = 'future';
    else if (done.has(d)) state = 'done';
    else if (d === t || first === null || d < first) state = 'miss'; // chưa bắt đầu thì chưa tiêu ngày nghỉ
    else if (used < allow) {
      used++;
      state = 'rest';
    } else state = 'miss';
    out.push({ date: dayIso(d), state, isToday: d === t });
  }
  return out;
}

/** Thứ hai của tuần chứa `date`. */
export function mondayOf(date: IsoDate): IsoDate {
  const n = dayNum(date);
  return dayIso(n - wdOf(n));
}

/** Thứ trong tuần của một ngày: 0 = thứ hai ... 6 = chủ nhật. */
export function weekdayOf(date: IsoDate): number {
  return wdOf(dayNum(date));
}

/** Số ngày đã làm trong tuần này (từ thứ hai đến hôm nay). */
export function weekCount(h: HabitLike, today: IsoDate): number {
  const t = dayNum(today);
  const done = doneDays(h, t);
  let c = 0;
  for (let d = t - wdOf(t); d <= t; d++) if (done.has(d)) c++;
  return c;
}

/** Còn bao nhiêu ngày nghỉ trong tuần này mà không mất chuỗi (không tính hôm nay vì còn có thể làm, và không tính ngày trước lần làm đầu tiên). */
export function restLeft(h: HabitLike, today: IsoDate): number {
  const t = dayNum(today);
  const done = doneDays(h, t);
  const first = minOf(done);
  let missed = 0;
  if (first !== null) for (let d = Math.max(t - wdOf(t), first); d < t; d++) if (!done.has(d)) missed++;
  return Math.max(0, restPerWeek(h.perWeek) - missed);
}

export interface WeekProgress {
  got: number;
  total: number;
  pct: number;
  /** số ngày còn lại sau hôm nay trong tuần */
  daysLeft: number;
}

/** Tiến độ cả tuần: tổng số buổi đã làm (không vượt `perWeek`) trên tổng số buổi mục tiêu. */
export function weekProgress(habits: HabitLike[], today: IsoDate): WeekProgress {
  let got = 0;
  let total = 0;
  for (const h of habits) {
    total += clampPer(h.perWeek);
    got += Math.min(weekCount(h, today), clampPer(h.perWeek));
  }
  return { got, total, pct: total ? Math.round((got / total) * 100) : 0, daysLeft: 6 - wdOf(dayNum(today)) };
}

/**
 * Tỉ lệ đạt trong 30 ngày gần nhất so với mục tiêu `perWeek`, tối đa 100.
 * Thói quen mới (ngày làm đầu tiên cách đây chưa tới 30 ngày) chỉ tính từ ngày làm đầu tiên.
 */
export function rate30(h: HabitLike, today: IsoDate): number {
  const t = dayNum(today);
  const done = doneDays(h, t);
  const first = minOf(done);
  if (first === null) return 0;
  const from = Math.max(first, t - 29);
  let n = 0;
  for (let d = from; d <= t; d++) if (done.has(d)) n++;
  const expected = ((t - from + 1) * clampPer(h.perWeek)) / 7;
  return Math.min(100, Math.round((n / expected) * 100));
}

/* ---------- bảng 12 tuần ---------- */

export type MatrixState = 'done' | 'none' | 'future';
export interface MatrixCell {
  date: IsoDate;
  state: MatrixState;
  isToday: boolean;
}

export const MATRIX_WEEKS = 12;

/** Lưới 7 hàng (thứ hai đến chủ nhật) x 12 cột (tuần), cột cuối là tuần này. */
export function matrix12(h: HabitLike, today: IsoDate): MatrixCell[][] {
  const t = dayNum(today);
  const done = doneDays(h, t);
  const start = t - wdOf(t) - (MATRIX_WEEKS - 1) * 7;
  const rows: MatrixCell[][] = [];
  for (let r = 0; r < 7; r++) {
    const row: MatrixCell[] = [];
    for (let w = 0; w < MATRIX_WEEKS; w++) {
      const d = start + w * 7 + r;
      row.push({ date: dayIso(d), state: d > t ? 'future' : done.has(d) ? 'done' : 'none', isToday: d === t });
    }
    rows.push(row);
  }
  return rows;
}

/* ---------- ngày hay lỡ ---------- */

export interface WorstDay {
  /** 0 = thứ hai ... 6 = chủ nhật */
  weekday: number;
  misses: number;
  /** số lần ngày thứ đó xuất hiện trong khoảng đã xét */
  weeks: number;
}

/**
 * Thứ trong tuần hay lỡ nhất trong 8 tuần gần nhất (không tính hôm nay, và không tính trước ngày làm đầu tiên).
 * Chỉ tính các ngày lỡ VƯỢT số ngày nghỉ hợp lệ của tuần (ô "chưa làm" trong `weekStates`), nên người cố ý
 * nghỉ đúng số ngày kế hoạch không bị báo oan. Báo khi cùng một thứ bị lỡ từ 3 lần trở lên.
 */
export function worstDay(h: HabitLike, today: IsoDate): WorstDay | null {
  const t = dayNum(today);
  const first = minOf(doneDays(h, t));
  if (first === null) return null;
  const from = Math.max(first, t - 56);
  const miss = [0, 0, 0, 0, 0, 0, 0];
  const seen = [0, 0, 0, 0, 0, 0, 0];
  for (let m = from - wdOf(from); m <= t; m += 7) {
    weekStates(h, dayIso(m), today).forEach((c, i) => {
      const d = m + i;
      if (d < from || d >= t) return;
      seen[i]++;
      if (c.state === 'miss') miss[i]++;
    });
  }
  let best: WorstDay | null = null;
  for (let i = 0; i < 7; i++) if (miss[i] >= 3 && (!best || miss[i] > best.misses)) best = { weekday: i, misses: miss[i], weeks: seen[i] };
  return best;
}

/** Ngày gần nhất SAU hôm nay rơi vào thứ `weekday` (0 = thứ hai). Cùng thứ với hôm nay thì lấy tuần sau. */
export function nextWeekday(today: IsoDate, weekday: number): IsoDate {
  const t = dayNum(today);
  let off = (weekday - wdOf(t) + 7) % 7;
  if (off === 0) off = 7;
  return dayIso(t + off);
}

/* ---------- nhóm theo buổi ---------- */

export type Period = 'sang' | 'chieu' | 'khong';

/** Buổi của một giờ nhắc "HH:MM": trước 12:00 là sáng; không có giờ nhắc là "khong". */
export function periodOf(at: string | undefined): Period {
  if (!at) return 'khong';
  const m = parseClock(at);
  if (m === null) return 'khong';
  return m < 720 ? 'sang' : 'chieu';
}

/* ---------- kiểm tra dữ liệu nhập ---------- */

export interface HabitDraft {
  name: string;
  perWeek: number;
  at: string;
}
export type HabitCheck = { ok: true; value: { name: string; perWeek: number; at?: string } } | { ok: false; error: string; field: 'name' | 'at' | 'perWeek' };

/** Làm sạch và kiểm tra thông tin một thói quen: tên không rỗng, tối đa 60 ký tự; 1 đến 7 buổi mỗi tuần; giờ nhắc đúng định dạng hoặc để trống. */
export function checkHabit(d: HabitDraft): HabitCheck {
  const name = d.name.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, error: 'Cần có tên thói quen', field: 'name' };
  if (name.length > MAX_NAME) return { ok: false, error: `Tên dài tối đa ${MAX_NAME} ký tự`, field: 'name' };
  if (!Number.isFinite(d.perWeek) || d.perWeek < 1 || d.perWeek > 7) return { ok: false, error: 'Số buổi mỗi tuần từ 1 đến 7', field: 'perWeek' };
  const perWeek = Math.round(d.perWeek);
  const at = d.at.trim();
  if (!at) return { ok: true, value: { name, perWeek } };
  const m = parseClock(at);
  if (m === null) return { ok: false, error: 'Giờ nhắc chưa đúng', field: 'at' };
  return { ok: true, value: { name, perWeek, at: fmtClock(m) } };
}

/* ---------- gắn với mục tiêu ---------- */

/** Mục tiêu mà thói quen đang giúp đạt. Trỏ tới mục tiêu không còn (ví dụ đã xóa ở máy khác) thì coi như chưa gắn. */
export function goalOfHabit<G extends { id: string }>(h: Pick<Habit, 'goalId'>, goals: readonly G[]): G | null {
  return h.goalId ? (goals.find((g) => g.id === h.goalId) ?? null) : null;
}

/** Các thói quen đang gắn với một mục tiêu, giữ thứ tự trong danh sách thói quen. */
export function habitsOfGoal<H extends Pick<Habit, 'goalId'>>(habits: readonly H[], goalId: string): H[] {
  return habits.filter((h) => h.goalId === goalId);
}
