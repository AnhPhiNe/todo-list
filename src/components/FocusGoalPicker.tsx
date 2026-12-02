import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PresetBarWithCustom } from './PresetBarWithCustom';

export const DEFAULT_GOAL_PRESETS = [60, 90, 120, 180, 240] as const;

export function fmtGoalShort(m: number): string {
  if (m < 60) return `${m}p`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}g${String(r).padStart(2, '0')}` : `${h}g`;
}

export function fmtGoalLong(m: number): string {
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} giờ ${r}` : `${h} giờ`;
}

interface FocusGoalPickerProps {
  value: number;
  onChange: (minutes: number) => void;
  variant: 'mobile' | 'desktop';
  presets?: readonly number[];
  ariaLabel?: string;
}

/** Thanh chọn 1 hàng cho "Mục tiêu tập trung mỗi ngày" kèm ô "Khác" nhập giờ + phút tự do (15 phút – 12 giờ). */
export function FocusGoalPicker({
  value,
  onChange,
  variant,
  presets = DEFAULT_GOAL_PRESETS,
  ariaLabel = 'Mục tiêu tập trung mỗi ngày',
}: FocusGoalPickerProps) {
  const options = useMemo(
    () => presets.map((m) => ({ value: m, label: fmtGoalShort(m), ariaLabel: fmtGoalLong(m) })),
    [presets],
  );
  const isCustom = !presets.includes(value);
  const [open, setOpen] = useState(false);
  const [hours, setHours] = useState(() => String(Math.floor(value / 60)));
  const [mins, setMins] = useState(() => String(value % 60));
  const [err, setErr] = useState('');

  useEffect(() => {
    setHours(String(Math.floor(value / 60)));
    setMins(String(value % 60));
    setErr('');
  }, [value]);

  const applyCustom = (e: FormEvent) => {
    e.preventDefault();
    const h = hours.trim() === '' ? 0 : Number(hours);
    const m = mins.trim() === '' ? 0 : Number(mins);
    if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0 || m > 59) {
      setErr('Nhập số giờ (0–12) và số phút (0–59) hợp lệ.');
      return;
    }
    const total = h * 60 + m;
    if (total < 15) {
      setErr('Tối thiểu 15 phút mỗi ngày.');
      return;
    }
    if (total > 720) {
      setErr('Tối đa 12 giờ mỗi ngày.');
      return;
    }
    setErr('');
    setOpen(false);
    if (total !== value) onChange(total);
  };

  return (
    <PresetBarWithCustom
      variant={variant}
      ariaLabel={ariaLabel}
      options={options}
      value={value}
      customValueLabel={fmtGoalShort(value)}
      customAriaLabel={isCustom ? `${fmtGoalLong(value)} (tùy chỉnh)` : 'Khác (nhập mục tiêu tùy chỉnh)'}
      customOpen={open}
      error={err}
      onSelectPreset={(m) => {
        setOpen(false);
        setErr('');
        if (value !== m) onChange(m);
      }}
      onToggleCustom={() => {
        setOpen((v) => {
          const next = !v;
          if (next) {
            setHours(String(Math.floor(value / 60)));
            setMins(String(value % 60));
            setErr('');
          }
          return next;
        });
      }}
      onSubmitCustom={applyCustom}
    >
      <label>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={12}
          className="nseg-num"
          aria-label="Số giờ mục tiêu"
          value={hours}
          onChange={(e) => {
            setHours(e.target.value);
            setErr('');
          }}
        />
        <span>giờ</span>
      </label>
      <label>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={59}
          className="nseg-num"
          aria-label="Số phút mục tiêu"
          value={mins}
          onChange={(e) => {
            setMins(e.target.value);
            setErr('');
          }}
        />
        <span>phút</span>
      </label>
    </PresetBarWithCustom>
  );
}
