import { GRID_START, type CalendarSlot } from '../lib/calendar';
import { fmtClock } from '../lib/time';
import './calendar-slot-draft.css';

export function CalendarSlotDraft({ slot, pixelsPerHour, offset = 0 }: {
  slot: CalendarSlot;
  pixelsPerHour: number;
  offset?: number;
}) {
  const end = slot.start + slot.duration;
  return (
    <div className="calendar-slot-draft" data-calendar-draft={slot.date} aria-hidden="true"
      style={{
        top: offset + ((slot.start - GRID_START) / 60) * pixelsPerHour,
        height: Math.max(19, (slot.duration / 60) * pixelsPerHour - 2),
      }}>
      <span>{fmtClock(slot.start)}–{end === 1440 ? '24:00' : fmtClock(end)}</span>
    </div>
  );
}
