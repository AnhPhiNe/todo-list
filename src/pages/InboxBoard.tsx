import { useState, type ReactNode } from 'react';
import { columnOf, COLUMNS, type Column } from '../lib/board';
import { dueInfo } from '../lib/due';
import { fmtClock, fmtDuration } from '../lib/time';
import type { Label, Task } from '../store/types';

interface Props {
  tasks: Task[];
  today: string;
  now: number;
  labelOf: (id: string) => Label;
  onMove: (t: Task, to: Column, beforeId: string | null) => void;
  onEdit: (id: string) => void;
}

/** Chế độ "Bảng": bốn cột, kéo thả việc giữa các cột. */
export function InboxBoard({ tasks, today, now, labelOf, onMove, onEdit }: Props) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ col: Column; before: string | null } | null>(null);

  const dayLeft = Math.max(0, 1320 - Math.max(now, 480));

  return (
    <section className="mode mc" aria-label="Bảng phân loại">
      {COLUMNS.map((c) => {
        const xs = tasks.filter((t) => columnOf(t, today) === c.id);
        const sum = xs.reduce((a, t) => a + (t.status === 'done' ? 0 : t.duration), 0);
        const showPh = over?.col === c.id && dragId !== null;
        const cards: ReactNode[] = [];
        xs.forEach((t) => {
          if (showPh && over?.before === t.id) cards.push(<div key="ph" className="ph2" />);
          const lb = labelOf(t.labelId);
          const di = dueInfo(t.due, t.dueTime, today);
          const when =
            t.start !== undefined && t.date
              ? t.date === today
                ? fmtClock(t.start)
                : `${t.date.slice(8)}/${t.date.slice(5, 7)} ${fmtClock(t.start)}`
              : t.status === 'scheduled' && c.id === 'today'
                ? 'chưa có giờ'
                : '';
          cards.push(
            <div
              key={t.id}
              data-id={t.id}
              className={'kc' + (t.status === 'done' ? ' dn' : '') + (t.id === dragId ? ' dragging' : '')}
              draggable
              title="Bấm đúp để sửa"
              style={{ ['--c' as string]: lb.color }}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                onEdit(t.id);
              }}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', t.id);
                setTimeout(() => setDragId(t.id), 0);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOver(null);
              }}
            >
              <div className="nm">
                <i className="kdot" aria-hidden="true" />
                <span>
                  {t.title}
                  {t.urgent && <span className="gap"> Gấp</span>}
                </span>
              </div>
              <div className="mt">
                {fmtDuration(t.duration)}
                {when ? ` · ${when}` : di ? (
                  <>
                    {' · '}
                    <span className={di.level}>{di.text}</span>
                  </>
                ) : null}
              </div>
              <button
                type="button"
                className="ked"
                aria-label={`Sửa “${t.title}”`}
                title="Sửa việc"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(t.id);
                }}
              >
                Sửa
              </button>
            </div>,
          );
        });
        if (showPh && over?.before === null) cards.push(<div key="ph" className="ph2" />);

        return (
          <div
            key={c.id}
            className={'col' + (c.id === 'inbox' ? ' inb' : '') + (c.id === 'today' ? ' td' : '') + (over?.col === c.id ? ' over' : '')}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.kc:not(.dragging)'));
              let before: string | null = null;
              for (const el of els) {
                const r = el.getBoundingClientRect();
                if (e.clientY < r.top + r.height / 2) {
                  before = el.dataset.id ?? null;
                  break;
                }
              }
              if (over?.col !== c.id || over.before !== before) setOver({ col: c.id, before });
            }}
            onDrop={(e) => {
              e.preventDefault();
              const t = tasks.find((x) => x.id === e.dataTransfer.getData('text/plain'));
              const before = over?.col === c.id ? over.before : null;
              setDragId(null);
              setOver(null);
              if (t) onMove(t, c.id, before);
            }}
          >
            <div className="colh">
              <div className="tt">
                {c.title}
                <span>{xs.length}</span>
              </div>
              {c.id === 'today' && (
                <>
                  <div className={'cap2' + (sum > dayLeft * 0.85 ? ' hi' : '')}>
                    <i style={{ width: `${Math.min(100, dayLeft ? (sum / dayLeft) * 100 : 100)}%` }} />
                  </div>
                  <div className="sb">
                    {fmtDuration(sum)} / {fmtDuration(dayLeft)} còn lại{sum > dayLeft ? ' · quá tải' : ''}
                  </div>
                </>
              )}
            </div>
            <div className="cards">{cards}</div>
          </div>
        );
      })}
    </section>
  );
}
