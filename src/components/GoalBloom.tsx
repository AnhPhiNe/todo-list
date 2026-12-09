import './goal-bloom.css';

interface Petal {
  dx: number;
  dy: number;
  rot: number;
  delay: number;
  kind: 'petal' | 'mote';
  tone: 'mint' | 'gold' | 'accent';
}

const PETALS: readonly Petal[] = [
  { dx: -56, dy: -34, rot: -38, delay: 0, kind: 'petal', tone: 'mint' },
  { dx: -22, dy: -52, rot: -14, delay: 30, kind: 'mote', tone: 'gold' },
  { dx: 18, dy: -54, rot: 16, delay: 15, kind: 'petal', tone: 'accent' },
  { dx: 54, dy: -36, rot: 42, delay: 45, kind: 'petal', tone: 'mint' },
  { dx: 64, dy: 4, rot: 72, delay: 25, kind: 'mote', tone: 'gold' },
  { dx: 36, dy: 34, rot: 118, delay: 50, kind: 'petal', tone: 'gold' },
  { dx: -38, dy: 32, rot: -115, delay: 40, kind: 'petal', tone: 'accent' },
  { dx: -64, dy: 6, rot: -74, delay: 20, kind: 'mote', tone: 'mint' },
];

/** Nhịp nở hoa & đốm sáng nhẹ (Nhịp-native, chỉ GPU transform/opacity) khi hoàn thành mục tiêu. */
export function GoalBloom({ color }: { color: string }) {
  return (
    <span className="gbloom" aria-hidden="true" style={{ ['--gb-c' as string]: color }}>
      <span className="gbloom-ring" />
      {PETALS.map((p, i) => (
        <svg
          key={i}
          className={`gbloom-p ${p.kind} ${p.tone}`}
          viewBox="0 0 16 16"
          width={p.kind === 'petal' ? 14 : 9}
          height={p.kind === 'petal' ? 14 : 9}
          style={{
            ['--dx' as string]: `${p.dx}px`,
            ['--dy' as string]: `${p.dy}px`,
            ['--rot' as string]: `${p.rot}deg`,
            animationDelay: `${p.delay}ms`,
          }}
        >
          {p.kind === 'petal' ? (
            <path d="M8 1.5C11.2 4.2 12 8.2 8 14.5C4 8.2 4.8 4.2 8 1.5Z" fill="currentColor" />
          ) : (
            <circle cx="8" cy="8" r="4.5" fill="currentColor" />
          )}
        </svg>
      ))}
    </span>
  );
}
