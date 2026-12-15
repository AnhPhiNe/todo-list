import { useEffect } from 'react';
import { useStore } from '../store/store';
import { useAnyDialogOpen } from './useDialogFocus';

/** Thông báo ngắn ở đáy màn hình, có nút Hoàn tác khi thao tác đảo ngược được. */
/** `quiet`: trang có thanh Hoàn tác riêng (Lịch) thì ẩn các thông báo hoàn tác được, vẫn hiện lời nhắn thường. */
export function isBarToast(t: { message: string; undoable?: boolean } | null | undefined) {
  return Boolean(t && (t.undoable || t.message === 'Đã hoàn tác'));
}

export function Toast({ hidden = false, quiet = false }: { hidden?: boolean; quiet?: boolean }) {
  const toast = useStore((s) => s.toast);
  const dismiss = useStore((s) => s.dismissToast);
  const undo = useStore((s) => s.undo);
  const dialogOpen = useAnyDialogOpen();

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismiss, 5000);
    return () => clearTimeout(id);
  }, [toast, dismiss]);

  // đang có bảng mở: ẩn thông báo để không che nội dung bảng (hiện lại khi bảng đóng nếu còn hạn)
  if (hidden || dialogOpen || (quiet && isBarToast(toast))) return null;
  return (
    <div className={'toast' + (toast ? ' show' : '')} role="status" aria-live="polite">
      <span>{toast?.message}</span>
      {toast?.undoable && (
        <button type="button" onClick={undo}>
          Hoàn tác
        </button>
      )}
    </div>
  );
}
