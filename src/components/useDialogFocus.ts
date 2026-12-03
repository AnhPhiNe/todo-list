import { useLayoutEffect, useRef, type RefObject } from 'react';

const openDialogs: HTMLElement[] = [];
const focusable = 'button, a[href], input, textarea, select, summary, [tabindex]';

function controls(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>(focusable)].filter((el) => {
    if (el.tabIndex < 0 || el.matches(':disabled, input[type="hidden"]') || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const closedDetails = el.closest('details:not([open])');
    if (closedDetails && !closedDetails.querySelector(':scope > summary')?.contains(el)) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

export function useDialogFocus(open: boolean, onClose?: () => void, initial?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    openDialogs.push(dialog);
    const isTop = () => openDialogs.at(-1) === dialog;
    const focusFirst = () => (initial?.current ?? controls(dialog)[0] ?? dialog).focus({ preventScroll: true });
    if (!dialog.contains(previous)) focusFirst();

    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === 'Escape' && !e.isComposing && closeRef.current) {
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
        } else if (!dialog.contains(focused) || (e.shiftKey ? focused === first || !items.includes(focused as HTMLElement) : focused === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus({ preventScroll: true });
        }
      }
    };
    const onFocus = (e: FocusEvent) => {
      if (isTop() && !dialog.contains(e.target as Node)) focusFirst();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);

    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
      const wasTop = isTop();
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      if (wasTop && previous instanceof HTMLElement && previous.isConnected && !dialog.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, initial]);
  return ref;
}
