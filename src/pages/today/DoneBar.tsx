import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ToastDem } from '../../components/Toast';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { Icon } from '../../components/Icon';
import { useStore } from '../../store/store';

export const BAR_MS = 6000;

export type LoaiBar = 'them' | 'xong';

/** Thẻ nhỏ sau khi bấm Xong hoặc thêm gợi ý: tên việc, việc gì vừa xảy ra, nút Hoàn tác. Tự tắt sau 6 giây (vạch dưới đáy đếm lùi). */
export function DoneBar({ loai, name, sub, barKey, onUndo, onClose }: { loai: LoaiBar; name: string; sub: string; barKey: number; onUndo: () => void; onClose: () => void }) {
  useEffect(() => {
    const id = setTimeout(onClose, BAR_MS);
    return () => clearTimeout(id);
  }, [barKey, onClose]);
  const mobile = useMedia(MOBILE_Q);
  // cùng một chỗ trên màn hình: có thông báo mới thì thanh này nhường
  useEffect(() => (mobile ? useStore.subscribe((s, cu) => s.toast && s.toast !== cu.toast && onClose()) : undefined), [mobile, onClose]);
  const the = (
    <div className={'hn-bar2' + (mobile ? ' hn-bar2--dt' : '')} data-loai={loai} role="status" aria-live="polite" key={barKey}>
      <i className="hinh" aria-hidden="true">
        {loai === 'xong' && <Icon name="check" />}
      </i>
      <span className="t">
        <b title={name}>{name}</b>
        <small>{sub}</small>
      </span>
      <button type="button" onClick={onUndo}>
        Hoàn tác
      </button>
      <ToastDem key={barKey} toast={{}} />
    </div>
  );
  // điện thoại: nằm trên đầu trang như mọi thông báo khác, không đè lên đàn thuyền
  return mobile ? createPortal(the, document.body) : the;
}
