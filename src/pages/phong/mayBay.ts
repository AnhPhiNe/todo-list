import type { BoCuc } from './boCuc';

type Diem = readonly [number, number];
const NS = 'http://www.w3.org/2000/svg';
const HINH = [['M45 17 1 2l10 14z', '#fff8ea'], ['M45 17 11 16l3 16z', '#d9c3a4'], ['M45 17 14 32l7-9z', '#f1dfc2'], ['M45 17 1 31l12-11z', '#fff3e0']] as const;

/** Máy bay giấy lượn theo đường cong từ `a` tới `b`, tới nơi thì gọi `toiNoi` và mở tờ lời (nếu có). */
export async function bayGiay(o: HTMLElement, a: Diem, b: Diem, { W, s }: BoCuc, chu: string | undefined, toiNoi: () => void): Promise<void> {
  const giam = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!giam && typeof o.animate === 'function') {
    const t = document.createElementNS(NS, 'svg');
    t.setAttribute('viewBox', '0 0 46 36');
    for (const [d, mau] of HINH) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', mau);
      t.append(p);
    }
    o.append(t);
    const c: Diem = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - Math.max(70, Math.abs(a[0] - b[0]) * 0.34)];
    const buoc = Array.from({ length: 29 }, (_, i) => {
      const u = i / 28;
      const q = 1 - u;
      const [x, y] = [0, 1].map((k) => q * q * a[k]! + 2 * q * u * c[k]! + u * u * b[k]!) as [number, number];
      const [dx, dy] = [0, 1].map((k) => 2 * q * (c[k]! - a[k]!) + 2 * u * (b[k]! - c[k]!)) as [number, number];
      const co = 0.7 + 0.45 * Math.sin(Math.PI * u);
      return { transform: `translate(${x}px,${y}px) rotate(${Math.atan2(dy, dx)}rad) scale(${co},${dx < 0 ? -co : co})`, opacity: i === 0 || i === 28 ? 0 : 1 };
    });
    await t.animate(buoc, { duration: 1150, easing: 'cubic-bezier(.35,.1,.4,1)', fill: 'both' }).finished.catch(() => undefined);
    t.remove();
  }
  if (!o.isConnected) return;
  toiNoi();
  if (!chu) return;
  const l = document.createElement('div');
  l.className = 'phg-loi';
  l.textContent = chu;
  l.style.left = `${Math.min(W - 66, Math.max(66, b[0]))}px`;
  l.style.top = `${b[1] - 68 * s}px`;
  o.append(l);
  window.setTimeout(() => l.remove(), 2500);
}
