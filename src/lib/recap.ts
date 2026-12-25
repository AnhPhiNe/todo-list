/**
 * Số liệu của trang Nhìn lại: một kỳ (ngày, tuần thứ hai–chủ nhật, tháng dương lịch) và kỳ liền trước để so.
 * Tất cả là hàm thuần, nhận dữ liệu và ngày hôm nay.
 */
import { eventsOf, nextFreeStart } from './calendar';
import { missedSince } from './agentViews';
import { GOLD_FIRST_HOUR, GOLD_HOURS, minutesByDay } from './stats';
import { addDays, diffDays, fromIso, startOfWeek, toIso, weekday, WEEKDAY_SHORT, type IsoDate } from './time';
import type { AppData, FocusSession, Habit, Task } from '../store/types';

export type RecapKind = 'ngay' | 'tuan' | 'thang';
type Core = Pick<AppData, 'tasks' | 'focus' | 'habits'>;

const p2 = (n: number) => String(n).padStart(2, '0');
const dd = (d: IsoDate) => p2(fromIso(d).getDate());
const dm = (d: IsoDate) => `${dd(d)}/${p2(fromIso(d).getMonth() + 1)}`;

/** Ngưỡng "đạt" của một thói quen trong tháng (phần trăm số buổi mong đợi). */
export const MONTH_HABIT_MET = 60;

export interface Period {
  kind: RecapKind;
  /** 0 là kỳ hiện tại, -1 là kỳ liền trước ... */
  off: number;
  start: IsoDate;
  end: IsoDate;
  /** ngày cuối được tính (không vượt quá hôm nay) */
  through: IsoDate;
  days: number;
  daysThrough: number;
  isCurrent: boolean;
  /** "Tuần 07/12–13/12", "Tháng 12/2026", "CN 13/12 · Hôm nay" */
  sub: string;
  /** "tuần trước", "hôm trước"... dùng cho câu "so với ..." */
  vs: string;
}

export function periodOf(kind: RecapKind, today: IsoDate, off: number): Period {
  let start: IsoDate;
  let end: IsoDate;
  let sub: string;
  let vs: string;
  if (kind === 'ngay') {
    start = end = addDays(today, off);
    sub = `${WEEKDAY_SHORT[weekday(start)]} ${dm(start)}${off === 0 ? ' · Hôm nay' : off === -1 ? ' · Hôm qua' : ''}`;
    vs = 'so với hôm trước';
  } else if (kind === 'tuan') {
    start = addDays(startOfWeek(today), off * 7);
    end = addDays(start, 6);
    sub = `Tuần ${dm(start)}–${dm(end)}`;
    vs = off === 0 ? 'so với tuần trước' : 'so với tuần trước đó';
  } else {
    const t = fromIso(today);
    const first = new Date(t.getFullYear(), t.getMonth() + off, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    start = toIso(first);
    end = toIso(last);
    sub = `Tháng ${first.getMonth() + 1}/${first.getFullYear()}`;
    vs = off === 0 ? 'so với cùng kỳ tháng trước' : 'so với tháng trước đó';
  }
  const through = end > today ? today : end;
  return {
    kind,
    off,
    start,
    end,
    through,
    days: diffDays(end, start) + 1,
    daysThrough: Math.max(0, diffDays(through, start) + 1),
    isCurrent: off === 0,
    sub,
    vs,
  };
}

const doneDate = (t: Task): IsoDate | undefined => (t.status === 'done' ? (t.doneAt ?? t.date) : undefined);

/** Ngày sớm nhất có dữ liệu (việc xong, phiên tập trung, thói quen); null nếu chưa có gì. */
export function earliestData(data: Core): IsoDate | null {
  let min: IsoDate | null = null;
  const see = (d: IsoDate | undefined) => {
    if (d && (min === null || d < min)) min = d;
  };
  for (const t of data.tasks) see(doneDate(t));
  for (const f of data.focus) see(f.date);
  for (const h of data.habits) for (const k of Object.keys(h.log)) if (h.log[k]) see(k);
  return min;
}

/** Kỳ xa nhất lùi được: tới kỳ chứa ngày có dữ liệu sớm nhất (tối đa 400 kỳ). */
export function minOffset(kind: RecapKind, today: IsoDate, earliest: IsoDate | null): number {
  if (!earliest) return 0;
  let off = 0;
  while (off > -400 && periodOf(kind, today, off).start > earliest) off--;
  return off;
}

export interface Totals {
  done: number;
  minutes: number;
  habitMet: number;
  habitTotal: number;
  /** kỳ có bất kỳ dữ liệu nào (việc xong, phiên tập trung, buổi thói quen) */
  any: boolean;
}

const inP = (d: IsoDate | undefined, p: Period) => d !== undefined && d >= p.start && d <= p.through;

export function tasksDoneIn(tasks: Task[], p: Period): Task[] {
  return tasks.filter((t) => inP(doneDate(t), p));
}

export function focusIn(focus: FocusSession[], p: Period): FocusSession[] {
  return focus.filter((f) => inP(f.date, p));
}

export interface HabitStat {
  id: string;
  name: string;
  labelId: string;
  perWeek: number;
  /** số ngày làm trong kỳ */
  n: number;
  /** số buổi cần để đạt (ngày: 1, tuần: perWeek) */
  need: number;
  /** phần trăm so với số buổi mong đợi (tháng, ngày) */
  pct: number;
  met: boolean;
  /** tháng: số ngày nên làm tới nay (theo perWeek) */
  want?: number;
  /** tuần: 7 ô thứ hai–chủ nhật (null là chưa tới); ngày: 1 ô */
  days: Array<boolean | null>;
}

export function habitStats(habits: Habit[], p: Period, today: IsoDate): HabitStat[] {
  const out: HabitStat[] = [];
  for (const h of habits) {
    const logged = Object.keys(h.log).filter((k) => h.log[k]);
    const first = logged.length ? logged.reduce((a, b) => (a < b ? a : b)) : null;
    // thói quen đầu tiên làm sau kỳ này: lúc đó chưa có
    if (first !== null && first > p.end) continue;
    const base = { id: h.id, name: h.name, labelId: h.labelId, perWeek: h.perWeek };
    if (p.kind === 'ngay') {
      const on = Boolean(h.log[p.start]);
      out.push({ ...base, n: on ? 1 : 0, need: 1, pct: on ? 100 : 0, met: on, days: [on] });
    } else if (p.kind === 'tuan') {
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(p.start, i);
        return d > today || d > p.through ? null : Boolean(h.log[d]);
      });
      const n = days.filter(Boolean).length;
      out.push({ ...base, n, need: h.perWeek, pct: Math.min(100, Math.round((n / h.perWeek) * 100)), met: n >= h.perWeek, days });
    } else {
      const begin = first !== null && first > p.start ? first : p.start;
      const span = Math.max(1, diffDays(p.through, begin) + 1);
      let n = 0;
      for (let k = 0; k < span; k++) if (h.log[addDays(begin, k)]) n++;
      const want = (span * h.perWeek) / 7;
      const pct = want ? Math.min(100, Math.round((n / want) * 100)) : 0;
      out.push({ ...base, n, need: h.perWeek, want: Math.max(1, Math.round(want)), pct, met: pct >= MONTH_HABIT_MET, days: [] });
    }
  }
  return out;
}

export function totalsOf(data: Core, p: Period, today: IsoDate): Totals {
  const done = tasksDoneIn(data.tasks, p).length;
  const minutes = focusIn(data.focus, p).reduce((a, f) => a + f.minutes, 0);
  const hs = habitStats(data.habits, p, today);
  const habitMet = hs.filter((h) => h.met).length;
  const anyHabit = hs.some((h) => h.n > 0);
  return { done, minutes, habitMet, habitTotal: hs.length, any: done > 0 || minutes > 0 || anyHabit };
}

/* ---------- biểu đồ cột ---------- */

export interface Bar {
  /** nhãn trục: "T2", "7–13" */
  label: string;
  /** nhãn đầy đủ khi chạm: "T2 07/12", "Tuần 7–13/12" */
  full: string;
  value: number;
  from: IsoDate;
  to: IsoDate;
  now: boolean;
  /** chưa tới */
  ghost: boolean;
}

export interface BarChart {
  title: string;
  bars: Bar[];
  target: number;
  targetLabel: string;
  max: number;
  /** cột đọc sẵn khi mở trang */
  def: number;
}

/** Các đoạn thứ hai–chủ nhật trong một tháng ("1–6", "7–13", ...). */
export function monthSegments(p: Period): Array<{ from: IsoDate; to: IsoDate }> {
  const segs: Array<{ from: IsoDate; to: IsoDate }> = [];
  let from = p.start;
  while (from <= p.end) {
    const sunday = addDays(from, 6 - weekday(from));
    const to = sunday > p.end ? p.end : sunday;
    segs.push({ from, to });
    from = addDays(to, 1);
  }
  return segs;
}

const sum = (focus: FocusSession[], from: IsoDate, to: IsoDate) => focus.filter((f) => f.date >= from && f.date <= to).reduce((a, f) => a + f.minutes, 0);

export function fmtG(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}h${r ? p2(r) : ''}` : `${r}p`;
}

export function barChart(focus: FocusSession[], p: Period, today: IsoDate, goal: number): BarChart | null {
  if (p.kind === 'ngay') return null;
  const bars: Bar[] =
    p.kind === 'tuan'
      ? Array.from({ length: 7 }, (_, i) => {
          const d = addDays(p.start, i);
          return { label: WEEKDAY_SHORT[i], full: `${WEEKDAY_SHORT[i]} ${dm(d)}`, value: sum(focus, d, d), from: d, to: d, now: d === today, ghost: d > today };
        })
      : monthSegments(p).map((s) => {
          const a = fromIso(s.from).getDate();
          const b = fromIso(s.to).getDate();
          const mon = fromIso(s.from).getMonth() + 1;
          return {
            label: a === b ? `${a}` : `${a}–${b}`,
            full: `Tuần ${a === b ? a : `${a}–${b}`}/${p2(mon)}`,
            value: sum(focus, s.from, s.to),
            from: s.from,
            to: s.to,
            now: s.from <= today && today <= s.to,
            ghost: s.from > today,
          };
        });
  const target = p.kind === 'tuan' ? goal : goal * 7;
  const top = Math.max(target, ...bars.map((b) => b.value));
  const max = Math.max(60, Math.ceil((top * 1.15) / 30) * 30);
  let def = bars.findIndex((b) => b.now);
  if (def < 0) def = bars.reduce((best, b, i) => (!b.ghost && b.value >= (bars[best]?.value ?? -1) ? i : best), 0);
  return { title: p.kind === 'tuan' ? 'Thời gian theo ngày' : 'Thời gian theo tuần', bars, target, targetLabel: fmtG(target), max, def };
}

/* ---------- chi tiết ---------- */

export interface LabelMinutes {
  labelId: string;
  minutes: number;
}

export function byLabelIn(focus: FocusSession[], p: Period): LabelMinutes[] {
  const m = new Map<string, number>();
  for (const f of focusIn(focus, p)) m.set(f.labelId, (m.get(f.labelId) ?? 0) + f.minutes);
  return [...m.entries()]
    .map(([labelId, minutes]) => ({ labelId, minutes }))
    .filter((x) => x.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes);
}

export interface Golden {
  /** phút trung bình mỗi ngày của từng giờ 5g–23g */
  values: number[];
  from: number;
  to: number;
  enough: boolean;
}

/** Giờ vàng trong kỳ: cùng cách tính với trang cũ, nhưng cho khoảng ngày bất kỳ. */
export function goldenIn(focus: FocusSession[], p: Period): Golden {
  const days = Math.max(1, p.daysThrough);
  const mins = new Array<number>(GOLD_HOURS).fill(0);
  let total = 0;
  for (const f of focusIn(focus, p)) {
    total += f.minutes;
    for (let m = f.start; m < f.start + f.minutes; m++) {
      const h = Math.floor(m / 60) - GOLD_FIRST_HOUR;
      if (h >= 0 && h < GOLD_HOURS) mins[h] += 1;
    }
  }
  const values = mins.map((v) => Math.round(v / days));
  const max = Math.max(...values);
  if (!(total >= 120 && max > 0)) return { values, from: GOLD_FIRST_HOUR, to: GOLD_FIRST_HOUR, enough: false };
  const peak = values.indexOf(max);
  let s = peak;
  while (s > 0 && values[s - 1] >= max * 0.75) s--;
  let e = peak;
  while (e < GOLD_HOURS - 1 && values[e + 1] >= max * 0.75) e++;
  return { values, from: s + GOLD_FIRST_HOUR, to: Math.min(23, e + GOLD_FIRST_HOUR + 1), enough: true };
}

/** "8–10 giờ sáng", "19–21 giờ" */
export function goldenText(g: Golden): string {
  if (!g.enough) return '';
  const part = g.from < 12 ? ' sáng' : g.from < 18 ? ' chiều' : '';
  return `${g.from}–${g.to} giờ${part}`;
}

export interface PlanRow {
  label: string;
  full: string;
  planned: number;
  actual: number;
}

/** Giờ đã xếp lịch so với giờ tập trung thực tế: theo ngày (tuần) hoặc theo tuần (tháng). */
export function planRows(tasks: Task[], focus: FocusSession[], p: Period, today: IsoDate): PlanRow[] {
  if (p.kind === 'ngay') return [];
  const segs =
    p.kind === 'tuan'
      ? Array.from({ length: 7 }, (_, i) => {
          const d = addDays(p.start, i);
          return { from: d, to: d, label: WEEKDAY_SHORT[i], full: `${WEEKDAY_SHORT[i]} ${dm(d)}` };
        })
      : monthSegments(p).map((s) => {
          const a = fromIso(s.from).getDate();
          const b = fromIso(s.to).getDate();
          return { ...s, label: a === b ? `${a}` : `${a}–${b}`, full: `Tuần ${a === b ? a : `${a}–${b}`}/${p2(fromIso(s.from).getMonth() + 1)}` };
        });
  return segs
    .filter((s) => s.from <= today)
    .map((s) => ({
      label: s.label,
      full: s.full,
      planned: tasks
        .filter((t) => t.date !== undefined && t.date >= s.from && t.date <= s.to && t.start !== undefined && (t.status === 'scheduled' || t.status === 'done'))
        .reduce((a, t) => a + t.duration, 0),
      actual: sum(focus, s.from, s.to),
    }));
}

export interface GoalCount {
  key: string;
  title: string;
  labelId: string;
  count: number;
}

/** Việc đã xong trong kỳ, gom theo mục tiêu (việc không thuộc mục tiêu nào vào "Việc khác"). */
export function doneByGoal(data: Pick<AppData, 'tasks' | 'goals'>, p: Period): GoalCount[] {
  const done = tasksDoneIn(data.tasks, p);
  const owner = new Map<string, (typeof data.goals)[number]>();
  for (const g of data.goals) for (const m of g.milestones) for (const t of m.tasks) if (t.taskId) owner.set(t.taskId, g);
  const out = new Map<string, GoalCount>();
  let other = 0;
  for (const t of done) {
    const g = owner.get(t.id);
    if (!g) {
      other++;
      continue;
    }
    const cur = out.get(g.id) ?? { key: g.id, title: g.title, labelId: g.labelId, count: 0 };
    cur.count++;
    out.set(g.id, cur);
  }
  const rows = [...out.values()].sort((a, b) => b.count - a.count);
  if (other) rows.push({ key: '__other__', title: 'Việc khác', labelId: 'canhan', count: other });
  return rows;
}

export interface Milestone {
  key: string;
  title: string;
  goal: string;
  labelId: string;
  date: IsoDate;
}

/** Chặng của mục tiêu đã làm xong hết việc và có hạn (hoặc việc cuối) rơi vào kỳ. */
export function milestonesIn(goals: AppData['goals'], p: Period): Milestone[] {
  const out: Milestone[] = [];
  for (const g of goals) {
    for (const m of g.milestones) {
      if (!m.tasks.length || !m.tasks.every((t) => t.done)) continue;
      const last = m.tasks.map((t) => t.date).filter(Boolean).sort().pop();
      const date = m.due ?? last;
      if (date && date >= p.start && date <= p.through) out.push({ key: m.id, title: m.title, goal: g.title, labelId: g.labelId, date });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

/* ---------- còn dở, bị lỡ ---------- */

export interface MissedRow {
  key: string;
  title: string;
  labelId: string;
  count: number;
  ids: string[];
  /** việc gần nhất, để mở trình sửa */
  latest: Task;
}

/** Việc đã xếp lịch, quá giờ mà chưa xong, trong kỳ; gộp theo tên, gần nhất trước. */
export function missedIn(tasks: Task[], p: Period, today: IsoDate, now: number): MissedRow[] {
  const list = missedSince(tasks, p.start, p.through, p.through === today ? now : 1440);
  const map = new Map<string, MissedRow>();
  for (const t of list) {
    const k = t.title.trim().toLowerCase();
    const cur = map.get(k);
    if (!cur) map.set(k, { key: k, title: t.title.trim(), labelId: t.labelId, count: 1, ids: [t.id], latest: t });
    else {
      cur.count++;
      cur.ids.push(t.id);
    }
  }
  return [...map.values()];
}

/** Việc hay bị dời trong kỳ (từ 2 lần), gộp theo tên. */
export function movedIn(tasks: Task[], p: Period): Array<{ key: string; title: string; labelId: string; moves: number }> {
  const map = new Map<string, { key: string; title: string; labelId: string; moves: number }>();
  for (const t of tasks) {
    if ((t.moves ?? 0) < 2) continue;
    if (t.status === 'done' && !inP(doneDate(t), p)) continue;
    if (t.status !== 'done' && t.date !== undefined && (t.date < p.start || t.date > p.end)) continue;
    const k = t.title.trim().toLowerCase();
    const cur = map.get(k) ?? { key: k, title: t.title.trim(), labelId: t.labelId, moves: 0 };
    cur.moves += t.moves ?? 0;
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => b.moves - a.moves || a.title.localeCompare(b.title, 'vi')).slice(0, 5);
}

/**
 * Chuyển các việc bị lỡ sang tuần tới: cùng thứ, giữ giờ cũ nếu còn trống, không thì giờ trống gần nhất sau đó,
 * hết chỗ thì để vào Hộp việc (Để sau). Trả về danh sách thay đổi theo id.
 */
export function planToNextWeek(tasks: Task[], ids: string[], today: IsoDate): Map<string, Partial<Task>> {
  const nextMon = addDays(startOfWeek(today), 7);
  const patches = new Map<string, Partial<Task>>();
  const working = tasks.slice();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const id of ids) {
    const t = byId.get(id);
    if (!t || !t.date) continue;
    const date = addDays(nextMon, weekday(t.date));
    if (t.start === undefined) {
      patches.set(id, { date });
      continue;
    }
    const evs = eventsOf(working, date);
    const start = nextFreeStart(evs, t.start, t.duration);
    const patch: Partial<Task> = start === null ? { status: 'later', date: undefined, start: undefined } : { date, start };
    patches.set(id, patch);
    const i = working.findIndex((x) => x.id === id);
    working[i] = { ...working[i], ...patch } as Task;
  }
  return patches;
}

/* ---------- câu tóm tắt ---------- */

export function sayOf(p: Period, t: Totals, topLabel: string | null, goalDays: number): string {
  if (!t.any) return p.kind === 'ngay' ? 'Ngày này chưa có gì được ghi lại.' : `${p.kind === 'tuan' ? 'Tuần' : 'Tháng'} này chưa có gì được ghi lại.`;
  const tail = topLabel ? `, nhiều nhất cho ${topLabel}.` : '.';
  if (p.kind === 'ngay') return `${goalDays > 0 ? 'Một ngày chạm mục tiêu' : 'Một ngày vừa sức'}${topLabel ? tail : t.done ? `, xong ${t.done} việc.` : '.'}`;
  const ratio = p.daysThrough ? goalDays / p.daysThrough : 0;
  const tone = p.kind === 'tuan' ? (ratio >= 0.6 ? 'Một tuần đều tay' : ratio >= 0.3 ? 'Một tuần khá đều' : 'Một tuần nhẹ nhàng') : ratio >= 0.5 ? 'Một tháng đi đều' : ratio >= 0.25 ? 'Một tháng khá đều' : 'Một tháng nhẹ nhàng';
  return `${tone}${topLabel ? tail : t.done ? `, xong ${t.done} việc.` : '.'}`;
}

/** Số ngày trong kỳ chạm mục tiêu giờ tập trung mỗi ngày. */
export function goalDaysIn(focus: FocusSession[], p: Period, goal: number): number {
  const by = minutesByDay(focusIn(focus, p));
  let n = 0;
  for (const v of by.values()) if (v >= goal) n++;
  return n;
}

/* ---------- so cùng kỳ, thời gian đi đâu ---------- */

/**
 * Kỳ để so: kỳ đang chạy so với cùng số ngày của kỳ trước (T2–T4 tuần trước, 1–16 tháng trước);
 * kỳ đã qua so với trọn kỳ liền trước. Trả kèm câu "So với ...".
 */
export function comparePeriod(p: Period, today: IsoDate): { prev: Period; text: string } {
  const full = periodOf(p.kind, today, p.off - 1);
  if (p.kind === 'ngay') return { prev: full, text: p.off === 0 ? 'So với hôm qua' : 'So với hôm trước' };
  if (!p.isCurrent || p.daysThrough >= p.days) return { prev: full, text: p.kind === 'tuan' ? 'So với tuần trước' : 'So với tháng trước' };
  const n = Math.min(p.daysThrough, full.days);
  const through = addDays(full.start, n - 1);
  const prev: Period = { ...full, through, daysThrough: n };
  if (p.kind === 'tuan') {
    const a = WEEKDAY_SHORT[0];
    const b = WEEKDAY_SHORT[n - 1];
    return { prev, text: n === 1 ? `So với ${a} tuần trước` : `So với ${a} – ${b} tuần trước, cùng số ngày` };
  }
  const mon = fromIso(full.start).getMonth() + 1;
  return { prev, text: n === 1 ? `So với 1/${mon}` : `So với 1 – ${n}/${mon}` };
}

export interface LabelSlice {
  labelId: string;
  minutes: number;
}

const addSlice = (arr: LabelSlice[], labelId: string, minutes: number) => {
  const cur = arr.find((x) => x.labelId === labelId);
  if (cur) cur.minutes += minutes;
  else arr.push({ labelId, minutes });
};

export const HOUR_FIRST = 6;
export const HOUR_COUNT = 18;

/** Phút tập trung theo từng giờ 6g–23g trong một ngày, chia theo nhãn (phiên dài cắt qua nhiều giờ). */
export function hourlyIn(focus: FocusSession[], p: Period): LabelSlice[][] {
  const out: LabelSlice[][] = Array.from({ length: HOUR_COUNT }, () => []);
  for (const f of focusIn(focus, p)) {
    for (let m = f.start; m < f.start + f.minutes; ) {
      const h = Math.floor(m / 60);
      const end = Math.min(f.start + f.minutes, (h + 1) * 60);
      const i = h - HOUR_FIRST;
      if (i >= 0 && i < HOUR_COUNT) addSlice(out[i], f.labelId, end - m);
      m = end;
    }
  }
  return out;
}

/** Phiên tập trung gộp theo tên việc, nhiều phút trước. */
export function theoViec(focus: FocusSession[]): Array<{ key: string; title: string; labelId: string; minutes: number }> {
  const map = new Map<string, { key: string; title: string; labelId: string; minutes: number }>();
  for (const f of [...focus].sort((a, b) => a.start - b.start)) {
    const key = f.title.trim().toLowerCase();
    const cur = map.get(key);
    if (!cur) map.set(key, { key, title: f.title.trim(), labelId: f.labelId, minutes: f.minutes });
    else cur.minutes += f.minutes;
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes);
}

/** Phút tập trung từng ngày trong kỳ (từ start tới end), chia theo nhãn. */
export function dailyIn(focus: FocusSession[], p: Period): Array<{ date: IsoDate; slices: LabelSlice[] }> {
  const out = Array.from({ length: p.days }, (_, i) => ({ date: addDays(p.start, i), slices: [] as LabelSlice[] }));
  for (const f of focusIn(focus, p)) {
    const i = diffDays(f.date, p.start);
    if (i >= 0 && i < out.length) addSlice(out[i].slices, f.labelId, f.minutes);
  }
  return out;
}
