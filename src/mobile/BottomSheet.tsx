import { useDialogFocus } from '../components/useDialogFocus';
import type { RefObject } from 'react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  tall?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

/** Bảng trượt từ đáy màn hình thống nhất cho mọi menu, bộ chọn và chi tiết trên mobile. */
export function BottomSheet({ open, onClose, label, tall = false, initialFocus, children }: BottomSheetProps) {
  const dialog = useDialogFocus(open, onClose, initialFocus);

  if (!open) return null;

  return (
    <>
      <div className="m-sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialog}
        className={`m-sheet-surface${tall ? ' m-sheet-surface--tall' : ''}`}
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
