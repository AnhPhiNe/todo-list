import { useId, useSyncExternalStore } from 'react';
import { dayAt, mix, warmAt } from '../../lib/sky';
import { nowMinutes } from '../../lib/time';
import './firefly.css';

type Pal = { bg: [string, string, string]; glow: number };
const DAY: Pal = { bg: ['#E6F5FF', '#8CC8F2', '#4F95DC'], glow: 0.45 };
const DUSK: Pal = { bg: ['#FFD9A8', '#E58A7A', '#4A3B72'], glow: 0.65 };
const NIGHT: Pal = { bg: ['#2C4475', '#16244A', '#0B1427'], glow: 0.95 };

const blend = (a: Pal, b: Pal, f: number): Pal => ({
  bg: [mix(a.bg[0], b.bg[0], f), mix(a.bg[1], b.bg[1], f), mix(a.bg[2], b.bg[2], f)],
  glow: a.glow + (b.glow - a.glow) * f,
});

/** Bảng màu đom đóm theo phút trong ngày: trời xanh ban ngày, cam tím lúc chạng vạng, xanh đêm và đèn sáng rực ban đêm. */
export function fireflyPalette(t: number) {
  const day = dayAt(t);
  const warm = Math.min(1, warmAt(t));
  const p = blend(blend(DAY, DUSK, warm), NIGHT, 1 - day);
  return { ...p, sun: day * (1 - warm), stars: 1 - day };
}

// Một đồng hồ chung cho mọi đom đóm: chat dài có hàng chục ảnh đại diện mà vẫn chỉ một bộ đếm 30 giây.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
const tick = () => listeners.forEach((l) => l());
const onVisible = () => {
  if (document.visibilityState === 'visible') tick();
};
function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!timer) {
    timer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = undefined;
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}

function Eye({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g className="ff-eye">
      <ellipse cx={cx} cy={cy} rx="5.6" ry="6.6" fill="#fff" />
      <ellipse cx={cx + 0.8} cy={cy + 1} rx="4" ry="4.9" fill="#3A2412" />
      <circle cx={cx + 2.2} cy={cy - 1.4} r="1.8" fill="#fff" />
      <circle cx={cx - 0.6} cy={cy + 3} r=".9" fill="#fff" />
    </g>
  );
}

/** Đom đóm "đèn lồng", biểu tượng của Trợ lý Nhịp: thân là quả đèn tròn có mặt cười, đội mũ xanh đậm có ăng-ten phát sáng.
 *  `thinking` cho đèn nhấp nháy khi Trợ lý đang trả lời; mắt thỉnh thoảng chớp.
 *  `still`: mắt không chớp (ảnh đại diện của các câu trả lời cũ; mỗi SVG chớp mắt là một lần tính lại mỗi khung hình). */
export function Firefly({ size = 32, thinking = false, still = false, t, className }: { size?: number; thinking?: boolean; still?: boolean; t?: number; className?: string }) {
  const now = useSyncExternalStore(subscribe, nowMinutes);
  const id = `ff${useId().replace(/:/g, '')}`;
  const p = fireflyPalette(t ?? now);
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={'firefly' + (thinking ? ' ff-think' : '') + (still ? ' ff-still' : '') + (className ? ' ' + className : '')}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`${id}bg`} cx="38%" cy="28%" r="85%">
          <stop offset="0" stopColor={p.bg[0]} />
          <stop offset=".55" stopColor={p.bg[1]} />
          <stop offset="1" stopColor={p.bg[2]} />
        </radialGradient>
        <radialGradient id={`${id}gl`}>
          <stop offset="0" stopColor="#FFF6B8" stopOpacity={p.glow} />
          <stop offset=".45" stopColor="#FFD84D" stopOpacity={p.glow * 0.5} />
          <stop offset="1" stopColor="#FFD84D" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}tl`} cx="45%" cy="35%" r="65%">
          <stop offset="0" stopColor="#FFFDE6" />
          <stop offset=".5" stopColor="#FFE45C" />
          <stop offset="1" stopColor="#F6AE1E" />
        </radialGradient>
        <radialGradient id={`${id}hd`} cx="38%" cy="30%" r="75%">
          <stop offset="0" stopColor="#4A72AE" />
          <stop offset=".7" stopColor="#22406B" />
          <stop offset="1" stopColor="#16304F" />
        </radialGradient>
        <linearGradient id={`${id}wg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".97" />
          <stop offset="1" stopColor="#CFE3FF" stopOpacity=".7" />
        </linearGradient>
        <radialGradient id={`${id}bb`}>
          <stop offset="0" stopColor="#FFFBD0" />
          <stop offset=".6" stopColor="#FFE066" />
          <stop offset="1" stopColor="#FFD84D" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}c`}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="50" fill={`url(#${id}bg)`} />
      <g clipPath={`url(#${id}c)`}>
        <g opacity={p.sun}>
          <circle cx="82" cy="16" r="14" fill="#FFF3C4" opacity=".3" />
          <circle cx="82" cy="16" r="8" fill="#FFF3C4" />
          <g fill="#fff" opacity=".9">
            <ellipse cx="16" cy="84" rx="16" ry="7" />
            <ellipse cx="26" cy="79" rx="9" ry="7" />
          </g>
        </g>
        <g fill="#fff" opacity={p.stars * 0.8}>
          <circle cx="18" cy="22" r="1.3" />
          <circle cx="84" cy="22" r="1" />
          <circle cx="86" cy="66" r="1.2" />
          <circle cx="12" cy="60" r=".9" />
          <path d="M80 80 l1.2 -3 l1.2 3 l3 1.2 l-3 1.2 l-1.2 3 l-1.2 -3 l-3 -1.2z" />
        </g>
      </g>
      <circle className="ff-glow" cx="50" cy="58" r="34" fill={`url(#${id}gl)`} />
      <ellipse cx="24" cy="50" rx="12" ry="9" fill={`url(#${id}wg)`} transform="rotate(-35 24 50)" />
      <ellipse cx="76" cy="50" rx="12" ry="9" fill={`url(#${id}wg)`} transform="rotate(35 76 50)" />
      <path d="M42 30 Q37 19 32 15 M58 30 Q63 19 68 15" stroke="#16304F" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <circle cx="32" cy="14" r="5" fill={`url(#${id}bb)`} />
      <circle cx="68" cy="14" r="5" fill={`url(#${id}bb)`} />
      <circle cx="32" cy="14" r="2.4" fill="#FFE45C" />
      <circle cx="68" cy="14" r="2.4" fill="#FFE45C" />
      <circle className="ff-tail" cx="50" cy="58" r="25" fill={`url(#${id}tl)`} />
      <path d="M26 52 C27 38 37 30 50 30 C63 30 73 38 74 52 C66 46 58 44 50 44 C42 44 34 46 26 52Z" fill={`url(#${id}hd)`} />
      <ellipse cx="41" cy="36" rx="6" ry="2.6" fill="#fff" opacity=".25" />
      <ellipse cx="40" cy="68" rx="5" ry="2.6" fill="#fff" opacity=".5" />
      <Eye cx={42} cy={58} />
      <Eye cx={58} cy={58} />
      <ellipse cx="34" cy="66" rx="4.2" ry="2.6" fill="#FF7A9C" opacity=".55" />
      <ellipse cx="66" cy="66" rx="4.2" ry="2.6" fill="#FF7A9C" opacity=".55" />
      <path d="M46 66 Q50 71 54 66 Q50 68 46 66Z" fill="#C2410C" stroke="#C2410C" strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}
