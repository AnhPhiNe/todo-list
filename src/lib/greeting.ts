/**
 * Lời chào theo giờ, dùng chung cho Hôm nay desktop (engine.ts) và mobile để hai bản không lệch nhau.
 * `now` là số phút tính từ 0h.
 */
export function greetFor(now: number): string {
  if (now < 300) return 'Đêm khuya rồi';
  if (now < 540) return 'Bình minh an lành';
  if (now < 660) return 'Chào buổi sáng';
  if (now < 780) return 'Chào buổi trưa';
  if (now < 1020) return 'Chiều tốt lành';
  if (now < 1140) return 'Hoàng hôn dịu êm';
  if (now < 1290) return 'Buổi tối an lành';
  return 'Đêm khuya rồi';
}
