import { useEffect, useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { doneTaskIds } from './ops';
import { laterTasks, removeTasks, setDateFor } from '../../store/hopViec';
import { addDays, fmtDateShort } from '../../lib/time';
import { useStore } from '../../store/store';
import { HI, type HIconName } from './icons';
import type { Hop } from './useHop';

/** Thanh "N đã chọn": Nhãn, Gấp, Đặt ngày, Để sau, Xong, Xóa, ✕ (Esc). Mỗi thao tác một bước hoàn tác. */
export function BulkBar({ h }: { h: Hop }) {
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
  /** Nhãn / Ngày bung ngay phía trên thanh, một lúc một mục (không mở bảng khác). */
  const [pick, setPick] = useState<null | 'label' | 'date'>(null);
  useEffect(() => {
    if (!n) {
      setMore(false);
      setPick(null);
    }
  }, [n]);
  const finish = (fn: () => void) => () => {
    fn();
    h.clearSel();
    setPick(null);
  };
  /** Thao tác ít dùng (Để sau, Xóa) gom vào ⋯ trên điện thoại. */
  const btns: Array<[HIconName, string, () => void, boolean?, boolean?]> = [
    ['tag', 'Nhãn', () => n && setPick((p) => (p === 'label' ? null : 'label'))],
    ['flag', 'Gấp', run(() => patchTasks(ids, { urgent: allUrgent ? undefined : true }, `${allUrgent ? 'Đã bỏ gấp' : 'Đã đánh dấu gấp'} ${n} việc`)), false, true],
    ['cal', h.mobile ? 'Ngày' : 'Đặt ngày', () => n && setPick((p) => (p === 'date' ? null : 'date'))],
    ['later', 'Để sau', run(() => laterTasks(ids)), false, true],
    ['check', 'Xong', run(() => doneTaskIds(ids))],
    ['trash', 'Xóa', run(() => removeTasks(ids)), true, true],
  ];
  const rare = btns.filter((b) => b[4]);
  const urgentName = allUrgent ? 'Bỏ gấp' : 'Đánh dấu gấp';
  return (
    <>
    {pick && n > 0 && (
      <div className="hv-bulk-pick" data-pick={pick} role="group" aria-label={pick === 'label' ? `Đổi nhãn cho ${n} việc` : `Đặt ngày làm cho ${n} việc`}>
        {pick === 'label'
          ? h.data.labels.map((l) => (
              <button key={l.id} type="button" onClick={finish(() => patchTasks(ids, { labelId: l.id }, `Đã đổi nhãn ${n} việc`))}>
                <i className="ts-dot" style={{ background: l.color }} />
                <span>{l.name}</span>
              </button>
            ))
          : ([[0, 'Hôm nay'], [1, 'Mai'], [3, '+3 ngày'], [7, 'Tuần sau']] as const).map(([d, name]) => (
              <button key={d} type="button" onClick={finish(() => setDateFor(ids, addDays(h.today, d), h.today))}>
                <span>{name}</span>
                <small>{fmtDateShort(addDays(h.today, d), h.today)}</small>
              </button>
            ))}
      </div>
    )}
    <div className="hv-bulk" role="toolbar" aria-label="Thao tác với việc đã chọn">
      <span className="hv-bulk-n" aria-live="polite" data-n={n}>
        {n} đã chọn
      </span>
      {btns.filter((b) => !(h.mobile && b[4])).map(([ic, name, fn, bad, lo]) => (
        <button key={name} type="button" className={[bad ? 'bad' : '', lo ? 'lo' : ''].filter(Boolean).join(' ') || undefined} disabled={!n} aria-expanded={name === 'Nhãn' ? pick === 'label' : name === 'Ngày' || name === 'Đặt ngày' ? pick === 'date' : undefined} onClick={fn}>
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
    </>
  );
}
