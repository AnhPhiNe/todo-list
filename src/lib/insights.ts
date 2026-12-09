/**
 * Số liệu "nhìn lại" tính bằng code, không gọi Trợ lý: bụi cây lớn theo chuỗi ngày, thẻ Tuần qua,
 * so với kỳ trước, kế hoạch so với thực tế, việc hay bị dời / bị lỡ, tỉ lệ giữ thói quen theo tuần.
 * Tất cả là hàm thuần, nhận dữ liệu và ngày hôm nay.
 */
import { addDays, fmtDateShort, fmtDayMonth, fmtDurationShort, fromIso, weekday, WEEKDAY_SHORT, type IsoDate } from './time';
import { habitRate, habitRateOver, summarize, tasksDone, totalMinutes, windowDays, type Range } from './stats';
import { missedSince } from './agentViews';
import type { AppData, FocusSession, Habit, Task } from '../store/types';

type Core = Pick<AppData, 'tasks' | 'focus' | 'habits'>;

const dmShort = fmtDayMonth;

/** Rút gọn thời lượng cho chỗ hẹp: 1g40, 2g05, 45p. Cùng một bộ với lib/time (fmtDurationShort). */
export const fmtCompact = fmtDurationShort;

/** Chênh lệch giờ tập trung, đọc được cả khi không thấy mũi tên: "1g10 nhiều hơn 7 ngày trước". */
export function focusDeltaText(delta: number): string {
  if (delta === 0) return 'bằng 7 ngày trước';
  return `${fmtCompact(Math.abs(delta))} ${delta > 0 ? 'nhiều hơn' : 'ít hơn'} 7 ngày trước`;
}

/* ---------- 1. Bụi cây lớn dần theo chuỗi ngày ---------- */

/** 0 bụi thường, 1 ra thêm lá, 2 có nụ, 3 nở hoa. */
export type BushStage = 0 | 1 | 2 | 3;

export function bushStage(streakDays: number): BushStage {
  if (streakDays >= 21) return 3;
  if (streakDays >= 7) return 2;
  if (streakDays >= 3) return 1;
  return 0;
}

/** Nhãn đọc cho bụi cây: "Đã tưới Thiền, chuỗi 8 ngày". */
export function bushLabel(name: string, watered: boolean, streakDays: number): string {
  return `${watered ? 'Đã tưới' : 'Tưới'} ${name}${streakDays > 0 ? `, chuỗi ${streakDays} ngày` : ''}`;
}

/* ---------- 2. Thẻ "Tuần qua" ---------- */

/** Khóa tuần ISO "2026-W48" (tuần bắt đầu thứ hai, tuần 1 chứa thứ năm đầu tiên của năm). */
export function isoWeekKey(date: IsoDate): string {
  const thursday = addDays(date, 3 - weekday(date));
  const year = fromIso(thursday).getFullYear();
  const jan1 = `${year}-01-01`;
  const dayOfYear = Math.round((fromIso(thursday).getTime() - fromIso(jan1).getTime()) / 86400000);
  return `${year}-W${String(Math.floor(dayOfYear / 7) + 1).padStart(2, '0')}`;
}

export interface WeekSummary {
  /** hoa nở = việc xong trong 7 ngày qua */
  bloomed: number;
  prevBloomed: number;
  focusMinutes: number;
  prevFocusMinutes: number;
  /** chênh lệch giờ tập trung so với 7 ngày trước đó; null nếu tuần trước chưa có phút nào */
  focusDelta: number | null;
  /** thói quen làm được nhiều ngày nhất trong 7 ngày qua */
  bestHabit: { name: string; days: number } | null;
  /** tuần trước đó có bất kỳ dữ liệu nào (việc xong, phiên tập trung hoặc ngày thói quen) */
  hasPrev: boolean;
}

function habitDays(h: Habit, from: IsoDate, to: IsoDate): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (h.log[d]) n++;
  return n;
}

export function weekSummary(data: Core, today: IsoDate): WeekSummary {
  const bloomed = tasksDone(data.tasks, today, 7);
  const prevEnd = addDays(today, -7);
  const prevBloomed = tasksDone(data.tasks, prevEnd, 7);
  const focusMinutes = totalMinutes(data.focus, today, 7);
  const prevFocusMinutes = totalMinutes(data.focus, today, 7, 1);
  let bestHabit: WeekSummary['bestHabit'] = null;
  let prevHabitDays = 0;
  for (const h of data.habits) {
    const days = habitDays(h, addDays(today, -6), today);
    if (days > 0 && (!bestHabit || days > bestHabit.days)) bestHabit = { name: h.name, days };
    prevHabitDays += habitDays(h, addDays(prevEnd, -6), prevEnd);
  }
  return {
    bloomed,
    prevBloomed,
    focusMinutes,
    prevFocusMinutes,
    focusDelta: prevFocusMinutes > 0 ? focusMinutes - prevFocusMinutes : null,
    bestHabit,
    hasPrev: prevBloomed > 0 || prevFocusMinutes > 0 || prevHabitDays > 0,
  };
}

/**
 * Thẻ Tuần qua hiện vào thứ hai và thứ ba, nếu tuần này chưa đóng nó và tuần trước đã có dữ liệu để so.
 * Qua thứ ba thì thẻ tự ẩn dù chưa đóng, để không đeo bám cả tuần.
 */
export function weekCardVisible(today: IsoDate, dismissedWeek: string | null, summary: Pick<WeekSummary, 'hasPrev'>): boolean {
  return weekday(today) <= 1 && dismissedWeek !== isoWeekKey(today) && summary.hasPrev;
}

/* ---------- 3a. So với kỳ trước ---------- */

export interface Comparison {
  /** chênh lệch phút tập trung trung bình mỗi ngày; null nếu kỳ trước chưa có dữ liệu */
  focusAvg: number | null;
  /** chênh lệch số việc xong */
  done: number | null;
  /** chênh lệch điểm phần trăm tỉ lệ thói quen */
  habit: number | null;
}

/** So khoảng xem với khoảng cùng độ dài liền trước. Kỳ trước không có gì thì không có chênh lệch (null). */
export function compareRanges(data: Core, today: IsoDate, range: Range): Comparison {
  const days = windowDays(range);
  const prevEnd = addDays(today, -days);
  const prevDone = tasksDone(data.tasks, prevEnd, range);
  const prevHabit = habitRate(data.habits, prevEnd, range);
  return {
    focusAvg: summarize(data.focus, today, range).deltaMinutes,
    done: prevDone > 0 ? tasksDone(data.tasks, today, range) - prevDone : null,
    habit: prevHabit > 0 ? habitRate(data.habits, today, range) - prevHabit : null,
  };
}

/* ---------- 3b. Kế hoạch so với thực tế ---------- */

export interface PlanDay {
  date: IsoDate;
  /** "T6 20/11" */
  label: string;
  /** "T6" */
  weekday: string;
  isToday: boolean;
  /** phút đã xếp lịch trong ngày (việc có giờ bắt đầu) */
  planned: number;
  /** phút tập trung thực tế */
  actual: number;
}

export function planVsActual(tasks: Task[], focus: FocusSession[], today: IsoDate, range: Range = 7): PlanDay[] {
  if (range === 7) {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, -(6 - i));
      const planned = tasks
        .filter((t) => t.date === date && t.start !== undefined && (t.status === 'scheduled' || t.status === 'done'))
        .reduce((a, t) => a + t.duration, 0);
      const actual = focus.filter((f) => f.date === date).reduce((a, f) => a + f.minutes, 0);
      const wd = WEEKDAY_SHORT[weekday(date)];
      return { date, label: `${wd} ${dmShort(date)}`, weekday: wd, isToday: date === today, planned, actual };
    });
  }
  const weeks = Math.round(windowDays(range) / 7);
  return Array.from({ length: weeks }, (_, i) => {
    const k = weeks - 1 - i;
    const end = addDays(today, -k * 7);
    const from = addDays(end, -6);
    const planned = tasks
      .filter((t) => t.date !== undefined && t.date >= from && t.date <= end && t.start !== undefined && (t.status === 'scheduled' || t.status === 'done'))
      .reduce((a, t) => a + t.duration, 0);
    const actual = focus.filter((f) => f.date >= from && f.date <= end).reduce((a, f) => a + f.minutes, 0);
    const isCurrent = k === 0;
    const shortLbl = range === 30 ? (isCurrent ? 'Tuần này' : `Tuần ${i + 1}`) : isCurrent ? 'Nay' : dmShort(end);
    return {
      date: end,
      label: isCurrent ? `Tuần này (${dmShort(from)}–${dmShort(end)})` : `${dmShort(from)} – ${dmShort(end)}`,
      weekday: shortLbl,
      isToday: isCurrent,
      planned,
      actual,
    };
  });
}

/* ---------- 3c. Việc hay bị dời, việc bị lỡ ---------- */

const hasSlot = (t: Task) => t.date !== undefined && t.start !== undefined;

/** Việc đang có ngày giờ được đổi sang ngày giờ khác thì tăng `moves`. Hoàn tác trả lại bản cũ nên số đếm tự lùi. */
export function bumpMoves(prev: Task | undefined, next: Task): Task {
  if (!prev || prev.status !== 'scheduled' || next.status !== 'scheduled') return next;
  if (!hasSlot(prev) || !hasSlot(next)) return next;
  if (prev.date === next.date && prev.start === next.start) return next;
  return { ...next, moves: (prev.moves ?? 0) + 1 };
}

/** Áp bumpMoves cho mọi việc đổi giữa hai bản dữ liệu. Không đổi gì thì trả nguyên `after`. */
export function stampMoves(before: AppData, after: AppData): AppData {
  if (before.tasks === after.tasks) return after;
  const was = new Map(before.tasks.map((t) => [t.id, t]));
  let changed = false;
  const tasks = after.tasks.map((t) => {
    const prev = was.get(t.id);
    if (!prev || prev === t) return t;
    const next = bumpMoves(prev, t);
    if (next !== t) changed = true;
    return next;
  });
  return changed ? { ...after, tasks } : after;
}

/** Đã có việc nào được đếm số lần dời chưa; chưa thì giao diện ghi chú "đếm từ hôm nay trở đi". */
export const hasMoveData = (tasks: Task[]): boolean => tasks.some((t) => (t.moves ?? 0) > 0);

/** Việc bị dời nhiều nhất (từ 2 lần trở lên). Việc đã xong từ trước khoảng xem thì bỏ qua. */
export function mostMoved(tasks: Task[], today: IsoDate, range: Range, limit = 3): Task[] {
  const from = addDays(today, -(windowDays(range) - 1));
  return tasks
    .filter((t) => (t.moves ?? 0) >= 2 && (t.status !== 'done' || (t.doneAt ?? t.date ?? today) >= from))
    .sort((a, b) => (b.moves ?? 0) - (a.moves ?? 0) || a.title.localeCompare(b.title, 'vi'))
    .slice(0, limit);
}

/**
 * Việc bị lỡ: đã xếp lịch, quá giờ (hoặc qua ngày) mà chưa xong, nằm trong khoảng xem.
 * Khối nhắc thói quen không tính, vì thói quen có biểu đồ riêng. Mới nhất trước.
 */
export function missedTasks(tasks: Task[], today: IsoDate, now: number, range: Range): Task[] {
  return missedSince(tasks, addDays(today, -(windowDays(range) - 1)), today, now);
}

/** Một dòng gộp: các việc cùng tên (không phân biệt hoa thường, bỏ khoảng trắng thừa) thành một. */
export interface TaskGroup {
  title: string;
  labelId: string;
  /** số việc trong nhóm (với "bị lỡ") */
  count: number;
  /** tổng số lần dời (với "hay bị dời") */
  moves: number;
  /** việc mới nhất trong nhóm: dùng để mở trình sửa */
  latest: Task;
}

const titleKey = (t: Task) => t.title.trim().toLowerCase();

/** Gộp theo tên, giữ thứ tự xuất hiện đầu tiên; `latest` là việc có ngày muộn nhất (hoặc việc đầu tiên nếu không có ngày). */
export function groupByTitle(tasks: Task[]): TaskGroup[] {
  const map = new Map<string, TaskGroup>();
  for (const t of tasks) {
    const k = titleKey(t);
    const g = map.get(k);
    if (!g) {
      map.set(k, { title: t.title.trim(), labelId: t.labelId, count: 1, moves: t.moves ?? 0, latest: t });
      continue;
    }
    g.count += 1;
    g.moves += t.moves ?? 0;
    if ((t.date ?? '') > (g.latest.date ?? '') || ((t.date ?? '') === (g.latest.date ?? '') && (t.start ?? 0) > (g.latest.start ?? 0))) g.latest = t;
  }
  return [...map.values()];
}

/** Việc hay bị dời, đã gộp theo tên: tổng số lần dời, nhiều nhất trước, tối đa `limit` dòng. */
export function movedGroups(tasks: Task[], today: IsoDate, range: Range, limit = 3): TaskGroup[] {
  const from = addDays(today, -(windowDays(range) - 1));
  const pool = tasks.filter((t) => (t.moves ?? 0) >= 2 && (t.status !== 'done' || (t.doneAt ?? t.date ?? today) >= from));
  return groupByTitle(pool)
    .sort((a, b) => b.moves - a.moves || a.title.localeCompare(b.title, 'vi'))
    .slice(0, limit);
}

/** Việc bị lỡ, đã gộp theo tên, nhóm có việc gần nhất đứng trước (đầu vào đã mới nhất trước). */
export function missedGroups(missed: Task[]): TaskGroup[] {
  return groupByTitle(missed);
}

/* ---------- 3d. Tỉ lệ giữ thói quen theo tuần ---------- */

export interface HabitWeek {
  /** ngày cuối của cửa sổ 7 ngày */
  end: IsoDate;
  label: string;
  short: string;
  /** null: chưa có thói quen nào bắt đầu tính đến cuối tuần này */
  pct: number | null;
  isCurrent: boolean;
}

export function habitRateByWeek(habits: Habit[], today: IsoDate, weeks = 8): HabitWeek[] {
  return Array.from({ length: weeks }, (_, i) => {
    const k = weeks - 1 - i;
    const end = addDays(today, -k * 7);
    const started = habits.some((h) => Object.keys(h.log).some((d) => h.log[d] && d <= end));
    return { end, label: `7 ngày đến ${dmShort(end)}`, short: dmShort(end), pct: started ? habitRate(habits, end, 7) : null, isCurrent: k === 0 };
  });
}

/**
 * Tỉ lệ giữ thói quen theo đúng khoảng đang xem ở Thống kê:
 * 7 ngày -> từng ngày, 30 ngày -> 4 tuần, 3 tháng -> 12 tuần (khớp windowDays).
 */
export function habitRateSeries(habits: Habit[], today: IsoDate, range: Range): { points: HabitWeek[]; byDay: boolean; caption: string } {
  if (range === 7) {
    const points = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, -(6 - i));
      const started = habits.some((h) => Object.keys(h.log).some((k) => h.log[k] && k <= d));
      return { end: d, label: fmtDateShort(d), short: WEEKDAY_SHORT[weekday(d)], pct: started ? habitRateOver(habits, d, 1) : null, isCurrent: d === today };
    });
    return { points, byDay: true, caption: '7 ngày gần nhất' };
  }
  const weeks = Math.round(windowDays(range) / 7);
  return { points: habitRateByWeek(habits, today, weeks), byDay: false, caption: `${weeks} tuần gần nhất` };
}
