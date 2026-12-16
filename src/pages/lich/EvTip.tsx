import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** Rê chuột lên khối việc bị cắt tên: sau một nhịp hiện tên đủ + giờ ở một thẻ nhỏ cạnh khối.
 *  Thẻ không bắt chuột (pointer-events:none) và tắt ngay khi nhấn chuột, cuộn hay kéo — không cản kéo thả/time blocking. */
export function EvTip() {
  const [tip, setTip] = useState<{ t: string; s: string; x: number; y: number; up: boolean } | null>(null);
  useEffect(() => {
    let timer = 0;
    let cur: HTMLElement | null = null;
    const hide = () => {
      window.clearTimeout(timer);
      cur = null;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const ev = (e.target as HTMLElement | null)?.closest<HTMLElement>('.ev');
      if (ev === cur) return;
      hide();
      if (!ev || ev.classList.contains('lifting')) return;
      const b = ev.querySelector('b');
      const cut = !!b && (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1 || getComputedStyle(b).display === 'none');
      if (!cut) return;
      cur = ev;
      timer = window.setTimeout(() => {
        if (!cur) return;
        const r = cur.getBoundingClientRect();
        const up = r.bottom + 70 > window.innerHeight;
        setTip({ t: (b?.textContent ?? '').trim(), s: (cur.querySelector('small .tt')?.textContent ?? '').trim(), x: Math.min(r.left, window.innerWidth - 300), y: up ? r.top - 6 : r.bottom + 6, up });
      }, 450);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('wheel', hide, { passive: true, capture: true });
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('wheel', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);
  if (!tip) return null;
  // portal ra body: khung lịch có transform/overflow nên position:fixed bên trong bị cắt
  return createPortal(
    <div className={'evTip' + (tip.up ? ' up' : '')} role="tooltip" style={{ left: tip.x, top: tip.y }}>
      <b>{tip.t}</b>
      {tip.s && <span>{tip.s}</span>}
    </div>,
    document.body,
  );
}
