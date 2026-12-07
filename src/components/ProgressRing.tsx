import { useId, type ReactNode } from 'react';
import './progress-ring.css';

interface Props {
  /** 0..100 */
  pct: number;
  size?: number;
  stroke?: number;
  /** màu cung tiến độ (mặc định xanh mạ non); đưa hai màu để tô chuyển sắc */
  color?: string | [string, string];
  /** nội dung giữa vòng (số lớn) */
  children?: ReactNode;
  className?: string;
  /** câu đầy đủ cho trình đọc màn hình; bỏ trống khi phần tử cha đã có nhãn */
  label?: string;
}

/** Vòng tiến độ nhỏ: rãnh mờ + cung màu, đầu cung bo tròn. */
export function ProgressRing({ pct, size = 56, stroke = 6, color = '#7CE3B0', children, className, label }: Props) {
  const gid = useId().replace(/:/g, '');
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  const grad = Array.isArray(color);
  return (
    <span
      className={'pring' + (className ? ' ' + className : '')}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {grad && (
          <defs>
            <linearGradient id={`pr${gid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={color[0]} />
              <stop offset="1" stopColor={color[1]} />
            </linearGradient>
          </defs>
        )}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.13)" strokeWidth={stroke} />
        {p > 0 && (
          <circle
            className="pring-arc"
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={grad ? `url(#pr${gid})` : color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(c * p) / 100} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      {children !== undefined && <span className="pring-in">{children}</span>}
    </span>
  );
}
