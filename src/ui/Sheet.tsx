import { useId, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../components/useDialogFocus';
import { BottomSheet } from '../mobile/BottomSheet';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { IconButton } from './IconButton';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** chân hộp dính đáy, nền mờ đặc: chứa nút chính */
  footer?: ReactNode;
  initialFocus?: RefObject<HTMLElement | null>;
}

function DesktopDialog({ onClose, title, children, footer, initialFocus }: Omit<SheetProps, 'open'>) {
  const ref = useDialogFocus(true, onClose, initialFocus);
  const tid = useId();
  return createPortal(
    <div
      className="u-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1} className="u-sheet">
        <header className="u-sheet-h">
          <h2 id={tid}>{title}</h2>
          <IconButton icon="x" aria-label="Đóng" onClick={onClose} />
        </header>
        <div className="u-sheet-b">{children}</div>
        {footer && <footer className="u-sheet-f">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Bảng trượt (mobile, bọc BottomSheet) hoặc hộp thoại kính (desktop). Esc đóng, focus nhốt trong hộp.
 * Chân hộp (footer) dính đáy, nền mờ đặc, để nút chính luôn trong tầm ngón cái.
 */
export function Sheet({ open, onClose, title, children, footer, initialFocus }: SheetProps) {
  const mobile = useMedia(MOBILE_Q);
  if (mobile) {
    return (
      <BottomSheet open={open} onClose={onClose} label={title} initialFocus={initialFocus}>
        <div className="u-sheet u-sheet--m">
          <header className="u-sheet-h">
            <h2>{title}</h2>
            <IconButton icon="x" aria-label="Đóng" onClick={onClose} />
          </header>
          <div className="u-sheet-b">{children}</div>
          {footer && <footer className="u-sheet-f">{footer}</footer>}
        </div>
      </BottomSheet>
    );
  }
  if (!open) return null;
  return <DesktopDialog onClose={onClose} title={title} footer={footer} initialFocus={initialFocus}>{children}</DesktopDialog>;
}
