import { useRef, type PointerEvent } from 'react';
import { Icon } from '../components/Icon';

const XA = 56;

/**
 * Tắt nhanh thông báo nhỏ: vuốt ngang (hoặc vuốt về phía mép gần nhất) là nó bay đi, không phải chờ hết giờ.
 * Chạm vào nút bên trong vẫn là bấm nút, chỉ khi ngón tay đã đi một đoạn mới tính là vuốt.
 */
export function useVuotTat(tat: () => void) {
  const tu = useRef<{ x: number; id: number; keo: boolean } | null>(null);
  const tha = (e: PointerEvent<HTMLElement>) => {
    const t = tu.current;
    tu.current = null;
    if (!t?.keo) return;
    const el = e.currentTarget;
    const d = e.clientX - t.x;
    const cu = el.style.translate;
    el.style.translate = '';
    if (typeof el.animate !== 'function') return void (Math.abs(d) > XA && e.type === 'pointerup' && tat());
    if (Math.abs(d) > XA && e.type === 'pointerup') {
      const a = el.animate([{ translate: cu }, { translate: `${Math.sign(d) * 110}vw 0`, opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
      a.onfinish = tat;
      // khung máy tính dùng lại cho thông báo sau: trả về chỗ cũ khi đã khuất hẳn
      window.setTimeout(() => a.cancel(), 520);
    } else el.animate([{ translate: cu }, { translate: '0 0' }], { duration: 180, easing: 'ease-out' });
  };
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button === 0) tu.current = { x: e.clientX, id: e.pointerId, keo: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const t = tu.current;
      if (!t) return;
      const d = e.clientX - t.x;
      if (!t.keo) {
        if (Math.abs(d) < 8) return;
        t.keo = true;
        e.currentTarget.setPointerCapture?.(t.id);
      }
      e.currentTarget.style.translate = `${d}px 0`;
    },
    onPointerUp: tha,
    onPointerCancel: tha,
  };
}

export const NutTat = ({ tat }: { tat: () => void }) => (
  <button type="button" className="toast-tat" onClick={tat} aria-label="Tắt thông báo" title="Tắt">
    <Icon name="x" size={18} />
  </button>
);
