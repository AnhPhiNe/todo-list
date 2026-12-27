import { Fragment, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { create } from 'zustand';
import { useDialogFocus } from '../components/useDialogFocus';
import { batBanPhim, caoPhim } from '../lib/banPhim';

/** Bảng đang mở thì theo dõi bàn phím (xem lib/banPhim). Chạy trước useDialogFocus để chế độ phủ bật trước khi ô nhập nhận focus. */
export function useKeyboardInset(open: boolean) {
  useLayoutEffect(() => (open ? batBanPhim() : undefined), [open]);
}

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  tall?: boolean;
  surfaceClassName?: string;
  initialFocus?: RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

/** Số bảng trượt đang mở, để các lời mời nhỏ (vd cài Nhịp) không chen lên khi người dùng đang thao tác trong bảng. */
export const useOpenSheets = create<{ count: number }>()(() => ({ count: 0 }));

/** Chỉ bỏ qua đúng sự kiện popstate sinh ra khi bảng tự lùi lịch sử sau khi đóng. */
const selfBackEvents = new WeakSet<PopStateEvent>();
let sheetKey = 0;
let pendingClose: { key: number } | null = null;

function backFromSheet() {
  const markBack = (event: PopStateEvent) => {
    window.clearTimeout(timeout);
    selfBackEvents.add(event);
  };
  window.addEventListener('popstate', markBack, { capture: true, once: true });
  const timeout = window.setTimeout(() => window.removeEventListener('popstate', markBack, true), 400);
  // đang ở trang con của bảng (useTrangCon) thì có thêm một mục lịch sử nữa phải lùi
  if ((window.history.state as { sheetSub?: number } | null)?.sheetSub) window.history.go(-2);
  else window.history.back();
}

/** Phím Back của Android đóng hộp thay vì rời trang: mở thì đẩy một mục lịch sử, popstate thì đóng. Hộp không dùng BottomSheet thì tự gọi. */
export function useBackDong(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const current = window.history.state as { sheetKey?: number } | null;
    const reuse = pendingClose && current?.sheetKey === pendingClose.key ? pendingClose : null;
    if (reuse) pendingClose = null;
    const key = reuse?.key ?? ++sheetKey;
    if (!reuse) window.history.pushState({ ...(window.history.state as object | null), sheet: 1, sheetKey: key }, '');
    let popped = false;
    const onPop = (event: PopStateEvent) => {
      if (selfBackEvents.has(event)) return;
      if ((event.state as { sheetKey?: number } | null)?.sheetKey === key) return;
      popped = true;
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (popped || (window.history.state as { sheetKey?: number } | null)?.sheetKey !== key) return;
      // Khi đổi bảng trong cùng lượt render, nhường mục lịch sử cho bảng mới trước khi gọi Back.
      const closing = { key };
      pendingClose = closing;
      queueMicrotask(() => {
        if (pendingClose !== closing) return;
        pendingClose = null;
        if ((window.history.state as { sheetKey?: number } | null)?.sheetKey === key) backFromSheet();
      });
    };
  }, [open]);
}

/** Trang con trong bảng: phím Back của Android về trang chính của bảng thay vì đóng cả bảng. Trả về hàm cho nút "Quay lại". */
export function useTrangCon(dangMo: boolean, ve: () => void): () => void {
  const veRef = useRef(ve);
  veRef.current = ve;
  useEffect(() => {
    if (!dangMo) return;
    const state = window.history.state as { sheetKey?: number; sheetSub?: number } | null;
    if (!state?.sheetKey) return;
    if (!state.sheetSub) window.history.pushState({ ...state, sheetSub: 1 }, '');
    const onPop = (event: PopStateEvent) => {
      const s = event.state as { sheetKey?: number; sheetSub?: number } | null;
      if (!selfBackEvents.has(event) && s?.sheetKey === state.sheetKey && !s?.sheetSub) veRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [dangMo]);
  return () => {
    veRef.current(); // đổi trang ngay lúc bấm, mục lịch sử lùi theo sau
    if ((window.history.state as { sheetSub?: number } | null)?.sheetSub) window.history.back();
  };
}

/** Thời gian giữ bảng trong DOM để chạy hiệu ứng đóng (khớp mSheetOut / mBackdropOut trong mobile.css). */
const CLOSE_MS = 250;
/** Vuốt xuống quá ngưỡng này (tỉ lệ chiều cao bảng) hoặc đủ nhanh thì đóng. */
const DISMISS_RATIO = 0.3;
const FLICK_SPEED = 0.6; // px/ms
const SLOP = 6;

const fieldSelector = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-no-sheet-drag]';

/** Có phần tử cuộn dọc nào giữa điểm chạm và bảng đang cuộn xuống khỏi đỉnh không (khi đó vuốt xuống là để cuộn ngược lên). */
function scrolledAncestor(target: Element, surface: HTMLElement) {
  for (let el: Element | null = target; el && el !== surface; el = el.parentElement) {
    if (!(el instanceof HTMLElement) || el.scrollTop <= 0) continue;
    const overflowY = getComputedStyle(el).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return true;
  }
  return false;
}

/**
 * Nhiều nơi đóng bảng bằng cách gỡ hẳn <BottomSheet open> khỏi cây (ví dụ `{adding && <MobileQuickTaskSheet />}`),
 * nên không còn gì để chạy hiệu ứng. Khi đó dựng một bản sao tĩnh của bảng (không tương tác, không đọc được bằng
 * trình đọc màn hình) ngay chỗ cũ, cho trượt xuống/mờ đi rồi gỡ. Trả về hàm gắn bản sao vào DOM.
 */
function makeExitGhost(backdrop: HTMLElement, surface: HTMLElement) {
  const parent = surface.parentElement;
  if (!parent) return null;
  const all = [...surface.querySelectorAll<HTMLElement>('*')];
  const scrolls = all.map((el) => el.scrollTop);
  const fields = [...surface.querySelectorAll<HTMLInputElement>('input, textarea, select')].map((el) => el.value);
  const ghostBackdrop = backdrop.cloneNode(true) as HTMLElement;
  const ghostSurface = surface.cloneNode(true) as HTMLElement;
  ghostBackdrop.classList.add('is-closing');
  ghostSurface.classList.remove('is-dragging');
  ghostSurface.classList.add('is-closing');
  const canvases = [...surface.querySelectorAll('canvas')];
  ghostSurface.querySelectorAll('canvas').forEach((el, i) => {
    // hình đang khuất thì khỏi chép, kẻo máy yếu khựng đúng lúc bảng trượt xuống
    const goc = canvases[i];
    if (goc?.width && goc.checkVisibility?.({ visibilityProperty: true })) el.getContext('2d')?.drawImage(goc, 0, 0);
  });
  for (const el of [ghostSurface, ...ghostSurface.querySelectorAll('*')]) el.removeAttribute('id');
  for (const attr of ['role', 'aria-modal', 'aria-label', 'tabindex']) ghostSurface.removeAttribute(attr);
  ghostSurface.setAttribute('aria-hidden', 'true');
  ghostSurface.setAttribute('inert', '');
  return () => {
    if (!parent.isConnected) return;
    // đặt liền nhau theo đúng thứ tự nền rồi bảng, để các luật CSS kiểu `.m-sheet-backdrop:has(+ .calendar-quick-sheet)` vẫn đúng
    parent.append(ghostBackdrop, ghostSurface);
    ghostSurface.querySelectorAll<HTMLInputElement>('input, textarea, select').forEach((el, i) => { el.value = fields[i] ?? ''; });
    ghostSurface.querySelectorAll<HTMLElement>('*').forEach((el, i) => { if (scrolls[i]) el.scrollTop = scrolls[i]; });
    window.setTimeout(() => {
      ghostBackdrop.remove();
      ghostSurface.remove();
    }, CLOSE_MS);
  };
}

/**
 * Vuốt xuống để đóng: thanh nắm luôn kéo được; phần còn lại của bảng chỉ kéo được khi nội dung đang ở đỉnh,
 * không bắt đầu từ ô nhập, và không khi bàn phím đang mở. Dùng touch events vì cần preventDefault để chặn cuộn
 * ngay khi nhận ra đó là cử chỉ kéo bảng. Bảng đi theo ngón tay bằng transform trực tiếp (không qua state).
 */
function useSheetDrag(
  active: boolean,
  generation: number,
  surfaceRef: RefObject<HTMLDivElement | null>,
  backdropRef: RefObject<HTMLDivElement | null>,
  openRef: RefObject<boolean>,
  closeRef: RefObject<() => void>,
) {
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!active || !surface) return;
    const backdrop = backdropRef.current;
    let phase: 'idle' | 'pending' | 'drag' | 'ignore' = 'idle';
    let startX = 0;
    let startY = 0;
    let offset = 0;
    let height = 1;
    let samples: Array<{ y: number; t: number }> = [];
    let settle = 0;

    const apply = (value: number) => {
      offset = Math.max(0, value);
      surface.style.transform = offset ? `translateY(${offset}px)` : '';
      if (backdrop) backdrop.style.opacity = String(1 - Math.min(1, offset / height) * 0.75);
    };
    const snapBack = () => {
      surface.classList.remove('is-dragging');
      surface.style.transform = '';
      surface.style.removeProperty('--drag-y');
      if (backdrop) {
        backdrop.style.opacity = '';
        backdrop.style.removeProperty('--drag-o');
      }
      offset = 0;
    };
    const onStart = (e: TouchEvent) => {
      window.clearTimeout(settle);
      if (e.touches.length !== 1 || !(e.target instanceof Element)) {
        phase = 'ignore';
        return;
      }
      const target = e.target;
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      offset = 0;
      samples = [{ y: startY, t: e.timeStamp }];
      phase = 'pending';
      if (target.closest('.m-sheet-grip')) return;
      const keyboard = caoPhim() > 0;
      if (keyboard || target.closest(fieldSelector) || scrolledAncestor(target, surface)) phase = 'ignore';
    };
    const onMove = (e: TouchEvent) => {
      if (phase === 'idle' || phase === 'ignore') return;
      const touch = e.touches[0];
      if (!touch) return;
      if (phase === 'pending') {
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        if (dy <= 0 || Math.abs(dy) <= Math.abs(dx)) {
          phase = 'ignore';
          return;
        }
        phase = 'drag';
        height = surface.getBoundingClientRect().height || 1;
        startY = touch.clientY;
        surface.classList.add('is-dragging');
      }
      if (e.cancelable) e.preventDefault();
      apply(touch.clientY - startY);
      samples.push({ y: touch.clientY, t: e.timeStamp });
      if (samples.length > 6) samples.shift();
    };
    const finish = (e: TouchEvent) => {
      const wasDragging = phase === 'drag';
      if (e.touches.length === 0) phase = 'idle';
      if (!wasDragging) return;
      const first = samples[0];
      const last = samples[samples.length - 1];
      const speed = last && first && last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      const dismiss = e.type !== 'touchcancel' && (offset > height * DISMISS_RATIO || (speed > FLICK_SPEED && offset > 16));
      if (!dismiss) {
        snapBack();
        return;
      }
      // Giữ vị trí hiện tại làm điểm xuất phát cho hiệu ứng đóng (mSheetOut đọc --drag-y / --drag-o).
      surface.style.setProperty('--drag-y', `${offset}px`);
      backdrop?.style.setProperty('--drag-o', backdrop.style.opacity || '1');
      closeRef.current();
      // Nếu bên ngoài không đóng (ví dụ cần xác nhận bỏ thay đổi), bật bảng về chỗ cũ.
      settle = window.setTimeout(() => {
        if (openRef.current) snapBack();
      }, 120);
    };

    surface.addEventListener('touchstart', onStart, { passive: true });
    surface.addEventListener('touchmove', onMove, { passive: false });
    surface.addEventListener('touchend', finish);
    surface.addEventListener('touchcancel', finish);
    return () => {
      window.clearTimeout(settle);
      surface.removeEventListener('touchstart', onStart);
      surface.removeEventListener('touchmove', onMove);
      surface.removeEventListener('touchend', finish);
      surface.removeEventListener('touchcancel', finish);
    };
  }, [active, generation, surfaceRef, backdropRef, openRef, closeRef]);
}

/** Bảng trượt từ đáy màn hình thống nhất cho mọi menu, bộ chọn và chi tiết trên mobile. */
export function BottomSheet({ open, onClose, label, tall = false, surfaceClassName, initialFocus, children }: BottomSheetProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  useKeyboardInset(open);
  const dialog = useDialogFocus(open, onClose, initialFocus);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const openRef = useRef(open);
  openRef.current = open;

  // Giai đoạn đóng: bảng còn trong DOM thêm CLOSE_MS để chạy hiệu ứng, nhưng mọi hiệu ứng phụ (focus, lịch sử, bàn phím)
  // đã chạy theo `open` nên Back/Escape/mở bảng khác không bị chậm lại.
  const [shown, setShown] = useState(open);
  const [prevOpen, setPrevOpen] = useState(open);
  const [generation, setGeneration] = useState(0);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setShown(true);
      // Mở lại khi đang đóng dở: dựng bảng mới để hiệu ứng mở chạy lại từ đầu.
      if (shown) setGeneration((g) => g + 1);
    }
  }
  useEffect(() => {
    if (open || !shown) return;
    const timer = window.setTimeout(() => setShown(false), CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open, shown]);

  // Nội dung cuối cùng khi còn mở, để bảng đóng không bị trống hoặc nhảy khi cha đã bỏ nội dung.
  const lastChildren = useRef(children);
  if (open) lastChildren.current = children;

  useSheetDrag(open, generation, surfaceRef, backdropRef, openRef, closeRef);

  useEffect(() => {
    if (!open) return;
    useOpenSheets.setState((s) => ({ count: s.count + 1 }));
    return () => useOpenSheets.setState((s) => ({ count: Math.max(0, s.count - 1) }));
  }, [open]);

  // Bị gỡ khỏi cây khi đang mở: để lại bản sao chạy hiệu ứng đóng. StrictMode giả lập gỡ rồi gắn lại ngay,
  // nên chỉ gắn bản sao nếu đến cuối tác vụ vi mô mà bảng vẫn chưa được gắn lại.
  const mountedRef = useRef(false);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const surface = surfaceRef.current;
      const backdrop = backdropRef.current;
      if (!openRef.current || !surface || !backdrop) return;
      const attach = makeExitGhost(backdrop, surface);
      if (attach) queueMicrotask(() => { if (!mountedRef.current) attach(); });
    };
  }, []);

  useBackDong(open, onClose);

  if (!open && !shown) return null;
  const closing = !open;

  return (
    <Fragment key={generation}>
      <div
        ref={backdropRef}
        className={`m-sheet-backdrop${closing ? ' is-closing' : ''}`}
        onClick={closing ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        ref={(el) => {
          dialog.current = el;
          surfaceRef.current = el;
        }}
        className={`m-sheet-surface${tall ? ' m-sheet-surface--tall' : ''}${surfaceClassName ? ` ${surfaceClassName}` : ''}${closing ? ' is-closing' : ''}`}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-label={label}
        aria-hidden={closing || undefined}
        inert={closing || undefined}
      >
        <div className="m-sheet-grip" aria-hidden="true" />
        {closing ? lastChildren.current : children}
      </div>
    </Fragment>
  );
}
