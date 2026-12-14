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
  const btns: Array<[HIconName, string, () => void, boolean?]> = [
    ['tag', 'Nhãn', () => n && onLabel()],
    ['flag', 'Gấp', run(() => patchTasks(ids, { urgent: allUrgent ? undefined : true }, `${allUrgent ? 'Đã bỏ gấp' : 'Đã đánh dấu gấp'} ${n} việc`))],
    ['cal', 'Đặt ngày', () => n && onDate()],
    ['later', 'Để sau', run(() => laterTasks(ids))],
    ['check', 'Xong', run(() => doneTaskIds(ids))],
    ['trash', 'Xóa', run(() => removeTasks(ids)), true],
  ];
  return (
    <div className="hv-bulk" role="toolbar" aria-label="Thao tác với việc đã chọn">
      <span className="hv-bulk-n" aria-live="polite">{n} đã chọn</span>
      {btns.map(([ic, name, fn, bad]) => (
        <button key={name} type="button" className={bad ? 'bad' : undefined} disabled={!n} onClick={fn}>
          <HI name={ic} />
          <span>{name}</span>
        </button>
      ))}
      <button type="button" className="x" aria-label="Bỏ chọn" title="Bỏ chọn (Esc)" onClick={h.clearSel}>
        <HI name="x" />
      </button>
    </div>
  );
}
