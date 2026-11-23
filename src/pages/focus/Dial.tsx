const CX = 154;
const R = 130;
const C = 2 * Math.PI * R;

/** 60 vạch mảnh quanh mặt đồng hồ (tính một lần). */
const TICKS = Array.from({ length: 60 }, (_, i) => {
  const a = (i * 6 * Math.PI) / 180;
  const major = i % 5 === 0;
  const r1 = major ? 143 : 145.5;
  const r2 = 150;
  return {
    x1: +(CX + r1 * Math.cos(a)).toFixed(1),
    y1: +(CX + r1 * Math.sin(a)).toFixed(1),
    x2: +(CX + r2 * Math.cos(a)).toFixed(1),
    y2: +(CX + r2 * Math.sin(a)).toFixed(1),
    w: major ? 1.6 : 1,
    o: major ? 0.5 : 0.24,
  };
});

/** Vòng đồng hồ: phần sáng là thời gian còn lại, có điểm sáng dẫn đầu. */
export function Dial({ frac, brk }: { frac: number; brk: boolean }) {
  const ang = -Math.PI / 2 + frac * Math.PI * 2;
  const lx = +(CX + R * Math.cos(ang)).toFixed(1);
  const ly = +(CX + R * Math.sin(ang)).toFixed(1);
  return (
    <svg className="dial" viewBox="0 0 308 308" aria-hidden="true">
      <defs>
        <linearGradient id="fc-work" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF2C2" />
          <stop offset="52%" stopColor="#FFD27A" />
          <stop offset="100%" stopColor="#F29B44" />
        </linearGradient>
        <linearGradient id="fc-brk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C8FCE4" />
          <stop offset="100%" stopColor="#5FD49A" />
        </linearGradient>
      </defs>
      <g stroke="rgba(255,255,255,.16)" strokeLinecap="round">
        {TICKS.map((t, i) => (
          <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth={t.w} opacity={t.o} />
        ))}
      </g>
      <circle cx={CX} cy={CX} r={R} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="9" />
      <circle
        cx={CX}
        cy={CX}
        r={R}
        fill="none"
        stroke={brk ? 'url(#fc-brk)' : 'url(#fc-work)'}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${(C * frac).toFixed(1)} ${C.toFixed(1)}`}
        opacity={frac > 0.002 ? 1 : 0}
        transform={`rotate(-90 ${CX} ${CX})`}
      />
      <circle cx={lx} cy={ly} r="11" fill={brk ? '#9BF0C6' : '#FFD27A'} opacity=".26" />
      <circle cx={lx} cy={ly} r="5" fill={brk ? '#E6FFF3' : '#FFF7DA'} />
    </svg>
  );
}
