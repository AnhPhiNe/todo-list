import { foldVi } from './fold';
import { addDays, diffDays, fmtDateShort, fmtDuration, type IsoDate } from './time';
import { unscheduledTasks } from './agentViews';
import type { Label, Task } from '../store/types';

/** Mốc "Mình đang rảnh bao lâu?" (phút). */
export const AVAIL_STEPS = [15, 30, 60] as const;
export const DAY_END_MIN = 22 * 60;
export const STALE_DAYS = 7;
export const GENTLE_MAX = 30;

/** Bỏ ký hiệu đầu dòng (- • * + 1. 1) [ ]) rồi gọn khoảng trắng. */
export function stripBullet(line: string): string {
  return line.replace(/^\s*(?:[-•*+]|\d+[.)]|\[ ?[xX]?\])\s*/, '').replace(/\s+/g, ' ').trim();
}

/** Tách văn bản dán thành từng việc: mỗi dòng một việc, bỏ dòng trống. */
export function splitLines(text: string): string[] {
  return text.split(/\r?\n/).map(stripBullet).filter(Boolean);
}

/** Việc đang chờ: trong Hộp việc, cộng việc đã có ngày mà chưa có giờ (không để việc biến mất). */
export function pendingTasks(tasks: readonly Task[], today?: IsoDate): Task[] {
  return unscheduledTasks(tasks, today).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export const ageDays = (t: Task, today: IsoDate) => Math.max(0, diffDays(today, t.createdAt));

export function isOverdue(t: Task, today: IsoDate, now: number): boolean {
  if (t.due) return t.due < today || (t.due === today && t.dueTime !== undefined && t.dueTime <= now);
  return t.status === 'scheduled' && !!t.date && t.date < today;
}

/** Nhẹ nhàng: không gấp, không quá hạn, không có hạn trong 1 ngày, dài tối đa 30 phút. */
export function isGentle(t: Task, today: IsoDate, now: number): boolean {
  if (t.urgent || isOverdue(t, today, now)) return false;
  if (t.due && diffDays(t.due, today) <= 1) return false;
  return t.duration <= GENTLE_MAX;
}

export interface HopFilter {
  avail: number | null;
  gentle: boolean;
  label: string | null;
}
export const NO_FILTER: HopFilter = { avail: null, gentle: false, label: null };
export const hasFilter = (f: HopFilter) => f.avail !== null || f.gentle || f.label !== null;

export function applyFilter(tasks: readonly Task[], f: HopFilter, today: IsoDate, now: number): Task[] {
  return tasks.filter(
    (t) => (f.avail ? t.duration <= f.avail : true) && (f.gentle ? isGentle(t, today, now) : true) && (f.label ? t.labelId === f.label : true),
  );
}

/** Mốc kế tiếp lớn hơn mốc đang chọn ("Thử 30 phút"), hoặc null nếu đã là mốc cuối. */
export function nextAvail(avail: number | null): number | null {
  if (!avail) return null;
  return AVAIL_STEPS.find((m) => m > avail) ?? null;
}

export type GroupKey = 'ghim' | 'gap' | 'conLai';
export interface TaskGroup {
  key: GroupKey;
  name: string;
  tasks: Task[];
  minutes: number;
}
const GROUP_NAMES: Record<GroupKey, string> = { ghim: 'Đang ghim', gap: 'Cần gấp', conLai: 'Lúc nào rảnh' };

/** Ba nhóm: ghim; cần gấp (quá hạn, rồi cờ gấp, rồi hạn trong 3 ngày); còn lại (mới nhất trước). Nhóm rỗng bị bỏ. */
export function groupInbox(tasks: readonly Task[], today: IsoDate, now: number): TaskGroup[] {
  const g: Record<GroupKey, Task[]> = { ghim: [], gap: [], conLai: [] };
  const quaHan: Task[] = [];
  const sapHan: Task[] = [];
  for (const t of tasks) {
    if (t.pinned) g.ghim.push(t);
    else if (isOverdue(t, today, now)) quaHan.push(t);
    else if (t.urgent) g.gap.push(t);
    else if (t.due && diffDays(t.due, today) <= 3) sapHan.push(t);
    else g.conLai.push(t);
  }
  sapHan.sort((a, b) => (a.due as string).localeCompare(b.due as string));
  g.gap = [...quaHan, ...g.gap, ...sapHan];
  g.conLai.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return (Object.keys(GROUP_NAMES) as GroupKey[])
    .filter((k) => g[k].length)
    .map((k) => ({ key: k, name: GROUP_NAMES[k], tasks: g[k], minutes: g[k].reduce((s, t) => s + t.duration, 0) }));
}

/** Tải của hôm nay: việc còn lại đã xếp, tổng thời lượng và chỗ trống trước 22:00. */
export function todayLoad(tasks: readonly Task[], today: IsoDate, now: number, dayEnd = DAY_END_MIN) {
  const sch = tasks.filter((t) => t.status === 'scheduled' && t.date === today && t.start !== undefined);
  const left = sch.filter((t) => (t.start as number) + t.duration > now).reduce((s, t) => s + Math.min(t.duration, (t.start as number) + t.duration - now), 0);
  const total = sch.reduce((s, t) => s + t.duration, 0);
  const room = Math.max(0, dayEnd - now - left);
  return { count: sch.length, left, total, room, heavy: left + 120 > dayEnd - now || total > 6 * 60 };
}

/** Nhịp vừa đủ: thêm việc này làm hôm nay vượt 8 giờ, hoặc chỗ trống còn ít hơn thời lượng + 30 phút. */
export function planTight(load: { total: number; room: number }, duration: number): boolean {
  return load.room < duration + 30 || load.total + duration > 8 * 60;
}

/** Việc nằm chưa đụng hơn một tuần. */
export const staleTasks = (tasks: readonly Task[], today: IsoDate) => tasks.filter((t) => ageDays(t, today) > STALE_DAYS);

/** Tìm không phân biệt dấu, cả theo tên nhãn. */
export function matchQuery(t: Task, labels: readonly Label[], q: string): boolean {
  const k = foldVi(q.trim());
  if (!k) return true;
  const lb = labels.find((l) => l.id === t.labelId);
  return foldVi(`${t.title} ${lb?.name ?? ''}`).includes(k);
}

/**
 * Ngày một việc được tính là "để sau từ": app chưa ghi ngày chuyển sang Để sau (không thêm trường mới),
 * nên dùng ngày xếp cuối, không có thì ngày tạo.
 */
export const laterSince = (t: Task): IsoDate => t.date ?? t.createdAt;

export type LaterBucket = 'week' | 'month' | 'older';
export const LATER_NAMES: Record<LaterBucket, string> = { week: 'Tuần này', month: 'Tháng này', older: 'Lâu hơn' };

export function laterGroups(tasks: readonly Task[], today: IsoDate): Array<{ key: LaterBucket; name: string; tasks: Task[] }> {
  const sorted = tasks.filter((t) => t.status === 'later').sort((a, b) => laterSince(b).localeCompare(laterSince(a)));
  const bucket = (t: Task): LaterBucket => {
    const d = diffDays(today, laterSince(t));
    return d <= 6 ? 'week' : d <= 30 ? 'month' : 'older';
  };
  return (['week', 'month', 'older'] as LaterBucket[])
    .map((key) => ({ key, name: LATER_NAMES[key], tasks: sorted.filter((t) => bucket(t) === key) }))
    .filter((g) => g.tasks.length);
}

/** Ngày một việc được tính là xong: doneAt, không có thì ngày xếp, không có nữa thì ngày tạo. */
export const doneKey = (t: Task): IsoDate => t.doneAt ?? t.date ?? t.createdAt;

/**
 * Việc đã xong gom theo ngày, mới nhất trước. Mặc định 5 ngày gần nhất; mỗi lần "Xem cũ hơn" mở thêm 30 ngày
 * (extra = số lần đã bấm). Không còn giới hạn ngầm số việc.
 */
export function doneGroups(tasks: readonly Task[], today: IsoDate, extra = 0, keepId?: string | null) {
  const span = 5 + extra * 30;
  const all = tasks.filter((t) => t.status === 'done');
  const inRange = all.filter((t) => diffDays(today, doneKey(t)) < span || t.id === keepId);
  const sorted = inRange.sort((a, b) => doneKey(b).localeCompare(doneKey(a)));
  const days: Array<{ day: IsoDate; tasks: Task[] }> = [];
  for (const t of sorted) {
    const k = doneKey(t);
    const last = days[days.length - 1];
    if (last && last.day === k) last.tasks.push(t);
    else days.push({ day: k, tasks: [t] });
  }
  return { days, shown: inRange.length, older: all.length - inRange.length };
}

export function dayName(iso: IsoDate, today: IsoDate): string {
  const n = diffDays(iso, today);
  return n === 0 ? 'Hôm nay' : n === -1 ? 'Hôm qua' : fmtDateShort(iso, today);
}

/** Từ nhẹ cho ngày: "hôm nay", "mai", "hôm qua", "T4 16/12". */
export function dayWord(iso: IsoDate, today: IsoDate): string {
  const n = diffDays(iso, today);
  return n === 0 ? 'hôm nay' : n === 1 ? 'mai' : n === -1 ? 'hôm qua' : fmtDateShort(iso, today);
}

/** Thứ tự Dọn: việc cũ hơn 7 ngày lên trước, rồi cũ trước mới sau. */
export function donOrder(tasks: readonly Task[], today: IsoDate): Task[] {
  return [...tasks].sort(
    (a, b) => Number(ageDays(b, today) > STALE_DAYS) - Number(ageDays(a, today) > STALE_DAYS) || (a.createdAt || '').localeCompare(b.createdAt || ''),
  );
}

export interface BoardColumn {
  id: string;
  label: Label | null;
  tasks: Task[];
}
/** Bảng: mỗi cột một nhãn (nhãn có việc), thêm cột "Chưa có nhãn" khi có việc không khớp nhãn nào. */
export function boardColumns(tasks: readonly Task[], labels: readonly Label[]): BoardColumn[] {
  const ids = new Set(labels.map((l) => l.id));
  const cols: BoardColumn[] = labels.map((l) => ({ id: l.id, label: l, tasks: tasks.filter((t) => t.labelId === l.id) })).filter((c) => c.tasks.length);
  const none = tasks.filter((t) => !ids.has(t.labelId));
  if (none.length) cols.push({ id: '', label: null, tasks: none });
  return cols;
}

/** Gợi ý giờ cho PlanSheet: "Ngày khác" cố định theo mockup. */
export const OTHER_DAY_SLOTS: ReadonlyArray<[number, number]> = [[1, 8 * 60], [1, 14 * 60], [1, 20 * 60], [2, 9 * 60]];

export const sumMinutes = (ts: readonly Task[]) => ts.reduce((s, t) => s + t.duration, 0);

/** "N việc · ~Xg · M để sau" (dòng tóm tắt đầu trang). */
export function summaryLine(count: number, minutes: number, later: number, short: (m: number) => string): string {
  if (!count) return later ? `Chưa có việc nào · ${later} để sau` : 'Chưa có việc nào';
  return `${count} việc · ~${short(minutes)}${later ? ` · ${later} để sau` : ''}`;
}

export { addDays, fmtDuration };

/** Tối đa 4 khung trống vừa việc trong hôm nay (cách nhau ít nhất 1 giờ), kể cả lịch bận. */
export function tonightSlots(busy: ReadonlyArray<{ start: number; duration: number }>, from: number, duration: number, dayEnd = DAY_END_MIN, max = 4): number[] {
  const out: number[] = [];
  for (let s = Math.ceil(from / 15) * 15; s + duration <= dayEnd && out.length < max; s += 15) {
    if (busy.some((b) => s < b.start + b.duration && s + duration > b.start)) continue;
    if (out.length && s - out[out.length - 1] < 60) continue;
    out.push(s);
  }
  return out;
}
