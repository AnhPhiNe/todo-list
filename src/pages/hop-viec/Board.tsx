import { useRef, useState } from 'react';
import { boardColumns, dayWord, isOverdue } from '../../lib/hopViec';
import { useDragMove } from '../../lib/useDragMove';
import { fmtDuration } from '../../lib/time';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { viTriThe } from './viTriThe';
import type { Hop } from './useHop';

/**
 * Bảng (chỉ máy tính): mỗi cột một nhãn. Cả thẻ là tay kéo (kéo sang cột khác để đổi nhãn); bấm thẻ (không kéo) mở menu việc.
 * Phím: Enter mở menu, mũi tên trái/phải chuyển thẻ sang cột nhãn bên cạnh.
 */
export function Board({ h, onMenu }: { h: Hop; onMenu: (t: Task) => void }) {
  const { filtered, data, today, now } = h;
  const patchTask = useStore((s) => s.patchTask);
  const cols = boardColumns(filtered, data.labels);
  const [over, setOver] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** vừa kéo xong thì lần "click" ngay sau đó không được mở menu */
  const dragged = useRef(false);
  const colAt = (x: number, y: number) => {
    const hit = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-col]');
    if (hit) return hit.dataset.col ?? null;
    // rơi vào khe giữa các cột hoặc phía dưới cột ngắn: lấy cột gần theo chiều ngang, miễn con trỏ còn trong khung bảng
    const box = root.current?.querySelector<HTMLElement>('.hv-board')?.getBoundingClientRect();
    if (!box || y < box.top - 24 || y > box.bottom + 24) return null;
    for (const el of root.current?.querySelectorAll<HTMLElement>('[data-col]') ?? []) {
      const r = el.getBoundingClientRect();
      if (x >= r.left - 6 && x <= r.right + 6) return el.dataset.col ?? null;
    }
    return null;
  };
  const edgeScroll = (x: number) => {
    const el = root.current?.querySelector<HTMLElement>('.hv-board');
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (x < r.left + 48) el.scrollLeft -= 24;
    else if (x > r.right - 48) el.scrollLeft += 24;
  };
  const moveBy = (t: Task, dir: -1 | 1) => {
    const ids = cols.map((c) => c.id).filter(Boolean);
    const i = ids.indexOf(t.labelId);
    const to = ids[(i < 0 ? (dir > 0 ? -1 : ids.length) : i) + dir];
    const lb = data.labels.find((l) => l.id === to);
    if (!to || !lb) return;
    patchTask(t.id, { labelId: to }, `Đã chuyển sang ${lb.name}`);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-bid="${t.id}"] .hv-name`)?.focus());
  };
  const drag = useDragMove<Task>({
    onStart: () => { dragged.current = true; },
    onMove: (_, p) => {
      setOver(colAt(p.x, p.y));
      edgeScroll(p.x);
    },
    onDrop: (t, p) => {
      setOver(null);
      const to = colAt(p.x, p.y);
      const lb = data.labels.find((l) => l.id === to);
      if (to && lb && to !== t.labelId) patchTask(t.id, { labelId: to }, `Đã chuyển sang ${lb.name}`);
    },
    onCancel: () => setOver(null),
  });
  return (
    <div className={'hv-boardwrap' + (drag.drag ? ' dragging' : '')} ref={root}>
      <div className="hv-board">
        {cols.map((c) => (
          <section key={c.id || 'none'} className={'hv-col' + (over === c.id && c.id ? ' over' : '')} data-col={c.id} aria-label={c.label?.name ?? 'Chưa có nhãn'}>
            <h3>
              <span className="hv-lab"><i style={{ background: c.label?.color ?? '#b9b3c6' }} />{c.label?.name ?? 'Chưa có nhãn'}</span>
              <small>{c.tasks.length}</small>
            </h3>
            <ul>
              {c.tasks.map((t) => (
                <li
                  key={t.id}
                  data-bid={t.id}
                  className={'hv-bcard' + (drag.drag?.item.id === t.id ? ' drag' : '')}
                  onPointerDown={(e) => {
                    dragged.current = false;
                    drag.begin(e, t);
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  onClick={() => {
                    if (dragged.current) {
                      dragged.current = false;
                      return;
                    }
                    onMenu(t);
                  }}
                >
                  <button
                    type="button"
                    className="hv-name"
                    onKeyDown={(e) => {
                      if (e.altKey || e.ctrlKey || e.metaKey) return;
                      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                        e.preventDefault();
                        moveBy(t, e.key === 'ArrowLeft' ? -1 : 1);
                      }
                    }}
                  >
                    {t.title}
                  </button>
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
      {drag.drag && <div className="hv-ghost" style={viTriThe(drag.drag.point)}>{drag.drag.item.title}</div>}
    </div>
  );
}
