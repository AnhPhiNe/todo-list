import { useId, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../components/useDialogFocus';
import { BottomSheet } from '../mobile/BottomSheet';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { IconButton } from './IconButton';
import { TanDi } from './tanDi';
import { TenSua } from './TenSua';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** chân hộp dính đáy, nền mờ đặc: chứa nút chính */
  footer?: ReactNode;
  initialFocus?: RefObject<HTMLElement | null>;
  /** lớp thêm trên khung bảng (để form riêng chỉnh kiểu nút đóng, chân…) */
  className?: string;
  /** bảng cao gần hết màn hình trên điện thoại (form dài) */
  tall?: boolean;
  /** nút ✕ ở đầu bảng; mặc định giống onClose (chạm nền ngoài và Esc vẫn gọi onClose) */
  onCloseButton?: () => void;
  /** máy tính: thẻ giữa màn hình rộng ngần này (px), trượt từ đáy lên, cao vừa nội dung; thay cho ngăn kéo bên phải. Mobile vẫn là bảng đáy. */
  mid?: number;
  /** hình trang trí đậu trên mép bảng, nằm ngoài vùng cuộn */
  tren?: ReactNode;
  /** có thì chạm vào tên trên đầu bảng là sửa được ngay */
  onDoiTen?: (ten: string) => void;
}

function DesktopDialog({ onClose, title, children, footer, initialFocus, className, onCloseButton, mid, tren, onDoiTen }: Omit<SheetProps, 'open' | 'tall'>) {
  const ref = useDialogFocus(true, onClose, initialFocus);
  const tid = useId();
  return createPortal(
    <div
      className={'u-scrim' + (mid ? ' u-scrim--mid' : '')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <TanDi />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}
        className={`u-sheet${mid ? ' u-sheet--mid' : ''}${className ? ' ' + className : ''}`}
        style={mid ? { ['--mid-w' as string]: `${mid}px` } : undefined}
      >
        {tren}
        <header className="u-sheet-h">
          <h2 id={tid}>{onDoiTen ? <TenSua ten={title} onLuu={onDoiTen} /> : title}</h2>
          <IconButton icon="x" aria-label="Đóng" onClick={onCloseButton ?? onClose} />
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
export function Sheet({ open, onClose, title, children, footer, initialFocus, className, tall, onCloseButton, mid, tren, onDoiTen }: SheetProps) {
  const mobile = useMedia(MOBILE_Q);
  if (mobile) {
    return (
      <BottomSheet open={open} onClose={onClose} label={title} initialFocus={initialFocus} tall={tall}>
        <div className={`u-sheet u-sheet--m${className ? ' ' + className : ''}`}>
          {tren}
          <header className="u-sheet-h">
            <h2>{onDoiTen ? <TenSua ten={title} onLuu={onDoiTen} /> : title}</h2>
            <IconButton icon="x" aria-label="Đóng" onClick={onCloseButton ?? onClose} />
          </header>
          <div className="u-sheet-b">{children}</div>
          {footer && <footer className="u-sheet-f">{footer}</footer>}
        </div>
      </BottomSheet>
    );
  }
  if (!open) return null;
  return <DesktopDialog onClose={onClose} title={title} footer={footer} initialFocus={initialFocus} className={className} onCloseButton={onCloseButton} mid={mid ?? 520} tren={tren} onDoiTen={onDoiTen}>{children}</DesktopDialog>;
}
