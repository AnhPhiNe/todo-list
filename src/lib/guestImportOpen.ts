import { useSyncExternalStore } from 'react';

/**
 * Hộp "Nhập dữ liệu có sẵn trên máy?" có đang mở không. Mỗi lúc chỉ một lời nhắc: dải Bắt đầu ở Hôm nay ẩn đi khi hộp mở
 * và hiện lại khi hộp đóng (mockup bat-dau.js ?nhap=1). Chỉ là cờ trong phiên, không lưu.
 */
let open = false;
const listeners = new Set<() => void>();

export function setGuestImportOpen(v: boolean): void {
  if (open === v) return;
  open = v;
  listeners.forEach((l) => l());
}

export const useGuestImportOpen = (): boolean =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => open,
    () => false,
  );
