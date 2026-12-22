import { useId } from 'react';

const N_PATH = 'M17 77V44C17 19 37 17 44.5 38L53 62C60 82 83 80 83 55V25';
const WATER = 'M-6 60q14-6 28 0t28 0t28 0t28 0V104H-6z';
const NET = { d: N_PATH, fill: 'none', strokeWidth: 12.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/**
 * Hình vẽ logo Nhịp trong hệ tọa độ 100×100: chữ N là con sóng, mặt trời nằm trong lòng sóng, chân chữ ngả màu dưới mặt hồ.
 * Khớp public/brand/nhip-mark.svg, do scripts/gen_brand_icons.py sinh.
 */
export function NhipMarkShapes({ clipId }: { clipId: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${clipId}t`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
          <stop offset="0" stopColor="#2f2869" />
          <stop offset=".34" stopColor="#8f4a80" />
          <stop offset=".6" stopColor="#f6a878" />
        </linearGradient>
        <linearGradient id={`${clipId}n`} gradientUnits="userSpaceOnUse" x1="0" y1="57" x2="0" y2="100">
          <stop offset="0" stopColor="#40388a" />
          <stop offset="1" stopColor="#171a48" />
        </linearGradient>
        <clipPath id={clipId}>
          <rect width="100" height="100" rx="22.5" />
        </clipPath>
        <clipPath id={`${clipId}w`}>
          <path d={WATER} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="100" height="100" fill={`url(#${clipId}t)`} />
        <path d={WATER} fill={`url(#${clipId}n)`} />
      </g>
      <circle cx="64" cy="32" r="17" fill="#ffd694" opacity=".22" />
      <circle cx="64" cy="32" r="9.5" fill="#ffd694" />
      <path {...NET} stroke="#fff6e8" />
      <g clipPath={`url(#${clipId}w)`}>
        <path {...NET} stroke="#ffc9a3" />
      </g>
    </>
  );
}

/** Logo Nhịp đủ nền, bo góc như biểu tượng app. */
export function NhipMark({ size = 30, className }: { size?: number; className?: string }) {
  const clipId = `nm${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true">
      <NhipMarkShapes clipId={clipId} />
    </svg>
  );
}

/** Bản không nền cho đầu trang, đứng cạnh chữ "Nhịp": màu lấy từ CSS nơi dùng. */
export function NhipGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="8 13 84 74" className={className} aria-hidden="true">
      <path {...NET} stroke="#fff3e0" />
      <circle cx="64" cy="32" r="9.5" fill="currentColor" />
    </svg>
  );
}
