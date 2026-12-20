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
  const over = useAnyDialogOpen();

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismiss, 5000);
    return () => clearTimeout(id);
  }, [toast, dismiss]);

  if (hidden || (quiet && isBarToast(toast))) return null;
  return (
    <div className={'toast' + (toast ? ' show' : '') + (over ? ' toast--over' : '')} role="status" aria-live="polite">
      <span>{toast?.message}</span>
      {toast?.undoable && (
        <button type="button" onClick={undo}>
          Hoàn tác
        </button>
      )}
      {toast?.action && !toast.undoable && (
        <button
          type="button"
          onClick={() => {
            toast.action?.run();
            dismiss();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}
