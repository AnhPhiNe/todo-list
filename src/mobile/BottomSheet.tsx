import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useDialogFocus } from '../components/useDialogFocus';

interface VirtualKeyboardLike extends EventTarget {
  overlaysContent: boolean;
  readonly boundingRect: DOMRectReadOnly;
}

let keyboardOwners = 0;
let overlaysBefore = false;

/**
 * Bàn phím ảo nâng đáy bảng lên qua biến --kb, trong MỘT chuyển động.
 * Chrome/Samsung Android: bật VirtualKeyboard.overlaysContent khi bảng mở, nên trang không bị co
 * lại sau khi bàn phím mở xong (cú giật thứ hai); geometrychange báo độ cao ngay lúc bàn phím bắt đầu trượt.
 * iOS và trình duyệt khác: đo bằng visualViewport; chỉ cuộn phần nội dung của bảng nếu ô nhập bị che.
 * Chạy trong layout effect và trước useDialogFocus để chế độ phủ bật trước khi ô nhập nhận focus.
 */
export function useKeyboardInset(open: boolean, surface: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    let last = -1;
    let frame = 0;
    const revealFocused = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        if (last <= 0) return;
        const field = document.activeElement;
        if (!(field instanceof HTMLElement) || !surface.current?.contains(field) || !field.matches('input, textarea, select')) return;
        const pane = field.closest<HTMLElement>('.m-sheet-body, .nmod-b');
        if (!pane) return;
        const input = field.getBoundingClientRect();
        const box = pane.getBoundingClientRect();
        if (input.bottom > box.bottom - 12) pane.scrollTop += input.bottom - box.bottom + 12;
        else if (input.top < box.top + 12) pane.scrollTop -= box.top - input.top + 12;
      });
    };
    const setKb = (value: number) => {
      const px = Math.max(0, Math.round(value));
      if (px === last) return;
      last = px;
      root.style.setProperty('--kb', `${px}px`);
      revealFocused();
    };
    document.addEventListener('focusin', revealFocused);
    const vk = (navigator as Navigator & { virtualKeyboard?: VirtualKeyboardLike }).virtualKeyboard;
    const vv = window.visualViewport;
    const overlay = Boolean(vk && 'overlaysContent' in vk);
    if (keyboardOwners++ === 0 && overlay && vk) overlaysBefore = vk.overlaysContent;
    if (overlay && vk) vk.overlaysContent = true;

    const update = () => setKb(overlay && vk
      ? vk.boundingRect.height
      : vv ? window.innerHeight - vv.height - vv.offsetTop : 0);
    update();
    if (overlay) vk?.addEventListener('geometrychange', update);
    else vv?.addEventListener('resize', update);

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('focusin', revealFocused);
      if (overlay) vk?.removeEventListener('geometrychange', update);
      else vv?.removeEventListener('resize', update);
      if (--keyboardOwners === 0) {
        if (overlay && vk) vk.overlaysContent = overlaysBefore;
        root.style.removeProperty('--kb');
      }
    };
  }, [open, surface]);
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
  window.history.back();
}

/** Bảng trượt từ đáy màn hình thống nhất cho mọi menu, bộ chọn và chi tiết trên mobile. */
export function BottomSheet({ open, onClose, label, tall = false, surfaceClassName, initialFocus, children }: BottomSheetProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  useKeyboardInset(open, surfaceRef);
  const dialog = useDialogFocus(open, onClose, initialFocus);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Phím Back của Android đóng bảng thay vì rời trang: mở thì đẩy một mục lịch sử, popstate thì đóng.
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

  if (!open) return null;

  return (
    <>
      <div className="m-sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={(el) => {
          dialog.current = el;
          surfaceRef.current = el;
        }}
        className={`m-sheet-surface${tall ? ' m-sheet-surface--tall' : ''}${surfaceClassName ? ` ${surfaceClassName}` : ''}`}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-label={label}
      >
        <div className="m-sheet-grip" aria-hidden="true" />
        {children}
      </div>
    </>
  );
}
