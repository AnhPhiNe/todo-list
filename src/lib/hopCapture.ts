/** Đang ở Hộp việc (Đang chờ, Danh sách)? Thì "Thêm việc" đưa con trỏ vào ô ghi nhanh thay vì mở bảng. */
export function focusHopCapture(): boolean {
  if (typeof document === 'undefined') return false;
  const ta = document.querySelector<HTMLTextAreaElement>('.hv .hv-cap textarea');
  if (!ta) return false;
  ta.focus();
  ta.scrollIntoView({ block: 'center' });
  return true;
}
