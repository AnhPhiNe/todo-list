import { create } from 'zustand';

/** Đăng ký Service Worker và báo khi có bản mới đang chờ kích hoạt. */

export const usePwa = create<{ waiting: ServiceWorker | null; setWaiting: (w: ServiceWorker | null) => void }>()((set) => ({
  waiting: null,
  setWaiting: (waiting) => set({ waiting }),
}));

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Chỉ chạy ở bản build production hoặc ngoài localhost, để dev không bị cache che mất thay đổi. */
export function shouldRegisterSw(): boolean {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  return import.meta.env.PROD || !LOCAL_HOSTS.has(location.hostname);
}

export function registerServiceWorker(): void {
  if (!shouldRegisterSw()) return;
  const watch = (reg: ServiceWorkerRegistration) => {
    // có bản chờ sẵn từ lần trước thì báo ngay
    if (reg.waiting && navigator.serviceWorker.controller) usePwa.getState().setWaiting(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      if (!next) return;
      next.addEventListener('statechange', () => {
        if (next.state === 'installed' && navigator.serviceWorker.controller) usePwa.getState().setWaiting(next);
      });
    });
  };
  const start = () => {
    navigator.serviceWorker.register('/sw.js').then(watch).catch(() => undefined);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // chỉ tải lại khi người dùng đã bấm "Tải lại", không tự đổi trang giữa chừng
    if (applying) reloadOnce();
  });
}

let applying = false;
let reloaded = false;
function reloadOnce(): void {
  if (reloaded) return;
  reloaded = true;
  location.reload();
}

/**
 * Cho bản chờ chạy rồi tải lại trang khi nó nhận quyền điều khiển.
 * Lấy bản chờ mới nhất từ registration lúc bấm: bản lưu trong store có thể đã bị một bản mới hơn thay
 * (trạng thái redundant), gửi SKIP_WAITING cho nó thì không có gì xảy ra.
 */
export async function applyPwaUpdate(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  const waiting = reg?.waiting ?? usePwa.getState().waiting;
  if (!waiting || waiting.state === 'redundant') {
    // không còn bản chờ (đã kích hoạt ở tab khác): tải lại là có bản mới
    reloadOnce();
    return;
  }
  applying = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
  // phòng khi không nhận được controllerchange (vd. trình duyệt chặn), vẫn tải lại sau ít giây
  window.setTimeout(reloadOnce, 3000);
}
