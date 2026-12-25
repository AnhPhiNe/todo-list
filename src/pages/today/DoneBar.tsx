import { useCallback, useEffect, useRef, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { useStore } from '../../store/store';
import { itChuyenDong } from '../../ui/Xo';

export const BAR_MS = 6000;
/** Vuốt lên quá ngần này thì cất (px) */
const VUOT = 22;
/** Màn thấp: khoảng trời không đủ chỗ, thẻ sẽ đè lên thuyền nên phải nằm trên đầu trang */
const THAP_Q = '(max-height: 640px)';

export type LoaiBar = 'them' | 'xong';

/**
 * Thẻ nhỏ sau khi bấm Xong hoặc thêm gợi ý: chiếc thuyền (tối là đèn) vừa về bến, tên việc, việc gì vừa xảy ra, nút Hoàn tác.
 * Tự cất sau 6 giây, đường sóng dưới đáy rút dần theo; điện thoại vuốt lên là cất ngay.
 */
export function DoneBar({ loai, name, sub, barKey, onUndo, onClose }: { loai: LoaiBar; name: string; sub: string; barKey: number; onUndo: () => void; onClose: () => void }) {
  const mobile = useMedia(MOBILE_Q);
  const thap = useMedia(THAP_Q);
  const khung = useRef<HTMLDivElement>(null);
  const cat = useCallback((xa = 0) => {
    const e = khung.current;
    if (!e || typeof e.animate !== 'function' || itChuyenDong()) return onClose();
    e.style.pointerEvents = 'none';
    const a = e.animate([{}, { opacity: 0, transform: `translateY(${xa || 6}px)` }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = onClose;
  }, [onClose]);
  useEffect(() => {
    const id = setTimeout(() => cat(), BAR_MS);
    return () => clearTimeout(id);
  }, [barKey, cat]);
  // mỗi lúc một thẻ: có thông báo mới thì thẻ này nhường
  useEffect(() => (mobile ? useStore.subscribe((s, cu) => s.toast && s.toast !== cu.toast && onClose()) : undefined), [mobile, onClose]);

  const tu = useRef<number | null>(null);
  const lech = (e: PointerEvent) => Math.min(6, e.clientY - (tu.current ?? e.clientY));
  const tha = (e: PointerEvent<HTMLDivElement>) => {
    if (tu.current === null) return;
    const d = lech(e);
    tu.current = null;
    if (d < -VUOT && e.type === 'pointerup') cat(-70);
    else e.currentTarget.style.transform = '';
  };
  const vuot = mobile && {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      tu.current = e.clientY;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (tu.current !== null) e.currentTarget.style.transform = `translateY(${lech(e)}px)`;
    },
    onPointerUp: tha,
    onPointerCancel: tha,
  };
  const the = (
    <div ref={khung} className={'hn-bar2' + (mobile && thap ? ' hn-bar2--dt' : '')} data-loai={loai} role="status" aria-live="polite" key={barKey} {...vuot}>
      <i className="hinh" aria-hidden="true" />
      <span className="t">
        <b title={name}>{name}</b>
        <small>{sub}</small>
      </span>
      <button type="button" onClick={onUndo}>
        Hoàn tác
      </button>
      <u className="dem" aria-hidden="true" />
    </div>
  );
  return mobile && thap ? createPortal(the, document.body) : the;
}
