import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

const giam = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EM_TRUOT = 'cubic-bezier(.22,.8,.28,1)';

/**
 * Nội dung vừa đổi (sang ngày khác, đổi tab...) thì lướt vào từ phía vừa đi tới, thay vì thay cái rụp.
 * `huong`: 1 là đi tới (vào từ phải), -1 là lùi, 0 là chỉ hiện dần lên. Chỉ hoạt hình, không dựng lại nội dung.
 */
export function useTruot(ref: RefObject<HTMLElement | null>, khoa: string | number, huong = 0) {
  const cu = useRef(khoa);
  useLayoutEffect(() => {
    if (cu.current === khoa) return;
    cu.current = khoa;
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;
    el.style.transform = '';
    const tu = giam() ? 'none' : huong ? `translateX(${huong * 44}px)` : 'translateY(12px)';
    el.animate([{ opacity: 0, transform: tu }, { opacity: 1, transform: 'none' }], { duration: giam() ? 160 : 340, easing: EM_TRUOT });
  }, [ref, khoa, huong]);
}

/** Hướng đi khi khóa là một thứ có thứ tự (ngày, số thứ tự tab): so với giá trị ngay trước đó. */
export function useHuong(gia: string | number): number {
  const cu = useRef(gia);
  const huong = useRef(0);
  if (cu.current !== gia) {
    huong.current = gia > cu.current ? 1 : -1;
    cu.current = gia;
  }
  return huong.current;
}

/** Giữ lại thứ vừa mất thêm một nhịp để nó kịp mờ đi. `ra` là đang trên đường biến mất. */
export function useGiuLai<T>(v: T | null | undefined, ms = 200): { v: T | null | undefined; ra: boolean } {
  const cu = useRef(v);
  const [, ve] = useState(0);
  const ra = !v && !!cu.current;
  if (v) cu.current = v;
  useEffect(() => {
    if (!ra) return;
    const id = setTimeout(() => {
      cu.current = null;
      ve((n) => n + 1);
    }, ms);
    return () => clearTimeout(id);
  }, [ra, ms]);
  return { v: v ?? cu.current, ra };
}

const TAB = ['/hom-nay', '/hop-viec', '/lich', '/khac'];
const bac = (p: string) => {
  const i = TAB.findIndex((t) => p.startsWith(t));
  return i < 0 ? TAB.length + p.split('/').length : i;
};
/** Chuyển trang: tab bên phải hoặc trang sâu hơn thì vào từ phải, quay về thì vào từ trái. */
export const huongTrang = (tu: string, den: string) => Math.sign(bac(den) - bac(tu));

/**
 * Điện thoại: lùi khỏi trang chi tiết phủ kín màn. Trang trượt và mờ đi TRÊN danh sách đã hiện sẵn bên dưới (`ra` để nơi gọi
 * thôi ẩn danh sách); đợi trượt xong mới hiện danh sách thì cả màn chớp một cái.
 */
export function useLuiRa(ref: RefObject<HTMLElement | null>, dong: () => void) {
  const [ra, setRa] = useState(false);
  const lui = () => {
    const el = ref.current;
    if (ra) return;
    if (giam() || !el || typeof el.animate !== 'function') return dong();
    setRa(true);
    const a = el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(34%)', opacity: 0 }], { duration: 230, easing: 'cubic-bezier(.4,0,.8,.7)', fill: 'forwards' });
    a.onfinish = () => {
      flushSync(() => {
        dong();
        setRa(false);
      });
      a.cancel();
    };
  };
  return { lui, ra };
}
