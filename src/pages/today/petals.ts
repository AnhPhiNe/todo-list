/** Số cánh hoa bung ra khi bấm Hoàn thành. */
export const PETAL_COUNT = 14;

const COLORS = ['#ffa29d', '#ffd08e', '#f49dc4', '#ffe7a0', '#c6bbff'];

/**
 * Hoa bung từ nút Hoàn thành: 14 cánh bay lên và rơi dần (Web Animations, bỏ ngay khi xong, không giữ nút DOM nào).
 * Không làm gì khi tắt hiệu ứng, khi bật giảm chuyển động, hoặc khi trình duyệt không có `animate`.
 */
export function burstPetals(origin: Element | null, enabled: boolean): number {
  if (!enabled || !origin || typeof document === 'undefined') return 0;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  const r = origin.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.className = 'hn-petals';
  document.body.appendChild(host);
  let made = 0;
  for (let i = 0; i < PETAL_COUNT; i++) {
    const el = document.createElement('i');
    const a = (i / PETAL_COUNT) * Math.PI * 2 + (i % 2) * 0.3;
    const dist = 46 + (i % 5) * 16;
    el.style.cssText = `left:${cx}px;top:${cy}px;background:${COLORS[i % COLORS.length]}`;
    host.appendChild(el);
    made++;
    if (typeof el.animate === 'function') {
      el.animate(
        [
          { transform: 'translate(-50%,-50%) scale(.4) rotate(0deg)', opacity: 0 },
          { transform: `translate(calc(-50% + ${Math.cos(a) * dist}px),calc(-50% + ${Math.sin(a) * dist - 24}px)) scale(1) rotate(${i * 40}deg)`, opacity: 1, offset: 0.4 },
          { transform: `translate(calc(-50% + ${Math.cos(a) * dist * 1.2}px),calc(-50% + ${Math.sin(a) * dist + 70}px)) scale(.8) rotate(${i * 80}deg)`, opacity: 0 },
        ],
        { duration: 1100 + (i % 4) * 90, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
      );
    }
  }
  setTimeout(() => host.remove(), 1500);
  return made;
}
