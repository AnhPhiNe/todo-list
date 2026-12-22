import { useMemo } from 'react';
import { busyEventsOn, eventsOf } from '../../lib/calendar';
import { useGoogleBusy } from '../../lib/googleCalendar';
import { DAY_END_MIN } from '../../lib/hopViec';
import { freeSlots, type Slot } from '../../lib/schedule';
import { fmtClock, fmtDuration } from '../../lib/time';
import type { Hop } from './useHop';

/** Các khoảng trống từ giờ tới 22:00 hôm nay, kể cả lịch bận Google. Giờ bắt đầu làm tròn lên 15 phút. */
export function useGioTrong(h: Hop): Slot[] {
  const busy = useGoogleBusy();
  const { data, today, now } = h;
  return useMemo(
    () => freeSlots([...eventsOf(data.tasks, today), ...busyEventsOn(busy, today)], Math.ceil((now + 5) / 15) * 15, DAY_END_MIN, 15).slice(0, 6),
    [data.tasks, busy, today, now],
  );
}

/** Cột phải (máy tính ≥ 1101px): giờ trống hôm nay. Kéo một việc thả vào khoảng nào thì việc bắt đầu ở đầu khoảng đó. */
export function Side({ slots, keo, tren }: { slots: Slot[]; keo: number | null; tren: number | null }) {
  return (
    <aside className={'hv-side' + (keo !== null ? ' keo' : '')} aria-label="Giờ trống hôm nay">
      <h2>Giờ trống hôm nay</h2>
      {slots.length ? (
        <>
        <p className="hv-side-chi">Kéo việc vào một khoảng để xếp giờ.</p>
        <ul>
          {slots.map((s) => {
            const dai = s.end - s.start;
            return (
              <li key={s.start} data-slot={s.start} data-dai={dai} className={(keo !== null && dai < keo ? 'it' : '') + (tren === s.start ? ' tren' : '')}>
                <time>{fmtClock(s.start)}</time>
                <span>trống {fmtDuration(dai)}</span>
              </li>
            );
          })}
        </ul>
        </>
      ) : (
        <p>Kín đến {fmtClock(DAY_END_MIN)}.</p>
      )}
    </aside>
  );
}
