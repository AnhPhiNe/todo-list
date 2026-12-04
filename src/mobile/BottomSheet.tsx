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
 * iOS và trình duyệt khác: đo bằng visualViewport như cũ, CSS làm mượt bước đổi.
 * Chạy trong layout effect và trước useDialogFocus để chế độ phủ bật trước khi ô nhập nhận focus.
 */
function useKeyboardInset(open: boolean, surface: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const setKb = (px: number) => root.style.setProperty('--kb', `${Math.max(0, Math.round(px))}px`);
    let revealTimer = 0;
    const revealFocused = () => {
      window.clearTimeout(revealTimer);
      // chờ đáy bảng trượt xong rồi mới đưa ô đang nhập vào tầm nhìn trong thân bảng
      revealTimer = window.setTimeout(() => {
        const el = document.activeElement;
        if (el instanceof HTMLElement && surface.current?.contains(el) && el.matches('input, textarea, select')) {
          el.scrollIntoView?.({ block: 'nearest' });
        }
      }, 300);
    };
    const vk = (navigator as Navigator & { virtualKeyboard?: VirtualKeyboardLike }).virtualKeyboard;
    if (vk && 'overlaysContent' in vk) {
      if (keyboardOwners++ === 0) overlaysBefore = vk.overlaysContent;
      vk.overlaysContent = true;
      const onGeometry = () => {
        const h = vk.boundingRect.height;
        setKb(h);
        if (h > 0) revealFocused();
      };
      onGeometry();
      vk.addEventListener('geometrychange', onGeometry);
      return () => {
        window.clearTimeout(revealTimer);
        vk.removeEventListener('geometrychange', onGeometry);
        keyboardOwners--;
        if (keyboardOwners === 0) {
          vk.overlaysContent = overlaysBefore;
          root.style.removeProperty('--kb');
        }
      };
    }
    const vv = window.visualViewport;
    if (!vv) return;
    let last = -1;
    const update = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      if (kb === last) return;
      last = kb;
      setKb(kb);
      if (kb > 0) revealFocused();
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      window.clearTimeout(revealTimer);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      root.style.removeProperty('--kb');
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
