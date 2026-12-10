import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { fmtClock, fmtDateShort, parseClockLoose, type IsoDate } from '../lib/time';

export interface TimeOption {
  value: string;
  label: string;
  hint?: string;
}

type NativeProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'defaultValue'>;

/**
 * Ô chọn ngày hiển thị kiểu Việt (mặc định "T2 7/12", có năm khi khác năm), không phụ thuộc locale trình duyệt.
 * Bên dưới vẫn là <input type="date"> để dùng bộ chọn ngày của máy; chữ của ô gốc được giấu, chữ app định dạng nằm đè lên (CSS ::after).
 */
export function DateInput({
  value,
  onChange,
  format = fmtDateShort,
  placeholder = 'Chọn ngày',
  className,
  wrapClassName,
  ref,
  ...rest
}: NativeProps & {
  value: IsoDate | '';
  onChange: (value: IsoDate | '') => void;
  format?: (iso: IsoDate) => string;
  placeholder?: string;
  wrapClassName?: string;
  ref?: Ref<HTMLInputElement>;
}) {
  const own = useRef<HTMLInputElement | null>(null);
  const open = () => {
    const el = own.current;
    if (!el || el.disabled || el.readOnly) return;
    try {
      el.showPicker?.();
    } catch {
      /* trình duyệt không cho mở (vd. không do người dùng bấm): để ô gốc tự xử lý */
    }
  };
  return (
    // chữ hiển thị nằm ở ::after (attr(data-text)) chứ không phải nút chữ, để không lẫn vào tên nhãn <label> bao ngoài
    <span className={'vi-date' + (value ? '' : ' vi-ph') + (wrapClassName ? ' ' + wrapClassName : '')} data-text={value ? format(value) : placeholder}>
      <input
        {...rest}
        ref={(el) => {
          own.current = el;
          if (typeof ref === 'function') ref(el);
          else if (ref) (ref as { current: HTMLInputElement | null }).current = el;
        }}
        type="date"
        lang="vi"
        className={className}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        onClick={(e) => {
          rest.onClick?.(e);
          open();
        }}
        onKeyDown={(e) => {
          rest.onKeyDown?.(e);
          // Space mở bộ chọn ngày; Enter để nguyên cho biểu mẫu (lưu)
          if (!e.defaultPrevented && e.key === ' ') {
            e.preventDefault();
            open();
          }
        }}
      />
    </span>
  );
}

/** Máy cảm ứng (điện thoại, máy tính bảng): dùng bộ chọn giờ của máy thay cho bàn phím số. */
function prefersNativeTimePicker(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

/**
 * Ô giờ 24 giờ ("14:30"). Giá trị ra luôn là "HH:MM" hoặc "".
 * - Máy có chuột: ô chữ, gõ tay được "1430", "9h", "9:30". Không dùng <input type="time"> vì ô gốc theo locale
 *   trình duyệt (Chrome tiếng Anh hiện SA/CH, AM/PM).
 * - Máy cảm ứng: <input type="time"> để mở đồng hồ/bánh xe chọn giờ của máy (bàn phím số không có dấu ":"),
 *   chữ của ô gốc được giấu và chữ 24 giờ của app nằm đè lên như DateInput.
 */
export function TimeInput({
  value,
  onChange,
  className,
  placeholder,
  options,
  alignEnd,
  ref,
  ...rest
}: NativeProps & {
  value: string;
  onChange: (value: string) => void;
  options?: TimeOption[];
  alignEnd?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  const [draft, setDraft] = useState(value);
  const [touch] = useState(prefersNativeTimePicker);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hiIdx, setHiIdx] = useState(-1);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const focused = useRef(false);
  const own = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  const hasMenu = !touch && Boolean(options?.length) && !rest.disabled && !rest.readOnly;

  useLayoutEffect(() => {
    if (!menuOpen || !hasMenu || !own.current) {
      setMenuPos(null);
      return;
    }
    const updatePos = () => {
      const el = own.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const menuW = Math.max(r.width, alignEnd ? 176 : 148);
      const menuH = 224;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rawLeft = alignEnd ? r.right - menuW : r.left;
      const left = Math.max(8, Math.min(rawLeft, vw - menuW - 8));
      const below = vh - r.bottom;
      const top = below < menuH + 10 && r.top > menuH + 10 ? Math.max(8, r.top - menuH - 6) : r.bottom + 6;
      setMenuPos({ left, top, width: menuW });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [menuOpen, hasMenu, alignEnd]);

  useEffect(() => {
    if (!menuOpen || !menuRef.current) return;
    const active = menuRef.current.querySelector<HTMLElement>('.vi-time-opt.on');
    active?.scrollIntoView?.({ block: 'center' });
  }, [menuOpen]);

  const pickOption = (opt: TimeOption) => {
    setDraft(opt.value);
    if (opt.value !== value) onChange(opt.value);
    setMenuOpen(false);
    setHiIdx(-1);
  };

  if (touch) {
    const open = () => {
      const el = own.current;
      if (!el || el.disabled || el.readOnly) return;
      try {
        el.showPicker?.();
      } catch {
        /* trình duyệt không cho mở: để ô gốc tự xử lý */
      }
    };
    return (
      <span className={'vi-date vi-clock' + (value ? '' : ' vi-ph')} data-text={value || placeholder || '--:--'}>
        <input
          {...rest}
          ref={(el) => {
            own.current = el;
            if (typeof ref === 'function') ref(el);
            else if (ref) (ref as { current: HTMLInputElement | null }).current = el;
          }}
          type="time"
          lang="vi"
          className={'vi-time' + (className ? ' ' + className : '')}
          value={value}
          onChange={(e) => onChange(e.currentTarget.value)}
          onClick={(e) => {
            rest.onClick?.(e);
            open();
          }}
        />
      </span>
    );
  }
  return (
    <>
      <input
        {...rest}
        ref={(el) => {
          own.current = el;
          if (typeof ref === 'function') ref(el);
          else if (ref) (ref as { current: HTMLInputElement | null }).current = el;
        }}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        lang="vi"
        maxLength={5}
        placeholder={placeholder ?? 'hh:mm'}
        className={'vi-time' + (className ? ' ' + className : '')}
        value={draft}
        aria-expanded={hasMenu ? menuOpen : undefined}
        aria-haspopup={hasMenu ? 'listbox' : undefined}
        onFocus={(e) => {
          focused.current = true;
          if (hasMenu) {
            setMenuOpen(true);
            setHiIdx(-1);
          }
          rest.onFocus?.(e);
        }}
        onClick={(e) => {
          if (hasMenu) setMenuOpen(true);
          rest.onClick?.(e);
        }}
        onKeyDown={(e) => {
          if (hasMenu && menuOpen && options) {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setMenuOpen(false);
              setHiIdx(-1);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHiIdx((cur) => {
                const startIdx = cur < 0 ? Math.max(0, options.findIndex((o) => o.value === value)) : cur + 1;
                return Math.min(options.length - 1, startIdx);
              });
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHiIdx((cur) => {
                const startIdx = cur < 0 ? Math.max(0, options.findIndex((o) => o.value === value)) : cur - 1;
                return Math.max(0, startIdx);
              });
              return;
            }
            if (e.key === 'Enter' && hiIdx >= 0 && options[hiIdx]) {
              e.preventDefault();
              pickOption(options[hiIdx]);
              return;
            }
          }
          rest.onKeyDown?.(e);
        }}
        onChange={(e) => {
          const raw = e.currentTarget.value;
          setDraft(raw);
          setHiIdx(-1);
          if (!raw.trim()) {
            if (value) onChange('');
            return;
          }
          // chỉ báo ra ngoài khi đã gõ đủ phút ("14:30", "1430"); "9" hay "9h" chờ tới lúc rời ô
          if (!/^\s*(\d{1,2}[:h.]\d{2}|\d{3,4})\s*$/i.test(raw)) return;
          const m = parseClockLoose(raw);
          if (m !== null) {
            const v = fmtClock(m);
            if (v !== value) onChange(v);
          }
        }}
        onBlur={(e) => {
          focused.current = false;
          setMenuOpen(false);
          setHiIdx(-1);
          const m = parseClockLoose(draft);
          if (m === null) setDraft(draft.trim() ? value : '');
          else {
            const v = fmtClock(m);
            setDraft(v);
            if (v !== value) onChange(v);
          }
          rest.onBlur?.(e);
        }}
      />
      {menuOpen &&
        hasMenu &&
        menuPos &&
        options &&
        createPortal(
          <div
            ref={menuRef}
            className="vi-time-pop"
            data-dialog-portal="true"
            role="listbox"
            aria-label={rest['aria-label'] ? `Chọn ${rest['aria-label'].toLowerCase()}` : 'Chọn giờ'}
            style={{ left: menuPos.left, top: menuPos.top, width: menuPos.width }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {options.map((opt, idx) => {
              const selected = opt.value === value;
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`vi-time-opt${selected ? ' on' : ''}${idx === hiIdx ? ' hi' : ''}`}
                  onClick={() => pickOption(opt)}
                >
                  <span>{opt.label}</span>
                  {opt.hint && <span className="vi-time-opt-dur">{opt.hint}</span>}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
