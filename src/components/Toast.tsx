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

/** Lời báo việc chưa làm được: kèm dấu san hô, để không lẫn với lời báo xong. */
export function isLoiToast(message: string | undefined) {
  return Boolean(message && /^(Chưa (?!có gì)|Không (?!có )|Máy này chưa|Tệp này không|Hôm nay không còn|Một tuần tới không|\d+ ngày tới đã kín)|đã kín lịch, chưa|chưa ghi đè/.test(message));
}
export const DauLoi = () => (
  <svg className="toast-loi" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 7v6M12 16.6v.1" />
  </svg>
);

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
      {isLoiToast(toast?.message) && <DauLoi />}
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
