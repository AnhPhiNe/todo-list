import { laApp } from './laApp';
import type { Task } from '../store/types';

/** Số việc của hôm nay chưa xong (đã xếp lịch, chưa đánh dấu hoàn thành). Việc ở Hộp việc chưa có ngày nên không tính. */
export function countTodayOpen(tasks: readonly Task[], today: string): number {
  let n = 0;
  for (const t of tasks) if (t.date === today && t.status === 'scheduled') n++;
  return n;
}

type BadgeNav = Navigator & {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

const defaultNav = () => (typeof navigator === 'undefined' ? undefined : navigator);

export function appBadgeSupported(nav: Navigator | undefined = defaultNav()): boolean {
  if (laApp()) return false; // Android tự hiện chấm khi có thông báo, WebView không đặt số được
  const b = nav as BadgeNav | undefined;
  return !!b && typeof b.setAppBadge === 'function' && typeof b.clearAppBadge === 'function';
}

/** Đặt số trên biểu tượng app (0 thì xóa). Không hỗ trợ hoặc lỗi thì lặng lẽ bỏ qua. */
export async function applyAppBadge(count: number, nav: Navigator | undefined = defaultNav()): Promise<void> {
  const b = nav as BadgeNav | undefined;
  if (!b || !appBadgeSupported(nav)) return;
  try {
    if (count > 0) await b.setAppBadge!(count);
    else await b.clearAppBadge!();
  } catch {
    /* một số trình duyệt từ chối khi chưa cài app: bỏ qua */
  }
}
