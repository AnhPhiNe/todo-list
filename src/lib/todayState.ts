import { taskOfFocus, type FocusTarget } from './focus';
import { isLiveAt, isPastAt } from './nextUp';

/**
 * Trạng thái của khối việc chính ở Hôm nay (desktop và mobile dùng chung một hàm này để luôn chọn cùng một việc ở cùng một phút).
 * Thứ tự ưu tiên, chỉ trạng thái cao nhất chiếm khối chính:
 *   1 phiên tập trung  2 lần đầu (dữ liệu trống)  3 trùng giờ  4 đang diễn ra  5 khuya (từ 22:00, hoặc từ 21:00 khi không còn việc nào sắp tới)
 *   6 trễ  7 quá tải (chỉ trước việc đầu tiên trong ngày)  8 sắp tới  9 trống / xong hết
 * Thêm `viec-dau`: ngay sau màn Chào, việc đầu tiên vừa thả còn nằm trong Hộp việc (chưa xếp giờ).
 * Quá tải ở các trạng thái khác chỉ thành dòng nhắc nhỏ dưới phần tóm tắt (xem `load`).
 */
export type TodayKey = 'phien' | 'lan-dau' | 'viec-dau' | 'trung-gio' | 'dang-lam' | 'khuya' | 'tre' | 'qua-tai' | 'sap-toi' | 'trong' | 'xong';

export interface DayTask {
  id: string;
  title: string;
  /** phút từ 0h; thiếu = việc của hôm nay nhưng chưa có giờ */
  start?: number;
  duration: number;
  done: boolean;
}

/** Hết ngày làm việc để tính quá tải và để mời khép ngày dù còn việc sắp tới. */
export const DAY_END = 22 * 60;
/** Từ giờ này, hết việc sắp tới thì mời khép ngày. */
export const KHEP_TU = 21 * 60;
/** Quá 8 giờ việc chưa xong là quá tải. */
export const LOAD_LIMIT = 8 * 60;
/** Hoặc việc chưa xong chiếm quá 85% thời gian còn lại tới DAY_END. */
export const LOAD_RATIO_PCT = 85;

export interface TodayInput {
  /** việc của hôm nay (đã có giờ hoặc chỉ có ngày), kể cả việc đã xong; thứ tự tùy ý */
  tasks: DayTask[];
  /** phút từ 0h */
  now: number;
  /** việc người dùng vừa chọn khi có nhiều việc trùng giờ */
  pinnedId?: string | null;
  /** phiên tập trung đang chạy (chưa hết giờ) */
  session?: FocusTarget | null;
  /** dữ liệu còn trống hẳn (không việc, thói quen, mục tiêu) và hướng dẫn đang bật */
  firstRun?: boolean;
  /** người dùng đã chọn "Giữ nguyên" ở màn quá tải */
  keepPlan?: boolean;
  /** số việc đã xếp cho ngày mai (để câu "Ngày mai" khi khuya) */
  tomorrowCount?: number;
  /** tổng số việc trong kho và số việc đang ở Hộp việc: để nhận ra "việc đầu tiên" */
  totalTasks?: number;
  inboxTitle?: string | null;
}

export interface Load {
  /** việc có giờ, chưa xong, chưa qua giờ kết thúc */
  open: DayTask[];
  min: number;
  over: boolean;
}

export interface TodayResult {
  key: TodayKey;
  /** việc đang làm nổi trong khối chính; null với trạng thái trống, lần đầu, khuya */
  chosen: DayTask | null;
  /** việc có giờ, xếp theo giờ */
  timed: DayTask[];
  /** việc chưa xong có giờ, xếp theo giờ */
  open: DayTask[];
  live: DayTask[];
  late: DayTask[];
  doneCount: number;
  total: number;
  load: Load;
  /** việc cho ô "Tiếp theo", không tính việc chính */
  next: DayTask | null;
  /** dòng nhắc "Lịch dày" hiện dưới tóm tắt (quá tải nhưng đang ở trạng thái khác) */
  nudge: boolean;
}

const byStart = (a: DayTask, b: DayTask) => (a.start ?? 1e9) - (b.start ?? 1e9);

/** "11 giờ 30 phút", "45 phút". */
export function fmtHm(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m >= 60) return `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ''}`;
  return `${m} phút`;
}

export const isLive = (t: DayTask, now: number): boolean => !t.done && t.start !== undefined && isLiveAt(t.start, t.duration, now);
export const isLate = (t: DayTask, now: number): boolean => !t.done && t.start !== undefined && isPastAt(t.start, t.duration, now);

/** Khối lượng việc còn lại: tổng thời lượng việc có giờ chưa xong và chưa hết giờ. Quá tải khi > 8 giờ hoặc > 85% thời gian còn lại tới 22:00. */
export function loadOf(tasks: DayTask[], now: number): Load {
  const open = tasks.filter((t) => !t.done && t.start !== undefined && t.start + t.duration > now).sort(byStart);
  const min = open.reduce((s, t) => s + t.duration, 0);
  const room = Math.max(0, DAY_END - now);
  return { open, min, over: min > LOAD_LIMIT || (room > 0 && min * 100 > room * LOAD_RATIO_PCT) };
}

/** Gợi ý việc dời sang mai: từ cuối ngày lên, bỏ việc đang chạy và việc ngắn (≤ 30 phút), dừng khi còn ≤ 8 giờ. */
export function suggestMove(tasks: DayTask[], now: number): DayTask[] {
  const { open, min } = loadOf(tasks, now);
  const movable = open.filter((t) => !isLive(t, now) && t.duration > 30).sort((a, b) => (b.start ?? 0) - (a.start ?? 0));
  const pick: DayTask[] = [];
  let left = min;
  for (const t of movable) {
    if (left <= LOAD_LIMIT) break;
    pick.push(t);
    left -= t.duration;
  }
  return pick;
}

/** Việc nổi trong khối chính khi không có trạng thái nào khác chiếm chỗ: đang diễn ra, rồi sắp tới, rồi việc chưa xong còn lại. */
export function currentOf(tasks: DayTask[], now: number): DayTask | null {
  const timed = tasks.filter((t) => t.start !== undefined).sort(byStart);
  return timed.find((t) => isLive(t, now)) ?? timed.find((t) => !t.done && (t.start as number) > now) ?? timed.find((t) => !t.done) ?? tasks.filter((t) => !t.done && t.start === undefined)[0] ?? null;
}

export function stateOf(input: TodayInput): TodayResult {
  const { now, pinnedId = null, session = null, firstRun = false, keepPlan = false, tomorrowCount = 0 } = input;
  const timed = input.tasks.filter((t) => t.start !== undefined).sort(byStart);
  const all = input.tasks;
  const open = timed.filter((t) => !t.done);
  const live = open.filter((t) => isLive(t, now));
  const late = open.filter((t) => isLate(t, now));
  const total = all.length;
  const doneCount = all.filter((t) => t.done).length;
  const load = loadOf(all, now);

  const pinned = pinnedId ? live.find((t) => t.id === pinnedId) ?? null : null;
  const base = currentOf(all, now);

  let key: TodayKey;
  let chosen: DayTask | null = null;
  if (session) {
    key = 'phien';
    chosen = taskOfFocus(all.filter((t) => !t.done), session, '') ?? null;
  } else if (firstRun && !total && !input.totalTasks) {
    key = 'lan-dau';
  } else if (!total && input.totalTasks === 1 && input.inboxTitle) {
    key = 'viec-dau';
  } else if (live.length > 1 && !pinned) {
    key = 'trung-gio';
  } else if (live.length) {
    key = 'dang-lam';
    chosen = pinned ?? live[0];
  } else if ((now >= DAY_END || (now >= KHEP_TU && !open.some((t) => (t.start as number) > now))) && (total || tomorrowCount)) {
    key = 'khuya';
  } else if (late.length) {
    key = 'tre';
    chosen = late[0];
  } else if (load.over && !keepPlan && !doneCount && open.length && open[0].start !== undefined && now < open[0].start) {
    key = 'qua-tai';
    chosen = base;
  } else if (!total) {
    key = 'trong';
  } else if (!all.some((t) => !t.done)) {
    key = 'xong';
  } else {
    key = 'sap-toi';
    chosen = base;
  }

  // ô "Tiếp theo": việc chưa xong kế sau việc chính (ưu tiên việc sắp tới, rồi bất kỳ việc chưa xong nào khác)
  const others = open.filter((t) => t !== chosen);
  const next = key === 'tre' ? open.find((t) => (t.start as number) > now) ?? null : others.find((t) => (t.start as number) > now) ?? others[0] ?? null;

  const nudge = load.over && !['qua-tai', 'khuya', 'lan-dau', 'viec-dau', 'phien'].includes(key);
  return { key, chosen, timed, open, live, late, doneCount, total, load, next, nudge };
}
