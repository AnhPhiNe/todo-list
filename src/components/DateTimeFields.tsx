import { useEffect, useRef, useState, type InputHTMLAttributes, type Ref } from 'react';
import { fmtClock, fmtDateShort, parseClockLoose, type IsoDate } from '../lib/time';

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
  ref,
  ...rest
}: NativeProps & { value: string; onChange: (value: string) => void; ref?: Ref<HTMLInputElement> }) {
  const [draft, setDraft] = useState(value);
  const [touch] = useState(prefersNativeTimePicker);
  const focused = useRef(false);
  const own = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);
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
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      lang="vi"
      maxLength={5}
      placeholder={placeholder ?? 'hh:mm'}
      className={'vi-time' + (className ? ' ' + className : '')}
      value={draft}
      onFocus={(e) => {
        focused.current = true;
        rest.onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.currentTarget.value;
        setDraft(raw);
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
  );
}
