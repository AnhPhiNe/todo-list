import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from 'react';
import { clampStart, GRID_START, snap15, type Ev } from '../../lib/calendar';
import { fmtClock, type IsoDate } from '../../lib/time';

/** Cuối lưới lịch trong ngày: 24:00 (1440 phút). */
export const GRID_END = 1440;
/** Thời gian giữ ngón tay trước khi vào chế độ kéo dời việc (ms). */
export const LONG_PRESS_MS = 280;
/** Ngưỡng trượt trước khi đủ thời gian giữ để hủy kéo và nhường cho cuộn dọc / vuốt ngang (px). */
export const MOVE_CANCEL_PX = 8;
/** Thời lượng tối thiểu và tối đa khi kéo mép đổi thời lượng (phút). */
export const MIN_RESIZE_DURATION = 15;
export const MAX_RESIZE_DURATION = 1080;
/** Ngưỡng vuốt ngang đổi ngày/cụm/tháng. */
export const SWIPE_MIN_DX = 56;
export const SWIPE_RATIO = 1.8;

/** Định dạng giờ kết thúc: giữ "24:00" khi chạm cuối ngày thay vì "00:00". */
export function fmtEndClock(min: number): string {
  return min >= GRID_END ? '24:00' : fmtClock(min);
}

/** Tính vị trí left/width cho một khối nằm ở làn `lane` trong tổng `lanes` làn (khe 2px giữa các làn). */
export function laneBox(lane: number, lanes: number): { left: string; width: string } {
  const safeLanes = Math.max(1, lanes);
  const wPct = 100 / safeLanes;
  const lPct = lane * wPct;
  return {
    left: `calc(${lPct}% + 1px)`,
    width: `calc(${wPct}% - 2px)`,
  };
}

/** Tính giờ bắt đầu mới theo bước 15 phút khi kéo dọc, kẹp trong [06:00 .. 24:00 - duration]. */
export function calcMovedStart(
  origStart: number,
  deltaY: number,
  scrollDeltaY: number,
  pxPerHour: number,
  duration: number,
): number {
  const deltaMin = ((deltaY + scrollDeltaY) / pxPerHour) * 60;
  return clampStart(snap15(origStart + deltaMin), duration);
}

/** Tính thời lượng mới theo bước 15 phút khi kéo mép dưới, kẹp trong [15 .. min(1080, 24:00 - start)]. */
export function calcResizedDuration(
  origStart: number,
  origDuration: number,
  deltaY: number,
  scrollDeltaY: number,
  pxPerHour: number,
): number {
  const deltaMin = ((deltaY + scrollDeltaY) / pxPerHour) * 60;
  const maxDur = Math.min(MAX_RESIZE_DURATION, Math.max(MIN_RESIZE_DURATION, GRID_END - origStart));
  const snapped = snap15(origDuration + deltaMin);
  return Math.max(MIN_RESIZE_DURATION, Math.min(maxDur, snapped));
}

/** Xác định ngày của cột dưới tọa độ ngang `clientX` (dùng cho chế độ 3N). */
export function dayFromClientX(clientX: number, container: HTMLElement | null, fallbackDate: IsoDate): IsoDate {
  if (!container) return fallbackDate;
  const cols = Array.from(container.querySelectorAll<HTMLElement>('[data-day]'));
  const measured = cols
    .map((el) => ({ day: el.dataset.day, rect: el.getBoundingClientRect() }))
    .filter((item): item is { day: IsoDate; rect: DOMRect } => Boolean(item.day) && item.rect.width > 0);
  if (!measured.length) return fallbackDate;
  for (const item of measured) {
    if (clientX >= item.rect.left && clientX <= item.rect.right) return item.day;
  }
  if (clientX < measured[0].rect.left) return measured[0].day;
  return measured[measured.length - 1].day;
}

/** Kiểm tra cử chỉ vuốt ngang: trả 1 nếu vuốt trái (tới), -1 nếu vuốt phải (lùi), 0 nếu bỏ qua. */
export function detectHorizontalSwipe(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN_DX) return 0;
  if (Math.abs(dx) <= SWIPE_RATIO * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

export interface SchedulePreview {
  kind: 'move' | 'resize';
  id: string;
  date: IsoDate;
  start: number;
  duration: number;
  title: string;
  labelId: string;
}

interface TouchSession {
  kind: 'move' | 'resize';
  phase: 'pending' | 'active';
  pointerId: number | undefined;
  captureEl: HTMLElement | null;
  ev: Ev;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startScrollTop: number;
  timerId: number | null;
  rafId: number | null;
}

interface UseTouchScheduleOptions {
  pxPerHour: number;
  allowDayChange: boolean;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  gridRef: React.RefObject<HTMLDivElement | null>;
  onCommitMove: (ev: Ev, nextDate: IsoDate, nextStart: number) => void;
  onCommitResize: (ev: Ev, nextDuration: number) => void;
}

/**
 * Quản lý cử chỉ giữ-rồi-kéo (280ms) để dời việc và kéo mép đáy để đổi thời lượng trên Lịch mobile.
 * Trước 280ms nếu ngón tay trượt > 8px thì tự hủy để không cản cuộn dọc hoặc vuốt ngang.
 */
export function useTouchSchedule({
  pxPerHour,
  allowDayChange,
  scrollRef,
  gridRef,
  onCommitMove,
  onCommitResize,
}: UseTouchScheduleOptions) {
  const [preview, setPreviewState] = useState<SchedulePreview | null>(null);
  const previewRef = useRef<SchedulePreview | null>(null);
  const sessionRef = useRef<TouchSession | null>(null);
  const suppressIdRef = useRef<string | null>(null);
  const suppressAtRef = useRef(0);

  const cfgRef = useRef({ pxPerHour, allowDayChange, onCommitMove, onCommitResize });
  cfgRef.current = { pxPerHour, allowDayChange, onCommitMove, onCommitResize };

  const setPreview = useCallback((next: SchedulePreview | null) => {
    const prev = previewRef.current;
    if (
      prev &&
      next &&
      prev.kind === next.kind &&
      prev.id === next.id &&
      prev.date === next.date &&
      prev.start === next.start &&
      prev.duration === next.duration
    ) {
      return;
    }
    previewRef.current = next;
    setPreviewState(next);
  }, []);

  const cleanupRef = useRef<() => void>(() => undefined);

  const stopSession = useCallback(
    (clearPreview = true) => {
      const s = sessionRef.current;
      if (s) {
        if (s.timerId !== null) window.clearTimeout(s.timerId);
        if (s.rafId !== null) window.cancelAnimationFrame(s.rafId);
        if (s.captureEl && s.pointerId !== undefined) {
          try {
            if (s.captureEl.hasPointerCapture?.(s.pointerId)) s.captureEl.releasePointerCapture(s.pointerId);
          } catch {
            /* một số trình duyệt đã tự thả capture */
          }
        }
        sessionRef.current = null;
      }
      cleanupRef.current();
      cleanupRef.current = () => undefined;
      if (clearPreview) setPreview(null);
    },
    [setPreview],
  );

  useEffect(() => () => stopSession(false), [stopSession]);

  const updatePreviewFromSession = useCallback(() => {
    const s = sessionRef.current;
    if (!s || s.phase !== 'active') return;
    const { pxPerHour: pxH, allowDayChange: canChangeDay } = cfgRef.current;
    const scrollDelta = (scrollRef.current?.scrollTop ?? 0) - s.startScrollTop;
    const deltaY = s.lastY - s.startY;
    if (s.kind === 'move') {
      const nextStart = calcMovedStart(s.ev.start, deltaY, scrollDelta, pxH, s.ev.duration);
      const nextDate = canChangeDay ? dayFromClientX(s.lastX, gridRef.current, s.ev.date) : s.ev.date;
      setPreview({
        kind: 'move',
        id: s.ev.id,
        date: nextDate,
        start: nextStart,
        duration: s.ev.duration,
        title: s.ev.title,
        labelId: s.ev.labelId,
      });
    } else {
      const nextDuration = calcResizedDuration(s.ev.start, s.ev.duration, deltaY, scrollDelta, pxH);
      setPreview({
        kind: 'resize',
        id: s.ev.id,
        date: s.ev.date,
        start: s.ev.start,
        duration: nextDuration,
        title: s.ev.title,
        labelId: s.ev.labelId,
      });
    }
  }, [gridRef, scrollRef, setPreview]);

  const maybeAutoScroll = useCallback(() => {
    const s = sessionRef.current;
    if (!s || s.phase !== 'active') return;
    const el = scrollRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const edge = 56;
    const inTop = s.lastY < rect.top + edge;
    const inBottom = s.lastY > rect.bottom - edge;
    if (!inTop && !inBottom) {
      if (s.rafId !== null) {
        window.cancelAnimationFrame(s.rafId);
        s.rafId = null;
      }
      return;
    }
    if (s.rafId !== null) return;
    const step = () => {
      const cur = sessionRef.current;
      const box = scrollRef.current;
      if (!cur || cur.phase !== 'active' || !box) {
        if (cur) cur.rafId = null;
        return;
      }
      const r = box.getBoundingClientRect();
      let dy = 0;
      if (cur.lastY < r.top + edge) dy = -Math.ceil(((r.top + edge - cur.lastY) / edge) * 8);
      else if (cur.lastY > r.bottom - edge) dy = Math.ceil(((cur.lastY - (r.bottom - edge)) / edge) * 8);
      if (dy === 0) {
        cur.rafId = null;
        return;
      }
      const before = box.scrollTop;
      box.scrollTop = before + dy;
      if (box.scrollTop !== before) {
        updatePreviewFromSession();
        cur.rafId = window.requestAnimationFrame(step);
      } else {
        cur.rafId = null;
      }
    };
    s.rafId = window.requestAnimationFrame(step);
  }, [scrollRef, updatePreviewFromSession]);

  const attachWindowListeners = useCallback(
    (blockTouchScroll: boolean) => {
      const onTouchMove = (te: TouchEvent) => {
        if (sessionRef.current?.phase === 'active') te.preventDefault();
      };
      const onMove = (pe: PointerEvent) => {
        const s = sessionRef.current;
        if (!s) return;
        if (s.pointerId !== undefined && pe.pointerId !== undefined && pe.pointerId !== s.pointerId) return;
        s.lastX = pe.clientX;
        s.lastY = pe.clientY;
        if (s.phase === 'pending') {
          if (Math.hypot(pe.clientX - s.startX, pe.clientY - s.startY) > MOVE_CANCEL_PX) {
            stopSession(true);
          }
          return;
        }
        pe.preventDefault();
        updatePreviewFromSession();
        maybeAutoScroll();
      };
      const onUp = (pe: PointerEvent) => {
        const s = sessionRef.current;
        if (!s) return;
        if (s.pointerId !== undefined && pe.pointerId !== undefined && pe.pointerId !== s.pointerId) return;
        if (s.phase === 'active') {
          s.lastX = pe.clientX;
          s.lastY = pe.clientY;
          updatePreviewFromSession();
          const pv = previewRef.current;
          suppressIdRef.current = s.ev.id;
          suppressAtRef.current = Date.now();
          stopSession(true);
          if (pv && pv.id === s.ev.id) {
            if (s.kind === 'move' && (pv.date !== s.ev.date || pv.start !== s.ev.start)) {
              cfgRef.current.onCommitMove(s.ev, pv.date, pv.start);
            } else if (s.kind === 'resize' && pv.duration !== s.ev.duration) {
              cfgRef.current.onCommitResize(s.ev, pv.duration);
            }
          }
          return;
        }
        stopSession(true);
      };
      const onCancel = (pe: PointerEvent) => {
        const s = sessionRef.current;
        if (!s) return;
        if (s.pointerId !== undefined && pe.pointerId !== undefined && pe.pointerId !== s.pointerId) return;
        stopSession(true);
      };

      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      if (blockTouchScroll) window.addEventListener('touchmove', onTouchMove, { passive: false });

      cleanupRef.current = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (blockTouchScroll) window.removeEventListener('touchmove', onTouchMove);
      };
    },
    [maybeAutoScroll, stopSession, updatePreviewFromSession],
  );

  const onEventPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, ev: Ev) => {
      if (e.isPrimary === false) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.m-cal-ev-chk, .m-cal-rz')) return;
      if (sessionRef.current) stopSession(true);

      const session: TouchSession = {
        kind: 'move',
        phase: 'pending',
        pointerId: e.pointerId,
        captureEl: null,
        ev,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        startScrollTop: scrollRef.current?.scrollTop ?? 0,
        timerId: null,
        rafId: null,
      };
      sessionRef.current = session;
      attachWindowListeners(true);

      session.timerId = window.setTimeout(() => {
        const cur = sessionRef.current;
        if (!cur || cur !== session || cur.phase !== 'pending') return;
        cur.timerId = null;
        cur.phase = 'active';
        try {
          navigator.vibrate?.(10);
        } catch {
          /* bỏ qua nếu trình duyệt chặn rung */
        }
        const cap = gridRef.current;
        if (cap && cur.pointerId !== undefined) {
          try {
            cap.setPointerCapture?.(cur.pointerId);
            cur.captureEl = cap;
          } catch {
            /* bỏ qua nếu pointer tổng hợp không hỗ trợ capture */
          }
        }
        setPreview({
          kind: 'move',
          id: ev.id,
          date: ev.date,
          start: ev.start,
          duration: ev.duration,
          title: ev.title,
          labelId: ev.labelId,
        });
      }, LONG_PRESS_MS);
    },
    [attachWindowListeners, gridRef, scrollRef, setPreview, stopSession],
  );

  const onResizePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>, ev: Ev) => {
      if (e.isPrimary === false) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      if (sessionRef.current) stopSession(true);

      const cap = gridRef.current ?? (e.currentTarget as HTMLElement);
      let captured: HTMLElement | null = null;
      if (cap && e.pointerId !== undefined) {
        try {
          cap.setPointerCapture?.(e.pointerId);
          captured = cap;
        } catch {
          /* bỏ qua */
        }
      }

      sessionRef.current = {
        kind: 'resize',
        phase: 'active',
        pointerId: e.pointerId,
        captureEl: captured,
        ev,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        startScrollTop: scrollRef.current?.scrollTop ?? 0,
        timerId: null,
        rafId: null,
      };
      attachWindowListeners(true);
      setPreview({
        kind: 'resize',
        id: ev.id,
        date: ev.date,
        start: ev.start,
        duration: ev.duration,
        title: ev.title,
        labelId: ev.labelId,
      });
    },
    [attachWindowListeners, gridRef, scrollRef, setPreview, stopSession],
  );

  const consumeSuppressClick = useCallback((id: string) => {
    if (suppressIdRef.current !== id) return false;
    suppressIdRef.current = null;
    return Date.now() - suppressAtRef.current < 300;
  }, []);

  return {
    preview,
    isActive: preview !== null,
    onEventPointerDown,
    onResizePointerDown,
    consumeSuppressClick,
    cancel: () => stopSession(true),
  };
}

/**
 * Nhận diện vuốt ngang đổi ngày/cụm/tháng trên vùng lịch mà không cản cuộn dọc
 * và không kích hoạt khi đang giữ-kéo/đổi thời lượng hoặc bắt đầu trên nút.
 */
export function useHorizontalSwipe({
  enabled,
  onSwipe,
  allowSelector = '.m-cal-plant',
  stopPropagation = false,
}: {
  enabled: boolean;
  onSwipe: (dir: -1 | 1) => void;
  allowSelector?: string;
  stopPropagation?: boolean;
}) {
  const trackRef = useRef<{ pointerId: number | undefined; startX: number; startY: number } | null>(null);
  const touchTrackRef = useRef<{ id: number; startX: number; startY: number } | null>(null);
  const suppressClickUntil = useRef(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;

  useEffect(() => {
    if (!enabled) {
      trackRef.current = null;
      touchTrackRef.current = null;
    }
  }, [enabled]);

  const fireSwipe = (dir: -1 | 1) => {
    suppressClickUntil.current = Date.now() + 450;
    onSwipeRef.current(dir);
  };

  const isBlockedTarget = (target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    if (!el?.closest) return false;
    if (el.closest('[data-no-swipe]')) return true;
    // Cho phép vuốt ngang ngay cả khi ngón tay bắt đầu trên vùng cho phép (vd .m-cal-plant, .m-cal-strip-day)
    if (allowSelector && el.closest(allowSelector)) {
      return Boolean(el.closest('input, textarea, select, [role="slider"]'));
    }
    return Boolean(el.closest('button, a, input, textarea, select, [role="slider"]'));
  };

  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (stopPropagation) e.stopPropagation();
      suppressClickUntil.current = 0;
      touchTrackRef.current = null;
      trackRef.current = null;
      if (!enabledRef.current || e.isPrimary === false) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isBlockedTarget(e.target)) return;
      trackRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY };
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      if (stopPropagation) e.stopPropagation();
      const cur = trackRef.current;
      trackRef.current = null;
      touchTrackRef.current = null;
      if (!cur || !enabledRef.current) return;
      if (cur.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== cur.pointerId) return;
      const dir = detectHorizontalSwipe(e.clientX - cur.startX, e.clientY - cur.startY);
      if (dir !== 0) fireSwipe(dir);
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
      if (stopPropagation) e.stopPropagation();
      trackRef.current = null;
      touchTrackRef.current = null;
    },
    onTouchStart: (e: ReactTouchEvent<HTMLElement>) => {
      if (stopPropagation) e.stopPropagation();
      suppressClickUntil.current = 0;
      if (e.touches.length !== 1) {
        touchTrackRef.current = null;
        trackRef.current = null;
        return;
      }
      if (!enabledRef.current || trackRef.current) return;
      if (isBlockedTarget(e.target)) return;
      const t = e.touches[0];
      touchTrackRef.current = { id: t.identifier, startX: t.clientX, startY: t.clientY };
    },
    onTouchEnd: (e: ReactTouchEvent<HTMLElement>) => {
      if (stopPropagation) e.stopPropagation();
      const cur = touchTrackRef.current;
      touchTrackRef.current = null;
      if (!cur || !enabledRef.current || trackRef.current) return;
      const t = Array.from(e.changedTouches).find((item) => item.identifier === cur.id) ?? e.changedTouches[0];
      if (!t) return;
      const dir = detectHorizontalSwipe(t.clientX - cur.startX, t.clientY - cur.startY);
      if (dir !== 0) fireSwipe(dir);
    },
    onTouchCancel: (e: ReactTouchEvent<HTMLElement>) => {
      if (stopPropagation) e.stopPropagation();
      touchTrackRef.current = null;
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

export { GRID_START };
