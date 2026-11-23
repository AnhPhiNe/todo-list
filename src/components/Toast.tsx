import { useEffect } from 'react';
import { useStore } from '../store/store';

/** Thông báo ngắn ở đáy màn hình, có nút Hoàn tác khi thao tác đảo ngược được. */
export function Toast() {
  const toast = useStore((s) => s.toast);
  const dismiss = useStore((s) => s.dismissToast);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismiss, 5000);
    return () => clearTimeout(id);
  }, [toast, dismiss]);

  return (
    <div className={'toast' + (toast ? ' show' : '')} role="status" aria-live="polite">
      <span>{toast?.message}</span>
      {toast?.undo && (
        <button
          type="button"
          onClick={() => {
            toast.undo?.();
          }}
        >
          Hoàn tác
        </button>
      )}
    </div>
  );
}
