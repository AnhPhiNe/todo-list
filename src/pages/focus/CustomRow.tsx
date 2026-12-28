import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { BREAK_MAX, BREAK_MIN, WORK_MAX, WORK_MIN, parseMinutes } from '../../lib/focus';

function Field({
  value,
  min,
  max,
  label,
  ten,
  onValid,
  onBad,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  ten: string;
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

  // bấm nhảy từng 5 phút và về mốc tròn 5; số lẻ thì gõ thẳng vào ô
  const buoc = (chieu: 1 | -1) => {
    const n = Math.min(max, Math.max(min, chieu > 0 ? Math.floor(value / 5) * 5 + 5 : Math.ceil(value / 5) * 5 - 5));
    if (n !== value) onValid(n);
  };

  return (
    <div className="cot">
      <span className="ten" aria-hidden="true">
        {ten}
      </span>
      <span className="so">
        <button type="button" aria-label={`Bớt 5 phút ${ten.toLowerCase()}`} disabled={value <= min} onClick={() => buoc(-1)}>
          <Icon name="minus" />
        </button>
        <label>
          <input
            type="text"
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            maxLength={3}
            value={txt}
            style={{ width: `${Math.max(1, txt.length) + 0.1}ch` }}
            aria-label={label}
            aria-invalid={bad}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 3))}
            onBlur={() => {
              // bỏ giá trị vô lý: quay về giá trị hợp lệ gần nhất
              setTxt(String(value));
              setBad(false);
              onBad(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
              e.preventDefault();
              const n = Math.min(max, Math.max(min, (parseMinutes(txt, min, max) ?? value) + (e.key === 'ArrowUp' ? 1 : -1)));
              if (n !== value) onValid(n);
            }}
          />
          phút
        </label>
        <button type="button" aria-label={`Thêm 5 phút ${ten.toLowerCase()}`} disabled={value >= max} onClick={() => buoc(1)}>
          <Icon name="plus" />
        </button>
      </span>
    </div>
  );
}

/** Thời lượng tùy chọn: số phút làm và số phút nghỉ (0 là không nghỉ), cộng trừ hoặc gõ thẳng. */
export function CustomRow({ work, brk, onWork, onBrk }: { work: number; brk: number; onWork: (n: number) => void; onBrk: (n: number) => void }) {
  const [badW, setBadW] = useState(false);
  const [badB, setBadB] = useState(false);
  return (
    <div className="fcv-cus">
      <Field ten="Tập trung" value={work} min={WORK_MIN} max={WORK_MAX} label="Số phút tập trung" onValid={onWork} onBad={setBadW} />
      <Field ten="Nghỉ" value={brk} min={BREAK_MIN} max={BREAK_MAX} label="Số phút nghỉ" onValid={onBrk} onBad={setBadB} />
      {(badW || badB) && (
        <span className="hint" role="status">
          {badW ? `Tập trung từ ${WORK_MIN} đến ${WORK_MAX} phút` : `Nghỉ từ ${BREAK_MIN} đến ${BREAK_MAX} phút (0 là không nghỉ)`}
        </span>
      )}
    </div>
  );
}
