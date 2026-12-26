import { whenIdle } from './lazyRoute';

/** có vài chữ Hán vì bài mở đầu trong danh sách nhạc mang tên Hán, tìm phông cho chúng khá lâu */
const CHU = 'Thêm việc Hôm nay Ngày mai Nhãn Giờ 0123456789 ăâđêôơư ếệộợữ 佩奇的夏天';
const CO = [13, 14, 15, 16, 17, 22, 28];
const LUOT = ['400 var(--sans)', '500 var(--sans)', '600 var(--sans)', '700 var(--sans)', '400 var(--serif)'].flatMap((f) => CO.map((co) => f.replace(' ', ` ${co}px `)));
/** Vừa chạm xong thì đợi thêm chừng này (ms) mới dựng tiếp. */
const NHUONG = 700;

/**
 * Lần đầu vẽ một cỡ chữ, trình duyệt phải dựng chữ từ đầu, nên hộp đầu tiên mở ra chậm hơn hẳn các lần sau.
 * Dựng sẵn lúc rảnh, mỗi lượt đúng một cỡ: gộp cả nhóm thì máy yếu khựng một nhịp ngay sau cảnh mở app.
 */
export function namChu(): () => void {
  let thoi: () => void = () => {};
  let cham = -NHUONG;
  const nho = () => {
    cham = performance.now();
  };
  addEventListener('pointerdown', nho, { capture: true, passive: true });
  addEventListener('keydown', nho, true);
  const go = () => {
    removeEventListener('pointerdown', nho, true);
    removeEventListener('keydown', nho, true);
  };
  const lam = (i: number) => {
    const f = LUOT[i];
    if (!f) return go();
    thoi = whenIdle(() => {
      const con = cham + NHUONG - performance.now();
      if (con > 0) {
        const hen = window.setTimeout(() => lam(i), con);
        thoi = () => window.clearTimeout(hen);
        return;
      }
      const p = document.createElement('p');
      p.setAttribute('aria-hidden', 'true');
      p.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:1px;margin:0;overflow:hidden;opacity:0;pointer-events:none;contain:strict';
      p.style.font = f;
      p.textContent = CHU;
      document.body.append(p);
      requestAnimationFrame(() => {
        p.remove();
        lam(i + 1);
      });
    });
  };
  lam(0);
  return () => {
    thoi();
    go();
  };
}
