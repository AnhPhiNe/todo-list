import { create } from 'zustand';
import { getRegistration } from './push';

/** Thông báo của trình duyệt cho Nhịp: xin quyền, hiện thông báo tại chỗ, nhận biết iPhone chưa cài lên Màn hình chính. */

export type NotifyPermission = NotificationPermission | 'unsupported';

export function notifyPermission(): NotifyPermission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export interface NoticeAction {
  action: string;
  title: string;
}

export interface LocalNotice {
  title: string;
  body: string;
  url?: string;
  /** cùng tag thì thay thông báo cũ, tránh báo đôi khi mở nhiều tab */
  tag?: string;
  icon?: string;
  image?: string;
  actions?: NoticeAction[];
  actionUrls?: Record<string, string>;
  silent?: boolean;
}

/** Hiện thông báo ngay trên máy: qua Service Worker nếu có (chạy được cả khi tab nền), không thì Notification thường. */
export async function showLocalNotification(n: LocalNotice): Promise<boolean> {
  if (notifyPermission() !== 'granted') return false;
  const tag = n.tag?.startsWith('digest:') ? 'nhip-today-digest' : n.tag;
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const icon = /Android/i.test(ua) ? '/notify/transparent.png' : mobile ? undefined : n.icon ?? '/icon-192.png';
  const baseOptions: NotificationOptions = {
    body: n.body,
    // Chrome Android tự tạo icon chữ cái khi thiếu icon lớn. Badge/PWA vẫn nhận diện Nhịp.
    ...(icon ? { icon } : {}),
    badge: '/badge-96.png',
    tag,
    silent: n.silent,
    data: { url: n.url ?? '/hom-nay', actionUrls: n.actionUrls },
  };
  try {
    const reg = await getRegistration();
    if (reg) {
      const richOptions: NotificationOptions & { image?: string; actions?: NoticeAction[] } = {
        ...baseOptions,
        ...(n.image ? { image: n.image } : {}),
        ...(n.actions?.length ? { actions: n.actions } : {}),
      };
      try {
        await reg.showNotification(n.title, richOptions);
      } catch {
        await reg.showNotification(n.title, baseOptions);
      }
      return true;
    }
  } catch {
    /* thử cách thường bên dưới */
  }
  try {
    new Notification(n.title, baseOptions);
    return true;
  } catch {
    return false;
  }
}

/** true khi thiết bị này đã nhận đẩy (mức B). Khi true thì nhắc trong app (mức A) im để không báo đôi. */
export const usePushState = create<{ active: boolean; set: (active: boolean) => void }>()((set) => ({
  active: false,
  set: (active) => set({ active }),
}));

export function isIos(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '', touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0): boolean {
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1);
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
}

/** iPhone/iPad mở bằng Safari thường: chỉ nhận thông báo sau khi thêm Nhịp vào Màn hình chính. */
export function needsHomeScreenInstall(): boolean {
  return isIos() && !isStandalone();
}
