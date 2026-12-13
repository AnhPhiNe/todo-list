import { useRef, useState } from 'react';
import { FLOWERS, Plant, TodayPlant } from './Plant';
import { hexA } from '../../lib/color';
import { monthGrid, type Ev } from '../../lib/calendar';
import { fmtClock, fmtEndClock, fmtDateLong, fmtDateShort, fmtDuration, fromIso, WEEKDAY_SHORT, type IsoDate } from '../../lib/time';
import type { Label } from '../../store/types';

export const MAX_CELL_TASKS = 3;

interface Props {
  anchor: IsoDate;
  today: IsoDate;
  now: number;
  selDay: IsoDate;
  selTaskId?: string | null;
  dragTaskId?: string | null;
  eventsOn: (d: IsoDate) => Ev[];
  labelOf: (id: string) => Label;
  onSelect: (d: IsoDate) => void;
  onOpenDay: (d: IsoDate) => void;
  onEditTask: (id: string) => void;
  onContextTask: (id: string, x: number, y: number, anchorEl: HTMLElement) => void;
  onMoveDay: (taskId: string, targetDate: IsoDate) => void;
  onDragTaskChange: (taskId: string | null) => void;
}

/** Mức "nở hoa" của một ngày: tỉ lệ việc đã xong. -1 là đất trống (chưa có việc hoặc chưa tới ngày). */
export function dayProgress(events: Ev[], date: IsoDate, today: IsoDate, now: number): number {
  if (date > today || !events.length) return -1;
  const done = events.filter((e) => e.done || date < today || e.start + e.duration <= now).length;
  // ngày đã qua: chỉ tính việc đánh dấu xong
  if (date < today) return events.filter((e) => e.done).length / events.length;
  return done / events.length;
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function MonthView({
  anchor,
  today,
  now,
  selDay,
  selTaskId = null,
  dragTaskId = null,
  eventsOn,
  labelOf,
  onSelect,
  onOpenDay,
  onEditTask,
  onContextTask,
  onMoveDay,
  onDragTaskChange,
}: Props) {
  const { month, days, weeks } = monthGrid(anchor);
  const [overDay, setOverDay] = useState<IsoDate | null>(null);
  const draggingRef = useRef(false);

  return (
    <div className="mm">
      <div className="mwh">
        {WEEKDAY_SHORT.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="mg" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
        {days.map((d) => {
          const xs = eventsOn(d);
          const p = dayProgress(xs, d, today, now);
          const dm = fromIso(d);
          const other = dm.getMonth() + 1 !== month;
          const isToday = d === today;
          const hasTasks = xs.length > 0;
          const visible = xs.length > MAX_CELL_TASKS ? xs.slice(0, MAX_CELL_TASKS - 1) : xs;
          const extra = xs.length - visible.length;

          return (
            <div
              key={d}
              className={
                'mcell' +
                (other ? ' o' : '') +
                (d < today ? ' pst' : '') +
                (isToday ? ' td' : '') +
                (d === selDay ? ' sel' : '') +
                (hasTasks ? ' has' : '') +
                (overDay === d ? ' over' : '')
              }
              data-dn={d}
              title={`${fmtDateShort(d, today)} · ${xs.length} việc · ${fmtDuration(xs.reduce((a, e) => a + e.duration, 0))}`}
              onClick={() => {
                if (draggingRef.current) return;
                onSelect(d);
              }}
              onDoubleClick={() => {
                if (draggingRef.current) return;
                onOpenDay(d);
              }}
              onDragEnter={(ev) => {
                ev.preventDefault();
                if (overDay !== d) setOverDay(d);
              }}
              onDragOver={(ev) => {
                ev.preventDefault();
                if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
                if (overDay !== d) setOverDay(d);
              }}
              onDragLeave={(ev) => {
                if (ev.relatedTarget instanceof Node && ev.currentTarget.contains(ev.relatedTarget)) return;
                if (overDay === d) setOverDay(null);
              }}
              onDrop={(ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                draggingRef.current = false;
                setOverDay(null);
                const droppedId = ev.dataTransfer?.getData('text/plain') || dragTaskId || '';
                onDragTaskChange(null);
                onMoveDay(droppedId, d);
              }}
            >
              <div className="mhead">
                <span className="dn">{dm.getDate()}</span>
                {hasTasks && (
                  <span className="mplant-mini" aria-hidden="true">
                    {isToday ? <TodayPlant /> : <Plant p={p} flower={FLOWERS[hash(d) % FLOWERS.length]} />}
                  </span>
                )}
              </div>
              {hasTasks && (
                <div className="mevs" role="list" aria-label={`Việc ${fmtDateLong(d, today)}`}>
                  {visible.map((e) => {
                    const c = labelOf(e.labelId).color;
                    return (
                      <div
                        key={e.id}
                        role="listitem"
                        tabIndex={0}
                        draggable
                        data-id={e.id}
                        data-day={d}
                        className={'mev' + (e.done ? ' done' : '') + (selTaskId === e.id ? ' sel' : '') + (dragTaskId === e.id ? ' dragging' : '')}
                        style={{ ['--c' as string]: c }}
                        title={`${fmtClock(e.start)} – ${fmtEndClock(e.start + e.duration)} · ${e.title}`}
                        aria-label={`${e.title}, ${fmtClock(e.start)} đến ${fmtEndClock(e.start + e.duration)}${e.done ? ', đã xong' : ''}`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (draggingRef.current) return;
                          onSelect(d);
                          onEditTask(e.id);
                        }}
                        onDoubleClick={(ev) => {
                          ev.stopPropagation();
                        }}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter' || ev.key === ' ') {
                            ev.preventDefault();
                            ev.stopPropagation();
                            onSelect(d);
                            onEditTask(e.id);
                          }
                        }}
                        onContextMenu={(ev) => {
                          ev.preventDefault();
                          ev.stopPropagation();
                          onSelect(d);
                          onContextTask(e.id, ev.clientX, ev.clientY, ev.currentTarget);
                        }}
                        onDragStart={(ev) => {
                          ev.stopPropagation();
                          draggingRef.current = true;
                          if (ev.dataTransfer) {
                            ev.dataTransfer.effectAllowed = 'move';
                            ev.dataTransfer.setData('text/plain', e.id);
                          }
                          onDragTaskChange(e.id);
                        }}
                        onDragEnd={(ev) => {
                          ev.stopPropagation();
                          draggingRef.current = false;
                          setOverDay(null);
                          onDragTaskChange(null);
                        }}
                      >
                        <i className="mev-d" style={{ background: c }} aria-hidden="true" />
                        <span className="mev-t">{fmtClock(e.start)}</span>
                        <span className="mev-n">{e.title}</span>
                      </div>
                    );
                  })}
                  {extra > 0 && (
                    <span className="mmore" title={`Còn ${extra} việc nữa`}>
                      +{extra}
                    </span>
                  )}
                </div>
              )}
              {!hasTasks && (isToday ? <TodayPlant /> : <Plant p={p} flower={FLOWERS[hash(d) % FLOWERS.length]} />)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Màu nền mờ cho một nhãn (dùng ở danh sách việc trong ngày). */
export const tint = (c: string) => hexA(c, 0.2);
