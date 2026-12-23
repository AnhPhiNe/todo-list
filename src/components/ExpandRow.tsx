import { useId, type ReactNode } from 'react';
import { HI, type HIconName } from '../pages/hop-viec/icons';
import './task-sheets.css';

/**
 * Hàng chọn một giá trị trong danh sách ngắn, bung ngay dưới hàng (không mở bảng khác, không "Quay lại").
 * Bên phải hiện giá trị hiện tại và mũi tên xoay; aria-expanded + aria-controls cho bàn phím và trình đọc màn hình.
 * Người dùng chịu trách nhiệm chỉ mở một hàng một lúc (state `open` ở cha) và thu lại khi đã chọn.
 */
export function ExpandRow({ icon, label, value, open, onToggle, children, kind = 'opts', ten }: {
  icon?: HIconName;
  label: string;
  value?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  /** opts: lưới 3 cột, chọn = nền nhạt; labels: lưới 2 cột chấm màu + tên, chọn = nền theo màu nhãn + dấu tích; more: nội dung tự do */
  kind?: 'opts' | 'labels' | 'more';
  /** labels: tên nhãn đang chọn, hiện một dòng dưới hàng chấm */
  ten?: string;
}) {
  const id = useId();
  return (
    <>
      <button type="button" className={'tm-row tm-xrow' + (open ? ' is-open' : '')} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        {icon && <HI name={icon} size={22} />}
        <span className="tm-l">{label}</span>
        {value && <span className="tm-v">{value}</span>}
        <span className="tm-chev" aria-hidden="true"><HI name="next" size={18} /></span>
      </button>
      {open && (
        <div className={`tm-exp tm-exp--${kind}`} id={id} role="group" aria-label={label} data-ten={ten}>
          {children}
        </div>
      )}
    </>
  );
}
