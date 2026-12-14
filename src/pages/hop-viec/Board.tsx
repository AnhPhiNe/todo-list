import { useRef, useState } from 'react';
import { boardColumns, dayWord, isOverdue } from '../../lib/hopViec';
import { useDragMove } from '../../lib/useDragMove';
import { fmtDuration } from '../../lib/time';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import type { Hop } from './useHop';

/** Bảng (chỉ máy tính): mỗi cột một nhãn. Kéo thẻ sang cột khác để đổi nhãn; không kéo được thì mở menu việc để đổi nhãn. */
export function Board({ h, onMenu }: { h: Hop; onMenu: (t: Task) => void }) {
  const { filtered, data, today, now } = h;
  const patchTask = useStore((s) => s.patchTask);
  const cols = boardColumns(filtered, data.labels);
  const [over, setOver] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const colAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-col]')?.dataset.col ?? null;
  const drag = useDragMove<Task>({
    onMove: (_, p) => setOver(colAt(p.x, p.y)),
    onDrop: (t, p) => {
      setOver(null);
      const to = colAt(p.x, p.y);
      const lb = data.labels.find((l) => l.id === to);
      if (to && lb && to !== t.labelId) patchTask(t.id, { labelId: to }, `Đã chuyển sang ${lb.name}`);
    },
    onCancel: () => setOver(null),
  });
  return (
    <div className="hv-boardwrap" ref={root}>
      {h.hasFilter && <p className="hv-fline"><span>{filtered.length} việc</span><button type="button" onClick={h.clearFilter}>Bỏ lọc</button></p>}
      <div className="hv-board">
        {cols.map((c) => (
          <section key={c.id || 'none'} className={'hv-col' + (over === c.id && c.id ? ' over' : '')} data-col={c.id} aria-label={c.label?.name ?? 'Chưa có nhãn'}>
            <h3>
              <span className="hv-lab"><i style={{ background: c.label?.color ?? '#b9b3c6' }} />{c.label?.name ?? 'Chưa có nhãn'}</span>
              <small>{c.tasks.length}</small>
            </h3>
            <ul>
              {c.tasks.map((t) => (
                <li key={t.id} className={'hv-bcard' + (drag.drag?.item.id === t.id ? ' drag' : '')} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('button')) drag.begin(e, t); }}>
                  <button type="button" className="hv-name" onClick={() => onMenu(t)}>{t.title}</button>
                  <div className="hv-meta">
                    <span>{fmtDuration(t.duration)}</span>
                    {isOverdue(t, today, now) ? <span className="hv-due bad">Quá hạn</span> : t.due ? <span className="hv-due">Hạn {dayWord(t.due, today)}</span> : null}
                    {t.urgent && <span className="hv-hot">Gấp</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="hv-q">Kéo thẻ sang cột khác để đổi nhãn, hoặc bấm tên việc rồi chọn nhãn.</p>
      {drag.drag && <div className="hv-ghost" style={{ left: drag.drag.point.x + 10, top: drag.drag.point.y + 10 }}>{drag.drag.item.title}</div>}
    </div>
  );
}
