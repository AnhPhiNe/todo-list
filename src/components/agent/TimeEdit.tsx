import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { AgentOp } from '../../lib/agentClient';
import { durationOf, editSlot } from '../../lib/proposalEdit';
import { addDays, fmtClock, fmtEndClock, parseClockLoose, today } from '../../lib/time';
import { isRealEnter } from '../../lib/keys';
import { NutGio, useCham } from '../../ui/GioXoay';
import { dateOf, dayLabel, startOf } from './proposalParts';

const DAYS_AHEAD = 14;
const DAI = [[15, '15 phút'], [30, '30 phút'], [60, '1 giờ'], [120, '2 giờ']] as const;
const endClock = (s: string) => (/^24([:h.]?00?)?$/.test(s.trim()) ? 1440 : parseClockLoose(s));

/** Đổi ngày và giờ của một mục ngay trên thẻ đề xuất. */
export function TimeEdit({ msgId, o, onDone, saveLabel = 'Xong' }: { msgId: number; o: AgentOp; onDone: (saved: boolean) => void; saveLabel?: string }) {
  const first = startOf(o);
  const length = durationOf(o) ?? 30;
  const [day, setDay] = useState(dateOf(o));
  const [from, setFrom] = useState(fmtClock(first));
  const [to, setTo] = useState(fmtEndClock(first + length));
  const [toTouched, setToTouched] = useState(false);
  const [dai, setDai] = useState(length);
  const [error, setError] = useState('');
  const cham = useCham();
  const khoi = useRef<HTMLDivElement>(null);
  // mục ở cuối thẻ: khối này mở ra dưới hàng nút duyệt, cuộn cho thấy đủ
  // (ngoặc nhọn là cố ý: trình duyệt mới trả Promise, để effect trả nó về thì React vỡ)
  useEffect(() => {
    khoi.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const now = today();
  const days = [...new Set([...Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(now, i)), dateOf(o)])].filter(Boolean).sort();
  const a = parseClockLoose(from);
  const b = endClock(to);

  const save = () => {
    if (a === null || b === null) return setError('Giờ chưa đúng, ví dụ 9:30.');
    if (b <= a) return setError('Giờ kết thúc phải sau giờ bắt đầu.');
    const issue = editSlot(msgId, o.id, { ...(day ? { date: day } : {}), start: a, end: b });
    if (issue) return setError(issue);
    onDone(true);
  };
  const doiTu = (next: string) => {
    setFrom(next);
    setError('');
    const start = parseClockLoose(next);
    // đổi giờ bắt đầu thì giữ độ dài, trừ khi đã tự đặt giờ kết thúc
    if (!toTouched && start !== null && start + dai <= 1440) setTo(fmtEndClock(start + dai));
  };
  const doiToi = (next: string) => {
    setTo(next);
    setToTouched(true);
    setError('');
  };
  const onKey = (e: KeyboardEvent) => {
    if (isRealEnter(e)) {
      e.preventDefault();
      save();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onDone(false);
    }
  };

  return (
    <div ref={khoi} className="tro-edit" role="group" aria-label="Đổi giờ" onKeyDown={onKey}>
      <div className="tro-luc">
        {cham ? <NutGio label="Bắt đầu" value={from} onPick={doiTu} /> : <input
          autoFocus
          aria-label="Bắt đầu"
          aria-invalid={Boolean(error) && a === null}
          value={from}
          maxLength={5}
          autoComplete="off"
          onFocus={(e) => e.target.select()}
          onChange={(e) => doiTu(e.target.value)}
        />}
        <span aria-hidden="true">–</span>
        {cham ? <NutGio label="Kết thúc" value={to} tu={a ?? 0} onPick={doiToi} /> : <input
          aria-label="Kết thúc"
          aria-invalid={Boolean(error) && (b === null || (a !== null && b <= a))}
          value={to}
          maxLength={5}
          autoComplete="off"
          onFocus={(e) => e.target.select()}
          onChange={(e) => doiToi(e.target.value)}
        />}
      </div>
      {day && (
        <select className="tro-ngay" aria-label="Ngày" value={day} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => (
            <option key={d} value={d}>
              {dayLabel(d)}
            </option>
          ))}
        </select>
      )}
      <div className="tro-dai" role="group" aria-label="Làm trong bao lâu">
        {DAI.map(([phut, ten]) => (
          <button
            key={phut}
            type="button"
            aria-pressed={a !== null && b !== null && b - a === phut}
            disabled={a !== null && a + phut > 1440}
            onClick={() => {
              setDai(phut);
              setToTouched(false);
              setError('');
              if (a !== null) setTo(fmtEndClock(a + phut));
            }}
          >
            {ten}
          </button>
        ))}
      </div>
      <button type="button" className="u-btn u-btn--quiet" onClick={save}>
        {saveLabel}
      </button>
      {error && (
        <p role="alert" className="tro-why">
          {error}
        </p>
      )}
    </div>
  );
}
