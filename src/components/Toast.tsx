import { useEffect, useRef } from 'react';
import { useStore } from '../store/store';
import { useAnyDialogOpen } from './useDialogFocus';
import { useGiuLai } from '../ui/truot';
import { NutTat, useVuotTat } from '../ui/tatNhanh';
import { Duck } from './duck/Duck';

/** Lời nhắn báo làm xong việc gì đó: kèm vịt con ở trạng thái Xong. Lời báo lỗi, xóa hay hoàn tác thì không. */
export function isWinToast(message: string | undefined) {
  return Boolean(message && /^Đã (thêm|tạo|xếp|lưu|gắn|xong|hoàn thành|đặt|chuyển|ghi)/.test(message));
}

/** Thông báo ngắn ở đáy màn hình, có nút Hoàn tác khi thao tác đảo ngược được. */
/** `quiet`: trang có thanh Hoàn tác riêng (Lịch) thì ẩn các thông báo hoàn tác được, vẫn hiện lời nhắn thường. */
export function isBarToast(t: { message: string; undoable?: boolean } | null | undefined) {
  return Boolean(t && (t.undoable || t.message === 'Đã hoàn tác'));
}

/** Vạch đếm giờ dưới thông báo hoàn tác được; mỗi thông báo mới chạy lại từ đầu. */
export function ToastDem({ toast }: { toast: object }) {
  const cu = useRef(toast);
  const so = useRef(0);
  if (cu.current !== toast) {
    cu.current = toast;
    so.current += 1;
  }
  return <i key={so.current} className="toast-dem" aria-hidden="true" />;
}

export function Toast({ hidden = false, quiet = false }: { hidden?: boolean; quiet?: boolean }) {
  const { v: toast, ra } = useGiuLai(useStore((s) => s.toast), 260);
  const dismiss = useStore((s) => s.dismissToast);
  const undo = useStore((s) => s.undo);
  const over = useAnyDialogOpen();
  const vuot = useVuotTat(dismiss);

  useEffect(() => {
    if (!toast || ra) return;
    const id = setTimeout(dismiss, 5000);
    return () => clearTimeout(id);
  }, [toast, ra, dismiss]);

  if (hidden || (quiet && isBarToast(toast))) return null;
  return (
    <div className={'toast' + (toast && !ra ? ' show' : '') + (over && toast && !ra ? ' toast--over' : '')} role="status" aria-live="polite" {...vuot}>
      {isWinToast(toast?.message) && <Duck key={toast?.message} state="done" size={40} className="toast-duck" />}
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
      {toast && <NutTat tat={dismiss} />}
      {toast?.undoable && <ToastDem toast={toast} />}
    </div>
  );
}
