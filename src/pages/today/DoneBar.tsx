import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ToastDem } from '../../components/Toast';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { Icon } from '../../components/Icon';
import { useStore } from '../../store/store';

export const BAR_MS = 6000;

/** Thanh một dòng "Xong · tên việc   Hoàn tác": tự tắt sau 6 giây (thay thông báo nổi cho thao tác Xong và thêm gợi ý). */
export function DoneBar({ lead, name, barKey, onUndo, onClose }: { lead: string; name: string; barKey: number; onUndo: () => void; onClose: () => void }) {
  useEffect(() => {
    const id = setTimeout(onClose, BAR_MS);
    return () => clearTimeout(id);
  }, [barKey, onClose]);
  const mobile = useMedia(MOBILE_Q);
  // cùng một chỗ trên màn hình: có thông báo mới thì thanh này nhường
  useEffect(() => (mobile ? useStore.subscribe((s, cu) => s.toast && s.toast !== cu.toast && onClose()) : undefined), [mobile, onClose]);
  // điện thoại: nằm trên đầu trang như mọi thông báo khác, không đè lên đàn thuyền
  if (mobile)
    return createPortal(
      <div className="m-toast m-toast--today m-toast--lau" role="status" aria-live="polite" key={barKey}>
        <span title={name}>
          {lead} <b>{name}</b>
        </span>
        <button type="button" onClick={onUndo}>
          Hoàn tác
        </button>
        <ToastDem key={barKey} toast={{}} />
      </div>,
      document.body,
    );
  return (
    <div className="hn-bar2" role="status" aria-live="polite" key={barKey}>
      <span className="t">
        {lead}
        <i>·</i>
        <b title={name}>{name}</b>
      </span>
      <button type="button" onClick={onUndo}>
        <Icon name="back" />
        Hoàn tác
      </button>
    </div>
  );
}
