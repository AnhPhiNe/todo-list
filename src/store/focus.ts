import { isOver, parseMinutes, parseStoredRun, sessionStamp, workedMinutes, BREAK_MAX, BREAK_MIN, WORK_MAX, WORK_MIN, type FocusRun } from '../lib/focus';
import { fmtDuration, nowMinutes, today } from '../lib/time';
import { makeId } from './seed';
import { useStore } from './store';
import type { FocusSession, Task } from './types';
import { workspaceKey } from './workspace';

/** Phiên đang chạy nằm riêng khỏi kho chính: nó là trạng thái tạm, không có Hoàn tác. */
export const RUN_KEY = 'nhip-focus-run';
/** Phát trong cùng tab mỗi khi phiên đang chạy đổi, để bộ theo dõi và trang Tập trung đồng bộ nhau. */
export const RUN_EVENT = 'nhip:focus-run';
const PREFS_KEY = 'nhip-focus-prefs';

export function loadRun(): FocusRun | null {
  try {
    const raw = localStorage.getItem(workspaceKey(RUN_KEY));
    return raw ? parseStoredRun(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveRun(run: FocusRun | null): void {
  try {
    if (run) localStorage.setItem(workspaceKey(RUN_KEY), JSON.stringify(run));
    else localStorage.removeItem(workspaceKey(RUN_KEY));
  } catch {
    /* hết chỗ lưu hoặc bị chặn thì vẫn chạy, chỉ không nhớ được khi tải lại */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(RUN_EVENT));
}

export interface FocusPrefs {
  work: number;
  brk: number;
}

export function loadPrefs(): FocusPrefs {
  try {
    const o = JSON.parse(localStorage.getItem(workspaceKey(PREFS_KEY)) ?? 'null') as Partial<Record<keyof FocusPrefs, unknown>> | null;
    const work = parseMinutes(String(o?.work), WORK_MIN, WORK_MAX);
    const brk = parseMinutes(String(o?.brk), BREAK_MIN, BREAK_MAX);
    if (work !== null && brk !== null) return { work, brk };
  } catch {
    /* dùng mặc định */
  }
  return { work: 25, brk: 5 };
}

export function savePrefs(p: FocusPrefs): void {
  try {
    localStorage.setItem(workspaceKey(PREFS_KEY), JSON.stringify(p));
  } catch {
    /* bỏ qua */
  }
}

/** Ghi một phiên đã làm vào lịch sử, có thông báo và Hoàn tác. `endedAt` là mốc kết thúc thật (mili giây). */
function recordSession(run: FocusRun, minutes: number, endedAt: number, message: (title: string) => string): void {
  const lag = Math.max(0, Math.round((Date.now() - endedAt) / 60000));
  const stamp = sessionStamp(today(), nowMinutes() - lag, minutes);
  const title = run.title || 'Tập trung tự do';
  useStore.getState().change(message(title), (d) => {
    const session: FocusSession = {
      id: makeId('f'),
      date: stamp.date,
      start: stamp.start,
      minutes,
      title,
      // nhãn đã bị xóa giữa chừng thì về Cá nhân
      labelId: d.labels.some((l) => l.id === run.labelId) ? run.labelId : 'canhan',
    };
    return { ...d, focus: [...d.focus, session] };
  });
}

/**
 * Hết giờ một giai đoạn. Phiên làm được ghi vào lịch sử, rồi phiên chuyển sang trạng thái "đã xong, chờ chọn".
 * Gọi lại nhiều lần (hai tab, React chạy hiệu ứng hai lần) không ghi trùng vì đọc lại trạng thái đã lưu.
 */
export function finishRun(run: FocusRun, now: number = Date.now()): FocusRun {
  const stored = loadRun();
  if (stored?.ended || run.ended || !isOver(run, now)) return stored?.ended ? stored : run;
  const ended: FocusRun = { ...run, ended: true };
  saveRun(ended);
  if (run.phase === 'work') {
    const minutes = Math.max(1, workedMinutes(run, run.end));
    recordSession(run, minutes, run.end, (t) => `Xong ${fmtDuration(minutes)} cho “${t}”. Đã ghi vào hôm nay.`);
  }
  return ended;
}

/**
 * Dừng hẳn. Đang làm dở thì phần đã làm (từ 1 phút) vẫn được ghi lại.
 * Trả về số phút đã ghi (0 nếu không ghi).
 */
export function stopRun(run: FocusRun, now: number = Date.now()): number {
  saveRun(null);
  if (run.ended || run.phase !== 'work') return 0;
  const minutes = workedMinutes(run, now);
  if (minutes >= 1) {
    recordSession(run, minutes, now, () => `Đã dừng sớm sau ${fmtDuration(minutes)} và lưu vào hôm nay.`);
    return minutes;
  }
  useStore.getState().say('Đã dừng phiên (chưa đủ 1 phút nên chưa ghi lại).');
  return 0;
}

/** Ghi nhanh một ý nghĩ thoáng qua vào Hộp việc để quay lại tập trung. */
export function captureTask(text: string): boolean {
  const v = text.trim().slice(0, 200);
  if (!v) return false;
  const title = v.charAt(0).toUpperCase() + v.slice(1);
  const task: Task = { id: makeId('t'), title, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: today() };
  useStore.getState().change(`Đã gửi “${title}” vào Hộp việc. Quay lại tập trung nhé.`, (d) => ({ ...d, tasks: [task, ...d.tasks] }));
  return true;
}
