/**
 * Số liệu "hành trình" của thói quen, tính hoàn toàn từ `log` sẵn có (không thêm trường dữ liệu nào):
 * - bản đồ ngày gộp mọi thói quen (khoảng 26 tuần),
 * - mốc chuỗi kế tiếp gần nhất,
 * - nhịp theo thứ trong tuần và tỉ lệ theo tháng (trang Thống kê).
 *
 * Một thói quen "đang chạy" ở một ngày khi ngày đó không trước lần làm đầu tiên của nó.
 */
import { dayIso, dayNum, mondayOf, streak } from './habits';
import type { IsoDate } from './time';
import type { Habit } from '../store/types';

type HabitLike = Pick<Habit, 'perWeek' | 'log'>;

/** Ngày làm đầu tiên (số ngày) không sau hôm nay, hoặc null khi chưa làm lần nào. */
function firstDay(h: HabitLike, t: number): number | null {
  let m: number | null = null;
  for (const k of Object.keys(h.log)) {
    if (!h.log[k] || !/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const n = dayNum(k);
    if (n <= t && (m === null || n < m)) m = n;
  }
  return m;
}

const per = (h: HabitLike) => Math.min(7, Math.max(1, Math.round(h.perWeek) || 1));

/* ---------- bản đồ ngày gộp ---------- */

export interface MixCell {
  date: IsoDate;
  /** số thói quen đã làm ngày đó */
  done: number;
  /** số thói quen đang chạy ngày đó */
  active: number;
  /** -1: chưa có thói quen nào chạy hoặc ngày chưa tới; 0: chưa làm gì; 1..3: nhạt đến đậm */
  level: -1 | 0 | 1 | 2 | 3;
  isToday: boolean;
  future: boolean;
}

export const JOURNEY_WEEKS = 26;

/**
 * Lưới `weeks` cột (tuần, thứ hai đầu cột) x 7 hàng, cột cuối là tuần này.
 * Độ đậm so số đã làm với số buổi mong đợi trong ngày (tổng perWeek/7 của các thói quen đang chạy):
 * dưới một nửa là 1, chưa đủ là 2, đủ hoặc hơn là 3.
 */
export function journeyGrid(habits: HabitLike[], today: IsoDate, weeks = JOURNEY_WEEKS): MixCell[][] {
  const t = dayNum(today);
  const firsts = habits.map((h) => firstDay(h, t));
  const start = dayNum(mondayOf(today)) - (weeks - 1) * 7;
  const cols: MixCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: MixCell[] = [];
    for (let r = 0; r < 7; r++) {
      const d = start + w * 7 + r;
      const date = dayIso(d);
      if (d > t) {
        col.push({ date, done: 0, active: 0, level: -1, isToday: false, future: true });
        continue;
      }
      let done = 0;
      let active = 0;
      let want = 0;
      habits.forEach((h, i) => {
        const f = firsts[i];
        if (f === null || d < f) return;
        active++;
        want += per(h) / 7;
        if (h.log[date]) done++;
      });
      const ratio = want ? done / want : 0;
      const level: MixCell['level'] = !active ? -1 : done === 0 ? 0 : ratio < 0.5 ? 1 : ratio < 0.999 ? 2 : 3;
      col.push({ date, done, active, level, isToday: d === t, future: false });
    }
    cols.push(col);
  }
  return cols;
}

/* ---------- mốc chuỗi ---------- */

export const MILESTONES = [7, 15, 30, 60, 100, 200, 365] as const;

export interface StreakMilestone {
  /** mốc kế tiếp (hoặc mốc vừa chạm / chuỗi hiện tại khi đã vượt mốc cao nhất) */
  target: number;
  /** còn bao nhiêu ngày nữa chạm mốc kế tiếp (0 khi vừa chạm mốc hoặc đã vượt 365) */
  left: number;
  /** 0..1 tiến độ từ mốc trước đó tới mốc kế tiếp */
  progress: number;
  /** true khi chuỗi hiện tại vừa đúng bằng một mốc hoặc đã vượt mốc cao nhất */
  reached: boolean;
}

/** Tính mốc chuỗi kế tiếp cho một thói quen (hiển thị trong thẻ Chi tiết desktop & mobile). */
export function nextMilestoneFor(streakDays: number): StreakMilestone {
  const s = Math.max(0, Math.floor(streakDays));
  const last = MILESTONES[MILESTONES.length - 1];
  if (s >= last) return { target: s, left: 0, progress: 1, reached: true };
  if (s > 0 && (MILESTONES as readonly number[]).includes(s)) {
    return { target: s, left: 0, progress: 1, reached: true };
  }
  const target = MILESTONES.find((m) => m > s) ?? last;
  const prev = [...MILESTONES].reverse().find((m) => m < target) ?? 0;
  const progress = s === 0 ? 0 : (s - prev) / Math.max(1, target - prev);
  return { target, left: target - s, progress, reached: false };
}

export interface NextMilestone {
  id: string;
  name: string;
  labelId: string;
  streak: number;
  /** mốc kế tiếp */
  target: number;
  /** còn bao nhiêu ngày nữa */
  left: number;
  /** 0..1, tính từ mốc trước (hoặc 0) tới mốc kế tiếp */
  progress: number;
}

export interface Milestones {
  next: NextMilestone[];
  /** thói quen có chuỗi vừa đúng bằng một mốc */
  reached: Array<{ id: string; name: string; days: number }>;
}

/** Tối đa `limit` mốc gần nhất (bỏ thói quen chưa có chuỗi), gần trước; cộng các mốc vừa chạm. */
export function milestones(habits: Array<Pick<Habit, 'id' | 'name' | 'labelId' | 'perWeek' | 'log'>>, today: IsoDate, limit = 3): Milestones {
  const next: NextMilestone[] = [];
  const reached: Milestones['reached'] = [];
  for (const h of habits) {
    const s = streak(h, today);
    if (s <= 0) continue;
    if ((MILESTONES as readonly number[]).includes(s)) reached.push({ id: h.id, name: h.name, days: s });
    const target = MILESTONES.find((m) => m > s);
    if (target === undefined) continue;
    const prev = [...MILESTONES].reverse().find((m) => m <= s) ?? 0;
    next.push({ id: h.id, name: h.name, labelId: h.labelId, streak: s, target, left: target - s, progress: (s - prev) / (target - prev) });
  }
  next.sort((a, b) => a.left - b.left || b.streak - a.streak);
  reached.sort((a, b) => b.days - a.days);
  return { next: next.slice(0, limit), reached };
}

/* ---------- nhịp theo thứ ---------- */

export interface WeekdayRate {
  /** 0 = thứ hai ... 6 = chủ nhật */
  weekday: number;
  done: number;
  /** số lượt "thói quen đang chạy" rơi vào thứ này */
  slots: number;
  /** 0..100, null khi chưa có lượt nào */
  pct: number | null;
}

export interface WeekdayPattern {
  days: WeekdayRate[];
  /** thứ làm tốt nhất, null khi chưa đủ dữ liệu */
  best: number | null;
  /** thứ hay lỡ nhất, chỉ báo khi thấp hơn thứ tốt nhất từ 10 điểm trở lên */
  weakest: number | null;
}

/**
 * Tỉ lệ làm theo từng thứ trong `days` ngày đã qua (không tính hôm nay vì ngày chưa hết):
 * số lượt đã làm / số lượt thói quen đang chạy ở thứ đó.
 */
export function weekdayPattern(habits: HabitLike[], today: IsoDate, days: number): WeekdayPattern {
  const t = dayNum(today);
  const firsts = habits.map((h) => firstDay(h, t));
  const done = [0, 0, 0, 0, 0, 0, 0];
  const slots = [0, 0, 0, 0, 0, 0, 0];
  for (let d = t - days; d < t; d++) {
    const wd = (((d + 3) % 7) + 7) % 7;
    const date = dayIso(d);
    habits.forEach((h, i) => {
      const f = firsts[i];
      if (f === null || d < f) return;
      slots[wd]++;
      if (h.log[date]) done[wd]++;
    });
  }
  const out = done.map((n, i) => ({ weekday: i, done: n, slots: slots[i], pct: slots[i] ? Math.round((n / slots[i]) * 100) : null }));
  const known = out.filter((x) => x.pct !== null) as Array<WeekdayRate & { pct: number }>;
  if (known.length < 2) return { days: out, best: null, weakest: null };
  const best = known.reduce((a, b) => (b.pct > a.pct ? b : a));
  const low = known.reduce((a, b) => (b.pct < a.pct ? b : a));
  return { days: out, best: best.weekday, weakest: best.pct - low.pct >= 10 ? low.weekday : null };
}

/* ---------- tỉ lệ theo tháng ---------- */

export interface MonthRate {
  /** "2026-12" */
  key: string;
  month: number;
  year: number;
  /** 0..100 so với số buổi mong đợi (perWeek), null khi chưa có thói quen nào chạy */
  pct: number | null;
  /** tháng đang diễn ra */
  current: boolean;
}

/** Tỉ lệ giữ thói quen theo tháng (cùng cách tính với vòng tỉ lệ: đã làm / buổi mong đợi), `months` tháng gần nhất kể cả tháng này. */
export function monthlyRates(habits: HabitLike[], today: IsoDate, months = 6): MonthRate[] {
  const t = dayNum(today);
  const firsts = habits.map((h) => firstDay(h, t));
  const [ty, tm] = today.split('-').map(Number);
  const out: MonthRate[] = [];
  for (let k = months - 1; k >= 0; k--) {
    const y = ty + Math.floor((tm - 1 - k) / 12);
    const m = ((((tm - 1 - k) % 12) + 12) % 12) + 1;
    const from = dayNum(`${y}-${String(m).padStart(2, '0')}-01`);
    const nextY = m === 12 ? y + 1 : y;
    const nextM = m === 12 ? 1 : m + 1;
    const to = Math.min(t, dayNum(`${nextY}-${String(nextM).padStart(2, '0')}-01`) - 1);
    let got = 0;
    let want = 0;
    habits.forEach((h, i) => {
      const f = firsts[i];
      if (f === null) return;
      const begin = Math.max(f, from);
      if (begin > to) return;
      want += ((to - begin + 1) * per(h)) / 7;
      for (let d = begin; d <= to; d++) if (h.log[dayIso(d)]) got++;
    });
    out.push({ key: `${y}-${String(m).padStart(2, '0')}`, month: m, year: y, pct: want ? Math.min(100, Math.round((got / want) * 100)) : null, current: k === 0 });
  }
  return out;
}
