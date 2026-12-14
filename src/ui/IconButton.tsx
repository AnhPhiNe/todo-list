import type { ButtonHTMLAttributes } from 'react';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/icons';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  icon: IconName;
  /** bắt buộc: nút chỉ có biểu tượng thì phải có tên cho trình đọc màn hình */
  'aria-label': string;
  round?: boolean;
}

/** Nút chỉ có biểu tượng, tròn hoặc vuông, vùng bấm tối thiểu 40. */
export function IconButton({ icon, round = true, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button type={type} className={`u-ibtn${round ? ' u-ibtn--round' : ''}${className ? ' ' + className : ''}`} {...rest}>
      <Icon name={icon} />
    </button>
  );
}
