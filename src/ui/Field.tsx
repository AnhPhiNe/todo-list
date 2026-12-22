import { useId, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react';
import { isRealEnter } from '../lib/keys';

export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

interface FieldProps {
  label: string;
  /** hiện "· không bắt buộc" sau nhãn */
  optional?: boolean;
  error?: string;
  hint?: string;
  children: (control: FieldControlProps) => ReactNode;
  className?: string;
}

/** Nhãn ở trên, tag "· không bắt buộc", ô nhập phẳng, lỗi ở dưới. Ô nhập nhận thuộc tính qua `children(control)`. */
export function Field({ label, optional, error, hint, children, className }: FieldProps) {
  const id = useId();
  const msgId = `${id}-m`;
  const describedBy = error || hint ? msgId : undefined;
  return (
    <div className={`u-field${error ? ' u-field--err' : ''}${className ? ' ' + className : ''}`}>
      <label htmlFor={id} className="u-field-l">
        {label}
        {optional && <span className="u-field-opt"> · không bắt buộc</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, ...(error ? { 'aria-invalid': true as const } : {}) })}
      {(error || hint) && (
        <p id={msgId} className={error ? 'u-field-e' : 'u-field-h'} role={error ? 'alert' : undefined}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

type EnterProps = { onEnter?: () => void };

/** Ô nhập một dòng. `onEnter` chỉ chạy với Enter thật (không phải Enter chốt chữ của bộ gõ tiếng Việt). */
export function Input({ onEnter, onKeyDown, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & EnterProps & { ref?: Ref<HTMLInputElement> }) {
  return (
    <input
      className={`u-input${className ? ' ' + className : ''}`}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        onKeyDown?.(e);
        if (!e.defaultPrevented && onEnter && isRealEnter(e)) {
          e.preventDefault();
          onEnter();
        }
      }}
      {...rest}
    />
  );
}

/** Ô nhập nhiều dòng; Enter xuống dòng, Ctrl/Cmd+Enter gọi `onEnter`. */
export function Textarea({ onEnter, onKeyDown, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & EnterProps) {
  return (
    <textarea
      className={`u-input u-input--area${className ? ' ' + className : ''}`}
      onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
        onKeyDown?.(e);
        if (!e.defaultPrevented && onEnter && isRealEnter(e) && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          onEnter();
        }
      }}
      {...rest}
    />
  );
}
