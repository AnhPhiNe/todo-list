import { useRef } from 'react';
import { addMonthsKeepDay, maxDue } from '../lib/goals';
import { addDays, fmtDateWords, type IsoDate } from '../lib/time';
import './goal-due.css';

const QUICK = [1, 3, 6] as const;

/**
 * Chọn hạn chót mục tiêu, dùng chung cho máy tính và điện thoại: 1 / 3 / 6 tháng hoặc "Ngày khác".
 * Ngày đã chọn luôn hiện bằng chữ ("7 tháng 3, 2027"), ô ngày gốc của máy chỉ để mở bộ chọn.
 */
export function GoalDuePicker({ value, today, onChange, size = 'md' }: {
  value: IsoDate;
  today: IsoDate;
  onChange: (due: IsoDate) => void;
  /** lg: vùng chạm 44px cho điện thoại */
  size?: 'md' | 'lg';
}) {
  const quick = QUICK.find((m) => value === addMonthsKeepDay(today, m)) ?? null;
  const native = useRef<HTMLInputElement>(null);
  return (
    <div className={'gdue' + (size === 'lg' ? ' gdue--lg' : '')} role="group" aria-label="Hạn chót">
      {QUICK.map((m) => (
        <button key={m} type="button" className={quick === m ? 'on' : ''} aria-pressed={quick === m} onClick={() => onChange(addMonthsKeepDay(today, m))}>
          {m} tháng
        </button>
      ))}
      <label className={'gdue-pick' + (quick === null ? ' on' : '')}>
        <span>{quick === null ? fmtDateWords(value, today) : 'Ngày khác'}</span>
        <input
          ref={native}
          type="date"
          lang="vi"
          aria-label={quick === null ? `Hạn chót ${fmtDateWords(value, today)}, chọn ngày khác` : 'Chọn ngày khác'}
          value={value}
          min={addDays(today, 1)}
          max={maxDue(today)}
          onClick={() => {
            try {
              native.current?.showPicker?.();
            } catch {
              /* để ô gốc tự xử lý */
            }
          }}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        />
      </label>
    </div>
  );
}
