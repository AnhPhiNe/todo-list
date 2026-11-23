import type { CSSProperties } from 'react';

/** Ngọn lửa của chuỗi ngày. */
export function Flame({ dim }: { dim?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" style={dim ? { opacity: 0.35 } : undefined}>
      <path d="M12 2c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-4 2-5 0 2 1 3 2 3 0-3-1-6 1-9z" fill="#FFB45C" />
    </svg>
  );
}

export function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

export const WN = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
export const WL = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'] as const;

export const colorVar = (c: string): CSSProperties => ({ ['--c' as string]: c }) as CSSProperties;

/** "2026-11-22" -> "22/11" */
export const dm = (iso: string) => `${+iso.slice(8, 10)}/${+iso.slice(5, 7)}`;
