import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/icons';

export type ButtonVariant = 'primary' | 'text' | 'quiet';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** biểu tượng đứng trước chữ */
  icon?: IconName;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
  /** việc đang chạy: khóa nút, giữ nguyên bề rộng, gợn sóng ở đáy */
  dang?: boolean;
  /** chữ thay vào lúc đang chạy, ví dụ "Đang lưu…" */
  chuDang?: string;
}

/**
 * Nút phẳng theo mockup Bên hồ chiều.
 * primary: khối `--acc`; text: chữ kèm biểu tượng, không nền; quiet: khối viền mảnh màu nhấn.
 */
export function Button({ variant = 'primary', icon, className, children, type = 'button', dang = false, chuDang, disabled, ...rest }: ButtonProps) {
  return (
    <button type={type} className={`u-btn u-btn--${variant}${className ? ' ' + className : ''}`} disabled={disabled || dang} aria-busy={dang || undefined} {...rest}>
      {icon && <Icon name={icon} />}
      {chuDang ? (
        <span className="u-hai">
          <span style={dang ? { visibility: 'hidden' } : undefined}>{children}</span>
          <span style={dang ? undefined : { visibility: 'hidden' }}>{chuDang}</span>
        </span>
      ) : (
        children
      )}
    </button>
  );
}
