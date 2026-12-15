import { useEffect, useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { doneTaskIds } from './ops';
import { laterTasks, removeTasks } from '../../store/hopViec';
import { useStore } from '../../store/store';
import { HI, type HIconName } from './icons';
import type { Hop } from './useHop';

/** Thanh "N đã chọn": Nhãn, Gấp, Đặt ngày, Để sau, Xong, Xóa, ✕ (Esc). Mỗi thao tác một bước hoàn tác. */
export function BulkBar({ h, onLabel, onDate }: { h: Hop; onLabel: () => void; onDate: () => void }) {
  const patchTasks = useStore((s) => s.patchTasks);
  const ids = [...h.sel];
  const n = ids.length;
  const tasks = h.pending.filter((t) => h.sel.has(t.id));
  const run = (fn: () => void) => () => {
    if (!n) return;
    fn();
    h.clearSel();
  };
  const allUrgent = tasks.length > 0 && tasks.every((t) => t.urgent);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!n) setMore(false);
  }, [n]);
  /** Thao tác ít dùng (Để sau, Xóa) gom vào ⋯ trên điện thoại. */
  const btns: Array<[HIconName, string, () => void, boolean?, boolean?]> = [
    ['tag', 'Nhãn', () => n && onLabel()],
    ['flag', 'Gấp', run(() => patchTasks(ids, { urgent: allUrgent ? undefined : true }, `${allUrgent ? 'Đã bỏ gấp' : 'Đã đánh dấu gấp'} ${n} việc`)), false, true],
    ['cal', h.mobile ? 'Ngày' : 'Đặt ngày', () => n && onDate()],
    ['later', 'Để sau', run(() => laterTasks(ids)), false, true],
    ['check', 'Xong', run(() => doneTaskIds(ids))],
    ['trash', 'Xóa', run(() => removeTasks(ids)), true, true],
  ];
  const rare = btns.filter((b) => b[4]);
  const urgentName = allUrgent ? 'Bỏ gấp' : 'Đánh dấu gấp';
  return (
    <div className="hv-bulk" role="toolbar" aria-label="Thao tác với việc đã chọn">
      <span className="hv-bulk-n" aria-live="polite" data-n={n}>
        {n} đã chọn
      </span>
      {btns.filter((b) => !(h.mobile && b[4])).map(([ic, name, fn, bad, lo]) => (
        <button key={name} type="button" className={[bad ? 'bad' : '', lo ? 'lo' : ''].filter(Boolean).join(' ') || undefined} disabled={!n} onClick={fn}>
          <HI name={ic} />
          <span>{name}</span>
        </button>
      ))}
      <button type="button" className="mo" aria-label={h.mobile ? undefined : 'Thêm thao tác'} aria-expanded={more} aria-haspopup={h.mobile ? 'dialog' : undefined} disabled={!n} onClick={() => setMore((v) => !v)}>
        <HI name="more" />
        {h.mobile && <span>Thêm…</span>}
      </button>
      {more && !h.mobile && (
        <div className="hv-bulk-more" role="menu">
          {rare.map(([ic, name, fn, bad]) => (
            <button key={name} type="button" role="menuitem" className={bad ? 'bad' : undefined} onClick={fn}>
              <HI name={ic} />
              <span>{name}</span>
            </button>
          ))}
        </div>
      )}
      {h.mobile && (
        <Sheet open={more && n > 0} onClose={() => setMore(false)} title={`Thêm cho ${n} việc`} className="hv-bulk-sheet">
          <div className="hv-opts">
            {rare.map(([ic, name, fn, bad]) => (
              <button key={name} type="button" className={'hv-opt' + (bad ? ' bad' : '')} onClick={() => { setMore(false); fn(); }}>
                <HI name={ic} size={22} />
                <span>{name === 'Gấp' ? urgentName : name}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {!h.mobile && (
        <button type="button" className="x" aria-label="Bỏ chọn" title="Bỏ chọn (Esc)" onClick={h.clearSel}>
          <HI name="x" />
        </button>
      )}
    </div>
  );
}
