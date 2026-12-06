import { useId } from 'react';

const N_PATH = 'M23 81 L23 39 L61 77 L61 41';

/** Hình vẽ logo Nhịp trong hệ tọa độ 100×100 (khớp public/brand/nhip-mark.svg, do scripts/gen_brand_icons.py sinh). */
export function NhipMarkShapes({ clipId }: { clipId: string }) {
  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <rect width="100" height="100" rx="22" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="100" height="100" fill="#22C58B" />
        <circle cx="14" cy="10" r="46" fill="#36D29B" />
        <circle cx="96" cy="100" r="34" fill="#1BB07B" />
      </g>
      <path d={N_PATH} transform="translate(2 3)" stroke="#139E6D" strokeWidth="12" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={N_PATH} stroke="#0F2A3D" strokeWidth="12" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M61 37 C52 37 43 30 42 19 C52 19 60 26 61 37Z" fill="#E6FFF3" />
      <path d="M61 37 C61 24 69 14 83 13 C83 27 74 36 61 37Z" fill="#FFFFFF" />
      <path d="M61 36 L77 19 M60 36 L48 24" stroke="#9BE8C6" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  );
}

/** Logo Nhịp: chữ N xanh đậm mọc hai lá trắng trên nền bạc hà bo góc. */
export function NhipMark({ size = 30, className }: { size?: number; className?: string }) {
  const clipId = `nm${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true">
      <NhipMarkShapes clipId={clipId} />
    </svg>
  );
}
