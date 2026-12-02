import { useEffect } from 'react';
import { useStore } from '../store/store';

/** Thông báo ngắn ở đáy màn hình, có nút Hoàn tác khi thao tác đảo ngược được. */
export function Toast({ hidden = false }: { hidden?: boolean }) {
  const toast = useStore((s) => s.toast);
  const dismiss = useStore((s) => s.dismissToast);
  const undo = useStore((s) => s.undo);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismiss, 5000);
    return () => clearTimeout(id);
  }, [toast, dismiss]);

  if (hidden) return null;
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
