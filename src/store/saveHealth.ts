import { create } from 'zustand';

/**
 * Theo dõi việc ghi dữ liệu chính xuống localStorage.
 * Khi trình duyệt từ chối ghi (hết dung lượng, chế độ riêng tư chặn lưu), dữ liệu vẫn còn trong bộ nhớ
 * nhưng sẽ mất khi tải lại trang, nên phải báo cho người dùng thay vì im lặng.
 */
interface SaveHealth {
  /** lần ghi gần nhất bị từ chối và chưa ghi lại được */
  failed: boolean;
  /** bản cần ghi lại khi người dùng bấm Thử lại */
  pending: { name: string; value: string } | null;
  markFailed: (name: string, value: string) => void;
  markSaved: () => void;
  /** Ghi lại bản đang chờ. Trả về true nếu ghi được. */
  retry: () => boolean;
}

export const useSaveHealth = create<SaveHealth>((set, get) => ({
  failed: false,
  pending: null,
  markFailed: (name, value) => set({ failed: true, pending: { name, value } }),
  markSaved: () => {
    if (get().failed) set({ failed: false, pending: null });
  },
  retry: () => {
    const pending = get().pending;
    if (!pending) {
      set({ failed: false });
      return true;
    }
    try {
      localStorage.setItem(pending.name, pending.value);
      set({ failed: false, pending: null });
      return true;
    } catch {
      return false;
    }
  },
}));
