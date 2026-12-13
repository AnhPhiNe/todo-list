import { extendRepeatingTasks } from '../store/repeat';
import type { AppData, Task } from '../store/types';
import type { IsoDate } from './time';

/** Quy tắc chung cho mọi màn: việc đang diễn ra khi bắt đầu ≤ hiện tại < kết thúc. Đúng phút kết thúc là đã qua giờ. */
export function isLiveAt(start: number, duration: number, nowMin: number): boolean {
  return start <= nowMin && nowMin < start + duration;
}

/** Việc có giờ đã qua phút kết thúc (tính cả đúng phút kết thúc). */
export function isPastAt(start: number, duration: number, nowMin: number): boolean {
  return start + duration <= nowMin;
}

export interface NextUp {
  task: Task;
  /** việc đang diễn ra (đã tới giờ bắt đầu, chưa hết giờ) */
  live: boolean;
}

/**
 * Việc có giờ gần nhất trong hôm nay chưa xong: việc đang diễn ra trước, rồi việc sắp tới. Tính cả buổi lặp.
 * Dùng cho thẻ "Tiếp theo" ở thanh bên: một chạm để bắt đầu tập trung cho đúng việc đó.
 */
export function nextUp(data: AppData, today: IsoDate, nowMin: number): NextUp | null {
  const { tasks } = extendRepeatingTasks(data, today, today);
  let best: Task | null = null;
  for (const t of tasks) {
    if (t.status !== 'scheduled' || t.date !== today || t.start === undefined) continue;
    if (t.start + t.duration <= nowMin) continue;
    if (!best || t.start < (best.start ?? 0)) best = t;
  }
  return best ? { task: best, live: (best.start ?? 0) <= nowMin } : null;
}
