import { useId, type RefObject } from 'react';
import { fmtClock, fmtDuration, parseClock } from '../lib/time';
import { DURATION_MIN, MAX_DURATION } from '../lib/taskEdit';

const PRESETS = [15, 30, 45, 60, 90, 120];

interface Props {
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
  start, duration, onStart, onDuration, onStartBlur, startRef, disabled, startError, durationError,
}: Props) {
  const id = useId();
  const startMinute = parseClock(start);
  const minutes = Number(duration);
  const endMinute = startMinute === null || !duration || !Number.isInteger(minutes)
    ? null
    : startMinute + minutes;
  const end = endMinute !== null && endMinute >= 0 && endMinute <= 1440 ? fmtClock(endMinute) : '';
  const durationLabel = Number.isInteger(minutes) && minutes > 0 ? fmtDuration(minutes) : '';

  return (
    <div className="te-time-fields">
      <div className="te-row te-clock-row">
        <label className="te-field">
          <span>Bắt đầu</span>
          <input ref={startRef} type="time" className="te-input" value={start} disabled={disabled}
            aria-label="Giờ bắt đầu" aria-invalid={Boolean(startError)} aria-describedby={startError ? id + '-start' : undefined}
            onChange={(e) => onStart(e.currentTarget.value)} onBlur={(e) => onStartBlur?.(e.currentTarget.value)} />
        </label>
        <label className="te-field">
          <span>Kết thúc</span>
          <input type="time" className="te-input" value={end} disabled={disabled || startMinute === null}
            aria-label="Giờ kết thúc" aria-invalid={Boolean(durationError && startMinute !== null)}
            aria-describedby={durationError ? id + '-duration' : endMinute === 1440 ? id + '-midnight' : undefined}
            onChange={(e) => {
              const minute = parseClock(e.currentTarget.value);
              if (startMinute !== null) onDuration(minute === null ? '' : String((minute === 0 ? 1440 : minute) - startMinute));
            }} />
        </label>
      </div>
      {startError && <p className="te-err" id={id + '-start'} role="alert">{startError}</p>}
      {endMinute === 1440 && <p className="te-subtle" id={id + '-midnight'}>Kết thúc lúc 24:00 cùng ngày</p>}
      <details className="te-disclosure te-duration">
        <summary>
          <span>Thời lượng{durationLabel && <span className="te-duration-value"> · {durationLabel}</span>}</span>
        </summary>
        <div className="te-disclosure-body">
          <div className="te-chips" role="group" aria-label="Thời lượng có sẵn">
            {PRESETS.map((value) => (
              <button key={value} type="button" className={`te-chip${minutes === value ? ' on' : ''}`}
                aria-pressed={minutes === value} onClick={() => onDuration(String(value))}>{value}p</button>
            ))}
          </div>
          <label className="te-inline te-field">
            <input type="number" inputMode="numeric" min={DURATION_MIN} max={MAX_DURATION} className="te-input"
              value={duration} aria-label="Thời lượng (phút)" aria-invalid={Boolean(durationError)}
              aria-describedby={durationError ? id + '-duration' : undefined}
              onChange={(e) => onDuration(e.currentTarget.value)} />
            <span className="te-unit">phút</span>
          </label>
        </div>
      </details>
      {durationError && <p className="te-err" id={id + '-duration'} role="alert">{durationError}</p>}
    </div>
  );
}
