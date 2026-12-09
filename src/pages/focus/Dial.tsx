import { useId } from 'react';
import './dial.css';

const CX = 154;
const R = 130;
const C = 2 * Math.PI * R;

/** 12 vạch giờ gọn mắt, dễ nhìn cả trên màn hình nhỏ. */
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
    o: major ? 0.62 : 0.34,
  };
});

const SPARK_ANGLES = [15, 60, 105, 150, 195, 240, 285, 330];

/** Vòng đồng hồ kính sâu: ánh sáng dịu theo cung tiến độ và hạt sáng dẫn đầu thở nhẹ khi đang chạy. */
export function Dial({ frac, brk, running = false, paused = false }: { frac: number; brk: boolean; running?: boolean; paused?: boolean }) {
  const id = useId();
  const clamped = Math.max(0, Math.min(1, frac));
  const dashOff = C * (1 - clamped);
  const ang = -Math.PI / 2 + clamped * Math.PI * 2;
  const lx = +(CX + R * Math.cos(ang)).toFixed(1);
  const ly = +(CX + R * Math.sin(ang)).toFixed(1);
  const showLead = clamped > 0.004 && clamped < 0.998;
  const smooth = running && clamped < 0.999;

  return (
    <svg className={'dial' + (running ? ' is-run' : '') + (paused ? ' is-pause' : '')} viewBox="0 0 308 308" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={brk ? '#E2FFF1' : '#FFF4D8'} />
          <stop offset="100%" stopColor={brk ? '#6FDFA8' : '#EAB974'} />
        </linearGradient>
        <linearGradient id={id + '-face'} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(24,42,74,0.82)" />
          <stop offset="100%" stopColor="rgba(11,20,38,0.92)" />
        </linearGradient>
        <filter id={id + '-glow'} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* Mặt đồng hồ kính đêm sâu hài hòa nền trời */}
      <circle cx={CX} cy={CX} r="118" fill={`url(#${id}-face)`} stroke="rgba(255,255,255,0.12)" strokeWidth="1.2" />
      <g stroke="rgba(186,210,238,0.85)" strokeLinecap="round">
        {TICKS.map((t, i) => (
          <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth={t.w} opacity={t.o} />
        ))}
      </g>
      {/* Rãnh kính mờ */}
      <circle cx={CX} cy={CX} r={R} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="8" />
      {/* Cung sáng tiến độ trôi êm có hào quang dịu */}
      <circle
        className={'dial-arc' + (smooth ? ' smooth' : '')}
        cx={CX}
        cy={CX}
        r={R}
        fill="none"
        stroke={`url(#${id})`}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={C.toFixed(1)}
        strokeDashoffset={dashOff.toFixed(1)}
        opacity={clamped > 0.002 ? (paused ? 0.58 : 1) : 0}
        filter={`url(#${id}-glow)`}
        transform={`rotate(-90 ${CX} ${CX})`}
      />
      {/* Hạt sáng dẫn đầu thở dịu khi đang chạy */}
      {showLead && (
        <g className="dial-lead">
          <circle className="dial-lead-halo" cx={lx} cy={ly} r="10.5" fill={brk ? 'rgba(124,227,176,0.34)' : 'rgba(255,222,148,0.38)'} />
          <circle cx={lx} cy={ly} r="4.6" fill={brk ? '#E8FFF4' : '#FFF9E6'} />
        </g>
      )}
    </svg>
  );
}

/** Vòng sáng tỏa kèm 8 tia sao nở nhẹ (~1 giây) khi hoàn thành một phiên tập trung. */
export function FocusBurst({ brk = false }: { brk?: boolean }) {
  return (
    <div className={'fc-burst-wrap' + (brk ? ' brk' : '')} aria-hidden="true">
      <i className="fc-burst-ring" />
      <div className="fc-sparks">
        {SPARK_ANGLES.map((ang, i) => (
          <span
            key={ang}
            className="fc-spark"
            style={{ ['--ang' as string]: `${ang}deg`, ['--dist' as string]: `${22 + (i % 2) * 14}px` } as React.CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}
