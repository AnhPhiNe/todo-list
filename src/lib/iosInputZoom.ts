/**
 * iOS Safari tự phóng to cả trang khi chạm vào ô nhập có chữ nhỏ hơn 16px (ô hỏi Trợ lý, ô sửa việc…), rồi không tự thu lại,
 * làm trang lệch sang ngang. Thêm maximum-scale=1 chỉ trên iOS thì hết tự phóng mà không phải đổi cỡ chữ;
 * từ iOS 10 Safari vẫn cho người dùng chụm hai ngón để phóng to. Không đụng Android (ở đó maximum-scale chặn thu phóng).
 */
export function preventIosInputZoom(doc: Document = document, nav: Navigator = navigator): boolean {
  const ios = /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  if (!ios) return false;
  const meta = doc.querySelector('meta[name="viewport"]');
  if (!meta) return false;
  const content = meta.getAttribute('content') ?? '';
  if (!/maximum-scale/i.test(content)) meta.setAttribute('content', `${content}, maximum-scale=1`);
  return true;
}
