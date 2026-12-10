import { useId, useMemo, useState, type RefObject } from 'react';
import { fmtClock, fmtDurationShort, parseClock } from '../lib/time';
import { DateInput, TimeInput, type TimeOption } from './DateTimeFields';
import { Icon } from './Icon';
import { DURATION_MIN, MAX_DURATION } from '../lib/taskEdit';

const TIMED_PRESETS = [15, 30, 45, 60, 120];
const BASE = [15, 30, 45, 60];
const MORE = [90, 120];

export const START_OPTIONS: TimeOption[] = Array.from({ length: 96 }, (_, i) => {
  const m = i * 15;
  const label = fmtClock(m);
  return { value: label, label };
});

interface Props {
  date?: string;
  onDate?: (value: string) => void;
  dateError?: string;
  dateDisabled?: boolean;
  start: string;
  duration: string;
  onStart: (value: string) => void;
  onDuration: (value: string) => void;
  onStartBlur?: (value: string) => void;
  startRef?: RefObject<HTMLInputElement | null>;
  disabled?: boolean;
  startError?: string;
  durationError?: string;
}

export function ScheduleTimeFields({
  date,
  onDate,
  dateError,
  dateDisabled,
  start,
  duration,
  onStart,
  onDuration,
  onStartBlur,
  startRef,
  disabled,
  startError,
  durationError,
}: Props) {
  const id = useId();
  const [more, setMore] = useState(false);
  const startMinute = parseClock(start);
  const minutes = Number(duration);
  const endMinute = startMinute === null || !duration || !Number.isInteger(minutes) ? null : startMinute + minutes;
  const end = endMinute !== null && endMinute >= 0 && endMinute <= 1440 ? fmtClock(endMinute) : '';
  const hasTimedRange = !disabled && startMinute !== null;
  const custom = !hasTimedRange && !BASE.includes(minutes);
  const expanded = !hasTimedRange && (more || custom);
  const hasDate = onDate !== undefined;

  const endOptions = useMemo<TimeOption[]>(() => {
    if (startMinute === null) return [];
    const list: TimeOption[] = [];
    for (let d = 15; startMinute + d <= 1440; d += 15) {
      const em = startMinute + d;
      list.push({
        value: em === 1440 ? '00:00' : fmtClock(em),
        label: em === 1440 ? '24:00' : fmtClock(em),
        hint: fmtDurationShort(d),
      });
    }
    return list;
  }, [startMinute]);

  const segBtn = (value: number) => (
    <button
      key={value}
      type="button"
      className={minutes === value ? 'on' : undefined}
      aria-pressed={minutes === value}
      onClick={() => onDuration(String(value))}
    >
      {fmtDurationShort(value)}
    </button>
  );

  return (
    <div className="te-time-fields">
      <div className="te-rail">
        <span className="te-rail-ic" aria-hidden="true">
          <Icon name="clock" size={16} />
        </span>
        <div className={hasDate ? 'te-dt-gcal' : 'te-dt-gcal te-dt-gcal--nodate'}>
          {hasDate && (
            <DateInput
              className="te-input te-input-gcal"
              value={date ?? ''}
              disabled={dateDisabled}
              aria-label="Ngày làm"
              aria-invalid={Boolean(dateError)}
              aria-describedby={dateError ? id + '-date' : undefined}
              onChange={onDate}
            />
          )}
          <div className="te-clock-pair">
            <TimeInput
              ref={startRef}
              className="te-input te-input-gcal te-time-inp"
              value={start}
              disabled={disabled}
              options={START_OPTIONS}
              aria-label="Giờ bắt đầu"
              aria-invalid={Boolean(startError)}
              aria-describedby={startError ? id + '-start' : undefined}
              onChange={onStart}
              onBlur={(e) => onStartBlur?.(e.currentTarget.value)}
            />
            <span className="te-dt-dash" aria-hidden="true">–</span>
            <TimeInput
              className="te-input te-input-gcal te-time-inp"
              value={end}
              disabled={disabled || startMinute === null}
              options={endOptions}
              alignEnd
              aria-label="Giờ kết thúc"
              aria-invalid={Boolean(durationError && startMinute !== null)}
              aria-describedby={durationError ? id + '-duration' : endMinute === 1440 ? id + '-midnight' : undefined}
              onChange={(value) => {
                const minute = parseClock(value);
                if (startMinute !== null) onDuration(minute === null ? '' : String((minute === 0 ? 1440 : minute) - startMinute));
              }}
            />
          </div>
        </div>
      </div>
      {dateError && (
        <p className="te-err te-rail-indent" id={id + '-date'} role="alert">
          {dateError}
        </p>
      )}
      {startError && (
        <p className="te-err te-rail-indent" id={id + '-start'} role="alert">
          {startError}
        </p>
      )}
      {endMinute === 1440 && (
        <p className="te-subtle te-rail-indent" id={id + '-midnight'}>
          Kết thúc lúc 24:00 cùng ngày
        </p>
      )}
      <div className="te-field te-duration te-rail-indent">
        <div className="te-seg te-seg-5" role="group" aria-label="Thời lượng">
          {hasTimedRange ? (
            TIMED_PRESETS.map(segBtn)
          ) : (
            <>
              {BASE.map(segBtn)}
              <button
                type="button"
                className={custom ? 'on' : expanded ? 'open' : undefined}
                aria-pressed={custom}
                aria-expanded={expanded}
                onClick={() => {
                  if (!custom) setMore((v) => !v);
                }}
              >
                Khác
              </button>
            </>
          )}
        </div>
        {expanded && (
          <div className="te-dur-extra">
            {MORE.map((value) => (
              <button
                key={value}
                type="button"
                className={`te-dur-opt${minutes === value ? ' on' : ''}`}
                aria-pressed={minutes === value}
                onClick={() => onDuration(String(value))}
              >
                {fmtDurationShort(value)}
              </button>
            ))}
            <label className="te-dur-inp-wrap">
              <input
                type="number"
                inputMode="numeric"
                min={DURATION_MIN}
                max={MAX_DURATION}
                className="te-dur-inp"
                value={duration}
                aria-label="Thời lượng (phút)"
                aria-invalid={Boolean(durationError)}
                aria-describedby={durationError ? id + '-duration' : undefined}
                onChange={(e) => onDuration(e.currentTarget.value)}
              />
              <span className="te-dur-unit" aria-hidden="true">phút</span>
            </label>
          </div>
        )}
      </div>
      {durationError && (
        <p className="te-err te-rail-indent" id={id + '-duration'} role="alert">
          {durationError}
        </p>
      )}
    </div>
  );
}
