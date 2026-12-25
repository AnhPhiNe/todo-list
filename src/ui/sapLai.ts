import { useEffect, type RefObject } from 'react';
import { EM, itChuyenDong } from './Xo';

/** Mỗi lượt bấm chỉ xem tối đa ngần này phần, đủ cho mọi trang mà máy yếu vẫn nhẹ */
const TOI_DA = 160;
const SAU = 5;

type Vi = Map<Element, { y: number; x: number }>;

/** Các phần đang chiếm chỗ trong khung, từ ngoài vào trong. Bỏ phần nổi (bảng, thông báo) vì chúng không đẩy ai. */
function doc(goc: Element, vao: Vi, sau = 0) {
  for (const e of goc.children) {
    if (vao.size >= TOI_DA) return;
    if (!(e instanceof HTMLElement) || e.hasAttribute('inert')) continue;
    const r = e.getBoundingClientRect();
    if (r.height < 2 || r.width < 40 || r.top > innerHeight + 400 || r.bottom < -400) continue;
    vao.set(e, { y: r.top, x: r.left });
    if (sau < SAU && !e.matches('button,p,h1,h2,h3,label')) doc(e, vao, sau + 1);
  }
}

type Viec = [Element, Keyframe[], number];
const hien = (y: number): Keyframe[] => [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }];

/**
 * So chỗ cũ với chỗ mới: phần dời chỗ thì trượt tới, phần mới thì hiện dần. Con đi theo cha nên chỉ tính phần lệch riêng.
 * Chỉ đo và ghi lại việc cần làm: đo xen với chạy hiệu ứng thì trình duyệt phải dàn trang lại sau mỗi phần tử.
 */
function so(goc: Element, cu: Vi, dangChay: Set<Element | null>, lechCha: number, ra: Viec[], dem: { n: number }, sau = 0) {
  for (const e of goc.children) {
    if (dem.n >= TOI_DA) return;
    if (!(e instanceof HTMLElement)) continue;
    const r = e.getBoundingClientRect();
    if (r.height < 2 || r.width < 40 || r.top > innerHeight + 400 || r.bottom < -400) continue;
    dem.n++;
    // đang có chuyển động riêng thì để yên
    if (dangChay.has(e)) continue;
    const truoc = cu.get(e);
    if (!truoc) {
      if (getComputedStyle(e).position === 'fixed') continue;
      // khung mới thế đúng chỗ khung cũ (chọn mục khác): giữ khung đứng yên, chỉ chữ bên trong hiện dần, để nền không chớp
      const theCho = [...cu].some(([k, v]) => !k.isConnected && Math.abs(v.x - r.left) < 2 && Math.abs(v.y - r.top) < 2);
      if (theCho && e.children.length > 1) for (const c of e.children) ra.push([c, hien(6), 240]);
      else ra.push([e, hien(8), 240]);
      continue;
    }
    const lech = truoc.y - r.top;
    const rieng = lech - lechCha;
    // nhảy quá xa hoặc đổi cột là đổi hẳn bố cục, trượt sẽ rối mắt
    if (Math.abs(rieng) > 1.5 && Math.abs(rieng) < 520 && Math.abs(truoc.x - r.left) < 2) ra.push([e, [{ transform: `translateY(${rieng}px)` }, { transform: 'none' }], 260]);
    if (sau < SAU && !e.matches('button,p,h1,h2,h3,label')) so(e, cu, dangChay, lech, ra, dem, sau + 1);
  }
}

/**
 * Bấm một nút làm nội dung mở thêm, bớt đi hay đổi chỗ thì các phần còn lại trượt tới chỗ mới thay vì nhảy một phát.
 * Gắn một lần cho cả trang: ghi vị trí ngay trước khi nút chạy, so lại ở khung hình kế tiếp (trước khi vẽ nên không nháy).
 */
export function useSapLai(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const goc = ref.current;
    if (!goc || typeof goc.animate !== 'function') return;
    let cho = 0;
    const bam = (ev: MouseEvent) => {
      if (cho || itChuyenDong() || !(ev.target instanceof Element) || !ev.target.closest('button,summary,label,[role=button]')) return;
      const cu: Vi = new Map();
      doc(goc, cu);
      const cuon = scrollY;
      cho = requestAnimationFrame(() => {
        cho = 0;
        if (!goc.isConnected || cuon !== scrollY) return;
        const dangChay = new Set(goc.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').map((a) => (a.effect as KeyframeEffect | null)?.target ?? null));
        if (dangChay.has(goc)) return;
        const ra: Viec[] = [];
        so(goc, cu, dangChay, 0, ra, { n: 0 });
        for (const [e, khung, ms] of ra) e.animate(khung, { duration: ms, easing: EM });
      });
    };
    goc.addEventListener('click', bam, true);
    return () => {
      goc.removeEventListener('click', bam, true);
      cancelAnimationFrame(cho);
    };
  }, [ref]);
}
