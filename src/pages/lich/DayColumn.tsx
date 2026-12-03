import { clashes, GRID_HOURS, GRID_START, layoutLanes, type CalendarSlot, type Ev } from '../../lib/calendar';
import type { Slot } from '../../lib/schedule';
import { fmtClock, fmtDuration, type IsoDate } from '../../lib/time';
import type { Label } from '../../store/types';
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
  draftSlot?: CalendarSlot;
  /** việc đang kéo hoặc đang xem trước */
  previewId: string | null;
  draggingId: string | null;
  selectedId: string | null;
  freshIds?: ReadonlySet<string>;
  settleIds?: ReadonlySet<string>;
  labelOf: (id: string) => Label;
  /** các khoảng trống (chỉ hiện ở chế độ Ngày) */
  slots?: Slot[];
  onFocus: (e: Ev) => void;
  onToggleDone: (e: Ev) => void;
  onOpen: (e: Ev) => void;
}

/** Một cột ngày trên lưới giờ, dùng cho cả chế độ Ngày và 7 ngày. */
export function DayColumn({ date, hh, big, today, now, events, draftSlot, previewId, draggingId, selectedId, freshIds, settleIds, labelOf, slots, onFocus, onToggleDone, onOpen }: Props) {
  const isToday = date === today;
  const height = GRID_HOURS * hh;
  const pastH = isToday && now >= GRID_START ? Math.min(height, ((now - GRID_START) / 60) * hh) : 0;
  const minLen = Math.ceil((28 / hh) * 60);
  const laid = layoutLanes(events, minLen);
  const ended = (e: Ev) => date < today || (isToday && e.start + e.duration <= now);

  return (
    <div className={'dcol' + (isToday ? ' td' : '')} data-day={date} data-hh={hh} style={{ ['--hh' as string]: `${hh}px`, height }}>
      {pastH > 0 && <div className="past" style={{ height: pastH }} />}
      <MemoryBlocks date={date} hh={hh} />
      {slots?.map((s) => {
        const rawH = ((s.end - s.start) / 60) * hh;
        const inset = rawH >= 36 ? 6 : 3;
        return (
          <div
            key={s.start}
            className="slot"
            data-s={s.start}
            data-e={s.end}
            style={{ top: ((s.start - GRID_START) / 60) * hh + inset, height: Math.max(22, rawH - inset * 2) }}
          >
            <svg className="i" viewBox="0 0 24 24" style={{ width: 13, height: 13 }}>
              <path d="M12 5v14M5 12h14" />
            </svg>
            Khoảng trống {fmtDuration(s.end - s.start)}
            <span>
              {fmtClock(s.start)} – {fmtClock(s.end)}
            </span>
          </div>
        );
      })}
      {laid.map((e) => (
        <EventBlock
          key={e.id}
          e={e}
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
