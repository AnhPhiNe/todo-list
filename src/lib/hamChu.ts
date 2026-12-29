import { whenIdle } from './lazyRoute';

/**
 * Lần đầu mở form, trình duyệt phải dựng chữ cho gần hai chục cỡ phông cùng lúc, nên khựng đúng lúc vừa chạm.
 * Dựng trước lúc rảnh, mỗi nhịp một cỡ, để không cú chạm nào phải đợi. Cỡ lấy theo form Thêm việc, Cài đặt, Sửa việc và Đổi cảnh.
 */
const SERIF = 'Newsreader, Cambria, "Noto Serif", "Times New Roman", serif';
const SANS = '"DM Sans", "Segoe UI", sans-serif';
export const CO_CHU: string[] = [
  ...[22, 24, 26].map((c) => `400 ${c}px ${SERIF}`),
  ...[13, 13.5, 14, 14.5, 15, 15.5, 16, 17].map((c) => `600 ${c}px ${SANS}`),
  ...[13, 13.5, 14.5, 15, 15.5].map((c) => `500 ${c}px ${SANS}`),
  ...[14, 14.5, 15].map((c) => `400 ${c}px ${SANS}`),
];
/** chia đôi để mỗi nhịp đủ ngắn */
export const CHU = ['Ôn từ vựng mai 8h 30 phút Thêm vào hôm nay Thời lượng Nhãn Cá nhân Khác', 'Giờ trống Chưa xếp Cài đặt Cảnh hồ Âm thanh Xong Hủy Lưu 0123456789:'];
/** nghỉ giữa hai nhịp (ms), để hồ vẫn chạy mượt */
const GIAN = 40;

/** đang chạm hay gõ thì đợi: phần dựng trước này không được chen vào thao tác của người dùng */
const YEN = 1200;

let xong = false;
/** Gọi một lần sau khi giao diện đã hiện. Trả về hàm dừng. */
export function hamChu(): () => void {
  if (xong) return () => undefined;
  let i = 0;
  let bo = false;
  let huy: () => void = () => undefined;
  let cham = -YEN;
  const nho = () => {
    cham = performance.now();
  };
  const nghe = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
  nghe.forEach((k) => window.addEventListener(k, nho, { passive: true, capture: true }));
  const thoi = () => nghe.forEach((k) => window.removeEventListener(k, nho, true));
  const mot = () => {
    if (bo) return;
    const cho = cham + YEN - performance.now();
    if (cho > 0) {
      const t = window.setTimeout(() => (huy = whenIdle(mot)), cho);
      huy = () => window.clearTimeout(t);
      return;
    }
    const f = CO_CHU[Math.floor(i / CHU.length)];
    const chu = CHU[i++ % CHU.length]!;
    if (!f) {
      xong = true;
      thoi();
      return;
    }
    const o = document.createElement('div');
    o.setAttribute('aria-hidden', 'true');
    o.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:10px;visibility:hidden;pointer-events:none;contain:strict';
    o.style.font = f;
    o.textContent = chu;
    document.body.append(o);
    void o.offsetHeight; // buộc dựng chữ ngay trong nhịp rảnh này
    o.remove();
    const t = window.setTimeout(() => (huy = whenIdle(mot)), GIAN);
    huy = () => window.clearTimeout(t);
  };
  void (document.fonts?.ready ?? Promise.resolve()).then(() => {
    if (!bo) huy = whenIdle(mot);
  });
  return () => {
    bo = true;
    thoi();
    huy();
  };
}
