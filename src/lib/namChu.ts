import { whenIdle } from './lazyRoute';

/** có vài chữ Hán vì bài mở đầu trong danh sách nhạc mang tên Hán, tìm phông cho chúng khá lâu */
const CHU = 'Thêm việc Hôm nay Ngày mai Nhãn Giờ 0123456789 ăâđêôơư ếệộợữ 佩奇的夏天';
const LUOT = ['400 var(--sans)', '500 var(--sans)', '600 var(--sans)', '700 var(--sans)', '400 var(--serif)'];

/**
 * Lần đầu vẽ một cỡ chữ, trình duyệt phải dựng chữ từ đầu, nên hộp đầu tiên mở ra chậm hơn hẳn các lần sau.
 * Dựng sẵn từng nhóm lúc rảnh, mỗi lượt một ít để không chen vào thao tác đang làm.
 */
export function namChu(): () => void {
  let thoi: () => void = () => {};
  const lam = (i: number) => {
    const f = LUOT[i];
    if (!f) return;
    thoi = whenIdle(() => {
      const [dam, ho] = f.split(' ');
      const o = document.createElement('div');
      o.setAttribute('aria-hidden', 'true');
      o.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:1px;overflow:hidden;opacity:0;pointer-events:none;contain:strict';
      for (const co of [13, 14, 15, 16, 17, 22, 28]) {
        const p = document.createElement('p');
        p.style.font = `${dam} ${co}px ${ho}`;
        p.textContent = CHU;
        o.append(p);
      }
      document.body.append(o);
      requestAnimationFrame(() => {
        o.remove();
        lam(i + 1);
      });
    });
  };
  lam(0);
  return () => thoi();
}
