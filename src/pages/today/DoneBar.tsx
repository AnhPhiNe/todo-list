import { useEffect } from 'react';
import { Icon } from '../../components/Icon';

export const BAR_MS = 6000;

/** Thanh một dòng "Xong · tên việc   Hoàn tác": tự tắt sau 6 giây (thay thông báo nổi cho thao tác Xong và thêm gợi ý). */
export function DoneBar({ lead, name, barKey, onUndo, onClose }: { lead: string; name: string; barKey: number; onUndo: () => void; onClose: () => void }) {
  useEffect(() => {
    const id = setTimeout(onClose, BAR_MS);
    return () => clearTimeout(id);
  }, [barKey, onClose]);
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
