import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { useStore } from '../store/store';

const openDialogs: HTMLElement[] = [];

let cham = { x: 0, y: 0, t: -1e4 };
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => { cham = { x: e.clientX, y: e.clientY, t: e.timeStamp }; }, { capture: true, passive: true });
/** Hộp vừa đóng vì một cú chạm: cú chạm thứ hai của người bấm đúp rơi xuống nút nằm ngay bên dưới (vd bấm đúp "Thêm" thì form tự mở lại). Bỏ qua đúng cú đó. */
export function chanChamDup() {
  const luc = cham;
  const nay = performance.now();
  if (!(luc.x || luc.y) || nay - luc.t > 600) return;
  const chan = (e: MouseEvent) => {
    if (!e.clientX && !e.clientY) return; // bấm bằng Enter, phím cách: không phải cú chạm thứ hai
    if (!(Math.hypot(e.clientX - luc.x, e.clientY - luc.y) <= 24)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('click', chan, true);
  setTimeout(() => document.removeEventListener('click', chan, true), 350);
}
const dialogListeners = new Set<() => void>();
const emitDialogs = () => dialogListeners.forEach((fn) => fn());
/** Có hộp thoại/bảng nào đang mở không (Toast dời lên đầu màn hình để không che nội dung bảng). */
export function useAnyDialogOpen(): boolean {
  return useSyncExternalStore(
    (fn) => {
      dialogListeners.add(fn);
      return () => void dialogListeners.delete(fn);
    },
    () => openDialogs.length > 0,
    () => false,
  );
}
const focusable = 'button, a[href], input, textarea, select, summary, [tabindex]';

const dungDuoc = (el: HTMLElement): boolean => {
  if (el.tabIndex < 0 || el.matches(':disabled, input[type="hidden"]') || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  const closedDetails = el.closest('details:not([open])');
  if (closedDetails && !closedDetails.querySelector(':scope > summary')?.contains(el)) return false;
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden';
};
const controls = (dialog: HTMLElement) => [...dialog.querySelectorAll<HTMLElement>(focusable)].filter(dungDuoc);
/** chỉ cần cái đầu tiên thì đừng hỏi kiểu dáng của cả hộp */
const nutDau = (dialog: HTMLElement) => [...dialog.querySelectorAll<HTMLElement>(focusable)].find(dungDuoc);

export function useDialogFocus(open: boolean, onClose?: () => void, initial?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    // bảng vừa mở: thông báo cũ (vd "Đã thêm …") bỏ đi cho khỏi đè lên bảng; Ctrl+Z vẫn hoàn tác được
    if (openDialogs.length === 0) useStore.getState().dismissToast();
    openDialogs.push(dialog);
    emitDialogs();
    const isTop = () => openDialogs.at(-1) === dialog;
    const focusFirst = () => (initial?.current ?? nutDau(dialog) ?? dialog).focus({ preventScroll: true });
    if (!dialog.contains(previous)) focusFirst();

    const inPortal = (node: EventTarget | null) => node instanceof Element && Boolean(node.closest('[data-dialog-portal="true"]'));
    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === 'Escape' && !e.isComposing && closeRef.current) {
        if (document.querySelector('[data-dialog-portal="true"]')) return;
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') {
        const items = controls(dialog);
        const first = items[0];
        const last = items.at(-1);
        const focused = document.activeElement;
        if (!first || !last) {
          e.preventDefault();
          dialog.focus({ preventScroll: true });
        } else if (inPortal(focused)) {
          return;
        } else if (!dialog.contains(focused) || (e.shiftKey ? focused === first || !items.includes(focused as HTMLElement) : focused === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus({ preventScroll: true });
        }
      }
    };
    const onFocus = (e: FocusEvent) => {
      if (isTop() && !dialog.contains(e.target as Node) && !inPortal(e.target)) focusFirst();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);

    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      const wasTop = isTop();
      chanChamDup();
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      emitDialogs();
      if (wasTop && previous instanceof HTMLElement && previous.isConnected && !dialog.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, initial]);
  return ref;
}
