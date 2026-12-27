import { EM_TRUOT } from '../../ui/truot';
import { boCuc, type BoCuc } from './boCuc';

/**
 * Bước vào phòng: khung cảnh trong ô cửa vừa bấm phóng lên kín màn, căn phòng thật dựng xong phía sau thì thay vào đúng chỗ đó.
 * Chỉ đổi `transform` và `opacity` nên card hình tự chạy, máy bận dựng phòng thì hình vẫn không khựng.
 */
const PHONG_MS = 720;
/** Nền che kín trang cũ rồi mới sang trang mới. */
const CHE_MS = 170;
const TAN_MS = 300;
/** Mạng chậm quá thì thôi giữ hình, để người dùng thấy trang bên dưới. */
const TOI_DA_MS = 5000;

/** Mỗi ô cửa đã tải xong ảnh biết tự vẽ lại cả căn phòng, xếp ghế theo màn này. */
const kho = new WeakMap<Element, (b: BoCuc) => HTMLCanvasElement | null>();
export const nhoVe = (cv: Element, ve: (b: BoCuc) => HTMLCanvasElement | null) => void kho.set(cv, ve);

/** Ô cửa của thư viện 3D: chụp luôn cả màn như lúc đã vào phòng. */
const khoToan = new WeakMap<Element, () => HTMLCanvasElement | null>();
export const nhoToan = (cv: Element, ve: () => HTMLCanvasElement | null) => void khoToan.set(cv, ve);

/** Cảnh gốc nằm ở đâu trong ô cửa rộng `W` cao `H`. */
export const trongCua = (W: number, H: number) => {
  const s = Math.max(W / 1400, H / 620);
  return { s, x: W / 2 - 847 * s, y: H - 712 * s };
};

let lop: { el: HTMLElement; toi: Promise<unknown>; hen: number } | null = null;
let cho: (() => void)[] = [];

/** Đang bước vào: hình phóng to còn phủ trên phòng. */
export const dangVao = (): boolean => !!lop;
/** Gọi `f` khi đã vào hẳn; không có hiệu ứng thì gọi ngay. Trả về hàm hủy. */
export function khiVao(f: () => void): () => void {
  if (!lop) f();
  else cho.push(f);
  return () => {
    cho = cho.filter((x) => x !== f);
  };
}

const dungYen = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const phu = (): HTMLElement | null => {
  if (dungYen() || typeof document.body.animate !== 'function') return null;
  const el = document.createElement('div');
  el.className = 'phg-lot';
  el.setAttribute('aria-hidden', 'true');
  return el;
};
const batDau = (el: HTMLElement, toi: Promise<unknown>, sang: () => void) => {
  lop = { el, toi, hen: window.setTimeout(vaoXong, TOI_DA_MS) };
  window.setTimeout(sang, CHE_MS);
};

/** Bấm vào một ô cửa. `sang` là việc chuyển trang. */
export function buocVao(cua: Element | null, sang: () => void): void {
  if (lop) return;
  const cv = cua?.querySelector('canvas');
  const b = boCuc(window.innerWidth, window.innerHeight);
  const el = cv ? phu() : null;
  const man = el && cv ? khoToan.get(cv)?.() : null;
  if (el && cv && man) return buocVaoBa(el, cv, man, sang);
  const toan = el && cv ? kho.get(cv)?.(b) : null;
  // ô cửa chưa có hình (mạng chậm) thì tối nhẹ rồi sáng lên, đừng nháy sang nền trống
  if (!el || !cv || !toan) return raNgoai(sang);
  const r = cv.getBoundingClientRect();
  const c = trongCua(r.width, r.height);
  const k = b.s / c.s;

  Object.assign(toan.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${1600 * b.s}px`, height: `${(1000 + b.cach) * b.s}px` });
  const o = document.createElement('canvas');
  o.width = cv.width;
  o.height = cv.height;
  o.getContext('2d')?.drawImage(cv, 0, 0);
  Object.assign(o.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const bong = document.createElement('div');
  bong.className = 'phg-bong';
  bong.style.setProperty('--day', `${Math.round(Math.min(window.innerHeight, b.y + (1000 + b.cach) * b.s))}px`);
  el.append(toan, bong, o);
  document.body.append(el);

  const nhip = { duration: PHONG_MS, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'both' } as const;
  const mo = (e: Element, tu: number, den: number, duration: number, delay = 0) => e.animate([{ opacity: tu }, { opacity: den }], { duration, delay, easing: 'linear', fill: 'both' });
  el.animate([{ backgroundColor: '#1d100d00' }, { backgroundColor: '#1d100d' }], { duration: CHE_MS - 20, fill: 'both' });
  mo(toan, 0, 1, 240, 60);
  mo(bong, 0, 1, 420, 200);
  mo(o, 1, 0, 260, 260);
  o.animate([{ transform: 'none' }, { transform: `translate(${b.x - c.x * k - r.left}px,${b.y - c.y * k - r.top}px) scale(${k})` }], nhip);
  const chinh = toan.animate([{ transform: `translate(${r.left + c.x - b.x}px,${r.top + c.y - b.y}px) scale(${1 / k})` }, { transform: 'none' }], nhip);
  batDau(el, chinh.finished.catch(() => undefined), sang);
}

/** Ô cửa của thư viện 3D: khung cửa mở rộng ra tới kín màn, hình bên trong đứng yên nên luôn nét. */
function buocVaoBa(el: HTMLElement, cv: HTMLCanvasElement, man: HTMLCanvasElement, sang: () => void): void {
  const [W, H] = [window.innerWidth, window.innerHeight];
  const r = cv.getBoundingClientRect();
  const trong = document.createElement('div');
  Object.assign(trong.style, { position: 'absolute', inset: '0' });
  Object.assign(man.style, { left: '0', top: '0', width: `${W}px`, height: `${H}px`, borderRadius: '0' });
  const bong = document.createElement('div');
  bong.className = 'phg-bong tv-bong';
  trong.append(man, bong);
  el.append(trong);
  document.body.append(el);
  const o = `inset(${Math.max(0, r.top)}px ${Math.max(0, W - r.right)}px ${Math.max(0, H - r.bottom)}px ${Math.max(0, r.left)}px round 20px)`;
  el.animate([{ backgroundColor: '#1d100d00' }, { backgroundColor: '#1d100d' }], { duration: CHE_MS - 20, fill: 'both' });
  trong.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'linear', fill: 'both' });
  const chinh = trong.animate([{ clipPath: o }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 620, delay: 60, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'both' });
  batDau(el, chinh.finished.catch(() => undefined), sang);
}

/** Chuyển giữa hai màn phủ kín (từ phòng về chỗ chọn phòng): tối nhẹ xuống rồi sáng lên. */
export function quaToi(sang: () => void): void {
  if (lop) return;
  const el = phu();
  if (!el) return sang();
  document.body.append(el);
  const a = el.animate([{ backgroundColor: '#1d100d00' }, { backgroundColor: '#1d100d' }], { duration: CHE_MS - 20, fill: 'both' });
  batDau(el, a.finished.catch(() => undefined), sang);
}

/** Ra hẳn khỏi phòng: tối xuống, đổi trang ở phía sau, trang mới xếp xong mới sáng lên. */
export function raNgoai(sang: () => void): void {
  quaToi(() => {
    sang();
    window.setTimeout(vaoXong, 90); // đủ cho trang mới dựng xong; lâu hơn thì thấy một nhịp tối trơn
  });
}

/** Trang mới đã sẵn sàng: hình phủ tan đi. */
export function vaoXong(): void {
  const l = lop;
  if (!l || l.el.dataset.tan) return;
  l.el.dataset.tan = '1';
  window.clearTimeout(l.hen);
  const bo = () => {
    l.el.remove();
    if (lop === l) lop = null;
    const ds = cho;
    cho = [];
    ds.forEach((f) => f());
  };
  void l.toi.then(() => l.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TAN_MS, easing: EM_TRUOT, fill: 'forwards' }).finished).then(bo, bo);
}
