import { useEffect, useState } from 'react';
import { BREAK_MAX, BREAK_MIN, WORK_MAX, WORK_MIN, parseMinutes } from '../../lib/focus';

function Field({
  value,
  min,
  max,
  label,
  autoFocus,
  onValid,
  onBad,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  autoFocus?: boolean;
  onValid: (n: number) => void;
  onBad: (bad: boolean) => void;
}) {
  const [txt, setTxt] = useState(String(value));
  const [bad, setBad] = useState(false);

  // giá trị đổi từ bên ngoài (chọn mức cài sẵn, tham số đường dẫn) thì ô theo đó
  useEffect(() => {
    setTxt(String(value));
    setBad(false);
    onBad(false);
    // chỉ theo giá trị
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const set = (t: string) => {
    setTxt(t);
    const n = parseMinutes(t, min, max);
    if (n === null) {
      setBad(true);
      onBad(true);
      return;
    }
    setBad(false);
    onBad(false);
    if (n !== value) onValid(n);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={3}
      value={txt}
      aria-label={label}
      aria-invalid={bad}
      autoFocus={autoFocus}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 3))}
      onBlur={() => {
        // bỏ giá trị vô lý: quay về giá trị hợp lệ gần nhất
        setTxt(String(value));
        setBad(false);
        onBad(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const cur = parseMinutes(txt, min, max) ?? value;
        const n = Math.min(max, Math.max(min, cur + (e.key === 'ArrowUp' ? 1 : -1)));
        setTxt(String(n));
        setBad(false);
        onBad(false);
        if (n !== value) onValid(n);
      }}
    />
  );
}

/** Ô nhập thời lượng tùy chọn: số phút làm và số phút nghỉ (0 là không nghỉ). */
export function CustomRow({
  work,
  brk,
  autoFocus,
  onWork,
  onBrk,
}: {
  work: number;
  brk: number;
  autoFocus: boolean;
  onWork: (n: number) => void;
  onBrk: (n: number) => void;
}) {
  const [badW, setBadW] = useState(false);
  const [badB, setBadB] = useState(false);
  return (
    <div className="fcv-cus">
      <label>
        <span className="eb">Tập trung</span>
        <span className="u">
          <Field value={work} min={WORK_MIN} max={WORK_MAX} label="Số phút tập trung" autoFocus={autoFocus} onValid={onWork} onBad={setBadW} />
          phút
        </span>
      </label>
      <label>
        <span className="eb">Nghỉ</span>
        <span className="u">
          <Field value={brk} min={BREAK_MIN} max={BREAK_MAX} label="Số phút nghỉ" onValid={onBrk} onBad={setBadB} />
          phút
        </span>
      </label>
      {(badW || badB) && (
        <span className="hint" role="status">
          {badW ? `Tập trung từ ${WORK_MIN} đến ${WORK_MAX} phút` : `Nghỉ từ ${BREAK_MIN} đến ${BREAK_MAX} phút (0 là không nghỉ)`}
        </span>
      )}
    </div>
  );
}
