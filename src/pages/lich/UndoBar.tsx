import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useStore } from '../../store/store';

interface Extra {
  warn: string;
  fixId: string;
}
let pending: Extra | null = null;
/** Đặt cảnh báo (vd trùng giờ) cho thay đổi sắp thực hiện; thanh Hoàn tác nhận nó ở thông báo kế tiếp. */
export const setBarExtra = (e: Extra | null) => {
  pending = e;
};

interface Last {
  id: number;
  msg: string;
  warn: string;
  fixId: string;
  canUndo: boolean;
}

/**
 * Thanh Hoàn tác bền của trang Lịch: giữ "✓ việc vừa làm · Hoàn tác · ✕" cho tới khi có thao tác khác, thay cho toast.
 * Đọc thay đổi từ kho (mọi đường đổi lịch đều qua `change`), nên cả phím Ctrl+Z và thao tác từ chi tiết đều hiện ở đây.
 */
export function UndoBar({ onPush }: { onPush: (id: string) => void }) {
  const toast = useStore((s) => s.toast);
  const undo = useStore((s) => s.undo);
  const [last, setLast] = useState<Last | null>(null);
  useEffect(() => {
    if (!toast) return;
    if (toast.undoable) {
      setLast({ id: toast.id, msg: toast.message, warn: pending?.warn ?? '', fixId: pending?.fixId ?? '', canUndo: true });
      pending = null;
    } else if (toast.message === 'Đã hoàn tác') setLast({ id: toast.id, msg: 'Đã hoàn tác', warn: '', fixId: '', canUndo: false });
  }, [toast]);
  useEffect(() => () => void (pending = null), []);
  if (!last) return <div className="calStatus" aria-live="polite" />;
  return (
    <div className="calStatus" aria-live="polite">
      <div className={'undoBar' + (last.warn ? ' warn' : '')} role="status">
        <span className="ub-t">
          <Icon name={last.warn ? 'flag' : 'check'} />
          <span className="um">
            {last.msg}
            {last.warn && (
              <>
                <br />
                <b>{last.warn}</b>
              </>
            )}
          </span>
        </span>
        {last.fixId && (
          <button type="button" className="ub-b" onClick={() => onPush(last.fixId)}>
            Đẩy việc sau
          </button>
        )}
        {last.canUndo && (
          <button type="button" className="ub-b" onClick={undo}>
            <Icon name="back" />
            Hoàn tác
          </button>
        )}
        <button type="button" className="ub-x" aria-label="Ẩn" onClick={() => setLast(null)}>
          <Icon name="x" />
        </button>
      </div>
    </div>
  );
}
