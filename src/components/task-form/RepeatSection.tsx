import { useMemo } from 'react';
import { addDays, fmtDateShort, weekday, WEEKDAY_LONG, WEEKDAY_SHORT, type IsoDate } from '../../lib/time';
import { useCham } from '../../ui/GioXoay';
import { DateInput } from '../DateTimeFields';
import { dmy, parseDmy } from './text';
import { dayOfMonth, recurrenceConflict, repeatDates, seriesInterval } from '../../store/repeat';
import { useStore } from '../../store/store';
import type { RepeatRule } from '../../store/types';
import { kindOf, patternOn, type RepeatKind } from '../RepeatPicker';
import { ChoiceRow, WeekdayPicks } from './parts';

const KINDS: ReadonlyArray<{ key: RepeatKind | 'none'; label: string }> = [
  { key: 'none', label: 'Không lặp' },
  { key: 'daily', label: 'Mỗi ngày' },
  { key: 'weekly', label: 'Ngày cố định' },
  { key: 'monthly', label: 'Mỗi tháng' },
];
const EVERY = [1, 2, 3, 4].map((n) => ({ key: String(n), label: `${n} tuần` }));

/**
 * Chọn lặp lại cho việc chưa thuộc chuỗi: Không lặp / Mỗi ngày / Ngày cố định (thứ trong tuần + cách tuần) / Mỗi tháng,
 * ngày kết thúc, "Buổi sắp tới" và cảnh báo buổi trùng lịch. Dùng lại patternOn, repeatDates, recurrenceConflict của kho; không có luật lặp riêng.
 */
export function RepeatSection({ rule, onChange, date, start, duration, untilText, onUntilText, untilError }: {
  rule?: RepeatRule;
  onChange: (rule?: RepeatRule) => void;
  date: string;
  start: number;
  duration: number;
  untilText: string;
  onUntilText: (text: string) => void;
  untilError?: string;
}) {
  const data = useStore((s) => s.data);
  const cham = useCham();
  const kind = kindOf(rule);
  const weekdays = rule?.weekdays ?? [weekday(date)];
  const interval = rule ? seriesInterval(rule) : 1;
  const horizon = addDays(date, 365);
  const dates = useMemo(() => (rule ? repeatDates(patternOn(rule, date), date, horizon) : []), [rule, date, horizon]);
  const conflicts = useMemo(
    () =>
      dates.flatMap((day) => {
        const conflict = recurrenceConflict(data, day, start, duration);
        return conflict ? [`${fmtDateShort(day)} · ${conflict}`] : [];
      }),
    [dates, data, start, duration],
  );
  const pick = (next: RepeatKind | 'none') => {
    const until = rule?.until;
    onChange(
      next === 'daily'
        ? { cadence: 'daily', until }
        : next === 'weekly'
          ? { cadence: 'weekly', until }
          : next === 'monthly'
            ? // cadence vẫn 'weekly' để bản app cũ không bỏ chuỗi (xem types.ts)
              { cadence: 'weekly', monthDay: dayOfMonth(date), until }
            : undefined,
    );
  };
  return (
    <>
      <ChoiceRow label="Lặp lại" items={KINDS} value={kind || 'none'} onPick={pick} />
      {rule && (
        <div className="tf-sub">
          {kind === 'weekly' && (
            <>
              <span className="tf-sublab">Các ngày trong tuần</span>
              <WeekdayPicks
                label="Ngày lặp trong tuần"
                days={weekdays}
                labels={WEEKDAY_SHORT}
                names={WEEKDAY_LONG}
                onToggle={(i) => onChange({ ...rule, weekdays: weekdays.includes(i) ? weekdays.filter((v) => v !== i) : [...weekdays, i].sort() })}
              />
              <span className="tf-sublab">Lặp mỗi</span>
              <ChoiceRow
                label="Lặp mỗi"
                items={EVERY}
                value={String(interval)}
                onPick={(k) => {
                  const n = Number(k);
                  const { interval: _old, ...rest } = rule;
                  onChange(n > 1 ? { ...rest, interval: n } : rest);
                }}
              />
            </>
          )}
          {kind === 'monthly' && (
            <p className="tf-note">
              Ngày {dayOfMonth(date)} mỗi tháng{dayOfMonth(date) > 28 ? '; tháng không có ngày này thì vào ngày cuối tháng' : ''}.
            </p>
          )}
          <span className="tf-sublab">
            Kết thúc<em className="tf-tag">· không bắt buộc</em>
          </span>
          {cham ? <DateInput className="u-input" aria-label="Ngày kết thúc lặp" min={date} value={untilText ? parseDmy(untilText) ?? '' : ''} placeholder="Không có" onChange={(v) => onUntilText(v ? dmy(v as IsoDate) : '')} /> : <input
            className="u-input"
            inputMode="numeric"
            aria-label="Ngày kết thúc lặp"
            placeholder="Không có, vd 15/01/2027"
            value={untilText}
            aria-invalid={untilError ? true : undefined}
            onChange={(e) => onUntilText(e.currentTarget.value)}
          />}
          {untilError && (
            <p className="tf-err" role="alert">
              {untilError}
            </p>
          )}
          {dates.length > 0 ? (
            <p className="tf-note" aria-live="polite">
              Buổi sắp tới · {dates.slice(0, 4).map((d) => fmtDateShort(d)).join(' · ')}
            </p>
          ) : (
            <p className="tf-err" role="alert">
              Chọn ít nhất một ngày trong tuần.
            </p>
          )}
          {conflicts.length > 0 && (
            <details className="tf-conf">
              <summary>
                {conflicts.length} buổi trùng lịch{!rule.until || rule.until > horizon ? ' trong năm tới' : ''}
              </summary>
              <ul>
                {conflicts.map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </>
  );
}
