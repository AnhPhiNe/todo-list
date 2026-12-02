import { useEffect, useMemo, useState } from 'react';
import { computeSky } from '../lib/sky';
import { clockOverride, nowMinutes } from '../lib/time';

/** Bầu trời và đồi phía sau toàn bộ app, đổi theo giờ. ?t=870 ghim giờ để chụp ảnh. */
export function Scene({ hidden = false }: { hidden?: boolean }) {
  const fixed = clockOverride().minute !== null;
  const [t, setT] = useState(nowMinutes());

  useEffect(() => {
    if (fixed) return;
    const id = setInterval(() => setT(nowMinutes()), 60000);
    return () => clearInterval(id);
  }, [fixed]);

  const sky = useMemo(() => computeSky(t), [t]);

  useEffect(() => {
    const root = document.documentElement;
    Object.entries(sky.vars).forEach(([k, v]) => root.style.setProperty(k, v));
    root.dataset.nen = 'lai';
    if (sky.night >= 0.5) root.dataset.night = '1';
    else delete root.dataset.night;
    root.classList.toggle('static', fixed);
  }, [sky, fixed]);

  const [size, setSize] = useState({ w: typeof innerWidth === 'number' ? innerWidth : 1440, h: typeof innerHeight === 'number' ? innerHeight : 900 });
  useEffect(() => {
    if (hidden) return;
    const onResize = () => setSize({ w: innerWidth, h: innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [hidden]);
  const W = size.w;
  const H = size.h;
  const ox = 280 + (W - 320) * sky.arc;
  const oy = H * (0.62 - Math.sin(sky.arc * Math.PI) * 0.48);
  const stars = useMemo(() => {
    if (hidden || sky.day >= 0.6) return [];
    return Array.from({ length: 70 }, (_, s) => ({
      x: ((s * 37 + 13) % 99) + 0.5,
      y: ((s * 23 + 7) % 60) + 1,
      o: ((1 - sky.day) * (0.3 + ((s * 17) % 70) / 100)).toFixed(2),
      d: ((s % 9) * 0.35).toFixed(2),
    }));
  }, [hidden, sky.day]);
  const haze = 0.12 + 0.4 * sky.warm * sky.day + 0.1 * sky.day;
  const h = sky.hills;

  if (hidden) return null;

  return (
    <div className="scene" aria-hidden="true">
      <div
        className="glow"
        style={{
          left: ox,
          top: oy,
          background: `radial-gradient(circle,${
            sky.isMoon ? 'rgba(200,215,255,.22)' : `rgba(255,226,160,${0.35 + sky.warm * 0.25})`
          },transparent 62%)`,
        }}
      />
      <div className={'orb' + (sky.isMoon ? ' moon' : '')} style={{ left: ox, top: oy }} />
      {stars.map((s, i) => (
        <i key={i} className="st" style={{ left: `${s.x}%`, top: `${s.y}%`, opacity: s.o, animationDelay: `-${s.d}s` }} />
      ))}
      <div className="hl">
        <svg viewBox="0 0 1440 400" preserveAspectRatio="none">
          <defs>
            <linearGradient id="mz" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset=".55" stopColor="#fff" stopOpacity={haze} />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path fill={h[0]} d="M0 120 C120 70 220 60 330 96 S540 40 690 70 S930 30 1080 72 S1320 50 1440 80 V400 H0Z" />
          <rect x="0" y="96" width="1440" height="90" fill="url(#mz)" />
          <path fill={h[1]} d="M0 190 C160 130 300 150 440 175 S700 120 880 150 S1180 120 1440 150 V400 H0Z" />
          <rect x="0" y="170" width="1440" height="80" fill="url(#mz)" />
          <path fill={h[2]} d="M0 250 C200 205 380 225 560 240 S900 205 1100 228 S1340 215 1440 210 V400 H0Z" />
          <path fill={h[3]} d="M0 315 C240 282 500 296 760 306 S1180 290 1440 286 V400 H0Z" />
        </svg>
      </div>
    </div>
  );
}
