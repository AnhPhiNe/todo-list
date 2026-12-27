/**
 * Bấm nút khi còn thiếu: đưa con trỏ tới đúng ô cần điền và lắc nhẹ ô đó một lần.
 * Màn hình đặt giảm chuyển động thì chỉ đưa con trỏ.
 */
export function chiO(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.focus();
  if (!el.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([0, -5, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 300, easing: 'ease-in-out' });
}
