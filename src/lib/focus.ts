import type { FocusSession, Task } from '../store/types';
import { addDays, type IsoDate } from './time';

/** Hạn mức cho số người dùng nhập (phút). */
export const WORK_MIN = 1;
export const WORK_MAX = 240;
export const BREAK_MIN = 0;
export const BREAK_MAX = 60;
/** Tổng thời lượng tối đa của một giai đoạn, kể cả khi bấm "+5 phút" hoặc đếm dư flow (giây). */
export const RUN_MAX_SEC = 300 * 60;
export const EXTRA_MIN = 5;
/** Thời gian chờ trước khi tự động chuyển sang giờ nghỉ (giây). */
export const GRACE_SEC = 10;
/** Chu kỳ phát âm báo rất nhẹ khi đang đếm dư thời gian flow (giây). */
export const FLOW_PING_SEC = 15 * 60;

export const PRESETS = [
  /** "Chỉ 10 phút thôi" (Tập trung v3): ngại bắt đầu thì thử 10 phút, hết giờ hỏi làm tiếp hay nghỉ */
  { work: 10, brk: 5 },
  { work: 25, brk: 5 },
  { work: 50, brk: 10 },
  { work: 90, brk: 15 },
] as const;

/** Phiên thử 10 phút: hết giờ không tự nghỉ mà hỏi người dùng. */
export const isTryRun = (r: { phase: string; work: number; total: number }) => r.phase === 'work' && r.work === 10 && Math.round(r.total / 60) === 10;

export const isPreset = (work: number, brk: number) => PRESETS.some((p) => p.work === work && p.brk === brk);

/** Số phút gõ vào ô: chỉ nhận số nguyên trong khoảng cho phép, giá trị vô lý trả về null. */
export function parseMinutes(text: string, min: number, max: number): number | null {
  const s = text.trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

/** Gợi ý số phút nghỉ theo thời lượng làm. */
export function suggestBreak(work: number): number {
  if (work >= 80) return 15;
  if (work >= 45) return 10;
  return 5;
}

/** Một giai đoạn đang chạy (làm hoặc nghỉ). Lưu được vào localStorage. */
export interface FocusRun {
  phase: 'work' | 'break';
  /** mốc kết thúc dự kiến, mili giây (với overtime, là mốc 0:00 trước khi cộng dư) */
  end: number;
  /** tổng thời lượng dự kiến của giai đoạn, giây */
  total: number;
  /** số giây còn lại khi đang tạm dừng ở chế độ đếm ngược; không có nghĩa là đang chạy */
  left?: number;
  title: string;
  /** việc trong app mà phiên này gắn vào; tên chỉ để hiển thị vì hai việc có thể trùng tên */
  taskId?: string;
  labelId: string;
  /** cài đặt của phiên: số phút làm và số phút nghỉ, dùng cho "Làm tiếp" và "Nghỉ" */
  work: number;
  brk: number;
  /** đã hết giờ, đang chờ người dùng chọn làm tiếp hay nghỉ */
  ended?: boolean;
  /** mốc kết thúc 10s chờ tự chuyển sang nghỉ sau khi hết giờ làm */
  graceEnd?: number;
  /** đang ở chế độ đếm dư thời gian khi đang flow */
  overtime?: boolean;
  /** số giây đã làm dư khi tạm dừng ở chế độ đếm dư */
  overSec?: number;
  /** số lần báo nhẹ mỗi 15p flow dư giờ đã phát (tránh lặp chuông) */
  flowPing?: number;
}

export function startRun(o: { phase: 'work' | 'break'; minutes: number; title: string; taskId?: string; labelId: string; work: number; brk: number }, now: number): FocusRun {
  const run: FocusRun = { phase: o.phase, end: now + o.minutes * 60000, total: o.minutes * 60, title: o.title, labelId: o.labelId, work: o.work, brk: o.brk };
  if (o.taskId) run.taskId = o.taskId;
  return run;
}

export const isInGrace = (r: FocusRun): boolean => r.phase === 'work' && !r.ended && !r.overtime && r.graceEnd !== undefined;

export const isGraceOver = (r: FocusRun, now: number): boolean => isInGrace(r) && now >= (r.graceEnd as number);

export const isOvertime = (r: FocusRun): boolean => r.phase === 'work' && !r.ended && r.overtime === true;

export const isPaused = (r: FocusRun): boolean => (r.overtime ? r.overSec !== undefined : r.left !== undefined);

/** Thời điểm chạm trần RUN_MAX_SEC khi đang đếm dư thời gian. */
export const flowCapAt = (r: FocusRun): number => r.end + Math.max(0, RUN_MAX_SEC - r.total) * 1000;

export const isFlowCapped = (r: FocusRun, now: number): boolean => isOvertime(r) && r.overSec === undefined && now >= flowCapAt(r);

/** Số giây còn lại trong giai đoạn đếm ngược chờ tự động nghỉ. */
export function graceSeconds(r: FocusRun, now: number): number {
  if (!isInGrace(r)) return 0;
  return Math.max(0, Math.ceil(((r.graceEnd as number) - now) / 1000));
}

/** Số giây đã làm dư trong chế độ flow (giới hạn trong trần RUN_MAX_SEC). */
export function overtimeSeconds(r: FocusRun, now: number): number {
  if (!isOvertime(r)) return 0;
  const maxOver = Math.max(0, RUN_MAX_SEC - r.total);
  if (r.overSec !== undefined) return Math.min(maxOver, Math.max(0, r.overSec));
  return Math.min(maxOver, Math.max(0, Math.floor((now - r.end) / 1000)));
}

/** Số giây còn lại, tính từ mốc kết thúc nên đúng cả khi tab nằm nền hoặc máy chậm. */
export function leftSeconds(r: FocusRun, now: number): number {
  if (r.ended || r.overtime || r.graceEnd !== undefined) return 0;
  if (r.left !== undefined) return r.left;
  return Math.max(0, Math.ceil((r.end - now) / 1000));
}

/** Đã hết giờ đếm ngược nhưng chưa được xử lý (chưa vào 10s chờ, chưa flow dư, chưa kết thúc). */
export function isOver(r: FocusRun, now: number): boolean {
  return !r.ended && !r.overtime && r.graceEnd === undefined && r.left === undefined && now >= r.end;
}

export function pauseRun(r: FocusRun, now: number): FocusRun {
  if (r.ended || isPaused(r) || isInGrace(r)) return r;
  if (isOvertime(r)) return { ...r, overSec: overtimeSeconds(r, now) };
  return { ...r, left: leftSeconds(r, now) };
}

export function resumeRun(r: FocusRun, now: number): FocusRun {
  if (isOvertime(r) && r.overSec !== undefined) {
    const { overSec, ...rest } = r;
    return { ...rest, end: now - overSec * 1000 };
  }
  if (r.left === undefined) return r;
  const { left, ...rest } = r;
  return { ...rest, end: now + left * 1000 };
}

export function canExtend(r: FocusRun, minutes = EXTRA_MIN): boolean {
  return !r.ended && !isInGrace(r) && !isOvertime(r) && r.total + minutes * 60 <= RUN_MAX_SEC;
}

/** Độ rộng một nấc trên thanh tiến độ (phút): phiên ngắn 5, phiên dài thưa hơn để không quá bảy, tám nấc. */
export const nacPhut = (totalSec: number): number => (totalSec <= 40 * 60 ? 5 : totalSec <= 80 * 60 ? 10 : totalSec <= 120 * 60 ? 15 : 30);

/** Các nấc của phiên: `dai` là số giây của nấc, `day` là phần đã qua (0 đến 1). */
export function nacPhien(totalSec: number, quaSec: number): { dai: number; day: number }[] {
  const b = nacPhut(totalSec) * 60;
  return Array.from({ length: Math.max(1, Math.ceil(totalSec / b)) }, (_, i) => {
    const dai = Math.min(b, totalSec - i * b);
    return { dai, day: Math.max(0, Math.min(1, (quaSec - i * b) / dai)) };
  });
}

/** Cộng thêm vài phút, giữ nguyên phần đã trôi. */
export function extendRun(r: FocusRun, minutes = EXTRA_MIN): FocusRun {
  if (!canExtend(r, minutes)) return r;
  const add = minutes * 60;
  return r.left !== undefined ? { ...r, total: r.total + add, left: r.left + add } : { ...r, total: r.total + add, end: r.end + add * 1000 };
}

/** Số phút đã làm được (làm tròn), tính cả phần làm dư khi đang flow. */
export function workedMinutes(r: FocusRun, now: number): number {
  if (isOvertime(r)) {
    const elapsed = r.total + overtimeSeconds(r, now);
    return Math.min(Math.round(RUN_MAX_SEC / 60), Math.max(0, Math.round(elapsed / 60)));
  }
  const elapsed = r.total - leftSeconds(r, now);
  return Math.max(0, Math.round(elapsed / 60));
}

/** 0 đến 1: phần thời gian còn lại của vòng (hoặc 1 khi đang flow đầy vòng). */
export function fractionLeft(r: FocusRun | null, now: number): number {
  if (!r) return 1;
  if (isOvertime(r)) return 1;
  if (isInGrace(r)) return Math.min(1, Math.max(0, graceSeconds(r, now) / GRACE_SEC));
  if (r.total <= 0) return 0;
  return Math.min(1, Math.max(0, leftSeconds(r, now) / r.total));
}

/** 1500 -> "25:00" */
export function fmtTimer(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

/** Tiêu đề tab trình duyệt ứng với trạng thái phiên hiện tại (trả về null khi rảnh hoặc đã xong). */
export function tabTitleForRun(r: FocusRun | null, now: number): string | null {
  if (!r || r.ended) return null;
  if (isInGrace(r)) return `Nghỉ ${r.brk}p sau ${graceSeconds(r, now)}s · Nhịp`;
  if (isOvertime(r)) {
    const over = overtimeSeconds(r, now);
    if (isPaused(r)) return `+${fmtTimer(over)} · Tạm dừng flow`;
    return over >= FLOW_PING_SEC ? `+${fmtTimer(over)} · Nghỉ chút nhé?` : `+${fmtTimer(over)} · Đang flow`;
  }
  return `${fmtTimer(leftSeconds(r, now))} · ${r.phase === 'break' ? 'Giờ nghỉ' : 'Tập trung'}`;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Đọc phiên đã lưu; dữ liệu hỏng hoặc vô lý thì bỏ (trả về null) thay vì làm trang lỗi. */
export function parseStoredRun(raw: unknown): FocusRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.phase !== 'work' && o.phase !== 'break') return null;
  if (!isNum(o.end) || !isNum(o.total) || o.total <= 0 || o.total > RUN_MAX_SEC) return null;
  if (typeof o.title !== 'string' || typeof o.labelId !== 'string') return null;
  if (!isNum(o.work) || o.work < WORK_MIN || o.work > WORK_MAX) return null;
  if (!isNum(o.brk) || o.brk < BREAK_MIN || o.brk > BREAK_MAX) return null;
  if (o.left !== undefined && (!isNum(o.left) || o.left < 0 || o.left > o.total)) return null;
  if (o.graceEnd !== undefined && (o.phase !== 'work' || !isNum(o.graceEnd) || o.graceEnd < o.end)) return null;
  if (o.overSec !== undefined && (o.phase !== 'work' || !isNum(o.overSec) || o.overSec < 0 || o.overSec > RUN_MAX_SEC)) return null;
  if (o.flowPing !== undefined && (!isNum(o.flowPing) || o.flowPing < 0)) return null;
  const run: FocusRun = { phase: o.phase, end: o.end, total: o.total, title: o.title.slice(0, 200), labelId: o.labelId, work: o.work, brk: o.brk };
  if (typeof o.taskId === 'string' && o.taskId) run.taskId = o.taskId;
  if (o.left !== undefined) run.left = o.left as number;
  if (o.ended === true) run.ended = true;
  if (o.phase === 'work' && o.overtime === true) {
    run.overtime = true;
    if (o.overSec !== undefined) run.overSec = o.overSec as number;
    if (o.flowPing !== undefined) run.flowPing = Math.floor(o.flowPing as number);
  } else if (o.phase === 'work' && o.graceEnd !== undefined) {
    run.graceEnd = o.graceEnd as number;
  }
  return run;
}

/**
 * Ngày và giờ bắt đầu của một phiên đã làm `minutes` phút và kết thúc lúc `endMinute` (phút từ 0h) của `date`.
 * Phiên vắt qua nửa đêm thì lùi về ngày trước.
 */
export function sessionStamp(date: IsoDate, endMinute: number, minutes: number): { date: IsoDate; start: number } {
  const total = endMinute - minutes;
  const shift = Math.floor(total / 1440);
  return { date: shift ? addDays(date, shift) : date, start: total - shift * 1440 };
}

/** Các phiên của một ngày (mới nhất trước) và tổng số phút. */
export function dayStats(sessions: FocusSession[], date: IsoDate): { list: FocusSession[]; total: number } {
  const list = sessions.filter((s) => s.date === date).sort((a, b) => b.start - a.start);
  return { list, total: list.reduce((a, s) => a + s.minutes, 0) };
}

export const DOT_MINUTES = 25;
export const DOT_CAP = 12;

/** Các chấm "mỗi chấm một phiên 25 phút" so với mục tiêu ngày. */
export function goalDots(total: number, goal: number): { count: number; filled: number } {
  const count = Math.min(DOT_CAP, Math.max(1, Math.ceil(goal / DOT_MINUTES)));
  return { count, filled: Math.min(count, Math.floor(total / DOT_MINUTES)) };
}

/** Việc đã xếp lịch hôm nay có giờ, chưa xong, bắt đầu sau `now`: việc gần nhất. */
export function nextOnCalendar(tasks: Task[], date: IsoDate, now: number, skip?: FocusTarget): Task | null {
  const list = tasks
    .filter((t) => t.date === date && t.start !== undefined && t.status === 'scheduled' && t.start > now && !(skip?.taskId ? t.id === skip.taskId : skip?.title && t.title === skip.title))
    .sort((a, b) => (a.start as number) - (b.start as number));
  return list[0] ?? null;
}

/** Trong khoảng trống `gap` phút vừa được mấy phiên 25 phút (kèm 5 phút nghỉ). */
export function fitSessions(gap: number): number {
  return Math.max(0, Math.floor(gap / 30));
}

/** Việc có thể chọn để tập trung: việc hôm nay (có giờ trước) và vài việc trong Hộp việc. */
export function focusChoices(tasks: Task[], date: IsoDate, inboxLimit = 6): { today: Task[]; inbox: Task[] } {
  const today = tasks
    .filter((t) => t.status === 'scheduled' && t.date === date)
    .sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999));
  const inbox = tasks.filter((t) => t.status === 'inbox').slice(0, inboxLimit);
  return { today, inbox };
}

/** Nhãn của việc có tên khớp (không phân biệt hoa thường), dùng khi chỉ có tên việc trên đường dẫn. */
export function labelOfTitle(tasks: Task[], title: string): string | null {
  const k = title.trim().toLowerCase();
  const t = tasks.find((x) => x.title.trim().toLowerCase() === k && x.status !== 'done');
  return t ? t.labelId : null;
}

/** Việc gắn với một phiên: nhận theo mã, tên chỉ dùng khi không có mã (bước Mục tiêu, phiên lưu từ bản cũ). */
export interface FocusTarget {
  title: string;
  taskId?: string;
}

/**
 * Việc chưa xong ứng với `target`. Có mã thì chỉ theo mã, việc đã xóa hay đã xong thì không có.
 * Chỉ có tên thì tìm trong việc của `date` và việc chưa có ngày, và phải khớp đúng một việc: trùng tên thì thà không chọn còn hơn gạch nhầm.
 */
export function taskOfFocus<T extends { id: string; title: string; status?: Task['status']; date?: IsoDate }>(tasks: readonly T[], target: FocusTarget, date: IsoDate): T | undefined {
  if (target.taskId) return tasks.find((t) => t.id === target.taskId && t.status !== 'done');
  const k = target.title.trim().toLowerCase();
  if (!k) return undefined;
  const same = tasks.filter((t) => t.status !== 'done' && (!t.date || t.date === date) && t.title.trim().toLowerCase() === k);
  return same.length === 1 ? same[0] : undefined;
}

/** Đường dẫn mở Tập trung cho một việc. Mọi nơi dùng chung hàm này để luôn gửi kèm mã việc. */
export function focusUrl(o: FocusTarget & { minutes?: number; labelId?: string }): string {
  const sp = new URLSearchParams({ task: o.title });
  if (o.taskId) sp.set('id', o.taskId);
  if (o.minutes && o.minutes >= WORK_MIN) sp.set('min', String(Math.round(o.minutes)));
  if (o.labelId) sp.set('p', o.labelId);
  return `/tap-trung?${sp.toString()}`;
}

export interface UrlParams {
  title: string;
  taskId: string | null;
  labelId: string | null;
  work: number | null;
}

/** Đọc `?task=<tên>&id=<mã việc>&min=<phút>&p=<id nhãn>`; giá trị vô lý bị bỏ qua. */
export function parseFocusParams(sp: URLSearchParams): UrlParams {
  const title = (sp.get('task') ?? '').trim().slice(0, 200);
  const p = (sp.get('p') ?? '').trim();
  const work = sp.has('min') ? parseMinutes(sp.get('min') ?? '', WORK_MIN, WORK_MAX) : null;
  return { title, taskId: (sp.get('id') ?? '').trim() || null, labelId: p || null, work };
}
