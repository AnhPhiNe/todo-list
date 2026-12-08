import { addDays, fromIso, startOfWeek, toIso, weekday, type IsoDate } from './time';
import type { Task } from '../store/types';

/** Giờ bắt đầu của lưới lịch (6:00) và số giờ hiển thị. */
export const GRID_START = 360;
export const GRID_HOURS = 18;
export const SNAP = 15;
export const DAY_END = 1320;

export interface CalendarSlot {
  date: IsoDate;
  start: number;
  duration: number;
}

/** Một khối trên lịch = một việc đã có ngày và giờ. */
export interface Ev {
  id: string;
  title: string;
  labelId: string;
  date: IsoDate;
  start: number;
  duration: number;
  done: boolean;
}

export interface BusyBlock {
  date: IsoDate;
  start: number;
  duration: number;
}

export function busyEventsOn(blocks: readonly BusyBlock[], date: IsoDate): Ev[] {
  return blocks.filter((block) => block.date === date).map((block, index) => ({
    ...block,
    id: `google-busy:${date}:${index}`,
    title: 'Bận (Google Calendar)',
    labelId: 'canhan',
    done: false,
  }));
}

export function toEv(t: Task): Ev | null {
  if (t.date === undefined || t.start === undefined) return null;
  if (t.status !== 'scheduled' && t.status !== 'done') return null;
  return { id: t.id, title: t.title, labelId: t.labelId, date: t.date, start: t.start, duration: t.duration, done: t.status === 'done' };
}

export function eventsOf(tasks: Task[], date: IsoDate, hidden: ReadonlySet<string> = new Set()): Ev[] {
  const out: Ev[] = [];
  for (const t of tasks) {
    const e = toEv(t);
    if (e && e.date === date && !hidden.has(e.labelId)) out.push(e);
  }
  return out.sort((a, b) => a.start - b.start || b.duration - a.duration);
}

export const snap15 = (m: number) => Math.round(m / SNAP) * SNAP;

/** Giữ khối nằm trong khung 6:00 đến hết ngày. */
export function clampStart(start: number, duration: number): number {
  return Math.max(GRID_START, Math.min(1440 - duration, start));
}

export function overlaps(a: { start: number; duration: number }, b: { start: number; duration: number }): boolean {
  return a.start < b.start + b.duration && b.start < a.start + a.duration;
}

/** Các việc cùng ngày trùng giờ với `e`. */
export function clashes(e: Ev, all: Ev[]): Ev[] {
  return all.filter((q) => q.id !== e.id && q.date === e.date && overlaps(q, e));
}

export interface Laid extends Ev {
  lane: number;
  lanes: number;
}

/**
 * Xếp làn cho các khối trùng giờ để đặt cạnh nhau thay vì chồng lên nhau.
 * `minLen` là độ dài tối thiểu (phút) khi tính chiều cao hiển thị của khối ngắn.
 */
export function layoutLanes(events: Ev[], minLen = 0): Laid[] {
  const out: Laid[] = [];
  let group: Ev[] = [];
  let end = -1;
  const flush = () => {
    const ends: number[] = [];
    const lane = new Map<string, number>();
    for (const e of group) {
      let i = 0;
      while (ends[i] !== undefined && ends[i] > e.start) i++;
      ends[i] = e.start + Math.max(e.duration, minLen);
      lane.set(e.id, i);
    }
    for (const e of group) out.push({ ...e, lane: lane.get(e.id) ?? 0, lanes: ends.length });
    group = [];
  };
  for (const e of events) {
    if (e.start >= end && group.length) {
      flush();
      end = -1;
    }
    group.push(e);
    end = Math.max(end, e.start + Math.max(e.duration, minLen));
  }
  if (group.length) flush();
  return out;
}

/** Tổng thời gian đã xếp trong ngày (phút). */
export function busyMinutes(events: Ev[]): number {
  return events.reduce((a, e) => a + e.duration, 0);
}

/** Tìm giờ trống gần nhất để đặt `duration` phút, bắt đầu từ `from`, bỏ qua việc `ignoreId`. */
export function nextFreeStart(events: Ev[], from: number, duration: number, ignoreId?: string): number | null {
  const others = events.filter((e) => e.id !== ignoreId);
  for (let s = Math.ceil(Math.max(from, GRID_START) / SNAP) * SNAP; s + duration <= DAY_END; s += SNAP) {
    if (!others.some((o) => overlaps(o, { start: s, duration }))) return s;
  }
  return null;
}

/**
 * Vài giờ bắt đầu trống để người dùng tự chọn (không đoán thay họ): đầu mỗi khoảng trống đủ chỗ,
 * và trong khoảng trống dài thì cách nhau ít nhất `spread` phút. Không trùng việc nào trong `events`.
 */
export function freeStartOptions(events: Ev[], from: number, duration: number, max = 3, ignoreId?: string, spread = 120): number[] {
  const others = events.filter((e) => e.id !== ignoreId);
  const fits = (s: number) => s + duration <= DAY_END && !others.some((o) => overlaps(o, { start: s, duration }));
  const first = Math.ceil(Math.max(from, GRID_START) / SNAP) * SNAP;
  const gaps: number[] = []; // giờ đầu của mỗi khoảng trống đủ chỗ
  const extra: number[] = []; // trong khoảng trống dài: cách giờ chọn trước ít nhất `spread`
  let last: number | undefined;
  for (let s = first; s + duration <= DAY_END; s += SNAP) {
    if (!fits(s)) continue;
    if (s === first || !fits(s - SNAP)) {
      gaps.push(s);
      last = s;
    } else if (last !== undefined && s - last >= spread) {
      extra.push(s);
      last = s;
    }
  }
  // ưu tiên các khoảng trống khác nhau (trải đều trong ngày), thiếu thì thêm giờ muộn hơn trong khoảng dài
  return [...gaps.slice(0, max), ...extra.slice(0, Math.max(0, max - gaps.length))].sort((a, b) => a - b);
}

/** Lưới tháng, tuần bắt đầu từ thứ hai; chỉ đủ số tuần tháng cần (4–6 hàng), không thêm hàng toàn ngày tháng sau. */
export function monthGrid(anchor: IsoDate): { month: number; year: number; weeks: number; days: IsoDate[] } {
  const d = fromIso(anchor);
  const first = toIso(new Date(d.getFullYear(), d.getMonth(), 1));
  const start = startOfWeek(first);
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((weekday(first) + daysInMonth) / 7);
  return { month: d.getMonth() + 1, year: d.getFullYear(), weeks, days: Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)) };
}

export function addMonths(anchor: IsoDate, n: number): IsoDate {
  const d = fromIso(anchor);
  return toIso(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

/** Bảy ngày bắt đầu từ `start`. */
export function weekFrom(start: IsoDate): IsoDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export { weekday };
