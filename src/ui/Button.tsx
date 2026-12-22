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
}

/**
 * Nút phẳng theo mockup Bên hồ chiều.
 * primary: khối `--acc`; text: chữ kèm biểu tượng, không nền; quiet: khối viền mảnh màu nhấn.
 */
export function Button({ variant = 'primary', icon, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={`u-btn u-btn--${variant}${className ? ' ' + className : ''}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
