import { useRef, type KeyboardEvent } from 'react';
import { PALETTE } from '../lib/palette';

interface SwatchesProps {
  /** màu đang chọn (mã hex) */
  value: string | undefined;
  onChange: (hex: string) => void;
  'aria-label': string;
}

/** 6 ô màu nhận diện; ô đang chọn có dấu ✓. role=radiogroup, mũi tên đổi ô. */
export function Swatches({ value, onChange, ...rest }: SwatchesProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const cur = PALETTE.findIndex((p) => p.hex.toLowerCase() === value?.toLowerCase());
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = PALETTE.length;
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + n - 1) % n : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(PALETTE[next].hex);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={rest['aria-label']} className="u-sw">
      {PALETTE.map((p, i) => {
        const on = i === cur;
        return (
          <button
            key={p.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={p.ten}
            title={p.ten}
            tabIndex={on || (cur < 0 && i === 0) ? 0 : -1}
            className="u-sw-i"
            style={{ ['--sw' as string]: p.hex }}
            onClick={() => onChange(p.hex)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {on && (
              <svg viewBox="0 0 24 24" aria-hidden="true" className="u-sw-ck">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}
