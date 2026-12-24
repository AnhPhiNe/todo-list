import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject, type TouchEvent as ReactTouchEvent } from 'react';

/**
 * Vuốt ngang dùng chung cho mọi trang mobile (Lịch đổi ngày/cụm/tháng, đổi tab ở Thống kê, Nhật ký, Để sau, Mục tiêu).
 *
 * Vì sao viết lại: bản cũ đọc pointerdown/pointerup. Khi ngón tay nằm trong một vùng cuộn (lưới giờ ở Lịch, lưới tháng),
 * trình duyệt nhận cử chỉ là cuộn và bắn pointercancel, nên pointerup không bao giờ tới và cú vuốt bị nuốt; bản cũ
 * cũng bỏ qua mọi cú vuốt bắt đầu trên nút (khối việc, hàng danh sách) nên "lúc được lúc không" tùy chỗ đặt ngón tay.
 *
 * Bản này: chạm thì đọc touch events (vẫn tới đủ kể cả sau pointercancel), chuột/bút thì đọc pointer events;
 * khóa trục sau ~10px theo chiều trội; trục ngang đủ 50px (hoặc lướt nhanh ≥ 24px) thì đổi; bỏ qua cú chạm bắt đầu
 * sát mép màn hình (nhường cử chỉ lùi trang của iOS), cú chạm nhiều ngón, ô nhập, thanh trượt, vùng cuộn ngang
 * và phần tử nằm trong cổng (portal) không thuộc vùng vuốt. Nếu vùng cuộn dọc đã thực sự cuộn thì không đổi.
 */

/** Ngón tay trượt bao xa (px) thì chốt trục ngang/dọc. */
export const SWIPE_LOCK_PX = 10;
/** Quãng ngang tối thiểu để đổi (px). */
export const SWIPE_MIN_DX = 50;
/** Lướt nhanh: quãng ngắn hơn vẫn đổi nếu đủ tốc độ. */
export const SWIPE_FLICK_DX = 24;
export const SWIPE_FLICK_SPEED = 0.35; // px/ms
/** Bỏ qua cú chạm bắt đầu trong dải này sát mép trái/phải màn hình (cử chỉ lùi trang của iOS Safari). */
export const SWIPE_EDGE_PX = 20;

export type SwipeAxis = 'x' | 'y' | null;

/** Chốt trục khi đã trượt đủ xa: chiều nào trội hơn thì theo chiều đó. */
export function lockAxis(dx: number, dy: number): SwipeAxis {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_LOCK_PX) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
}

/** Quyết định khi nhấc tay: 1 = vuốt trái (tới), -1 = vuốt phải (lùi), 0 = không đổi. */
export function decideSwipe(dx: number, dy: number, axis: SwipeAxis = null, speed = 0): -1 | 0 | 1 {
  const ax = axis ?? lockAxis(dx, dy);
  if (ax !== 'x') return 0;
  const adx = Math.abs(dx);
  if (adx <= Math.abs(dy)) return 0;
  if (adx >= SWIPE_MIN_DX || (adx >= SWIPE_FLICK_DX && speed >= SWIPE_FLICK_SPEED)) return dx < 0 ? 1 : -1;
  return 0;
}

/** Giữ tên cũ: kiểm tra một cú vuốt chỉ từ điểm đầu/cuối. */
export function detectHorizontalSwipe(dx: number, dy: number): -1 | 0 | 1 {
  return decideSwipe(dx, dy);
}

const BLOCK_SELECTOR = '[data-no-swipe], input, textarea, select, [contenteditable="true"], [role="slider"], .m-cal-rz';

function scrollsX(el: HTMLElement): boolean {
  if (el.scrollWidth <= el.clientWidth + 1) return false;
  const ox = getComputedStyle(el).overflowX;
  return ox === 'auto' || ox === 'scroll';
}

/** Các vùng cuộn dọc từ phần tử chạm lên tới gốc vùng vuốt (để biết cú chạm đã thành cuộn hay chưa). */
function scrollersOf(target: HTMLElement, root: HTMLElement): HTMLElement[] {
  const list: HTMLElement[] = [];
  for (let el: HTMLElement | null = target; el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1) list.push(el);
    if (el === root) break;
  }
  return list;
}

/** Cú chạm có được phép bắt đầu vuốt ngang không. */
export function swipeStartAllowed(target: EventTarget | null, root: HTMLElement): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  // Phần tử trong cổng (bảng trượt, menu) vẫn nổi bọt sự kiện React qua đây nhưng không nằm trong vùng vuốt.
  if (!root.contains(el)) return false;
  if (el.closest(BLOCK_SELECTOR)) return false;
  for (let cur: HTMLElement | null = el; cur && cur !== root; cur = cur.parentElement) {
    if (scrollsX(cur)) return false;
  }
  return true;
}

interface Track {
  source: 'touch' | 'pointer';
  id: number;
  startX: number;
  startY: number;
  axis: SwipeAxis;
  samples: Array<{ x: number; t: number }>;
  scrollers: Array<{ el: HTMLElement; top: number }>;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Hook vuốt ngang. Trả về các handler để rải lên phần tử gốc của vùng vuốt; phần tử đó (và mọi vùng cuộn dọc bên trong)
 * cần `touch-action: pan-y` để trình duyệt chỉ tự xử lý cuộn dọc.
 */
export function useHorizontalSwipe({
  enabled,
  onSwipe,
  stopPropagation = false,
  theo,
}: {
  enabled: boolean;
  onSwipe: (dir: -1 | 1) => void;
  stopPropagation?: boolean;
  /** phần tử đi theo ngón tay trong lúc vuốt; chưa đủ xa thì trượt về chỗ cũ */
  theo?: RefObject<HTMLElement | null>;
}) {
  const trackRef = useRef<Track | null>(null);
  const suppressClickUntil = useRef(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;

  // Bị tắt giữa chừng (vd vừa vào giữ-kéo ở Lịch) thì bỏ hẳn cú vuốt đang theo dõi.
  useEffect(() => {
    if (enabled) return;
    trackRef.current = null;
    const el = theo?.current;
    if (el) el.style.transform = '';
  }, [enabled, theo]);

  const veCho = () => {
    const el = theo?.current;
    const tu = el?.style.transform;
    if (!el || !tu) return;
    el.style.transform = '';
    el.animate?.([{ transform: tu }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.22,.8,.28,1)' });
  };

  const begin = (source: Track['source'], id: number, x: number, y: number, target: EventTarget | null, root: HTMLElement) => {
    trackRef.current = null;
    if (!enabledRef.current) return;
    if (source === 'touch') {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
      if (x < SWIPE_EDGE_PX || (vw > 0 && x > vw - SWIPE_EDGE_PX)) return;
    }
    if (!swipeStartAllowed(target, root)) return;
    trackRef.current = {
      source,
      id,
      startX: x,
      startY: y,
      axis: null,
      samples: [{ x, t: now() }],
      scrollers: scrollersOf(target as HTMLElement, root).map((el) => ({ el, top: el.scrollTop })),
    };
  };

  const move = (x: number, y: number) => {
    const tr = trackRef.current;
    if (!tr) return;
    if (!tr.axis) tr.axis = lockAxis(x - tr.startX, y - tr.startY);
    tr.samples.push({ x, t: now() });
    if (tr.samples.length > 6) tr.samples.shift();
    const el = theo?.current;
    if (el && tr.axis === 'x' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) el.style.transform = `translateX(${Math.round((x - tr.startX) * 0.5)}px)`;
  };

  const finish = (x: number, y: number) => {
    const tr = trackRef.current;
    trackRef.current = null;
    if (!tr || !enabledRef.current) return;
    move(x, y);
    const dx = x - tr.startX;
    const dy = y - tr.startY;
    const axis = tr.axis ?? lockAxis(dx, dy);
    // Kéo ngang rồi thả (chuột) thì trình duyệt vẫn bắn click: chặn để không bấm nhầm thứ nằm dưới.
    if (axis === 'x') suppressClickUntil.current = Date.now() + 450;
    // Vùng cuộn dọc đã thực sự cuộn: cú chạm là cuộn, không phải vuốt.
    if (tr.scrollers.some((s) => Math.abs(s.el.scrollTop - s.top) > 4)) return veCho();
    const recent = tr.samples.filter((s) => s.t >= tr.samples[tr.samples.length - 1].t - 120);
    const first = recent[0];
    const last = recent[recent.length - 1];
    const speed = last.t > first.t ? Math.abs(last.x - first.x) / (last.t - first.t) : 0;
    const dir = decideSwipe(dx, dy, axis, speed);
    if (dir !== 0) {
      suppressClickUntil.current = Date.now() + 450;
      onSwipeRef.current(dir);
    }
    veCho();
  };

  const stop = (e: { stopPropagation: () => void }) => {
    if (stopPropagation) e.stopPropagation();
  };

  return {
    onTouchStart: (e: ReactTouchEvent<HTMLElement>) => {
      stop(e);
      suppressClickUntil.current = 0;
      if (e.touches.length !== 1) {
        trackRef.current = null; // hai ngón (thu phóng) không phải vuốt
        return;
      }
      const t = e.touches[0];
      begin('touch', t.identifier, t.clientX, t.clientY, e.target, e.currentTarget);
    },
    onTouchMove: (e: ReactTouchEvent<HTMLElement>) => {
      stop(e);
      const tr = trackRef.current;
      if (!tr || tr.source !== 'touch') return;
      if (e.touches.length !== 1) {
        trackRef.current = null;
        veCho();
        return;
      }
      const t = Array.from(e.touches).find((it) => it.identifier === tr.id);
      if (t) move(t.clientX, t.clientY);
    },
    onTouchEnd: (e: ReactTouchEvent<HTMLElement>) => {
      stop(e);
      const tr = trackRef.current;
      if (!tr || tr.source !== 'touch') return;
      const t = Array.from(e.changedTouches).find((it) => it.identifier === tr.id);
      if (!t) return;
      finish(t.clientX, t.clientY);
    },
    onTouchCancel: (e: ReactTouchEvent<HTMLElement>) => {
      stop(e);
      if (trackRef.current?.source === 'touch') trackRef.current = null;
      veCho();
    },
    // Chuột/bút (máy tính bảng, thử trên máy tính). Ngón tay đã có touch events ở trên nên bỏ qua pointer loại touch:
    // pointer của ngón tay bị hủy (pointercancel) ngay khi trình duyệt bắt đầu cuộn, không đáng tin cho vuốt.
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      stop(e);
      if (e.pointerType === 'touch') return;
      suppressClickUntil.current = 0;
      if (e.isPrimary === false || (e.button !== undefined && e.button !== 0)) {
        trackRef.current = null;
        return;
      }
      begin('pointer', e.pointerId ?? 0, e.clientX, e.clientY, e.target, e.currentTarget);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const tr = trackRef.current;
      if (!tr || tr.source !== 'pointer' || e.pointerType === 'touch') return;
      if (e.pointerId !== undefined && e.pointerId !== tr.id) return;
      move(e.clientX, e.clientY);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      stop(e);
      const tr = trackRef.current;
      if (!tr || tr.source !== 'pointer' || e.pointerType === 'touch') return;
      if (e.pointerId !== undefined && e.pointerId !== tr.id) return;
      finish(e.clientX, e.clientY);
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
      stop(e);
      if (trackRef.current?.source === 'pointer') trackRef.current = null;
      veCho();
    },
    onClickCapture: (e: { detail: number; preventDefault: () => void; stopPropagation: () => void }) => {
      if (e.detail > 0 && Date.now() < suppressClickUntil.current) {
        suppressClickUntil.current = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
