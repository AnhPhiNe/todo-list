import { useEffect, useMemo, useRef, useState } from 'react';
import { computeSky, type SkyScene } from '../lib/sky';
import { clockOverride, nowMinutes } from '../lib/time';

const HILL_PATHS = [
  'M0 120 C120 70 220 60 330 96 S540 40 690 70 S930 30 1080 72 S1320 50 1440 80 V400 H0Z',
  'M0 190 C160 130 300 150 440 175 S700 120 880 150 S1180 120 1440 150 V400 H0Z',
  'M0 250 C200 205 380 225 560 240 S900 205 1100 228 S1340 215 1440 210 V400 H0Z',
  'M0 315 C240 282 500 296 760 306 S1180 290 1440 286 V400 H0Z',
];
/** Dải sương giữa các lớp đồi: [y, cao] theo hệ 1440x400 của SVG. */
const HAZE_RECTS: [number, number][] = [
  [96, 90],
  [170, 80],
];

/** Vẽ ở 1/4 kích thước rồi phóng to: ảnh mờ nên không mất nét, mà làm mờ rẻ hơn 16 lần. */
const DOWN = 4;

/** Trình duyệt vẽ được canvas có làm mờ (ctx.filter). Không có (jsdom, Safari cũ) thì giữ cách cũ: làm mờ bằng CSS. */
const canBlurCanvas = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/** Vẽ bầu trời, quầng sáng, mặt trời/trăng và đồi vào canvas rồi làm mờ một lần. Nền thành ảnh tĩnh, lúc cuộn trình duyệt không phải làm mờ lại từng khung hình. */
function paintScene(cv: HTMLCanvasElement, sky: SkyScene, W: number, H: number, ox: number, oy: number, haze: number, blur: number, sat: number) {
  const w = Math.max(1, Math.ceil(W / DOWN));
  const h = Math.max(1, Math.ceil(H / DOWN));
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const c = src.getContext('2d');
  const out = cv.getContext('2d');
  if (!c || !out) return false;
  c.scale(1 / DOWN, 1 / DOWN);

  // Nền trời (như nền body)
  const v = sky.vars;
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, v['--s0']);
  bg.addColorStop(0.62, v['--s1']);
  bg.addColorStop(1, v['--s2']);
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  // Quầng sáng quanh mặt trời/trăng
  const glowCol = sky.isMoon ? 'rgba(200,215,255,.22)' : `rgba(255,226,160,${0.35 + sky.warm * 0.25})`;
  const glow = c.createRadialGradient(ox, oy, 0, ox, oy, 380);
  glow.addColorStop(0, glowCol);
  glow.addColorStop(0.62, 'rgba(0,0,0,0)');
  c.fillStyle = glow;
  c.fillRect(ox - 380, oy - 380, 760, 760);

  // Mặt trời/trăng và vầng sáng của nó
  const halo = c.createRadialGradient(ox, oy, 0, ox, oy, sky.isMoon ? 90 : 140);
  halo.addColorStop(0, sky.isMoon ? 'rgba(200,220,255,.25)' : 'rgba(255,190,90,.4)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = halo;
  c.fillRect(ox - 140, oy - 140, 280, 280);
  const orb = c.createRadialGradient(ox - 4, oy - 5, 0, ox, oy, 32);
  if (sky.isMoon) {
    orb.addColorStop(0, '#FDFCF2');
    orb.addColorStop(0.55, '#E7E9DA');
    orb.addColorStop(1, '#BFC4B4');
  } else {
    orb.addColorStop(0, '#FFF8DF');
    orb.addColorStop(0.45, '#FFD873');
    orb.addColorStop(1, '#F7A93A');
  }
  c.fillStyle = orb;
  c.beginPath();
  c.arc(ox, oy, 32, 0, Math.PI * 2);
  c.fill();

  // Đồi: khung SVG cũ là left/right -2%, đáy, cao 36%, co giãn không giữ tỉ lệ
  c.save();
  c.translate(-0.02 * W, H * 0.64);
  c.scale((1.04 * W) / 1440, (0.36 * H) / 400);
  HILL_PATHS.forEach((d, i) => {
    c.fillStyle = sky.hills[i];
    c.fill(new Path2D(d));
    const hz = HAZE_RECTS[i];
    if (hz) {
      const g = c.createLinearGradient(0, hz[0], 0, hz[0] + hz[1]);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.55, `rgba(255,255,255,${haze})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, hz[0], 1440, hz[1]);
    }
  });
  c.restore();

  cv.width = w;
  cv.height = h;
  out.filter = `blur(${blur / DOWN}px) saturate(${sat})`;
  out.drawImage(src, 0, 0);
  out.filter = 'none';
  return true;
}

/** Bầu trời và đồi phía sau toàn bộ app, đổi theo giờ. ?t=870 ghim giờ để chụp ảnh. */
export function Scene({ hidden = false, blur = 40, sat = 0.92, setNight = true }: { hidden?: boolean; blur?: number; sat?: number; setNight?: boolean }) {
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
    // các trang dùng SceneArt thì data-night do useCanh đặt theo cảnh
    if (setNight) {
      if (sky.night >= 0.5) root.dataset.night = '1';
      else delete root.dataset.night;
    }
    root.classList.toggle('static', fixed);
  }, [sky, fixed, setNight]);

  const [size, setSize] = useState({ w: typeof innerWidth === 'number' ? innerWidth : 1440, h: typeof innerHeight === 'number' ? innerHeight : 900 });
  useEffect(() => {
    if (hidden) return;
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setSize({ w: innerWidth, h: innerHeight }));
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [hidden]);
  const W = size.w;
  const H = size.h;
  const ox = 280 + (W - 320) * sky.arc;
  const oy = H * (0.62 - Math.sin(sky.arc * Math.PI) * 0.48);
  const haze = 0.12 + 0.4 * sky.warm * sky.day + 0.1 * sky.day;

  const cvRef = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    if (hidden || !canBlurCanvas || !cvRef.current) return;
    setPainted(paintScene(cvRef.current, sky, W, H, ox, oy, haze, blur, sat));
  }, [hidden, sky, W, H, ox, oy, haze, blur, sat]);

  const stars = useMemo(() => {
    if (hidden || canBlurCanvas || sky.day >= 0.6) return [];
    return Array.from({ length: 70 }, (_, s) => ({
      x: ((s * 37 + 13) % 99) + 0.5,
      y: ((s * 23 + 7) % 60) + 1,
      o: ((1 - sky.day) * (0.3 + ((s * 17) % 70) / 100)).toFixed(2),
      d: ((s % 9) * 0.35).toFixed(2),
    }));
  }, [hidden, sky.day]);
  const h = sky.hills;

  if (hidden) return null;

  if (canBlurCanvas) {
    return (
      <div className={'scene' + (painted ? ' cv' : '')} aria-hidden="true">
        <canvas ref={cvRef} className="scene-cv" />
      </div>
    );
  }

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
          {HILL_PATHS.map((d, i) => (
            <g key={i}>
              <path fill={h[i]} d={d} />
              {HAZE_RECTS[i] && <rect x="0" y={HAZE_RECTS[i][0]} width="1440" height={HAZE_RECTS[i][1]} fill="url(#mz)" />}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
