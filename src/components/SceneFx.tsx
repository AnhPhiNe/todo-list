import { useEffect, useRef } from 'react';
import type { Canh, HieuUng } from '../lib/canh';
import { useHieuUng } from '../lib/mayYeu';
import { useStore } from '../store/store';

/**
 * Lớp hiệu ứng nhẹ đè lên SceneArt (canvas, không chặn chạm): hoa rơi, lấp lánh mặt hồ, mưa và gợn nước, đàn chim.
 * Vẽ lại theo `paint()` của mockup Bên hồ chiều (mau.js), gọn hơn: một canvas, 30 khung/giây, dừng khi tab ẩn.
 *
 * Lượng hạt theo `settings.hieuUng`:
 *   Hôm nay:   full = đủ, light = 40% lượng hạt (vẫn có đàn chim), off = không vẽ gì
 *   trang khác: full và light = 20% lượng hạt, off = không vẽ gì
 * Bật giảm chuyển động: không có chuyển động nào, chỉ vẽ một khung tĩnh các điểm lấp lánh trên mặt hồ.
 */
export type FxVariant = 'today' | 'page';

const FPS_MS = 1000 / 30;
const DPR_MAX = 1.75;
const POINTS = 118;

/** Tỉ lệ hạt so với bản đủ; 0 = không vẽ. */
export function fxFraction(variant: FxVariant, level: HieuUng): number {
  if (level === 'off') return 0;
  if (variant === 'page') return 0.2;
  return level === 'full' ? 1 : 0.4;
}

/** Tranh nằm ở đâu trên màn (khớp CSS của SceneArt): `width`/`height` là kích thước tranh, `left`/`top` là vị trí góc trên trái. */
export function artBox(w: number, h: number, variant: FxVariant): { width: number; height: number; left: number; top: number } {
  const narrow = w <= 840;
  if (variant === 'today' && narrow) {
    const compact = w / h < 0.7;
    const height = Math.max(h * (compact ? 0.72 : 0.85), w / 1.6);
    const width = height * 1.6;
    return { width, height, left: (w - width) * (compact ? 0.918 : 0.9), top: compact ? 0 : -h * 0.1 };
  }
  if (narrow) {
    // phóng tranh để đảo và nhà nằm trên mặt nước, chỗ vịt con bơi (cùng số với .sa-pic trong canh.css)
    const height = Math.max(h * (h <= 700 ? 1.6 : 1.26), w / 1.6);
    const width = height * 1.6;
    return { width, height, left: (w - width) * 0.84, top: h - height };
  }
  const width = Math.max(w, h * 1.6);
  const height = width / 1.6;
  return { width, height, left: (w - width) * 0.88, top: (h - height) * 0.5 };
}

const idle = (fn: () => void): (() => void) => {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn, { timeout: 600 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 300);
  return () => clearTimeout(id);
};

function makePoints(): number[][] {
  let seed = 801;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: POINTS }, () => [rand(), rand(), rand(), rand()]);
}
const ALL_POINTS = makePoints();

export function SceneFx({ canh, variant }: { canh: Canh; variant: FxVariant }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const level = useHieuUng();
  const frac = fxFraction(variant, level);
  // đàn chim chỉ 6 nét vẽ nên vẫn bay ở mức light
  const birds = variant === 'today';

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || frac === 0) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let last = 0;
    let t = 0;
    let started = false;
    let cancelIdle: (() => void) | null = null;
    let w = 0;
    let h = 0;

    const count = (n: number, min = 2) => Math.max(min, Math.round(n * frac));
    const n1 = count(POINTS, 6);
    const pts = ALL_POINTS;
    const uAm = canh === 'rain' || canh === 'snow';

    const size = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      const dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const { sin, cos, PI } = Math;
    const dot = (x: number, y: number, a: number, b: number, c: string | CanvasGradient, theta = 0) => {
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(x, y, a, b, theta, 0, 2 * PI);
      g.fill();
    };
    const glow = (x: number, y: number, a: number, c: string) => {
      const q = g.createRadialGradient(x, y, 0, x, y, a);
      q.addColorStop(0, c);
      q.addColorStop(1, c.slice(0, 7) + '00');
      dot(x, y, a, a, q);
    };
    const petal = (x: number, y: number, k: number, phi: number, shade: string) => {
      g.save();
      g.translate(x, y);
      g.rotate(phi);
      g.scale(k, k * (0.33 + 0.67 * Math.abs(cos(phi * 1.7))));
      g.fillStyle = shade;
      g.beginPath();
      g.moveTo(-6, 0);
      g.bezierCurveTo(0, -6, 7, -4, 6, -1);
      g.lineTo(4, 0);
      g.bezierCurveTo(7, 2, 3, 6, -6, 0);
      g.fill();
      g.restore();
    };

    const draw = (time: number) => {
      const narrow = w <= 840;
      const portrait = narrow && w / h < 0.7;
      const { width, height, left, top } = artBox(w, h, variant);
      const X = (u: number) => left + width * u;
      const Y = (v: number) => top + height * v;
      const horizon = Y(0.642);
      const sun = X(0.718);
      const water = height * 0.128;
      const s = Math.min(w / 1000, 1.2);
      const sx = X(0.873);
      const sy = Y(0.512);
      g.clearRect(0, 0, w, h);

      for (const [u, v, z, q] of pts.slice(0, n1)) {
        const a = 0.5 + 0.5 * sin(q * 34 + time * (0.55 + u));
        if ((canh === 'night' || canh === 'sunset') && z < 0.5) {
          g.globalAlpha = a * 0.8;
          dot(u * w, h * v * 0.27, 0.45 + z, 0.45 + z, '#fff3dc');
        }
        const dx = (u - 0.5) * (width * (portrait ? 0.12 : 0.06) + water * v * 0.56);
        const x = sun + dx + sin(time * 1.2 + q * 17) * 5;
        const y = horizon + water * v + sin(time + z * 14) * 1.3;
        if (!uAm && (v > 0.19 || dx < 0)) {
          g.globalAlpha = a * 0.64;
          dot(x, y, (1.6 + z * 11) * (0.6 + s * 0.45), 0.4 + q * 0.52, '#fff4c0', sin(z + time) * 0.023);
        }
        if (canh !== 'day' && q < 0.22) {
          g.globalAlpha = a * 0.42;
          dot(sx + (u - 0.5) * width * (portrait ? 0.18 : 0.09), horizon + water * (0.25 + v * 0.53), 4 + z * 7, 0.65, '#ffd894');
        }
      }
      if (reduced) {
        g.globalAlpha = 1;
        return;
      }

      if (canh === 'snow') {
        for (const [u, v, z, q] of pts.slice(0, n1)) {
          const y = ((v + time * (0.022 + q * 0.035)) % 1) * h;
          const x = ((u + sin(time * 0.5 + v * 40) * 0.012 - (y / h) * 0.05 + 1) % 1) * w;
          g.globalAlpha = 0.35 + z * 0.4;
          dot(x, y, 0.8 + q * 1.7, 0.8 + q * 1.7, '#f4f8ff');
        }
      }
      if (canh === 'rain') {
        for (const [u, v, z, q] of pts.slice(0, n1)) {
          const y = ((v + time * (0.21 + q * 0.23)) % 1) * h;
          const x = w * u - y * 0.08;
          g.globalAlpha = 0.11 + z * 0.18;
          g.strokeStyle = '#daedff';
          g.lineWidth = 0.65 + q * 0.5;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x - 1.4, y + 9 + 9 * z);
          g.stroke();
          if (u < 0.44) {
            const p = (time * 0.7 + v) % 1;
            g.globalAlpha = 0.4 * (1 - p);
            g.beginPath();
            g.ellipse(w * (0.1 + u * 1.6), horizon + water * (0.14 + 0.75 * q), p * 16, p * 3, 0, 0, 2 * PI);
            g.stroke();
          }
        }
      }
      if (canh === 'sunset' || canh === 'night') {
        for (const [u, v, z, k] of pts.slice(0, count(narrow ? 26 : 44, 3))) {
          const a = 0.5 + 0.5 * sin(6 * u + time * (0.95 + z));
          const x = w * u + sin(time * 0.66 + v * 40) * 14;
          const y = horizon + water * (0.69 + v * 0.93) + cos(time * 0.85 + z * 26) * 12;
          g.globalAlpha = a * 0.88;
          glow(x, y, 6 + k * 11, '#ffac4f99');
          dot(x, y, 1 + z * 0.8, 1 + z * 0.8, '#fff6a5');
        }
      }
      if (!uAm && canh !== 'night') {
        for (const [u, v, z, k] of pts.slice(0, count(24, 3))) {
          const p = (v + time * (0.022 + u * 0.012)) % 1;
          const x = X(0.77 + z * 0.21) - w * p * (0.14 + 0.15 * u) + sin(p * 13 + u * 6) * 17;
          const y = Y(0.14 + k * 0.095) + p * height * 0.65;
          g.globalAlpha = 0.92 * sin(PI * p);
          petal(x, y, (0.46 + z * 0.6) * (narrow ? 0.73 : 1), k * 16 + time * (0.75 + u * 0.62), u > 0.44 ? '#ffd8c1' : '#ff9b9d');
        }
      }
      if (variant === 'today') {
        // khói từ ống khói và ánh cửa sổ ngôi nhà
        if (canh !== 'day') {
          for (const [, v] of pts.slice(0, count(25, 3))) {
            const p = (v + time * 0.085) % 1;
            g.globalAlpha = 0.1 * (1 - p);
            const x = sx - (portrait ? -1 : 1) * p * 39 * s + sin(p * 6 + time * 0.7) * 14 * p;
            glow(x, sy - p * h * 0.12, (4 + p * 24) * (0.55 + s * 0.5), '#fff5e4');
          }
          g.globalAlpha = 0.35 + 0.12 * sin(time * 2.8);
          glow(X(0.86), Y(0.62), s * 62, '#ffb14583');
        }
      }
      if (birds && !uAm && canh !== 'night') {
        const flight = ((time + 14) % 66) / 36;
        if (flight < 1) {
          for (let j = 0; j < 6; j++) {
            const x = w * (0.3 + flight * 0.64) - j * (narrow ? 10 : 19);
            const y = h * (portrait ? 0.31 : 0.36) - flight * h * 0.11 + sin(j * 1.7) * h * 0.015 + j * 2;
            const size2 = (narrow ? 4.1 : 6.3) * (1 + 0.16 * sin(j));
            const wing = sin(time * 4.6 + j * 2) * size2 * 0.56;
            g.globalAlpha = Math.min(1, flight * 6, (1 - flight) * 6) * 0.84;
            g.beginPath();
            g.moveTo(x - size2, y + wing);
            g.quadraticCurveTo(x - size2 * 0.4, y + wing * 0.5 - 1, x, y + 1);
            g.quadraticCurveTo(x + size2 * 0.4, y + wing * 0.5 - 1, x + size2, y + wing);
            g.lineWidth = narrow ? 1 : 1.3;
            g.strokeStyle = '#302543';
            g.stroke();
          }
        }
      }
      g.globalAlpha = 1;
    };

    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      if (document.hidden) return;
      if (last && now - last < FPS_MS) return;
      t += last ? Math.min(70, now - last) / 1000 : 0;
      last = now;
      draw(t);
    };
    const resume = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (started && !reduced && !document.hidden) raf = requestAnimationFrame(step);
    };
    const onResize = () => {
      size();
      draw(t);
    };

    // khung đầu tiên vẽ SAU khi nội dung đã hiện, để không tranh việc dựng trang với hiệu ứng
    cancelIdle = idle(() => {
      started = true;
      size();
      draw(reduced ? 1.5 : 0);
      resume();
    });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', resume);
    return () => {
      cancelIdle?.();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [canh, variant, frac, birds]);

  if (frac === 0) return null;
  return <canvas ref={ref} className="sfx" aria-hidden="true" />;
}
