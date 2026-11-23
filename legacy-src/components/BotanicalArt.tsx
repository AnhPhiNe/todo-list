import type { CSSProperties } from 'react';
import type { ClockInfo, Habit, Task } from '../types';
import { getHabitStage, getTodayKey } from '../utils/dates';

export function FlowerCrownGroup({
  sp,
  color,
  cx = 0,
  cy = 0,
  scale = 1,
  showHalo = true,
  glowPrefix = 'm1Glow',
}: {
  sp: number;
  color: string;
  cx?: number;
  cy?: number;
  scale?: number;
  showHalo?: boolean;
  glowPrefix?: string;
}) {
  const s = ((sp % 4) + 4) % 4;
  if (s === 0) {
    return (
      <g className="m1-crown-hover" transform={`translate(${cx} ${cy}) scale(${scale})`}>
        {showHalo && <circle className="m1-halo" r="46" fill={`url(#${glowPrefix}0)`} />}
        {[45, 135, 225, 315].map((a) => (
          <ellipse key={a} cx="0" cy="-21" rx="4.2" ry="7.5" fill="#1e804c" transform={`rotate(${a})`} />
        ))}
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <path key={a} d="M0 -6 C-9.5 -12, -10.5 -27, 0 -31 C10.5 -27, 9.5 -12, 0 -6 Z" fill={color} transform={`rotate(${a})`} />
        ))}
        {[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((a) => (
          <g key={a} transform={`rotate(${a})`}>
            <path d="M0 -5 C-7 -10, -7.8 -21.5, 0 -24.5 C7.8 -21.5, 7 -10, 0 -5 Z" fill={color} />
            <path d="M0 -5 C-6.6 -9.8, -7.2 -20.5, 0 -23.5 C7.2 -20.5, 6.6 -9.8, 0 -5 Z" fill="#ffe8bd" opacity=".42" />
          </g>
        ))}
        <circle r="10.4" fill="#a84710" />
        <circle r="8.6" fill="#ffd34e" />
        {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((a) => (
          <circle key={a} cx="0" cy="-6.4" r="1.45" fill="#fff8de" transform={`rotate(${a})`} />
        ))}
        <circle r="3.4" fill="#e08914" />
        <circle cx="-1.5" cy="-1.5" r="1.4" fill="#fff8de" opacity=".85" />
      </g>
    );
  }
  if (s === 1) {
    return (
      <g className="m1-crown-hover" transform={`translate(${cx} ${cy}) scale(${scale})`}>
        {showHalo && <circle className="m1-halo" r="48" fill={`url(#${glowPrefix}1)`} />}
        <g transform="translate(0 10) scale(.76)">
          <path d="M-2 14 C-22 14, -33 2, -29 -10 C-16 -11, -6 -1, -2 14 Z" fill={color} />
          <path d="M-3 12 C-13 5, -21 -2, -26 -8" fill="none" stroke="#a7e8be" strokeWidth="1.4" strokeLinecap="round" opacity=".68" />
          <path d="M2 13 C22 13, 33 1, 29 -11 C16 -12, 6 -2, 2 13 Z" fill="#2ea866" />
          <path d="M3 11 C13 4, 21 -3, 26 -9" fill="none" stroke="#d5f7e2" strokeWidth="1.4" strokeLinecap="round" opacity=".68" />
        </g>
        <g transform="translate(0 -5)">
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => (
            <path key={a} d="M0 -8 C-4.2 -16, -3.8 -26.5, 0 -31.5 C3.8 -26.5, 4.2 -16, 0 -8 Z" fill="#f5b82e" transform={`rotate(${a})`} />
          ))}
          {[15, 45, 75, 105, 135, 165, 195, 225, 255, 285, 315, 345].map((a) => (
            <path key={a} d="M0 -7 C-3.2 -14, -2.8 -21.5, 0 -25 C2.8 -21.5, 3.2 -14, 0 -7 Z" fill="#ffe77a" transform={`rotate(${a})`} />
          ))}
          <circle r="11.2" fill={color} />
          <circle r="9.2" fill="#8c4314" />
          <circle r="6.4" fill="#c96b1c" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <circle key={a} cx="0" cy="-5.2" r="1.35" fill="#ffe388" transform={`rotate(${a})`} />
          ))}
          <circle r="1.9" fill="#fff4c4" />
        </g>
      </g>
    );
  }
  if (s === 2) {
    const renderBell = (bx: number, by: number, rot: number, sc: number, k: string) => (
      <g key={k} transform={`translate(${bx} ${by}) rotate(${rot}) scale(${sc})`}>
        <path d="M-5 -12 Q0 -16 5 -12 L0 -7 Z" fill="#1e804c" />
        <path d="M0 -11 C-7 -11, -11.5 -5, -12.5 5.5 C-13 9, -9 10.5, -5.5 8 C-3 10.5, 3 10.5, 5.5 8 C9 10.5, 13 9, 12.5 5.5 C11.5 -5, 7 -11, 0 -11 Z" fill={color} />
        <path d="M0 -9.5 C-4.8 -9.5, -7.8 -4, -8 4.8 C-4.5 7, 4.5 7, 8 4.8 C7.8 -4, 4.8 -9.5, 0 -9.5 Z" fill="#6fd3d9" opacity=".46" />
        <path d="M-6.2 -5.5 C-8.2 -2, -8.8 2, -8.5 5" fill="none" stroke="#d9fbff" strokeWidth="1.7" strokeLinecap="round" opacity=".78" />
        <line x1="0" y1="6.5" x2="0" y2="12.5" stroke="#ffd95e" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="0" cy="13.2" r="2.7" fill="#ffd95e" />
        <circle cx="-.8" cy="12.4" r=".95" fill="#fff8d6" />
      </g>
    );
    return (
      <g className="m1-crown-hover" transform={`translate(${cx} ${cy}) scale(${scale})`}>
        {showHalo && <circle className="m1-halo" r="46" fill={`url(#${glowPrefix}2)`} />}
        <path d="M0 18 C0 -4, -14 -16, -24 -11" fill="none" stroke="#1e804c" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M0 15 C0 -7, 14 -19, 24 -14" fill="none" stroke="#1e804c" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M0 18 V-23" fill="none" stroke="#1c7d4b" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M0 -29 C-3.8 -25, -4 -20, 0 -18 C4 -20, 3.8 -25, 0 -29 Z" fill="#6fd3d9" />
        {renderBell(-24, -2, 16, 0.84, 'l')}
        {renderBell(24, -5, -16, 0.84, 'r')}
        {renderBell(0, -10, 0, 1.06, 'c')}
      </g>
    );
  }
  return (
    <g className="m1-crown-hover" transform={`translate(${cx} ${cy}) scale(${scale})`}>
      {showHalo && <circle className="m1-halo" r="48" fill={`url(#${glowPrefix}3)`} />}
      {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((a) => (
        <path key={`a${a}`} d="M0 -7 C-6.5 -13, -7 -25.5, 0 -31.5 C7 -25.5, 6.5 -13, 0 -7 Z" fill={color} transform={`rotate(${a})`} />
      ))}
      {[18, 54, 90, 126, 162, 198, 234, 270, 306, 342].map((a) => (
        <path key={`b${a}`} d="M0 -6 C-5.2 -11, -5.4 -20.5, 0 -25 C5.4 -20.5, 5.2 -11, 0 -6 Z" fill="#f5b638" transform={`rotate(${a})`} />
      ))}
      {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((a) => (
        <path key={`c${a}`} d="M0 -4.5 C-3.6 -8.5, -3.5 -14.5, 0 -17.5 C3.5 -14.5, 3.6 -8.5, 0 -4.5 Z" fill="#ffe9a3" opacity=".92" transform={`rotate(${a})`} />
      ))}
      <circle r="8.2" fill="#a6470b" />
      <circle r="5.8" fill="#ffd859" />
      <path d="M0 -4.2 L1.1 -1.1 L4.2 0 L1.1 1.1 L0 4.2 L-1.1 1.1 L-4.2 0 L-1.1 -1.1 Z" fill="#fffbe6" />
    </g>
  );
}

export function FlowerCrownStandalone({
  sp,
  color,
  size = 84,
  uid = 'solo',
}: {
  sp: number;
  color: string;
  size?: number;
  uid?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="-52 -52 104 104" aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}0`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#f27a54" stopOpacity=".36" /><stop offset="100%" stopColor="#ffd380" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}1`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#ffe066" stopOpacity=".42" /><stop offset="100%" stopColor="#ffd452" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}2`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#5ecbd4" stopOpacity=".34" /><stop offset="100%" stopColor="#5ecbd4" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}3`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#ffbf47" stopOpacity=".4" /><stop offset="100%" stopColor="#f5a623" stopOpacity="0" /></radialGradient>
      </defs>
      <FlowerCrownGroup sp={sp} color={color} scale={1.15} glowPrefix={uid} />
    </svg>
  );
}

export function StampSvg({ species, fresh = false, rot = 0 }: { species: number; fresh?: boolean; rot?: number }) {
  const sp = ((species % 4) + 4) % 4;
  return (
    <svg
      className={`stamp-svg ${fresh ? 'fresh' : ''}`}
      style={{ '--rot': `${rot}deg` } as CSSProperties}
      viewBox="0 0 44 44"
      aria-hidden="true"
    >
      {sp === 0 && (
        <>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-8.2" rx="4.4" ry="6.6" fill="currentColor" transform={`translate(22 22) rotate(${a})`} />
          ))}
          <circle cx="22" cy="22" r="4" fill="var(--paper)" />
        </>
      )}
      {sp === 1 && (
        <>
          <path d="M22 35V12" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M22 28c-7 0-12-4-13-10 6-1 11 2 13 10z" fill="currentColor" />
          <path d="M22 22c7 0 12-4 13-10-6-1-11 2-13 10z" fill="currentColor" />
        </>
      )}
      {sp === 2 && (
        <>
          <path d="M13.5 34 C13.5 21, 17 11, 24.5 11 C27.2 11, 28 13, 28 15" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M14.5 27 C9.8 26, 7.8 23, 8.2 19.2 C11.8 19.6, 14.5 22.2, 14.5 27 Z" fill="currentColor" />
          <path d="M27.8 14 C22.8 14, 19.4 18.6, 18.6 26.2 C21.5 27.6, 24.5 26, 27.8 27.6 C31 26, 34 27.6, 36.8 26.2 C36 18.6, 32.8 14, 27.8 14 Z" fill="currentColor" />
          <circle cx="27.8" cy="31.2" r="2.3" fill="currentColor" />
        </>
      )}
      {sp === 3 && (
        <>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <path key={a} d="M0 -4 L2.6 -10 L0 -15 L-2.6 -10 Z" fill="currentColor" transform={`translate(22 22) rotate(${a})`} />
          ))}
          <circle cx="22" cy="22" r="5" fill="currentColor" />
          <circle cx="22" cy="22" r="2.5" fill="var(--paper)" />
        </>
      )}
    </svg>
  );
}

export function MiniVineSvg({ cnt, col }: { cnt: number; col: string }) {
  return (
    <svg viewBox="0 0 46 36" aria-hidden="true">
      <path d="M23 34V4" stroke={cnt ? col : 'var(--line2)'} strokeWidth="2" strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const y = +(32 - i * 4.2).toFixed(1);
        const side = i % 2 === 0 ? -1 : 1;
        const on = i < cnt;
        const cx = 23 + side * 6.5;
        return (
          <ellipse
            key={i}
            cx={cx}
            cy={y}
            rx="4.8"
            ry="2.6"
            transform={`rotate(${side * -26} ${cx} ${y})`}
            fill={on ? col : 'var(--line2)'}
            opacity={on ? 1 : 0.55}
          />
        );
      })}
    </svg>
  );
}

export function MiniStemBloomSvg({ fresh = false }: { fresh?: boolean }) {
  return (
    <svg className={`stem-flower ${fresh ? 'fresh' : ''}`} viewBox="-12 -12 24 24" aria-hidden="true">
      {[0, 72, 144, 216, 288].map((a) => (
        <circle key={a} cy="-5.2" r="3.9" fill="var(--leaf)" transform={`rotate(${a})`} />
      ))}
      <circle r="3.4" fill="#ffd84d" />
    </svg>
  );
}

export function SunArcSvg({ clk }: { clk: ClockInfo }) {
  const t = clk.dayPct / 100;
  const sx = (1 - t) * (1 - t) * 18 + 2 * (1 - t) * t * 130 + t * t * 242;
  const sy = (1 - t) * (1 - t) * 54 + 2 * (1 - t) * t * -8 + t * t * 54;

  return (
    <svg className="arc-svg" viewBox="0 0 260 68" aria-label="Vòng cung mặt trời trong ngày">
      <path d="M 18 54 Q 130 -8 242 54" fill="none" stroke="var(--line2)" strokeWidth="2" strokeDasharray="4 5" />
      <line x1="12" y1="54" x2="248" y2="54" stroke="var(--line)" strokeWidth="1.2" />
      {clk.slot === 2 ? (
        <>
          <circle cx={sx.toFixed(1)} cy={sy.toFixed(1)} r="12" fill="#ffe794" opacity=".24" />
          <path
            d={`M${(sx + 2).toFixed(1)} ${(sy - 7).toFixed(1)} A7.5 7.5 0 1 0 ${(sx + 8).toFixed(1)} ${(sy + 3).toFixed(1)} A5.8 5.8 0 0 1 ${(sx + 2).toFixed(1)} ${(sy - 7).toFixed(1)} Z`}
            fill="#f0b649"
          />
        </>
      ) : (
        <>
          <circle cx={sx.toFixed(1)} cy={sy.toFixed(1)} r="13" fill="var(--morn)" opacity=".20" />
          <circle cx={sx.toFixed(1)} cy={sy.toFixed(1)} r="6.5" fill="var(--morn)" />
        </>
      )}
      <text x="18" y="66" textAnchor="middle" fontFamily="DM Sans,sans-serif" fontSize="9.5" fontWeight="700" fill="var(--mute)">05:00</text>
      <text x="130" y="66" textAnchor="middle" fontFamily="DM Sans,sans-serif" fontSize="9.5" fontWeight="700" fill="var(--mute)">12:00</text>
      <text x="242" y="66" textAnchor="middle" fontFamily="DM Sans,sans-serif" fontSize="9.5" fontWeight="700" fill="var(--mute)">23:00</text>
    </svg>
  );
}

const VASE_SLOTS = [
  { dx: -8, h: 98, tilt: -15, col: '#d94826', kind: 0 },
  { dx: 9, h: 106, tilt: 13, col: '#1c7d4b', kind: 1 },
  { dx: -18, h: 86, tilt: -29, col: '#d48418', kind: 2 },
  { dx: 19, h: 88, tilt: 27, col: '#165e6b', kind: 3 },
  { dx: 0, h: 116, tilt: 1, col: '#c94a59', kind: 4 },
  { dx: -26, h: 74, tilt: -40, col: '#238c55', kind: 5 },
  { dx: 27, h: 76, tilt: 38, col: '#e08c14', kind: 6 },
];

export function HarvestVaseSvg({
  tasks,
  lastPoppedTaskId,
  compact = false,
  uid = 'vase',
}: {
  tasks: Task[];
  lastPoppedTaskId?: number | null;
  compact?: boolean;
  uid?: string;
}) {
  const doneTasks = tasks.filter((t) => t.done);
  const allCnt = tasks.length;
  const full = allCnt > 0 && doneTasks.length === allCnt;
  const rem = Math.min(3, Math.max(0, allCnt - doneTasks.length));

  return (
    <svg className={compact ? 'vase-svg vase-compact' : 'vase-svg'} viewBox="0 0 300 236" aria-label="Lọ hoa gốm thu hoạch việc hôm nay">
      <defs>
        <linearGradient id={`${uid}Arch`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--aft-soft)" stopOpacity=".95" />
          <stop offset="100%" stopColor="var(--morn-soft)" stopOpacity=".42" />
        </linearGradient>
        <radialGradient id={`${uid}Glow`} cx="50%" cy="38%" r="52%">
          <stop offset="0%" stopColor="#ffe58f" stopOpacity={full ? '.48' : '.24'} />
          <stop offset="100%" stopColor="#ffe58f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}Body`} x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0%" stopColor="#e39264" />
          <stop offset="48%" stopColor="#d27748" />
          <stop offset="100%" stopColor="#b55d34" />
        </linearGradient>
      </defs>

      <path d="M58 214 V104 A92 92 0 0 1 242 104 V214 Z" fill={`url(#${uid}Arch)`} />
      <circle cx="150" cy="96" r="88" fill={`url(#${uid}Glow)`} />

      <circle className="vase-mote" cx="84" cy="92" r="2.2" fill="#f5be3b" />
      <circle className="vase-mote" style={{ animationDelay: '-1.7s' }} cx="218" cy="84" r="2.6" fill="#f5be3b" />
      <circle className="vase-mote" style={{ animationDelay: '-3.2s' }} cx="110" cy="52" r="1.9" fill="#43c07d" />
      <circle className="vase-mote" style={{ animationDelay: '-2.4s' }} cx="196" cy="118" r="2" fill="#f5be3b" />

      <rect x="22" y="212" width="256" height="10" rx="5" fill="var(--wood)" />
      <rect x="28" y="220" width="244" height="4" rx="2" fill="var(--wood-d)" opacity=".65" />
      <ellipse cx="150" cy="213" rx="56" ry="5.5" fill="rgba(22,45,32,.15)" />

      <ellipse cx="86" cy="211" rx="7" ry="3.2" transform="rotate(-12 86 211)" fill="#d94826" opacity=".78" />
      <ellipse cx="212" cy="210" rx="9" ry="4.5" fill="#95a899" opacity=".82" />
      <ellipse cx="223" cy="211" rx="5.5" ry="3" fill="#c7b293" opacity=".85" />

      <g opacity=".78">
        <path d="M150 150 Q116 112 96 74" fill="none" stroke="#2c8759" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="116" cy="112" rx="7" ry="4" transform="rotate(-38 116 112)" fill="#4db57e" />
        <ellipse cx="105" cy="94" rx="6.5" ry="3.8" transform="rotate(-32 105 94)" fill="#3ea16c" />
        <ellipse cx="97" cy="78" rx="5.5" ry="3.4" transform="rotate(-24 97 78)" fill="#5cc48c" />
        <path d="M150 150 Q186 112 206 78" fill="none" stroke="#2c8759" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="185" cy="112" rx="7" ry="4" transform="rotate(38 185 112)" fill="#4db57e" />
        <ellipse cx="196" cy="95" rx="6.5" ry="3.8" transform="rotate(32 196 95)" fill="#3ea16c" />
        <ellipse cx="204" cy="80" rx="5.5" ry="3.4" transform="rotate(24 204 80)" fill="#5cc48c" />
      </g>

      {VASE_SLOTS.slice(doneTasks.length, doneTasks.length + rem).map((cfg, idx) => {
        const x0 = 150 + cfg.dx * 0.42;
        const y0 = 152;
        const rad = (cfg.tilt * Math.PI) / 180;
        const tx = x0 + Math.sin(rad) * (cfg.h * 0.72);
        const ty = y0 - Math.cos(rad) * (cfg.h * 0.72);
        return (
          <g key={`g-${idx}`} opacity=".30">
            <path d={`M${x0.toFixed(1)} ${y0} L${tx.toFixed(1)} ${ty.toFixed(1)}`} stroke="var(--mute)" strokeWidth="1.8" strokeDasharray="3 4" strokeLinecap="round" />
            <circle cx={tx.toFixed(1)} cy={ty.toFixed(1)} r="4.5" fill="none" stroke="var(--mute)" strokeWidth="1.6" strokeDasharray="2 2" />
          </g>
        );
      })}

      {doneTasks.slice(0, 7).map((t, i) => {
        const cfg = VASE_SLOTS[i];
        const x0 = 150 + cfg.dx * 0.42;
        const y0 = 152;
        const rad = (cfg.tilt * Math.PI) / 180;
        const tx = x0 + Math.sin(rad) * cfg.h;
        const ty = y0 - Math.cos(rad) * cfg.h;
        const cx = x0 + Math.sin(rad) * cfg.h * 0.46;
        const cy = y0 - Math.cos(rad) * cfg.h * 0.56;
        const isFresh = lastPoppedTaskId === t.id;
        const leafSide = cfg.tilt >= 0 ? 1 : -1;

        return (
          <g key={t.id} className={isFresh ? 'vase-stem' : ''}>
            <g className="vase-sway" style={{ animationDelay: `${(-i * 0.65).toFixed(1)}s` }}>
              <path d={`M${x0.toFixed(1)} ${y0} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`} fill="none" stroke="#1e804c" strokeWidth="3.2" strokeLinecap="round" />
              <ellipse
                cx={(cx + leafSide * 8).toFixed(1)}
                cy={(cy + 8).toFixed(1)}
                rx="8.5"
                ry="3.8"
                transform={`rotate(${leafSide * 32} ${(cx + leafSide * 8).toFixed(1)} ${(cy + 8).toFixed(1)})`}
                fill="#2ea866"
              />
              <g transform={`translate(${tx.toFixed(1)} ${ty.toFixed(1)})`}>
                {cfg.kind === 0 && (
                  <>
                    {[0, 60, 120, 180, 240, 300].map((a) => <ellipse key={a} cy="-8.5" rx="4.8" ry="8" fill={cfg.col} transform={`rotate(${a})`} />)}
                    <circle r="5.5" fill="#ffd84d" />
                    <circle cx="-1.5" cy="-1.5" r="1.6" fill="#fff6cc" />
                  </>
                )}
                {cfg.kind === 1 && (
                  <>
                    {[0, 72, 144, 216, 288].map((a) => <circle key={a} cy="-7.2" r="5.6" fill="#ffe17d" transform={`rotate(${a})`} />)}
                    <circle r="5" fill={cfg.col} />
                    <circle r="2" fill="#fff6cc" />
                  </>
                )}
                {cfg.kind === 2 && (
                  <>
                    <path d="M-10 3 C-12 -10, 0 -17, 0 -17 C0 -17, 12 -10, 10 3 C6 7, -6 7, -10 3 Z" fill={cfg.col} />
                    <path d="M-5 1 C-6 -8, 0 -13, 0 -13 C0 -13, 6 -8, 5 1 Z" fill="#ffd966" opacity=".82" />
                  </>
                )}
                {cfg.kind === 3 && (
                  <>
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                      <ellipse key={a} cy="-8" rx="3.2" ry="7" fill={cfg.col} opacity={a % 90 === 0 ? 1 : 0.76} transform={`rotate(${a})`} />
                    ))}
                    <circle r="4.8" fill="#ffd84d" />
                  </>
                )}
                {cfg.kind === 4 && (
                  <>
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <circle key={a} cy="-8.2" r="5.4" fill={cfg.col} opacity=".88" transform={`rotate(${a})`} />)}
                    {[22, 94, 166, 238, 310].map((a) => <circle key={a} cy="-4.5" r="4.4" fill="#f58fa0" transform={`rotate(${a})`} />)}
                    <circle r="4.5" fill="#ffe07d" />
                  </>
                )}
                {cfg.kind === 5 && (
                  <>
                    <circle cx="0" cy="-10" r="4.5" fill="#fff6e0" stroke={cfg.col} strokeWidth="1.4" />
                    <circle cx="-6" cy="-4" r="4" fill="#fff6e0" stroke={cfg.col} strokeWidth="1.4" />
                    <circle cx="6" cy="-4" r="4" fill="#fff6e0" stroke={cfg.col} strokeWidth="1.4" />
                    <circle cx="0" cy="-10" r="1.8" fill="#e5a922" />
                    <circle cx="-6" cy="-4" r="1.6" fill="#e5a922" />
                    <circle cx="6" cy="-4" r="1.6" fill="#e5a922" />
                  </>
                )}
                {cfg.kind === 6 && (
                  <>
                    {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((a) => <ellipse key={a} cy="-8" rx="3" ry="6.8" fill={cfg.col} transform={`rotate(${a})`} />)}
                    <circle r="5.2" fill="#ffe484" />
                    <circle r="2.4" fill="#b86009" />
                  </>
                )}
              </g>
            </g>
          </g>
        );
      })}

      {full && (
        <>
          <g fill="#f5be3b">
            <path className="vase-spark" d="M74 62l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
            <path className="vase-spark" style={{ animationDelay: '.6s' }} d="M226 52l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
            <path className="vase-spark" style={{ animationDelay: '1.1s' }} d="M150 22l2.5 6.5 6.5 2.5-6.5 2.5-2.5 6.5-2.5-6.5-6.5-2.5 6.5-2.5z" />
          </g>
          <g transform="translate(204 42)">
            <g className="vase-bfly">
              <g className="m1-wing">
                <ellipse cx="-6.5" cy="-2.5" rx="7" ry="4.5" fill="#f5be3b" transform="rotate(-24)" />
                <ellipse cx="-5" cy="3" rx="4.8" ry="3.5" fill="#d94826" transform="rotate(18)" />
              </g>
              <g className="m1-wing">
                <ellipse cx="6.5" cy="-2.5" rx="7" ry="4.5" fill="#f5be3b" transform="rotate(24)" />
                <ellipse cx="5" cy="3" rx="4.8" ry="3.5" fill="#d94826" transform="rotate(-18)" />
              </g>
              <line y1="-5" y2="6" stroke="#162d20" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          </g>
        </>
      )}

      <g className={lastPoppedTaskId ? 'vase-pop' : ''}>
        <path d="M128 148 C126 156, 114 166, 112 184 C110 198, 120 212, 150 212 C180 212, 190 198, 188 184 C186 166, 174 156, 172 148 Z" fill={`url(#${uid}Body)`} />
        <path d="M113 179 Q150 186 187 179 L188 193 Q150 200 112 193 Z" fill="#fffaf0" opacity=".88" />
        <path d="M114 182 Q150 189 186 182" fill="none" stroke="#1c7d4b" strokeWidth="1.2" opacity=".55" />
        <path d="M113 190 Q150 197 187 190" fill="none" stroke="#1c7d4b" strokeWidth="1.2" opacity=".55" />
        <g fill="#1c7d4b" opacity=".78">
          <path d="M128 186 l4 -3 l4 3 l-4 3 z" />
          <path d="M146 188 l4 -3.2 l4 3.2 l-4 3.2 z" />
          <path d="M164 186 l4 -3 l4 3 l-4 3 z" />
        </g>
        <path d="M123 144 Q150 139 177 144 L174 152 Q150 148 126 152 Z" fill="#eb9f73" />
        <ellipse cx="150" cy="144" rx="25" ry="3.2" fill="#8c4727" opacity=".45" />
        <path d="M125 164 C119 175, 118 190, 124 201" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" opacity=".32" />
        <path d="M126 153 Q150 158 174 153" fill="none" stroke="#f7e6c4" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="144" cy="156" rx="5.5" ry="3" transform="rotate(-18 144 156)" fill="none" stroke="#f7e6c4" strokeWidth="2" />
        <ellipse cx="156" cy="156" rx="5.5" ry="3" transform="rotate(18 156 156)" fill="none" stroke="#f7e6c4" strokeWidth="2" />
        <path d="M149 156 L144 166 M151 156 L157 165" stroke="#f7e6c4" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="150" cy="156" r="2.2" fill="#f7e6c4" />
      </g>
    </svg>
  );
}

export function ConservatorySvg({
  habits,
  lastAnim,
  onToggleToday,
  uid = 'm1Glow',
}: {
  habits: Habit[];
  lastAnim: { id: number; dk: string; ts: number } | null;
  onToggleToday: (habitId: number) => void;
  uid?: string;
}) {
  const tk = getTodayKey();
  const n = habits.length || 1;
  const doneCnt = habits.filter((h) => h.log[tk]).length;
  const allDone = habits.length > 0 && doneCnt === habits.length;
  const W = 1152;
  const H = 196;
  const tagW = n > 5 ? 78 : 94;
  const nowTs = Date.now();

  const renderMiniBlossom = (color: string, mx: number, my: number, rot: number, k: string) => (
    <g key={k} transform={`translate(${mx} ${my}) rotate(${rot})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx="0" cy="-4.6" rx="2.8" ry="4.4" fill={color} transform={`rotate(${a})`} />
      ))}
      <circle r="3" fill="#ffd859" />
    </g>
  );

  const renderSparkle = (sx: number, sy: number, sc: number, del: number, k: string) => (
    <g key={k} transform={`translate(${sx} ${sy}) scale(${sc})`}>
      <path className="m1-sparkle" style={{ animationDelay: `${del}s` }} d="M0 -7 L1.7 -1.7 L7 0 L1.7 1.7 L0 7 L-1.7 1.7 L-7 0 L-1.7 -1.7 Z" fill="#ffd84d" />
    </g>
  );

  return (
    <svg className="m1-garden-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-label="Bồn hoa nhà kính hôm nay">
      <defs>
        <radialGradient id={`${uid}0`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#f27a54" stopOpacity=".36" /><stop offset="58%" stopColor="#ffd380" stopOpacity=".14" /><stop offset="100%" stopColor="#ffd380" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}1`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#ffe066" stopOpacity=".42" /><stop offset="58%" stopColor="#ffd452" stopOpacity=".16" /><stop offset="100%" stopColor="#ffd452" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}2`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#5ecbd4" stopOpacity=".34" /><stop offset="58%" stopColor="#5ecbd4" stopOpacity=".12" /><stop offset="100%" stopColor="#5ecbd4" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}3`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#ffbf47" stopOpacity=".4" /><stop offset="58%" stopColor="#f5a623" stopOpacity=".14" /><stop offset="100%" stopColor="#f5a623" stopOpacity="0" /></radialGradient>
      </defs>

      <g aria-hidden="true">
        <path className="gh-arch" d="M0 44 Q288 -4 576 44 Q864 -4 1152 44" />
        <path className="gh-arch" d="M0 16 Q144 4 288 16 Q432 28 576 16 Q720 4 864 16 Q1008 28 1152 16" opacity=".52" />
        <line className="gh-arch" x1="288" y1="12" x2="288" y2="152" opacity=".48" />
        <line className="gh-arch" x1="576" y1="44" x2="576" y2="152" opacity=".48" />
        <line className="gh-arch" x1="864" y1="12" x2="864" y2="152" opacity=".48" />
      </g>

      <circle className="m1-sun" cx="1054" cy="46" r="21" fill="#ffd966" />
      <circle cx="1054" cy="46" r="32" fill="none" stroke="#ffd966" strokeWidth="1.8" strokeDasharray="6 8" opacity=".62" />
      <g className="cloud-drift svg-cloud">
        <ellipse cx="194" cy="38" rx="42" ry="13" fill="#fff" />
        <ellipse cx="226" cy="33" rx="26" ry="11" fill="#fff" />
      </g>
      <g aria-hidden="true">
        <circle className="vase-mote" cx="164" cy="76" r="2.2" fill="#ffd966" />
        <circle className="vase-mote" style={{ animationDelay: '.9s' }} cx="352" cy="52" r="1.8" fill="#ffe694" />
        <circle className="vase-mote" style={{ animationDelay: '1.8s' }} cx="534" cy="72" r="2" fill="#ffd966" />
        <circle className="vase-mote" style={{ animationDelay: '2.5s' }} cx="708" cy="56" r="1.9" fill="#ffe694" />
        <circle className="vase-mote" style={{ animationDelay: '1.2s' }} cx="850" cy="82" r="2.2" fill="#ffd966" />
      </g>

      <path d="M0 150 Q288 139 576 150 T1152 145 L1152 196 L0 196 Z" fill="var(--soil)" />
      <path d="M0 163 Q380 153 760 165 T1152 159 L1152 196 L0 196 Z" fill="var(--soil-d)" opacity=".52" />

      <g transform="translate(62 152)" aria-hidden="true">
        <ellipse cx="4" cy="4" rx="22" ry="4.5" fill="rgba(22,45,32,.14)" />
        <path d="M-12 -18 C-23 -18, -24 -4, -12 -3" fill="none" stroke="#9c4e2d" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M-10 -22 C-4 -30, 8 -30, 12 -22" fill="none" stroke="#9c4e2d" strokeWidth="3" strokeLinecap="round" />
        <path d="M12 -9 L29 -24" stroke="#b8643f" strokeWidth="4.2" strokeLinecap="round" />
        <ellipse cx="31" cy="-26" rx="3.4" ry="5.5" transform="rotate(-40 31 -26)" fill="#d98761" />
        <path d="M-13 -21 L12 -21 L15 2 C15 4, -16 4, -16 2 Z" fill="#b8643f" />
        <rect x="-13.5" y="-11" width="27" height="4.2" rx="2" fill="#e8c39e" opacity=".75" />
        <ellipse cx="-.5" cy="-21" rx="12.5" ry="3.2" fill="#9c4e2d" />
        <path d="M-24 2 C-26 -7, -23 -13, -19 -17 C-19 -11, -19 -4, -20 2 Z" fill="#2ea866" opacity=".82" />
        <path d="M22 3 C24 -5, 29 -10, 32 -12 C30 -6, 28 -1, 26 3 Z" fill="#52996d" opacity=".75" />
      </g>

      <g transform="translate(1070 150)" aria-hidden="true">
        <path d="M-18 2 C-22 -9, -18 -17, -14 -22 C-15 -13, -14 -6, -13 2 Z" fill="#2ea866" opacity=".78" />
        <path d="M-10 2 C-10 -10, -4 -18, 2 -23 C-2 -14, -4 -6, -5 2 Z" fill="#1c7d4b" opacity=".72" />
        <path d="M-2 3 C2 -6, 8 -12, 13 -15 C9 -8, 6 -2, 4 3 Z" fill="#52996d" opacity=".7" />
        <ellipse cx="18" cy="4" rx="12" ry="4.4" fill="#d5c3a1" />
        <ellipse cx="29" cy="5.5" rx="7.5" ry="3.2" fill="#b89c74" />
        <ellipse cx="8" cy="5.5" rx="6" ry="2.6" fill="#e6d8be" />
      </g>

      {habits.map((h, i) => {
        const x = Math.round((W / (n + 1)) * (i + 1));
        const st = getHabitStage(h);
        const sp = (h.species ?? h.id) % 4;
        const isWatered = st.st === 'gold' || st.st === 'bloom' || st.st === 'sprout';
        const fresh = Boolean(isWatered && lastAnim && lastAnim.id === h.id && lastAnim.dk === tk && nowTs - lastAnim.ts < 950);
        const tagLbl = h.short || h.text.slice(0, 12);

        const splash = fresh ? (
          <g aria-hidden="true">
            <path className="m1-splash-d" d="M-24 -70 C-27 -65, -27 -60, -24 -60 C-21 -60, -21 -65, -24 -70 Z" fill="#52c2db" />
            <path className="m1-splash-d" style={{ animationDelay: '.08s' }} d="M24 -78 C21 -73, 21 -68, 24 -68 C27 -68, 27 -73, 24 -78 Z" fill="#52c2db" />
            <path className="m1-splash-d" style={{ animationDelay: '.15s' }} d="M4 -94 C1 -89, 1 -84, 4 -84 C7 -84, 7 -89, 4 -94 Z" fill="#8ae0f2" />
          </g>
        ) : null;

        return (
          <g
            key={h.id}
            className="m1-plant-hit"
            transform={`translate(${x} 150)`}
            onClick={() => onToggleToday(h.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleToday(h.id); } }}
          >
            <title>{`${h.text} · ${st.lbl} (${st.s} ngày)`}</title>
            {st.st === 'gold' && (
              <g className={fresh ? 'm1-sprout' : ''}>
                <g className="h-sway">
                  <path d="M0 -18 C-14 -24, -26 -35, -31 -49" fill="none" stroke="#26995c" strokeWidth="3" strokeLinecap="round" />
                  <path d="M0 -24 C14 -30, 26 -40, 31 -54" fill="none" stroke="#1c7d4b" strokeWidth="3" strokeLinecap="round" />
                  <path d="M0 2 C-2 -25, 2 -50, 0 -74" fill="none" stroke="#1c7d4b" strokeWidth="5.2" strokeLinecap="round" />
                  <path d="M-1 -16 C-21 -18, -34 -30, -35 -42 C-19 -43, -8 -33, -1 -16 Z" fill="#2ea866" />
                  <path d="M-3 -18 C-14 -25, -23 -32, -30 -39" fill="none" stroke="#b9f2cc" strokeWidth="1.3" strokeLinecap="round" opacity=".6" />
                  <path d="M1 -26 C21 -28, 34 -40, 35 -52 C19 -53, 8 -43, 1 -26 Z" fill="#1c7d4b" />
                  <path d="M3 -28 C14 -35, 23 -42, 30 -49" fill="none" stroke="#8de0ac" strokeWidth="1.3" strokeLinecap="round" opacity=".5" />
                  {renderMiniBlossom(h.color, -32, -52, -16, 'ml')}
                  {renderMiniBlossom(h.color, 32, -57, 16, 'mr')}
                  <FlowerCrownGroup sp={sp} color={h.color} cx={0} cy={-80} scale={1.07} showHalo glowPrefix={uid} />
                  {renderSparkle(-40, -96, 0.88, 0, 's1')}
                  {renderSparkle(38, -90, 0.72, 0.9, 's2')}
                  {renderSparkle(2, -118, 0.66, 1.7, 's3')}
                </g>
                {splash}
              </g>
            )}
            {st.st === 'bloom' && (
              <g className={fresh ? 'm1-sprout' : ''}>
                <g className="h-sway">
                  <path d="M0 2 C-2 -22, 2 -44, 0 -66" fill="none" stroke="#1c7d4b" strokeWidth="4.8" strokeLinecap="round" />
                  <path d="M-1 -18 C-19 -20, -30 -31, -31 -43 C-17 -44, -7 -34, -1 -18 Z" fill="#2ea866" />
                  <path d="M-3 -20 C-13 -26, -21 -33, -27 -40" fill="none" stroke="#b9f2cc" strokeWidth="1.2" strokeLinecap="round" opacity=".6" />
                  <path d="M1 -28 C19 -30, 30 -41, 31 -53 C17 -54, 7 -44, 1 -28 Z" fill="#1c7d4b" />
                  <path d="M3 -30 C13 -36, 21 -43, 27 -50" fill="none" stroke="#8de0ac" strokeWidth="1.2" strokeLinecap="round" opacity=".5" />
                  <FlowerCrownGroup sp={sp} color={h.color} cx={0} cy={-72} scale={0.96} showHalo glowPrefix={uid} />
                </g>
                {splash}
              </g>
            )}
            {st.st === 'sprout' && (
              <g className={fresh ? 'm1-sprout' : ''}>
                <g className="h-sway">
                  <path d="M0 2 C-1 -16, 1.5 -32, 0 -46" fill="none" stroke="#259659" strokeWidth="4.2" strokeLinecap="round" />
                  <path d="M-1 -15 C-15 -16, -23 -25, -24 -34 C-13 -34, -5 -26, -1 -15 Z" fill="#3ec478" />
                  <path d="M1 -21 C15 -22, 23 -31, 24 -40 C13 -40, 5 -32, 1 -21 Z" fill="#259659" />
                  <circle cx="-17" cy="-29" r="2.2" fill="#6bd3e6" />
                  <circle cx="-17.6" cy="-29.7" r=".8" fill="#fff" />
                  <FlowerCrownGroup sp={sp} color={h.color} cx={0} cy={-54} scale={0.72} showHalo={false} glowPrefix={uid} />
                </g>
                {splash}
              </g>
            )}
            {st.st === 'bud' && (
              <g className="h-sway">
                <path d="M0 2 C-1 -15, 2 -30, 0 -46" fill="none" stroke="#1e804c" strokeWidth="4.4" strokeLinecap="round" />
                <path d="M-1 -15 C-16 -16, -25 -26, -26 -36 C-14 -36, -5 -28, -1 -15 Z" fill="#35b36e" />
                <path d="M-3 -17 C-12 -23, -18 -28, -22 -33" fill="none" stroke="#c0f5d3" strokeWidth="1.2" strokeLinecap="round" opacity=".6" />
                <path d="M1 -22 C16 -23, 25 -33, 26 -43 C14 -43, 5 -35, 1 -22 Z" fill="#1c7d4b" />
                <circle cx="-18" cy="-31" r="2.7" fill="#6bd3e6" />
                <circle cx="-18.8" cy="-31.9" r=".95" fill="#fff" />
                <circle className="m1-halo" cx="0" cy="-56" r="24" fill={`url(#${uid}2)`} />
                <path d="M-10 -46 C-12 -57, -5 -67, 0 -70 C5 -67, 12 -57, 10 -46 C6 -43, -6 -43, -10 -46 Z" fill={h.color} />
                <path d="M-4.5 -46 C-5.5 -55, -2 -63, 0 -66 C2 -63, 5.5 -55, 4.5 -46 Z" fill="#fff5d6" opacity=".38" />
                <circle cx="0" cy="-59" r="2.8" fill="#ffe17d" />
                <path d="M-10 -45 C-7 -41, -3 -41, 0 -47 C-4 -49, -8 -49, -10 -45 Z" fill="#2ea866" />
                <path d="M10 -45 C7 -41, 3 -41, 0 -47 C4 -49, 8 -49, 10 -45 Z" fill="#1c7d4b" />
              </g>
            )}
            {st.st === 'wilt' && (
              <g>
                <path d="M0 2 C-1 -18, 6 -36, 22 -32 C28 -30, 31 -24, 29 -17" fill="none" stroke="#8e7757" strokeWidth="3.8" strokeLinecap="round" />
                <path d="M0 -14 C-13 -12, -20 -5, -21 0 C-11 -1, -4 -6, 0 -14 Z" fill="#b19a72" />
                <path d="M7 -24 C16 -20, 20 -14, 20 -9 C13 -12, 9 -17, 7 -24 Z" fill="#9c8660" />
                <g transform="translate(29 -15) rotate(32)">
                  <ellipse cx="-3" cy="2" rx="4.5" ry="7.5" fill={h.color} opacity=".55" />
                  <ellipse cx="2.5" cy="1" rx="5" ry="8.5" fill={h.color} opacity=".76" />
                  <circle cx="0" cy="-2" r="2.4" fill="#e6c47a" />
                </g>
                <ellipse cx="25" cy="-1" rx="5.5" ry="2.2" fill={h.color} opacity=".45" transform="rotate(-10 25 -1)" />
                <g transform="translate(12 -56)">
                  <g className="m1-drop-cue">
                    <path d="M0 -11 C-5.5 -2.5, -6.5 4.2, 0 6.8 C6.5 4.2, 5.5 -2.5, 0 -11 Z" fill="#4db8d4" />
                    <ellipse cx="-1.9" cy=".4" rx="1.25" ry="2.7" fill="#dff9ff" transform="rotate(-14 -1.9 .4)" />
                  </g>
                </g>
              </g>
            )}

            <g transform="translate(0 26)">
              <rect x="-3" y="-14" width="6" height="14" rx="2" fill="#a87c4f" />
              <rect className="m1-tag-bg" x={-tagW / 2} y="-8" width={tagW} height="22" rx="11" fill="var(--paper)" stroke="rgba(22,45,32,.14)" strokeWidth="1.2" />
              <text className="m1-tag-tx" x="0" y="6.5" textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontSize="11.5" fontWeight="800" fill="var(--ink)">
                {tagLbl}
              </text>
            </g>
          </g>
        );
      })}

      {allDone && (
        <g>
          <g transform="translate(390 42)">
            <g className="m1-bfly">
              <g className="m1-wing">
                <ellipse cx="-8.5" cy="-3.5" rx="9.5" ry="6.2" fill="#f5be3b" transform="rotate(-24)" />
                <ellipse cx="-6.5" cy="4" rx="6.2" ry="4.6" fill="#d44d2a" transform="rotate(18)" />
              </g>
              <g className="m1-wing">
                <ellipse cx="8.5" cy="-3.5" rx="9.5" ry="6.2" fill="#f5be3b" transform="rotate(24)" />
                <ellipse cx="6.5" cy="4" rx="6.2" ry="4.6" fill="#d44d2a" transform="rotate(-18)" />
              </g>
              <path d="M0 -5 C-2 -9, -4 -11, -5 -11 M0 -5 C2 -9, 4 -11, 5 -11" fill="none" stroke="#162d20" strokeWidth="1.1" strokeLinecap="round" />
              <line y1="-6" y2="8" stroke="#162d20" strokeWidth="2" strokeLinecap="round" />
            </g>
          </g>
          <g transform="translate(756 48) scale(.86)">
            <g className="m1-bfly" style={{ animationDelay: '-2.4s' }}>
              <g className="m1-wing">
                <ellipse cx="-8" cy="-3" rx="9" ry="5.8" fill="#fff2cc" transform="rotate(-22)" />
                <ellipse cx="-6" cy="4" rx="5.8" ry="4.4" fill="#359aa8" transform="rotate(18)" />
              </g>
              <g className="m1-wing">
                <ellipse cx="8" cy="-3" rx="9" ry="5.8" fill="#fff2cc" transform="rotate(22)" />
                <ellipse cx="6" cy="4" rx="5.8" ry="4.4" fill="#359aa8" transform="rotate(-18)" />
              </g>
              <line y1="-5.5" y2="7.5" stroke="#162d20" strokeWidth="2" strokeLinecap="round" />
            </g>
          </g>
        </g>
      )}
    </svg>
  );
}

export function ZenBloomSvg({ progress }: { progress: number }) {
  const p = Math.min(1, Math.max(0, progress));
  const stemH = 44 + p * 74;
  const crownScale = 0.48 + p * 0.78;
  return (
    <svg className="zen-bloom-svg" viewBox="-88 -164 176 196" aria-hidden="true">
      <defs>
        <radialGradient id="zenGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe07d" stopOpacity=".46" />
          <stop offset="65%" stopColor="#5cd695" stopOpacity=".14" />
          <stop offset="100%" stopColor="#5cd695" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="0" cy="18" rx="46" ry="9" fill="rgba(0,0,0,.22)" />
      <path d="M-30 0 H30 L24 22 Q23 26 17 26 H-17 Q-23 26 -24 22 Z" fill="#d27748" />
      <path d="M-34 -2 Q-34 -10 -26 -10 H26 Q34 -10 34 -2 V4 H-34 Z" fill="#eb9f73" />
      <ellipse cx="0" cy="-8" rx="28" ry="4.5" fill="#4f2d1b" />
      <g className="h-sway">
        <path d={`M0 -6 C-2 ${(-stemH * 0.45).toFixed(1)}, 2 ${(-stemH * 0.78).toFixed(1)}, 0 ${(-stemH).toFixed(1)}`} fill="none" stroke="#42bf7c" strokeWidth="5.2" strokeLinecap="round" />
        <path d={`M-1 ${(-stemH * 0.34).toFixed(1)} C-20 ${(-stemH * 0.36).toFixed(1)}, -32 ${(-stemH * 0.5).toFixed(1)}, -32 ${(-stemH * 0.62).toFixed(1)} C-18 ${(-stemH * 0.62).toFixed(1)}, -8 ${(-stemH * 0.5).toFixed(1)}, -1 ${(-stemH * 0.34).toFixed(1)} Z`} fill="#54d48e" />
        <path d={`M1 ${(-stemH * 0.48).toFixed(1)} C20 ${(-stemH * 0.5).toFixed(1)}, 32 ${(-stemH * 0.64).toFixed(1)}, 32 ${(-stemH * 0.76).toFixed(1)} C18 ${(-stemH * 0.76).toFixed(1)}, 8 ${(-stemH * 0.64).toFixed(1)}, 1 ${(-stemH * 0.48).toFixed(1)} Z`} fill="#2fa366" />
        <g transform={`translate(0 ${(-stemH - 6).toFixed(1)}) scale(${crownScale.toFixed(2)})`}>
          <circle r="54" fill="url(#zenGlow)" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <path key={a} d="M0 -6 C-9 -12, -10 -27, 0 -31 C10 -27, 9 -12, 0 -6 Z" fill="#f0714c" transform={`rotate(${a})`} />
          ))}
          {[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((a) => (
            <path key={a} d="M0 -5 C-7 -10, -7.5 -21, 0 -24 C7.5 -21, 7 -10, 0 -5 Z" fill="#ffe29e" opacity=".72" transform={`rotate(${a})`} />
          ))}
          <circle r="10" fill="#ffd84d" />
          <circle r="4.5" fill="#fff6d6" />
        </g>
      </g>
    </svg>
  );
}
