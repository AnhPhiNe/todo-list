import { useEffect, useRef } from 'react';
import { veNen } from './veThe';
import './hang.css';

/** Cảnh sau huy hiệu, vẽ một lần cho mỗi hạng và cỡ khung. */
export function NenHang({ b }: { b: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // để hộp mở ra trước rồi mới vẽ, máy yếu không bị khựng lúc bấm
    const id = window.setTimeout(() => {
      const c = ref.current;
      const huy = c?.parentElement?.querySelector('.hg-dong, .hg-ten.lon')?.getBoundingClientRect();
      if (!c || !huy || !c.clientWidth) return;
      const o = c.getBoundingClientRect();
      const W = Math.round(o.width);
      const H = Math.round(o.height);
      const nen = veNen(b, { dam: true, W, H, hz: Math.round(Math.min(H * 0.6, huy.bottom - o.top - huy.height * 0.045)), Y: huy.top - o.top + huy.height / 2, R: huy.width / 3.75, bs: Math.max(15, Math.min(W * 0.055, 30)), tx: W > 700 ? 0.9 : 0.86 });
      c.width = W;
      c.height = H;
      c.getContext('2d')?.drawImage(nen, 0, 0);
      c.classList.add('co');
    }, 60);
    return () => window.clearTimeout(id);
  }, [b]);
  return <canvas ref={ref} className="hg-nen" aria-hidden="true" />;
}
