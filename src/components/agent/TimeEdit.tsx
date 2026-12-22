import { useState, type KeyboardEvent } from 'react';
import type { AgentOp } from '../../lib/agentClient';
import { durationOf, editSlot } from '../../lib/proposalEdit';
import { addDays, fmtClock, fmtEndClock, parseClockLoose, today } from '../../lib/time';
import { isRealEnter } from '../../lib/keys';
import { dateOf, dayLabel, startOf } from './proposalParts';

const DAYS_AHEAD = 14;
const endClock = (s: string) => (/^24([:h.]?00?)?$/.test(s.trim()) ? 1440 : parseClockLoose(s));

/** Đổi ngày và giờ của một mục ngay trên thẻ đề xuất. */
export function TimeEdit({ msgId, o, onDone }: { msgId: number; o: AgentOp; onDone: () => void }) {
  const first = startOf(o);
  const length = durationOf(o) ?? 30;
  const [day, setDay] = useState(dateOf(o));
  const [from, setFrom] = useState(fmtClock(first));
  const [to, setTo] = useState(fmtEndClock(first + length));
  const [toTouched, setToTouched] = useState(false);
  const [error, setError] = useState('');
  const now = today();
  const days = [...new Set([...Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(now, i)), dateOf(o)])].filter(Boolean).sort();
  const a = parseClockLoose(from);
  const b = endClock(to);

  const save = () => {
    if (a === null || b === null) return setError('Giờ chưa đúng, ví dụ 9:30.');
    if (b <= a) return setError('Giờ kết thúc phải sau giờ bắt đầu.');
    const issue = editSlot(msgId, o.id, { ...(day ? { date: day } : {}), start: a, end: b });
    if (issue) return setError(issue);
    onDone();
  };
  const onKey = (e: KeyboardEvent) => {
    if (isRealEnter(e)) {
      e.preventDefault();
      save();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onDone();
    }
  };

  return (
    <div className="tro-edit" role="group" aria-label="Đổi giờ" onKeyDown={onKey}>
      {day && (
        <select aria-label="Ngày" value={day} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => (
            <option key={d} value={d}>
              {dayLabel(d)}
            </option>
          ))}
        </select>
      )}
      <input
        autoFocus
        aria-label="Bắt đầu"
        aria-invalid={Boolean(error) && a === null}
        value={from}
        maxLength={5}
        autoComplete="off"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const next = e.target.value;
          setFrom(next);
          setError('');
          const start = parseClockLoose(next);
          // đổi giờ bắt đầu thì giữ độ dài, trừ khi đã tự gõ giờ kết thúc
          if (!toTouched && start !== null && start + length <= 1440) setTo(fmtEndClock(start + length));
        }}
      />
      <span aria-hidden="true">–</span>
      <input
        aria-label="Kết thúc"
        aria-invalid={Boolean(error) && (b === null || (a !== null && b <= a))}
        value={to}
        maxLength={5}
        autoComplete="off"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setTo(e.target.value);
          setToTouched(true);
          setError('');
        }}
      />
      <button type="button" className="u-btn u-btn--quiet" onClick={save}>
        Xong
      </button>
      {error && (
        <p role="alert" className="tro-why">
          {error}
        </p>
      )}
    </div>
  );
}
