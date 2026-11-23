import { FLOWERS, Plant, TodayPlant } from './Plant';
import { hexA } from '../../lib/color';
import { monthGrid, type Ev } from '../../lib/calendar';
import { fmtDuration, fromIso, WEEKDAY_SHORT, type IsoDate } from '../../lib/time';
import type { Label } from '../../store/types';

interface Props {
  anchor: IsoDate;
  today: IsoDate;
  now: number;
  selDay: IsoDate;
  eventsOn: (d: IsoDate) => Ev[];
  labelOf: (id: string) => Label;
  onSelect: (d: IsoDate) => void;
  onOpenDay: (d: IsoDate) => void;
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

export function MonthView({ anchor, today, now, selDay, eventsOn, labelOf, onSelect, onOpenDay }: Props) {
  const { month, days } = monthGrid(anchor);
  return (
    <div className="mm">
      <div className="mwh">
        {WEEKDAY_SHORT.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="mg">
        {days.map((d) => {
          const xs = eventsOn(d);
          const p = dayProgress(xs, d, today, now);
          const dm = fromIso(d);
          const other = dm.getMonth() + 1 !== month;
          const isToday = d === today;
          const future = d > today;
          return (
            <div
              key={d}
              className={'mcell' + (other ? ' o' : '') + (d < today ? ' pst' : '') + (isToday ? ' td' : '') + (d === selDay ? ' sel' : '')}
              data-dn={d}
              title={`${dm.getDate()}/${dm.getMonth() + 1} · ${xs.length} việc · ${fmtDuration(xs.reduce((a, e) => a + e.duration, 0))}`}
              onClick={() => onSelect(d)}
              onDoubleClick={() => onOpenDay(d)}
            >
              <span className="dn">{dm.getDate()}</span>
              {isToday ? <TodayPlant /> : <Plant p={p} flower={FLOWERS[hash(d) % FLOWERS.length]} />}
              {future && xs.length > 0 && (
                <div className="fdots">
                  {xs.slice(0, 5).map((e) => (
                    <i key={e.id} style={{ background: labelOf(e.labelId).color }} />
                  ))}
                </div>
              )}
              {d >= today && xs.length > 0 && <span className="mc">{xs.length} việc</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Màu nền mờ cho một nhãn (dùng ở danh sách việc trong ngày). */
export const tint = (c: string) => hexA(c, 0.2);
