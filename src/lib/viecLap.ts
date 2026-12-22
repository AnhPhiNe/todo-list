import type { Task } from '../store/types';

/** Việc lặp còn chuỗi (không phải việc đơn đã tách khỏi chuỗi). */
export const isActiveRepeat = (t: Task | undefined, ids: ReadonlySet<string>) => Boolean(t && t.repeatSeriesId && ids.has(t.repeatSeriesId) && t.repeatOn);

/** Lý do một khối không đưa ra ngoài lưới được, hoặc null nếu đưa được. */
export const noOutReason = (t: Task | undefined, ids: ReadonlySet<string>): string | null => {
  if (!t) return null;
  if (isActiveRepeat(t, ids)) return 'Việc lặp luôn có giờ, kéo vào lưới để dời';
  if (t.habitId) return 'Thói quen luôn có giờ, kéo vào lưới để dời';
  return null;
};
