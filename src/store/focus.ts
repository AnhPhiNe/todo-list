import {
  FLOW_PING_SEC,
  GRACE_SEC,
  flowCapAt,
  isFlowCapped,
  isInGrace,
  isOver,
  isOvertime,
  overtimeSeconds,
  parseMinutes,
  parseStoredRun,
  sessionStamp,
  startRun,
  suggestBreak,
  workedMinutes,
  BREAK_MAX,
  BREAK_MIN,
  WORK_MAX,
  WORK_MIN,
  type FocusRun,
} from '../lib/focus';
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
  /** Tự động đếm 10s rồi chuyển sang giờ nghỉ sau khi hết giờ làm (mặc định true). */
  autoBreak: boolean;
  /** Phát chuông khi xong phiên làm và phiên nghỉ (mặc định true). */
  chime: boolean;
}

export function loadPrefs(): FocusPrefs {
  try {
    const o = JSON.parse(localStorage.getItem(workspaceKey(PREFS_KEY)) ?? 'null') as Partial<Record<keyof FocusPrefs, unknown>> | null;
    const work = parseMinutes(String(o?.work), WORK_MIN, WORK_MAX);
    const brk = parseMinutes(String(o?.brk), BREAK_MIN, BREAK_MAX);
    const autoBreak = typeof o?.autoBreak === 'boolean' ? o.autoBreak : true;
    const chime = typeof o?.chime === 'boolean' ? o.chime : true;
    if (work !== null && brk !== null) return { work, brk, autoBreak, chime };
  } catch {
    /* dùng mặc định */
  }
  return { work: 25, brk: 5, autoBreak: true, chime: true };
}

export function savePrefs(p: { work: number; brk: number; autoBreak?: boolean; chime?: boolean }): void {
  try {
    const cur = loadPrefs();
    const next: FocusPrefs = { work: p.work, brk: p.brk, autoBreak: p.autoBreak ?? cur.autoBreak, chime: p.chime ?? cur.chime };
    localStorage.setItem(workspaceKey(PREFS_KEY), JSON.stringify(next));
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
 * Hết giờ một giai đoạn (hoặc chạm trần 5g đếm dư flow).
 * Phiên làm được ghi vào lịch sử, rồi phiên chuyển sang trạng thái "đã xong, chờ chọn".
 * Gọi lại nhiều lần (hai tab, React chạy hiệu ứng hai lần) không ghi trùng vì đọc lại trạng thái đã lưu.
 */
export function finishRun(run: FocusRun, now: number = Date.now()): FocusRun {
  const stored = loadRun();
  if (stored?.ended || run.ended) return stored?.ended ? stored : run;
  const capped = isFlowCapped(run, now);
  if (!isOver(run, now) && !capped) return run;
  const { graceEnd: _g, overSec: _os, ...base } = run;
  const ended: FocusRun = { ...base, ended: true };
  if (run.overtime) ended.overSec = overtimeSeconds(run, now);
  saveRun(ended);
  if (run.phase === 'work') {
    const endAt = capped ? flowCapAt(run) : run.end;
    const minutes = Math.max(1, workedMinutes(run, endAt));
    recordSession(run, minutes, endAt, (t) => `Xong ${fmtDuration(minutes)} cho “${t}”. Đã ghi vào hôm nay.`);
  }
  return ended;
}

/** Bắt đầu 10s chờ trước khi tự động chuyển sang giờ nghỉ. Trả về null nếu tab khác đã chuyển. */
export function enterGrace(run: FocusRun, now: number = Date.now()): FocusRun | null {
  const stored = loadRun();
  if (stored && (stored.ended || stored.overtime || stored.graceEnd !== undefined || stored.phase !== 'work')) return null;
  if (run.phase !== 'work' || !isOver(run, now)) return null;
  const next: FocusRun = { ...(stored ?? run), graceEnd: now + GRACE_SEC * 1000 };
  saveRun(next);
  return next;
}

/** Kết thúc giai đoạn chờ 10s khi máy vừa thức dậy muộn (chỉ ghi phiên làm, không tự bật giờ nghỉ). */
export function finishGrace(run: FocusRun): FocusRun {
  const stored = loadRun();
  const cur = stored ?? run;
  if (cur.ended || !isInGrace(cur)) return cur;
  const { graceEnd: _g, ...rest } = cur;
  const ended: FocusRun = { ...rest, ended: true };
  saveRun(ended);
  const minutes = Math.max(1, workedMinutes(cur, cur.end));
  recordSession(cur, minutes, cur.end, (t) => `Xong ${fmtDuration(minutes)} cho “${t}”. Đã ghi vào hôm nay.`);
  return ended;
}

/** Chuyển sang chế độ đếm dư thời gian khi đang flow (từ 0:00 hoặc từ 10s chờ). */
export function enterOvertime(run: FocusRun, now: number = Date.now()): FocusRun | null {
  const stored = loadRun();
  const cur = stored ?? run;
  if (cur.ended || cur.overtime || cur.phase !== 'work') return null;
  if (!isOver(cur, now) && !isInGrace(cur)) return null;
  const { graceEnd: _g, left: _l, ...rest } = cur;
  const overNow = Math.max(0, Math.floor((now - rest.end) / 1000));
  const next: FocusRun = { ...rest, overtime: true, flowPing: Math.floor(overNow / FLOW_PING_SEC) };
  saveRun(next);
  return next;
}

/** Ghi lại cột mốc 15p đếm dư vừa phát chuông nhẹ (chỉ một tab thực hiện thành công). */
export function markFlowPing(run: FocusRun, pingCount: number): boolean {
  const stored = loadRun();
  const cur = stored ?? run;
  if (!isOvertime(cur) || (cur.flowPing ?? 0) >= pingCount) return false;
  saveRun({ ...cur, flowPing: pingCount });
  return true;
}

/** Chuyển từ phiên làm (hoặc 10s chờ / đang flow) sang giờ nghỉ và ghi nhận tổng phút thực tế một lần. */
export function completeWorkToBreak(run: FocusRun, now: number = Date.now()): FocusRun | null {
  const stored = loadRun();
  const cur = stored ?? run;
  if (cur.phase !== 'work') return null;
  const brkMin = Math.max(1, cur.brk || suggestBreak(cur.work));
  const brkRun = startRun({ phase: 'break', minutes: brkMin, title: cur.title, taskId: cur.taskId, labelId: cur.labelId, work: cur.work, brk: cur.brk }, now);
  if (cur.ended) {
    saveRun(brkRun);
    return brkRun;
  }
  const capped = isOvertime(cur) && isFlowCapped(cur, now);
  const endAt = isOvertime(cur) ? (capped ? flowCapAt(cur) : now) : cur.end;
  const minutes = Math.max(1, workedMinutes(cur, endAt));
  saveRun(brkRun);
  recordSession(cur, minutes, endAt, (t) => `Xong ${fmtDuration(minutes)} cho “${t}”. Bắt đầu nghỉ ${brkMin} phút.`);
  return brkRun;
}

/**
 * Dừng hẳn. Đang làm dở thì phần đã làm (từ 1 phút) vẫn được ghi lại; nếu đã qua mốc dự kiến (đang chờ/flow) thì ghi đủ tổng phút.
 * Trả về số phút đã ghi (0 nếu không ghi).
 */
export function stopRun(run: FocusRun, now: number = Date.now()): number {
  const stored = loadRun();
  const cur = stored && stored.end === run.end ? stored : run;
  saveRun(null);
  if (cur.ended || cur.phase !== 'work') return 0;
  const done = isInGrace(cur) || isOvertime(cur);
  const capped = isOvertime(cur) && isFlowCapped(cur, now);
  const endAt = isInGrace(cur) ? cur.end : capped ? flowCapAt(cur) : now;
  const minutes = done ? Math.max(1, workedMinutes(cur, endAt)) : workedMinutes(cur, endAt);
  if (minutes >= 1) {
    recordSession(cur, minutes, endAt, (t) =>
      done ? `Xong ${fmtDuration(minutes)} cho “${t}”. Đã ghi vào hôm nay.` : `Đã dừng sớm sau ${fmtDuration(minutes)} và lưu vào hôm nay.`,
    );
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
