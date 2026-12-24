import { EM_TRUOT } from '../../ui/truot';

/** Khung của ô cửa vừa bấm, để căn phòng mở rộng ra từ đúng chỗ đó. */
let cua: DOMRect | null = null;
export const nhoCua = (e: Element | null): void => {
  cua = e?.getBoundingClientRect() ?? null;
};

/** Gọi khi phòng vừa hiện: nở từ ô cửa ra kín màn. Không có ô cửa (mở bằng link, tải lại trang) thì thôi. */
export function moCua(el: HTMLElement | null): void {
  const r = cua;
  cua = null;
  if (!r || !el || typeof el.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // trang bên dưới không được lộ ra trong lúc nở
  const lot = document.body.appendChild(document.createElement('div'));
  lot.className = 'phg-lot';
  const bo = () => lot.remove();
  el.animate(
    [{ opacity: 1, clipPath: `inset(${Math.max(0, r.top)}px ${innerWidth - r.right}px ${Math.max(0, innerHeight - r.bottom)}px ${r.left}px round 22px)` }, { opacity: 1, clipPath: 'inset(0 round 0)' }],
    { duration: 460, easing: EM_TRUOT },
  ).finished.then(bo, bo);
}
