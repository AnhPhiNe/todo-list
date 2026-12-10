import { useState } from 'react';
import { clampStart, clashes, GRID_HOURS, GRID_START, layoutLanes, snap15, type CalendarSlot, type Ev } from '../../lib/calendar';
import { fmtClock, type IsoDate } from '../../lib/time';
import type { Label, Task } from '../../store/types';
import { MemoryBlocks } from '../../components/MemoryBlocks';
import { CalendarSlotDraft } from '../../components/CalendarSlotDraft';
import { EventBlock } from './EventBlock';

interface Props {
  date: IsoDate;
  hh: number;
  big: boolean;
  today: IsoDate;
  now: number;
  events: Ev[];
  tasksById?: ReadonlyMap<string, Task>;
  draftSlot?: CalendarSlot;
  /** việc đang kéo hoặc đang xem trước */
  previewId: string | null;
  draggingId: string | null;
  selectedId: string | null;
  freshIds?: ReadonlySet<string>;
  settleIds?: ReadonlySet<string>;
  labelOf: (id: string) => Label;
  onFocus: (e: Ev) => void;
  onToggleDone: (e: Ev) => void;
  onOpen: (e: Ev) => void;
  onHover?: (e: Ev | null, el?: HTMLElement, clash?: boolean) => void;
}

/** Một cột ngày trên lưới giờ, dùng cho cả chế độ Ngày và 7 ngày. */
export function DayColumn({
  date,
  hh,
  big,
  today,
  now,
  events,
  tasksById,
  draftSlot,
  previewId,
  draggingId,
  selectedId,
  freshIds,
  settleIds,
  labelOf,
  onFocus,
  onToggleDone,
  onOpen,
  onHover,
}: Props) {
  const isToday = date === today;
  const height = GRID_HOURS * hh;
  const pastH = isToday && now >= GRID_START ? Math.min(height, ((now - GRID_START) / 60) * hh) : 0;
  const minLen = Math.ceil(((big ? 38 : 34) / hh) * 60);
  const laid = layoutLanes(events, minLen);
  const ended = (e: Ev) => date < today || (isToday && e.start + e.duration <= now);
  const [hoverMin, setHoverMin] = useState<number | null>(null);

  return (
    <div
      className={'dcol' + (isToday ? ' td' : '')}
      data-day={date}
      data-hh={hh}
      style={{ ['--hh' as string]: `${hh}px`, height }}
      onPointerMove={
        big
          ? (ev) => {
              if (ev.pointerType !== 'mouse') return;
              if (draggingId || draftSlot) {
                if (hoverMin !== null) setHoverMin(null);
                return;
              }
              const target = ev.target as HTMLElement;
              if (target.closest('.ev, .mblk')) {
                if (hoverMin !== null) setHoverMin(null);
                return;
              }
              const rect = ev.currentTarget.getBoundingClientRect();
              const rawMin = GRID_START + ((ev.clientY - rect.top) / hh) * 60;
              const snapped = clampStart(snap15(rawMin - 7), 30);
              const collides = events.some((e) => snapped < e.start + e.duration && snapped + 30 > e.start);
              if (collides) {
                if (hoverMin !== null) setHoverMin(null);
                return;
              }
              if (snapped !== hoverMin) setHoverMin(snapped);
            }
          : undefined
      }
      onPointerLeave={big ? () => setHoverMin(null) : undefined}
    >
      {pastH > 0 && <div className="past" style={{ height: pastH }} />}
      <MemoryBlocks date={date} hh={hh} />
      {big && hoverMin !== null && !draggingId && !draftSlot && (
        <div
          className="day-hover-ghost"
          aria-hidden="true"
          style={{ top: ((hoverMin - GRID_START) / 60) * hh + 2, height: Math.max(30, (30 / 60) * hh - 4) }}
        >
          + Thêm lúc {fmtClock(hoverMin)}
        </div>
      )}
      {laid.map((e) => (
        <EventBlock
          key={e.id}
          e={e}
          task={tasksById?.get(e.id)}
          hh={hh}
          big={big}
          label={labelOf(e.labelId)}
          past={e.done}
          missed={!e.done && ended(e)}
          live={isToday && !e.done && e.start <= now && e.start + e.duration > now}
          clash={clashes(e, events).length > 0}
          dragging={draggingId === e.id}
          preview={previewId === e.id}
          selected={selectedId === e.id}
          fresh={freshIds?.has(e.id)}
          settle={settleIds?.has(e.id)}
          onFocus={onFocus}
          onToggleDone={onToggleDone}
          onOpen={onOpen}
          onHover={onHover}
        />
      ))}
      {draftSlot && <CalendarSlotDraft slot={draftSlot} pixelsPerHour={hh} />}
      {now >= GRID_START &&
        (isToday ? (
          <div className="nowl" style={{ top: ((now - GRID_START) / 60) * hh - 1 }} />
        ) : (
          <div className="nowf" style={{ top: ((now - GRID_START) / 60) * hh }} />
        ))}
    </div>
  );
}
