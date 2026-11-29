interface Props {
  open: boolean;
  onToggle: () => void;
  /** tên nút cho trình đọc màn hình, ví dụ "Chú giải ô màu và phím tắt" */
  label: string;
}

/** Nút "?" nhỏ để hiện lại chú giải đã tự ẩn (xem lib/hint). */
export function HintToggle({ open, onToggle, label }: Props) {
  return (
    <button type="button" className="hint-q" aria-label={label} aria-pressed={open} title={label} onClick={onToggle}>
      ?
    </button>
  );
}
