import { useCallback, useEffect, useRef, useState } from 'react';

/** Ngưỡng kéo (px) trước khi bắt đầu kéo: chạm nhẹ hay bấm chuột không bị hiểu là kéo. */
export const DRAG_THRESHOLD = 4;
/** Bước làm tròn khi dời khối theo giờ. */
export const SNAP_MINUTES = 15;
/** Trên cảm ứng, giữ ngón tay chừng này mili giây mới bắt đầu kéo, để không lẫn với cuộn. */
export const TOUCH_HOLD_MS = 300;
/** Tay nắm ở mép dưới khối: giữ ngắn hơn một chút. Không bắt kéo ngay, vì vuốt cuộn trang rất hay bắt đầu đúng chỗ này. */
export const TOUCH_HOLD_MEP_MS = 220;
/**
 * Chạm rồi kéo: ngón tay đặt xuống chừng này mili giây rồi nhích là kéo luôn, không phải giữ yên chờ khối nhấc lên.
 * Vuốt để cuộn thì ngón tay đi ngay khi vừa chạm, sớm hơn mốc này nhiều, nên hai cử chỉ không lẫn nhau.
 */
export const TOUCH_SAN_MS = 140;
/** Vùng sát mép (px) bắt đầu tự cuộn và tốc độ cuộn tối đa mỗi khung hình (px). */
export const EDGE_ZONE = 48;
export const MAX_SCROLL_STEP = 18;

/** Làm tròn số phút tới bội gần nhất của `step`. */
export const snapMinutes = (minutes: number, step = SNAP_MINUTES) => Math.round(minutes / step) * step;

/** Đã kéo đủ xa để tính là kéo chưa (khoảng cách thẳng từ điểm bấm). */
export const passedThreshold = (dx: number, dy: number, t = DRAG_THRESHOLD) => Math.hypot(dx, dy) >= t;

/**
 * Độ cuộn mỗi khung hình khi con trỏ ở vị trí `pos` trên trục, vùng cuộn chạy từ `start` tới `end`.
 * Âm là cuộn lên/trái, dương là xuống/phải, 0 là không cuộn; càng sát mép càng nhanh, tối đa `max`.
 */
export function autoScrollDelta(pos: number, start: number, end: number, zone = EDGE_ZONE, max = MAX_SCROLL_STEP): number {
  if (end - start < zone * 2) return 0;
  if (pos < start + zone) return -Math.round(max * Math.min(1, (start + zone - pos) / zone));
  if (pos > end - zone) return Math.round(max * Math.min(1, (pos - (end - zone)) / zone));
  return 0;
}

export interface MoveState {
  minute: number;
  duration: number;
  /** chỉ số ngày trong tuần đang xem, 0 là cột đầu */
  day: number;
}

/**
 * Dời bằng phím mũi tên khi khối đang focus (đường thay thế không cần kéo):
 * lên/xuống đổi giờ 15 phút, Shift cộng mũi tên đổi thời lượng, trái/phải đổi ngày.
 * Trả về trạng thái mới, hoặc null nếu phím không liên quan hoặc không đổi được (chạm biên ngày/thời lượng tối thiểu).
 */
export function moveByKey(
  e: { key: string; shiftKey?: boolean },
  cur: MoveState,
  limits: { days: number; minDuration?: number } = { days: 7 },
): MoveState | null {
  const min = limits.minDuration ?? SNAP_MINUTES;
  const shift = Boolean(e.shiftKey);
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const dir = e.key === 'ArrowUp' ? -1 : 1;
    if (shift) {
      const duration = Math.max(min, cur.duration + dir * SNAP_MINUTES);
      return duration === cur.duration ? null : { ...cur, duration };
    }
    const minute = Math.min(1440 - cur.duration, Math.max(0, cur.minute + dir * SNAP_MINUTES));
    return minute === cur.minute ? null : { ...cur, minute };
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (shift) return null;
    const day = Math.min(limits.days - 1, Math.max(0, cur.day + (e.key === 'ArrowLeft' ? -1 : 1)));
    return day === cur.day ? null : { ...cur, day };
  }
  return null;
}

export interface DragPoint {
  x: number;
  y: number;
}

export interface UseDragMoveOptions<T> {
  /** vùng cuộn để tự cuộn khi kéo sát mép (theo trục dọc) */
  scrollEl?: () => HTMLElement | null;
  /** tốc độ tự cuộn tối đa mỗi khung hình (px); khung nhỏ nên để chậm */
  maxScroll?: number;
  /** bắt đầu kéo (đã vượt ngưỡng, hoặc đã giữ đủ lâu trên cảm ứng) */
  onStart?: (item: T, p: DragPoint) => void;
  /** mỗi lần con trỏ hoặc vùng cuộn đổi: tính chỗ sẽ thả để hiện bóng khối và cảnh báo trùng giờ TRƯỚC khi thả */
  onMove?: (item: T, p: DragPoint) => void;
  /** thả chuột; chỉ gọi nếu đã thật sự kéo */
  onDrop?: (item: T, p: DragPoint) => void;
  onCancel?: (item: T) => void;
  threshold?: number;
  holdMs?: number;
  /** mục này cần giữ lâu hay mau hơn mặc định (tay nắm ở mép khối) */
  giu?: (item: T) => number | undefined;
  /** từ mốc này (ms) hễ nhích tay là kéo; mặc định TOUCH_SAN_MS. Chỗ trống hay dùng để cuộn thì đặt bằng thời gian giữ */
  san?: (item: T) => number | undefined;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Rung nhẹ (chỉ khi máy hỗ trợ và không bật giảm chuyển động). */
export function haptic(ms = 10) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && !reducedMotion()) navigator.vibrate(ms);
}

/**
 * Hook kéo dùng chung (gom phần chung của kéo ở Lịch và Hộp việc; S2 sẽ chuyển hai trang đó sang dùng).
 * Pointer events; ngưỡng 4px; tự cuộn khi kéo sát mép; trên cảm ứng: vuốt ngay là cuộn, chạm chừng một nhịp rồi kéo là kéo, giữ yên 300ms thì khối tự nhấc lên.
 * Dùng: `const { drag, begin } = useDragMove({...}); <div onPointerDown={(e) => begin(e, item)} />`.
 */
export function useDragMove<T>(opts: UseDragMoveOptions<T>) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const [drag, setDrag] = useState<{ item: T; point: DragPoint } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);

  // Đang kéo bằng ngón tay thì chặn cuộn. Phải gắn sẵn từ trước: gắn lúc đã chạm xuống thì trình duyệt vẫn giành cử chỉ để cuộn và hủy việc kéo.
  const dangKeo = useRef(false);
  useEffect(() => {
    const chan = (e: TouchEvent) => {
      if (dangKeo.current && e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchmove', chan, { passive: false });
    return () => window.removeEventListener('touchmove', chan);
  }, []);

  const begin = useCallback((e: { pointerId: number; pointerType?: string; button?: number; clientX: number; clientY: number; timeStamp?: number }, item: T) => {
    if (e.button !== undefined && e.button !== 0) return;
    cleanup.current?.();
    const o = () => optsRef.current;
    const threshold = o().threshold ?? DRAG_THRESHOLD;
    const touch = e.pointerType === 'touch';
    const startX = e.clientX;
    const startY = e.clientY;
    let p: DragPoint = { x: startX, y: startY };
    let active = false;
    let held = !touch;
    let raf = 0;
    const san = o().san?.(item) ?? TOUCH_SAN_MS;
    const luc0 = performance.now();
    let holdTimer: ReturnType<typeof setTimeout> | undefined;

    const start = () => {
      active = true;
      dangKeo.current = touch;
      o().onStart?.(item, p);
      if (touch) haptic(10);
      setDrag({ item, point: p });
      loop();
    };
    const loop = () => {
      const el = o().scrollEl?.();
      if (el) {
        const r = el.getBoundingClientRect();
        const d = autoScrollDelta(p.y, r.top, r.bottom, EDGE_ZONE, o().maxScroll ?? MAX_SCROLL_STEP);
        if (d) {
          el.scrollTop += d;
          o().onMove?.(item, p);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      p = { x: ev.clientX, y: ev.clientY };
      if (!active) {
        const far = passedThreshold(p.x - startX, p.y - startY, threshold);
        if (touch && !held) {
          if (!far) return;
          // đo bằng giờ của chính cú chạm, để máy đang bận xử lý chậm cũng không nhầm vuốt thành kéo
          const da = e.timeStamp ? ev.timeStamp - e.timeStamp : performance.now() - luc0;
          if (da < san) return end(false); // vừa chạm đã đi: đang cuộn
          held = true;
          clearTimeout(holdTimer);
        }
        if (!far) return;
        start();
      }
      ev.preventDefault();
      o().onMove?.(item, p);
      setDrag({ item, point: p });
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      p = { x: ev.clientX, y: ev.clientY };
      const was = active;
      end(was);
      if (was) {
        o().onDrop?.(item, p);
        if (touch) haptic(10);
      }
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const was = active;
      end(false);
      if (was) o().onCancel?.(item);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !active) return;
      ev.stopPropagation();
      end(false);
      o().onCancel?.(item);
    };
    // Android coi giữ lâu là mở menu (contextmenu) đúng lúc đang nhấc khối lên: bỏ qua, giữ là để kéo
    const onMenu = (ev: Event) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    function end(_dropped: boolean) {
      dangKeo.current = false;
      window.removeEventListener('contextmenu', onMenu, true);
      clearTimeout(holdTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      cleanup.current = null;
      setDrag(null);
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    if (touch) window.addEventListener('contextmenu', onMenu, true);
    cleanup.current = () => end(false);
    if (!held) {
      holdTimer = setTimeout(() => {
        held = true;
        // giữ đủ lâu: bắt đầu ngay, không cần di chuyển thêm
        if (!active) start();
      }, o().giu?.(item) ?? o().holdMs ?? TOUCH_HOLD_MS);
    }
  }, []);

  return { drag, begin };
}
