import { startTransition, useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import { useLocation, type Location } from 'react-router-dom';
import { create } from 'zustand';
import { giam } from '../ui/truot';
import { trangCua } from './routeChunks';
import { RAIL_GROUPS, ROUTES } from '../components/routes';

/** `dich`: đường dẫn vừa bấm mà trang cũ còn trên màn hình. `cho`: đang đợi tải tệp, không phải chỉ đang trôi ra. */
export const useChuyen = create<{ dich: string | null; cho: boolean }>(() => ({ dich: null, cho: false }));

/** Mục đang chọn trên thanh dưới, thanh bên: sáng lên ngay lúc bấm, không đợi trang đổi xong. */
export function useDuongChon(): string {
  const { pathname } = useLocation();
  return useChuyen((s) => s.dich) ?? pathname;
}

/** Mạng quá chậm thì thôi giữ trang cũ, sang hẳn màn chờ để người dùng biết là đang tải. */
const GIU_TOI_DA = 10000;
/** Trang cũ trôi ra trong chừng này (ms) rồi mới đổi. */
const RA = 95;
/** Vào phòng học: trang cũ lùi ra chậm hơn một chút, nối liền với căn phòng đang sáng lên. */
const RA_PHONG = 150;
const oPhong = (p: string) => p.startsWith('/phong');
/** Bấm tiếp trong khoảng này (ms) thì đổi trang ngay cho nhanh. */
export const LIEN_TIEP = 700;

const khungTrang = () => document.querySelector<HTMLElement>('[data-trang-troi]');
const troiDuoc = (tu: string, den: string) => ![tu, den].some((p) => p === '/' || p === '/chao') && !oPhong(tu) && !giam() && typeof khungTrang()?.animate === 'function';

/**
 * Vị trí đưa cho <Routes>. Bấm sang trang chưa có tệp thì vẫn là vị trí cũ, nên trang cũ còn nguyên và còn dùng được.
 * Có tệp rồi: điện thoại đổi ngay lúc chạm; máy tính thì chính trang cũ trôi ra ngay lúc bấm (card hình tự lo, máy yếu vẫn mượt), sau đó mới dựng trang mới:
 * khung nặng nhất rơi vào lúc màn hình đang trống nên không thấy khựng. Bấm trang khác giữa chừng thì theo trang bấm sau cùng.
 */
export function useGiuTrang(mobile: boolean): Location {
  const that = useLocation();
  const giu = useRef(that);
  const thoi = useRef('');
  const luc = useRef(-LIEN_TIEP);
  const lan = useRef({ key: that.key, troi: false });
  const [, ve] = useReducer((n: number) => n + 1, 0);
  const tu = giu.current.pathname;
  const den = that.pathname;
  if (lan.current.key !== that.key) lan.current = { key: that.key, troi: (!mobile || oPhong(den)) && tu !== den && performance.now() - luc.current >= LIEN_TIEP && troiDuoc(tu, den) };
  const trang = tu !== den && den !== thoi.current ? trangCua(den, mobile) : null;
  const cho = !!trang && !trang.san();
  const troi = tu !== den && !cho && lan.current.troi;
  const doi = cho || troi ? den : null;
  if (!doi) giu.current = that;
  useLayoutEffect(() => {
    useChuyen.setState({ dich: doi, cho });
  }, [doi, cho]);
  useLayoutEffect(() => {
    luc.current = performance.now();
  }, [den]);
  useEffect(() => {
    if (!cho || !trang) return;
    let bo = false;
    const xong = () => {
      if (bo) return;
      bo = true;
      thoi.current = den; // lỗi mạng cũng sang trang, ở đó có nút Tải lại
      startTransition(ve);
    };
    trang.tai().then(xong, xong);
    const hen = window.setTimeout(xong, GIU_TOI_DA);
    return () => {
      bo = true;
      window.clearTimeout(hen);
    };
  }, [cho, trang, den]);
  useLayoutEffect(() => {
    if (!troi) return;
    const a = khungTrang()?.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: oPhong(den) ? 'scale(1.03)' : kieuTroi(tu, den, mobile).ra }], { duration: oPhong(den) ? RA_PHONG : RA, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    const hen = window.setTimeout(() => {
      lan.current.troi = false;
      startTransition(ve); // dựng trang mới từng phần nhỏ, không dồn một cục
    }, oPhong(den) ? RA_PHONG : RA);
    return () => {
      window.clearTimeout(hen);
      a?.cancel();
    };
  }, [troi, tu, den, mobile]);
  useEffect(() => () => useChuyen.setState({ dich: null, cho: false }), []);
  return giu.current;
}

const TAB = ['/hom-nay', '/hop-viec', '/lich', '/khac'];
const COT = RAIL_GROUPS.flatMap((g) => g.keys).map((k) => ROUTES.find((r) => r.key === k)!.path);
const thu = (ds: string[], p: string) => ds.findIndex((t) => p === t || p.startsWith(t + '/'));

/** Chỗ của trang trên bờ hồ. Điện thoại: trang ngoài bốn tab nằm sâu trong Tất cả. */
export function choTrang(p: string, mobile: boolean): { vi: number; sau: number } {
  const i = thu(mobile ? TAB : COT, p);
  return i >= 0 ? { vi: i, sau: 0 } : { vi: mobile ? 3 : COT.length, sau: mobile ? 1 : 0 };
}

export interface Troi {
  /** chỗ trang mới bắt đầu, `d` là độ xa (đầu trang gần hơn thân trang) */
  vao: (d: number) => string;
  /** chỗ trang cũ trôi tới */
  ra: string;
}

/** Trang trôi theo hướng vịt bơi: thanh dưới thì ngang, thanh bên thì dọc; vào trang con của Tất cả thì tiến lại gần, quay ra thì lùi. */
export function kieuTroi(tu: string, den: string, mobile: boolean): Troi {
  const a = choTrang(tu, mobile);
  const b = choTrang(den, mobile);
  if (b.sau > a.sau) return { vao: (d) => `translateY(${18 * d}px) scale(${1 - 0.035 * d})`, ra: 'scale(1.03)' };
  if (b.sau < a.sau) return { vao: (d) => `translateY(${-10 * d}px) scale(${1 + 0.03 * d})`, ra: 'translateY(14px) scale(.97)' };
  const h = Math.sign(b.vi - a.vi) || 1;
  return mobile ? { vao: (d) => `translateX(${h * 18 * d}px)`, ra: `translateX(${-h * 28}px)` } : { vao: (d) => `translateY(${h * 26 * d}px)`, ra: `translateY(${-h * 16}px)` };
}

/** Hồ nhích theo chỗ của trang, như máy quay lia dọc bờ. Trang có thứ bấm được trên mặt hồ thì hồ đứng đúng chỗ. Chỉ máy tính: điện thoại đổi tab cần nhanh, hồ đứng yên. */
export function choHo(p: string): string {
  if (/^\/(hom-nay|tap-trung|xep-hang|phong|tro-ly|chao)/.test(p)) return 'none';
  return `translateX(${-0.28 * choTrang(p, false).vi}%) scale(1.065)`;
}
