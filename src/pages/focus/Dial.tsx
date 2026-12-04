import { useId } from 'react';

const CX = 154;
const R = 130;
const C = 2 * Math.PI * R;

/** Twelve marks keep the timer face legible on small screens. */
const TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  const major = i % 3 === 0;
  const r1 = major ? 142 : 146;
  const r2 = 150;
  return {
    x1: +(CX + r1 * Math.cos(a)).toFixed(1),
    y1: +(CX + r1 * Math.sin(a)).toFixed(1),
    x2: +(CX + r2 * Math.cos(a)).toFixed(1),
    y2: +(CX + r2 * Math.sin(a)).toFixed(1),
    w: major ? 1.6 : 1,
    o: major ? 0.65 : 0.4,
  };
});

/** Vòng đồng hồ: phần sáng là thời gian còn lại, có điểm sáng dẫn đầu. */
export function Dial({ frac, brk }: { frac: number; brk: boolean }) {
  const id = useId();
  const ang = -Math.PI / 2 + frac * Math.PI * 2;
  const lx = +(CX + R * Math.cos(ang)).toFixed(1);
  const ly = +(CX + R * Math.sin(ang)).toFixed(1);
  return (
    <svg className="dial" viewBox="0 0 308 308" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={brk ? '#DBFCEF' : '#FFF3D6'} />
          <stop offset="100%" stopColor={brk ? '#7CE3B0' : '#EAC184'} />
        </linearGradient>
        <linearGradient id={id + '-face'} x2="0%" y2="100%">
          <stop offset="0%" stopColor="#203852" />
          <stop offset="100%" stopColor="#101F32" />
        </linearGradient>
      </defs>
      <circle cx={CX} cy={CX} r="120" fill={`url(#${id}-face)`} stroke="#436078" />
      <g stroke="#AEC7DC" strokeLinecap="round">
        {TICKS.map((t, i) => (
          <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth={t.w} opacity={t.o} />
        ))}
      </g>
      <circle cx={CX} cy={CX} r={R} fill="none" stroke="#587088" strokeWidth="8" />
      <circle
        cx={CX}
        cy={CX}
        r={R}
        fill="none"
        stroke={`url(#${id})`}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${(C * frac).toFixed(1)} ${C.toFixed(1)}`}
        opacity={frac > 0.002 ? 1 : 0}
        transform={`rotate(-90 ${CX} ${CX})`}
      />
      {frac > 0.002 && frac < 0.998 && <circle cx={lx} cy={ly} r="4.5" fill={brk ? '#E6FFF3' : '#FFF7DA'} />}
    </svg>
  );
}
