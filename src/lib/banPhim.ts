import { create } from 'zustand';
import { laApp } from './laApp';

/*
 * Bàn phím ảo KHÔNG làm trang co lại. Trang co theo bàn phím thì mọi bảng trượt, cả mặt hồ phải dựng lại giữa lúc đang trượt:
 * đó là cú giật khi mở, đóng form. Ở đây bàn phím chỉ phủ lên, độ cao của nó nằm trong biến --kb (xem CHO_KB), chỗ nào cần thì tự nhấc lên.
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

/*
 * Bảng vừa mở đã tự đặt con trỏ vào ô nhập (Thêm việc...): bàn phím lên trễ hơn bảng chừng 0,1 giây, bảng đang trượt lên lại phải co và nhảy thêm một nhịp.
 * Nên nhớ độ cao bàn phím lần trước, mở bảng thẳng vào chỗ đó. Máy nào không tự bật bàn phím (iOS, có bàn phím rời) thì không đoán nữa.
 */
const KEY_PHIM = 'nhip-phim';
const CHO_PHIM_MS = 900;
function phimNho(): number {
  try {
    const { rong, cao } = JSON.parse(localStorage.getItem(KEY_PHIM) ?? '{}') as { rong?: number; cao?: number };
    return rong === window.innerWidth && typeof cao === 'number' && cao < window.innerHeight * 0.7 ? cao : 0;
  } catch {
    return 0;
  }
}
function nhoPhim(cao: number): void {
  try {
    if (cao) localStorage.setItem(KEY_PHIM, JSON.stringify({ rong: window.innerWidth, cao }));
    else localStorage.removeItem(KEY_PHIM);
  } catch {
    /* không nhớ được thì bảng nhấc lên theo bàn phím như thường */
  }
}

/*
 * --kb chỉ đặt cho những chỗ thật sự dùng. Đặt ở gốc trang thì mỗi lần bàn phím lên, xuống máy phải tính lại kiểu dáng của mọi phần tử,
 * kể cả trang đang nằm dưới bảng: trên Galaxy A25 đó là cú khựng hơn 100 ms lúc mở form. Thêm chỗ mới đọc var(--kb) thì thêm vào đây.
 */
export const CHO_KB = ".m-sheet-surface,.m-feedback-scrim,.chao,html[data-phim='trang'] .m-layer,html[data-phim='trang'] .s3 .det.open";
let the: HTMLStyleElement | null = null;
let cao = 0;
/** Độ cao bàn phím đang phủ lên app, px. */
export const caoPhim = (): number => cao;
function datKb(px: number): void {
  if (px === cao) return;
  cao = px;
  the ??= document.head.appendChild(document.createElement('style'));
  the.textContent = px ? `${CHO_KB}{--kb:${px}px}` : '';
}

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
  let doan = 0;
  let henDoan = 0;
  let tuMo = 0; // lúc ô trong bảng tự nhận con trỏ, không phải do ngón tay chạm vào ô
  let chamO = -1e9;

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
    const that = cao > 60 ? cao : 0;
    if (that) {
      if (tuMo && performance.now() - tuMo < CHO_PHIM_MS) nhoPhim(that);
      tuMo = 0;
      doan = 0;
      window.clearTimeout(henDoan);
    }
    const moi = that || doan;
    if (moi !== kb) {
      const truot = kb >= 0 && !doan && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const bang = truot ? [...document.querySelectorAll<HTMLElement>('.m-sheet-surface:not(.is-closing)')] : [];
      const cu = bang.map((b) => b.getBoundingClientRect().top);
      kb = moi;
      datKb(moi);
      // bảng đã tới chỗ mới ngay, chỉ hình ảnh trượt từ chỗ cũ sang. Đo mép trên thật: bảng cao vừa dời vừa co nên mép trên đi ít hơn bàn phím nhiều
      bang.forEach((b, i) => {
        const lech = cu[i]! - b.getBoundingClientRect().top;
        if (Math.abs(lech) > 1) b.animate?.([{ translate: `0 ${lech}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
      });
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
  const vaoO = () => {
    const o = oDangGo();
    if (!kb && o?.closest(BANG) && performance.now() - chamO > 600 && !tuMo) {
      tuMo = performance.now();
      doan = phimNho();
      window.clearTimeout(henDoan);
      henDoan = window.setTimeout(() => {
        tuMo = 0;
        if (!doan) return;
        doan = 0;
        nhoPhim(0);
        xet();
      }, CHO_PHIM_MS);
    }
    xet();
  };
  const cham = (e: Event) => {
    if (e.target instanceof Element && e.target.closest(O_GO)) chamO = performance.now();
  };
  window.__nhipPhim = (px) => {
    may = px;
    xet();
  };
  xet();
  phu?.addEventListener('geometrychange', xet);
  vv?.addEventListener('resize', xet);
  window.addEventListener('resize', xet);
  document.addEventListener('focusin', vaoO);
  document.addEventListener('pointerdown', cham, true);
  return () => {
    window.cancelAnimationFrame(khung);
    phu?.removeEventListener('geometrychange', xet);
    vv?.removeEventListener('resize', xet);
    window.removeEventListener('resize', xet);
    document.removeEventListener('focusin', vaoO);
    document.removeEventListener('pointerdown', cham, true);
    window.clearTimeout(henDoan);
    delete window.__nhipPhim;
    if (phu) phu.overlaysContent = truoc;
    datKb(0);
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
