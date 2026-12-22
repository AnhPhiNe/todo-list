import type { ReactNode } from 'react';

const MOUTHS = ['M6 14.2q4-2.8 8 0', 'M6.5 13.5q3.5-1.2 7 0', 'M6.5 13h7', 'M6 12q4 3 8 0', 'M5.5 11.4q4.5 4.8 9 0'];

/** Gương mặt trong quả cầu cảm xúc. */
export function MoodFace({ mood }: { mood: number }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="7" cy="8" r="1.25" fill="#1C2434" />
      <circle cx="13" cy="8" r="1.25" fill="#1C2434" />
      <path d={MOUTHS[mood] ?? MOUTHS[2]} stroke="#1C2434" strokeWidth="1.65" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Biểu tượng nét mảnh dùng riêng trong trang này. */
export function Glyph({ d, size = 14 }: { d: ReactNode; size?: number }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: size, height: size }}>
      {d}
    </svg>
  );
}

export const LOCK = (
  <>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 018 0v4" />
  </>
);
export const CAL = (
  <>
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </>
);
export const BOOK = (
  <>
    <path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z" />
    <path d="M4 19V5M9 7h6" />
  </>
);

/** Mặt cười nét mảnh của Nhật ký (5 mức, 0 mệt ... 4 tuyệt). Màu theo `currentColor`. */
const EYES = (
  <>
    <circle cx="12.6" cy="15" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="23.4" cy="15" r="1.4" fill="currentColor" stroke="none" />
  </>
);
const FACES: ReactNode[] = [
  <>
    <path d="M10.5 15.2q2.5 2.4 5 0M20.5 15.2q2.5 2.4 5 0" />
    <path d="M13 26q5-4.2 10 0" />
  </>,
  <>
    {EYES}
    <path d="M13 25.8q5-2.8 10 0" />
  </>,
  <>
    {EYES}
    <path d="M13 24.5h10" />
  </>,
  <>
    {EYES}
    <path d="M12.5 23q5.5 4.2 11 0" />
  </>,
  <>
    <path d="M10.5 16.2q2.5-3.8 5 0M20.5 16.2q2.5-3.8 5 0" />
    <path d="M11.5 21.6q6.5 8.4 13 0Z" />
  </>,
];

export function Face({ mood }: { mood: number }) {
  return (
    <svg className="fc" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="16.4" />
      {FACES[mood] ?? FACES[2]}
    </svg>
  );
}

export const NEXT = <path d="M9 6l6 6-6 6" />;
export const CHEV = <path d="M6 9l6 6 6-6" />;
export const BACK = <path d="M15 6l-6 6 6 6" />;
export const EDIT = <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />;
