import type { HTMLAttributes } from 'react';

interface AvatarProps extends HTMLAttributes<HTMLSpanElement> {
  /** chữ cái đầu hoặc ảnh */
  name?: string;
  src?: string;
  size?: number;
}

/** Hình tròn phẳng `--acc`, chữ `--accInk`. */
export function Avatar({ name = '', src, size = 32, className, style, ...rest }: AvatarProps) {
  const ch = (name.trim()[0] || 'B').toUpperCase();
  return (
    <span className={`u-avatar${className ? ' ' + className : ''}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.44), ...style }} {...rest}>
      {src ? <img src={src} alt="" /> : ch}
    </span>
  );
}
