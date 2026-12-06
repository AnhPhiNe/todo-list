import { useId } from 'react';
import { dayAt, mix, warmAt } from '../../lib/sky';
import { useClock } from '../../lib/useClock';
import './firefly.css';

type Pal = { bg: [string, string, string]; glow: number; glowR: number };
const DAY: Pal = { bg: ['#E6F5FF', '#8CC8F2', '#4F95DC'], glow: 0.38, glowR: 22 };
const DUSK: Pal = { bg: ['#FFD9A8', '#E58A7A', '#4A3B72'], glow: 0.6, glowR: 27 };
const NIGHT: Pal = { bg: ['#2C4475', '#16244A', '#0B1427'], glow: 0.95, glowR: 30 };

const blend = (a: Pal, b: Pal, f: number): Pal => ({
  bg: [mix(a.bg[0], b.bg[0], f), mix(a.bg[1], b.bg[1], f), mix(a.bg[2], b.bg[2], f)],
  glow: a.glow + (b.glow - a.glow) * f,
  glowR: a.glowR + (b.glowR - a.glowR) * f,
});

/** Bảng màu đom đóm theo phút trong ngày: trời xanh ban ngày, cam tím lúc chạng vạng, xanh đêm và đuôi sáng rực ban đêm. */
export function fireflyPalette(t: number) {
  const day = dayAt(t);
  const warm = Math.min(1, warmAt(t));
  const p = blend(blend(DAY, DUSK, warm), NIGHT, 1 - day);
  return { ...p, sun: day * (1 - warm), stars: 1 - day };
}

/** Đom đóm, biểu tượng của Trợ lý Nhịp. `thinking` cho đuôi nhấp nháy khi đang trả lời. */
export function Firefly({ size = 32, thinking = false, t, className }: { size?: number; thinking?: boolean; t?: number; className?: string }) {
  const { now } = useClock();
  const id = `ff${useId().replace(/:/g, '')}`;
  const p = fireflyPalette(t ?? now);
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={'firefly' + (thinking ? ' ff-think' : '') + (className ? ' ' + className : '')}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${id}bg`} cx="38%" cy="28%" r="85%">
          <stop offset="0" stopColor={p.bg[0]} />
          <stop offset=".55" stopColor={p.bg[1]} />
          <stop offset="1" stopColor={p.bg[2]} />
        </radialGradient>
        <radialGradient id={`${id}gl`}>
          <stop offset="0" stopColor="#FFF3A6" stopOpacity={p.glow} />
          <stop offset=".4" stopColor="#FFD84D" stopOpacity={p.glow * 0.55} />
          <stop offset="1" stopColor="#FFD84D" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}wg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset="1" stopColor="#B9D3FF" stopOpacity=".55" />
        </linearGradient>
        <radialGradient id={`${id}ab`} cx="45%" cy="40%" r="60%">
          <stop offset="0" stopColor="#FFFBD6" />
          <stop offset=".6" stopColor="#FFE066" />
          <stop offset="1" stopColor="#F5B82E" />
        </radialGradient>
        <radialGradient id={`${id}hd`} cx="40%" cy="30%" r="70%">
          <stop offset="0" stopColor="#2B4A78" />
          <stop offset="1" stopColor="#0F2A3D" />
        </radialGradient>
        <clipPath id={`${id}c`}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="50" fill={`url(#${id}bg)`} />
      <g clipPath={`url(#${id}c)`}>
        <g opacity={p.sun}>
          <circle cx="80" cy="18" r="15" fill="#FFF3C4" opacity=".25" />
          <circle cx="80" cy="18" r="9" fill="#FFF3C4" opacity=".9" />
          <g fill="#fff" opacity=".85">
            <ellipse cx="20" cy="80" rx="16" ry="7" />
            <ellipse cx="30" cy="75" rx="9" ry="7" />
            <ellipse cx="14" cy="76" rx="7" ry="5" />
          </g>
        </g>
        <g fill="#fff" opacity={p.stars * 0.8}>
          <circle cx="20" cy="24" r="1.3" />
          <circle cx="80" cy="18" r="1" />
          <circle cx="84" cy="70" r="1.2" />
          <circle cx="14" cy="58" r=".9" />
        </g>
      </g>
      <circle className="ff-glow" cx="54" cy="64" r={p.glowR} fill={`url(#${id}gl)`} />
      <ellipse cx="38" cy="42" rx="15" ry="8" fill={`url(#${id}wg)`} stroke="#5C86C4" strokeWidth=".8" strokeOpacity={0.5 * p.sun} transform="rotate(-32 38 42)" />
      <ellipse cx="62" cy="38" rx="15" ry="8" fill={`url(#${id}wg)`} stroke="#5C86C4" strokeWidth=".8" strokeOpacity={0.5 * p.sun} transform="rotate(28 62 38)" />
      <path d="M45 35 Q40 25 34 23 M55 35 Q60 25 66 23" stroke="#0F2A3D" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="34" cy="23" r="2.2" fill="#0F2A3D" />
      <circle cx="66" cy="23" r="2.2" fill="#0F2A3D" />
      <ellipse cx="50" cy="47" rx="10" ry="10.5" fill={`url(#${id}hd)`} />
      <circle cx="46" cy="45.5" r="3" fill="#fff" />
      <circle cx="54" cy="45.5" r="3" fill="#fff" />
      <circle cx="46.6" cy="46" r="1.5" fill="#0F2A3D" />
      <circle cx="54.6" cy="46" r="1.5" fill="#0F2A3D" />
      <path d="M47.5 51 Q50 53 52.5 51" stroke="#7FE3B5" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <ellipse className="ff-tail" cx="51" cy="65" rx="11" ry="13" fill={`url(#${id}ab)`} />
      <path d="M42 61 Q51 64 60 61 M41 67 Q51 70 61 67" stroke="#E8A520" strokeWidth="1.2" fill="none" opacity=".6" />
    </svg>
  );
}
