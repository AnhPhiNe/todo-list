import type { CSSProperties } from 'react';
import { MILESTONES } from '../../lib/habitTrends';

/** Ngọn lửa của chuỗi ngày. */
export function Flame({ dim, className }: { dim?: boolean; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" style={dim ? { opacity: 0.35 } : undefined}>
      <path d="M12 2c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-4 2-5 0 2 1 3 2 3 0-3-1-6 1-9z" fill="#FFB45C" />
    </svg>
  );
}

/** Dấu tích nét mảnh vẽ mượt khi đánh dấu hoàn thành. */
export function Check({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** Mầm lá nhỏ nằm giữa nút tick khi chưa tưới hôm nay. */
export function LeafSprout({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21v-9" />
      <path d="M12 12c0-4-3-6-8-6 0 4 3 6 8 6zM12 14c0-3 2-5 8-5 0 3-2 5-8 5z" />
    </svg>
  );
}

const MOTE_DIRS: ReadonlyArray<readonly [number, number, number, 'mint' | 'gold' | 'label']> = [
  [-26, -18, -35, 'mint'],
  [0, -28, 0, 'gold'],
  [26, -16, 35, 'label'],
  [28, 12, 70, 'gold'],
  [-24, 16, -70, 'label'],
  [8, 26, 120, 'mint'],
];

/** 6 cánh lá nhỏ bung nhẹ quanh nút tick khi chạm mốc chuỗi hoặc đủ số buổi tuần. */
export function BloomMotes({ color, className = 'ck-mote' }: { color: string; className?: string }) {
  return (
    <>
      {MOTE_DIRS.map(([dx, dy, rot, tone], i) => {
        const fill = tone === 'mint' ? '#7CE3B0' : tone === 'gold' ? '#FFD27A' : color;
        return (
          <svg
            key={i}
            className={className}
            viewBox="0 0 12 12"
            aria-hidden="true"
            style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, '--rot': `${rot}deg`, color: fill } as CSSProperties}
          >
            <path d="M6 1C8.4 3.2 9 6.2 6 11C3 6.2 3.6 3.2 6 1Z" fill="currentColor" />
          </svg>
        );
      })}
    </>
  );
}

export const isMilestoneStreak = (s: number) => s > 0 && (MILESTONES as readonly number[]).includes(s);

export const WN = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
export const WL = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'] as const;

export const colorVar = (c: string): CSSProperties => ({ ['--c' as string]: c }) as CSSProperties;

/** "2026-11-22" -> "22/11" */
export const dm = (iso: string) => `${+iso.slice(8, 10)}/${+iso.slice(5, 7)}`;
