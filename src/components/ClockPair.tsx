import { useState } from 'react';
import { fmtClock, fmtDurationShort, fmtEndClock, parseClockLoose } from '../lib/time';
import { NutGio, useCham } from '../ui/GioXoay';

/** Hai ô giờ 24h "bắt đầu – kết thúc" gõ tay (9, 930, 9:30, 9h30 đều được); sửa kết thúc là đổi thời lượng.
 *  `live`: báo thay đổi ngay khi gõ (bảng thêm việc); không live: chỉ áp dụng khi rời ô hoặc Enter (việc đã có trên lịch). */
export function ClockPair({ from, dur, onChange, onEnter, live = false }: { from: number; dur: number; onChange: (start: number, dur: number) => void; onEnter?: () => void; live?: boolean }) {
  const [st, setSt] = useState<string | null>(null);
  const [en, setEn] = useState<string | null>(null);
  const cham = useCham();
  const end = Math.min(from + dur, 1440);
  const applyStart = (v: string) => {
    const m = parseClockLoose(v);
    if (m !== null && m < 1440 && m !== from) onChange(m, Math.max(5, Math.min(dur, 1440 - m)));
  };
  const applyEnd = (v: string) => {
    const m = v.trim() === '24:00' ? 1440 : parseClockLoose(v);
    if (m !== null && m > from && m - from !== dur) onChange(from, m - from);
  };
  const key = (apply: (v: string) => void, clear: () => void) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!live) {
      apply(e.currentTarget.value);
      clear();
    }
    onEnter?.();
  };
  if (cham)
    return (
      <div className="lc-tr" role="group" aria-label="Giờ bắt đầu và kết thúc">
        <NutGio label="Giờ bắt đầu" value={fmtClock(from)} onPick={applyStart} />
        <span aria-hidden="true">–</span>
        <NutGio label="Giờ kết thúc" value={fmtEndClock(end)} tu={from} onPick={applyEnd} />
        <em>{fmtDurationShort(Math.max(0, end - from))}</em>
      </div>
    );
  return (
    <div className="lc-tr" role="group" aria-label="Giờ bắt đầu và kết thúc">
      <input
        className="lc-clk"
        inputMode="numeric"
        autoComplete="off"
        aria-label="Giờ bắt đầu"
        value={st ?? fmtClock(from)}
        onChange={(e) => {
          setSt(e.currentTarget.value);
          if (live) applyStart(e.currentTarget.value);
        }}
        onBlur={(e) => {
          if (!live) applyStart(e.currentTarget.value);
          setSt(null);
        }}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={key(applyStart, () => setSt(null))}
      />
      <span aria-hidden="true">–</span>
      <input
        className="lc-clk"
        inputMode="numeric"
        autoComplete="off"
        aria-label="Giờ kết thúc"
        value={en ?? fmtEndClock(end)}
        onChange={(e) => {
          setEn(e.currentTarget.value);
          if (live) applyEnd(e.currentTarget.value);
        }}
        onBlur={(e) => {
          if (!live) applyEnd(e.currentTarget.value);
          setEn(null);
        }}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={key(applyEnd, () => setEn(null))}
      />
      <em>{fmtDurationShort(Math.max(0, end - from))}</em>
    </div>
  );
}
