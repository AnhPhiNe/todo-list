import type { HTMLAttributes } from 'react';

/** Đánh dấu ngày hôm nay: khối phẳng `--acc`, bo 10, chữ `--accInk`. */
export function DayMark({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={`u-daymark${className ? ' ' + className : ''}`} {...rest}>
      {children}
    </span>
  );
}
