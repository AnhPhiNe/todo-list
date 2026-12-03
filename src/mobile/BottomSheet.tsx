import { useEffect, useRef, type RefObject } from 'react';
import { useDialogFocus } from '../components/useDialogFocus';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  tall?: boolean;
  surfaceClassName?: string;
  initialFocus?: RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

/** Các lần back do chính bảng gọi khi đóng bằng nút; popstate sinh ra từ đó không được tính là phím Back. */
const selfBacks: object[] = [];
let sheetKey = 0;
let pendingClose: { key: number } | null = null;

function backFromSheet() {
  const token = {};
  selfBacks.push(token);
  window.history.back();
  // nếu trình duyệt không bắn popstate thì thôi đừng giữ thẻ mãi
  setTimeout(() => {
    const i = selfBacks.indexOf(token);
    if (i >= 0) selfBacks.splice(i, 1);
  }, 400);
}

/** Bảng trượt từ đáy màn hình thống nhất cho mọi menu, bộ chọn và chi tiết trên mobile. */
export function BottomSheet({ open, onClose, label, tall = false, surfaceClassName, initialFocus, children }: BottomSheetProps) {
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
      if (selfBacks.length) {
        selfBacks.shift();
        return;
      }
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

  // Bàn phím ảo (iOS không co khung nhìn): nâng đáy bảng lên đúng độ cao bàn phím qua biến --kb.
  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const update = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty('--kb', `${kb}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      root.style.removeProperty('--kb');
    };
  }, [open]);

  if (!open) return null;

  return (
    <>
      <div className="m-sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialog}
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
