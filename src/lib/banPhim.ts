import { create } from 'zustand';
import { laApp } from './laApp';

/*
 * Bàn phím ảo KHÔNG làm trang co lại. Trang co theo bàn phím thì mọi bảng trượt, cả mặt hồ phải dựng lại giữa lúc đang trượt:
 * đó là cú giật khi mở, đóng form. Ở đây bàn phím chỉ phủ lên, độ cao của nó nằm trong biến --kb, chỗ nào cần thì tự nhấc lên.
 *  - App Android: Android báo độ cao qua window.__nhipPhim (MainActivity.java).
 *  - Chrome, Samsung trên Android: VirtualKeyboard.overlaysContent.
 *  - iOS và trình duyệt khác: đo bằng visualViewport.
 *  - Máy cũ vẫn co trang (Android dưới 11): --kb là 0, chỉ nhận ra là bàn phím đang mở.
 * html[data-phim]: "trang" khi đang gõ ở ô nằm trên trang, "bang" khi ô nằm trong bảng trượt.
 */
type Phim = '' | 'trang' | 'bang';
export const useBanPhim = create<{ phim: Phim }>()(() => ({ phim: '' }));

interface VirtualKeyboardLike extends EventTarget {
  overlaysContent: boolean;
  readonly boundingRect: DOMRectReadOnly;
}
declare global {
  interface Window {
    __nhipPhim?: (px: number) => void;
  }
}

const O_GO = 'textarea, select, [contenteditable="true"], input:not([type=checkbox], [type=radio], [type=button], [type=range], [type=file], [type=date])';
const BANG = '.m-sheet-surface, [role="dialog"]';
const oDangGo = () => {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.matches(O_GO) ? el : null;
};

let chu = 0;
let tat = () => {};

function mo(): () => void {
  const root = document.documentElement;
  const vk = laApp() ? undefined : (navigator as Navigator & { virtualKeyboard?: VirtualKeyboardLike }).virtualKeyboard;
  const phu = vk && 'overlaysContent' in vk ? vk : undefined;
  const vv = window.visualViewport;
  const truoc = phu?.overlaysContent ?? false;
  if (phu) phu.overlaysContent = true;
  let may = 0;
  let kb = -1;
  let rong = window.innerWidth;
  let caoNhat = window.innerHeight;
  let khung = 0;

  const hienO = () => {
    window.cancelAnimationFrame(khung);
    khung = window.requestAnimationFrame(() => oDangGo()?.scrollIntoView?.({ block: 'nearest' }));
  };
  const xet = () => {
    if (window.innerWidth !== rong) {
      rong = window.innerWidth;
      caoNhat = 0;
    }
    caoNhat = Math.max(caoNhat, window.innerHeight);
    const o = oDangGo();
    const cao = Math.max(0, Math.round(may || (phu ? phu.boundingRect.height : vv && Math.abs(vv.scale - 1) < 0.02 ? window.innerHeight - vv.height - vv.offsetTop : 0)));
    const moi = cao > 60 ? cao : 0;
    if (moi !== kb) {
      const lech = kb < 0 ? 0 : moi - kb;
      kb = moi;
      root.style.setProperty('--kb', `${moi}px`);
      // bảng đã tới chỗ mới ngay, chỉ hình ảnh trượt theo bàn phím
      if (lech && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        document.querySelectorAll<HTMLElement>('.m-sheet-surface:not(.is-closing)').forEach((b) => b.animate?.([{ translate: `0 ${lech}px` }, { translate: '0 0' }], { duration: 230, easing: 'cubic-bezier(.2,.7,.2,1)' }));
    }
    const co = Boolean(o) && caoNhat - window.innerHeight > 120;
    const phim: Phim = !moi && !co ? '' : (o ?? document.activeElement)?.closest(BANG) ? 'bang' : 'trang';
    if (phim !== useBanPhim.getState().phim) {
      if (phim) root.dataset.phim = phim;
      else delete root.dataset.phim;
      useBanPhim.setState({ phim });
    }
    if (phim) hienO();
  };
  window.__nhipPhim = (px) => {
    may = px;
    xet();
  };
  xet();
  phu?.addEventListener('geometrychange', xet);
  vv?.addEventListener('resize', xet);
  window.addEventListener('resize', xet);
  document.addEventListener('focusin', xet);
  return () => {
    window.cancelAnimationFrame(khung);
    phu?.removeEventListener('geometrychange', xet);
    vv?.removeEventListener('resize', xet);
    window.removeEventListener('resize', xet);
    document.removeEventListener('focusin', xet);
    delete window.__nhipPhim;
    if (phu) phu.overlaysContent = truoc;
    root.style.removeProperty('--kb');
    delete root.dataset.phim;
    useBanPhim.setState({ phim: '' });
  };
}

/** Bật theo dõi bàn phím; nhiều nơi cùng bật thì chỉ một bộ chạy, nơi cuối cùng tắt mới trả lại như cũ. */
export function batBanPhim(): () => void {
  if (chu++ === 0) tat = mo();
  let xong = false;
  return () => {
    if (xong) return;
    xong = true;
    if (--chu === 0) tat();
  };
}
