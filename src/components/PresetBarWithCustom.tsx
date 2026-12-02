import type { FormEvent, ReactNode } from 'react';

export interface PresetOption {
  value: number;
  label: string;
  ariaLabel?: string;
}

interface PresetBarWithCustomProps {
  variant: 'mobile' | 'desktop';
  ariaLabel: string;
  options: readonly PresetOption[];
  value: number;
  customValueLabel: string;
  customAriaLabel: string;
  customOpen: boolean;
  error?: string;
  onSelectPreset: (value: number) => void;
  onToggleCustom: () => void;
  onSubmitCustom: (e: FormEvent) => void;
  children: ReactNode;
}

/** Thanh chọn 1 hàng gọn với nút "Khác" mở vùng nhập tự do ngay bên dưới. */
export function PresetBarWithCustom({
  variant,
  ariaLabel,
  options,
  value,
  customValueLabel,
  customAriaLabel,
  customOpen,
  error,
  onSelectPreset,
  onToggleCustom,
  onSubmitCustom,
  children,
}: PresetBarWithCustomProps) {
  const isCustom = !options.some((o) => o.value === value);
  return (
    <div className={`nseg-field nseg-field--${variant}`}>
      <div className="nseg-bar" role="group" aria-label={ariaLabel}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              className={`nseg-btn${active ? ' on' : ''}`}
              aria-label={opt.ariaLabel}
              aria-pressed={active}
              onClick={() => onSelectPreset(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
        <button
          type="button"
          className={`nseg-btn${isCustom ? ' on' : ''}`}
          aria-label={customAriaLabel}
          aria-pressed={isCustom}
          aria-expanded={customOpen}
          onClick={onToggleCustom}
        >
          {isCustom ? customValueLabel : 'Khác'}
        </button>
      </div>

      {customOpen && (
        <form className="nseg-custom" onSubmit={onSubmitCustom} noValidate>
          <div className="nseg-custom-inputs">{children}</div>
          <button type="submit" className="nseg-apply">
            Áp dụng
          </button>
          {error && (
            <p className="nseg-err" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
