import { hoBus } from '../components/ho/feed';
import { isCanh, type Canh } from './canh';
import { oTranh } from './ho';
import { useMay } from './mayYeu';
import { khiHoSan } from './moMan';

/*
 * Màn mở app (mẫu mo-app-24-12.html, duyệt 24/12/2026). Khung nằm sẵn trong index.html (#mo): mặt trời hay trăng lên khỏi mặt nước trong lúc app tải.
 * Hồ thật vẽ xong bên dưới thì trời và nước mở ra từ đường chân trời, trăng bay về đúng chỗ của nó trên hồ, thuyền trôi vào, chữ và nút theo sau.
 * Chỉ dùng transform, translate và opacity nên trình duyệt chạy được ở luồng riêng, không đụng tới việc của trang.
 */

const KEY_CANH = 'nhip-canh';
/** Lần đầu trong ngày: cho mặt trời kịp lên hẳn rồi mới mở. */
const DU_LEN_MS = 1000;
/** Chỗ mặt trời trong tranh của từng cảnh, khi bộ vẽ không tự vẽ mặt trời hay trăng. */
const CHO_TROI: Record<Canh, [number, number]> = { dawn: [0.69, 0.53], day: [0.7, 0.27], sunset: [0.73, 0.43], night: [0.709, 0.37], rain: [0.7, 0.4] };
/** Các mảnh giao diện hiện theo sau: [bộ chọn, bắt đầu (ms), lệch dọc, lệch ngang]. */
const MANH: ReadonlyArray<[string, number, number, number?]> = [
  ['.m-head-logo', 640, -8],
  ['.m-head-acts, .hn-bar', 880, -10],
  ['.rail', 640, 0, -24],
  ['.hn-gio', 760, 14],
  ['.hn-chao h1', 860, 14],
  ['.hn-sub', 1000, 14],
  ['.hn-hero > :not(.hn-chao, .hn-sub, .hn-work)', 1040, 14],
  ['.m-nav', 820, 26],
  ['.hn-work', 960, 16],
  ['.hn-hits', 1500, 0],
  ['.chaoCard', 700, 22],
];
const E = { ra: 'cubic-bezier(.16,.84,.3,1)', mo: 'cubic-bezier(.65,0,.18,1)' };

const man = () => document.getElementById('mo');
/** Màn mở app còn đang phủ. */
export const dangMo = (): boolean => typeof document !== 'undefined' && Boolean(man());

/** Nhớ cảnh người dùng chọn tay, để lần mở sau màn mở app lên đúng màu trời ngay từ đầu (public/boot-sky.js đọc). */
export function nhoCanh(canh: Canh | null): void {
  try {
    if (canh) localStorage.setItem(KEY_CANH, canh);
    else localStorage.removeItem(KEY_CANH);
  } catch {
    /* không nhớ được thì lần sau theo giờ */
  }
}

/** Bỏ màn mở app ngay lập tức. */
export function boMan(): void {
  man()?.remove();
}

function tan(mo: HTMLElement): void {
  if (typeof mo.animate !== 'function') return mo.remove();
  mo.style.pointerEvents = 'none';
  mo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
  setTimeout(() => mo.remove(), 440);
}

let goi = false;
/** Trang đã dựng xong: chờ hồ vẽ rồi mở. Chỉ lần gọi đầu tiên có tác dụng. */
export function moMan(): void {
  if (goi || !man()) return;
  goi = true;
  khiHoSan(() => {
    const mo = man();
    if (!mo) return;
    const ho = document.querySelector<HTMLElement>('.ho');
    const giam = typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    // trang khác, máy yếu, hồ đứng yên: tan dần như trước
    if (giam || !hoBus.ho || !ho?.dataset.san || ho.dataset.trang !== 'nay' || ho.style.visibility === 'hidden' || useMay.getState().bac > 0) return tan(mo);
    const dai = document.documentElement.dataset.mo !== 'ngan';
    setTimeout(() => dangMo() && moCanh(mo, dai), dai ? Math.max(0, DU_LEN_MS - performance.now()) : 0);
  });
}

function moCanh(mo: HTMLElement, dai: boolean): void {
  const k = dai ? 1 : 0.52;
  const ds: Animation[] = [];
  /** một chuyển động: phần tử, khung hình, bắt đầu, độ dài (ms) */
  const cd = (el: Element | null, kf: Keyframe[], tu: number, lau: number, easing = E.ra, fill: FillMode = 'both') => {
    const a = el?.animate(kf, { delay: tu * k, duration: lau * k, easing, fill });
    if (a) ds.push(a);
  };
  const q = (s: string) => mo.querySelector(s);

  const nay = hoBus.ho?.troi() ?? null;
  const canh = mo.ownerDocument.documentElement.dataset.moCanh;
  const o = oTranh(innerWidth, innerHeight);
  const [tx, ty] = CHO_TROI[isCanh(canh) ? canh : 'day'];
  const dich = nay ?? { x: o.x + tx * o.w, y: o.y + ty * o.h, r: 36 };
  hoBus.ho?.moDau(!dai, Boolean(nay));
  mo.classList.add('dung');

  // trời, trăng: từ chỗ đang nhấp nhô về đúng chỗ của nó trên hồ
  const dia = q('.mo-dia');
  const r = dia?.getBoundingClientRect();
  if (r) {
    const dx = dich.x - (r.x + r.width / 2);
    const dy = dich.y - (r.y + r.height / 2);
    cd(q('.mo-bay'), [{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px)` }], 0, 1150, E.mo);
    cd(dia, [{ scale: '1' }, { scale: String((dich.r * 2) / r.width) }], 0, 1150, E.mo);
  }
  // vẽ hộ xong thì trả lại cho hồ, không có thì tan vào trời sáng
  cd(dia, [{ opacity: 1 }, { opacity: 0 }], nay ? 1200 : 600, nay ? 420 : 540, 'linear');
  cd(q('.mo-quang'), [{ opacity: 1, scale: '1' }, { opacity: nay ? 0.8 : 0.7, scale: nay ? '1' : '1.8', offset: 0.6 }, { opacity: 0, scale: nay ? '1' : '2.2' }], 0, 1700, 'linear');
  if (nay) setTimeout(() => hoBus.ho?.hienTroi(), 1080 * k);
  cd(q('.mo-vet'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${dich.x - innerWidth / 2}px) scale(1.5,2.4)` }], 0, 1150, E.mo);
  cd(q('.mo-nuoc'), [{ opacity: 0.9 }, { opacity: 0 }], 100, 460, 'linear');
  cd(q('.mo-sao'), [{ opacity: 1 }, { opacity: 0 }], 500, 700, 'linear');
  // chữ Nhịp chìm vào nước, hiện lại ở góc trên cùng với đầu trang
  cd(q('.mo-chu'), [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 12px' }], 0, 280, 'linear');
  // trời và nước mở ra từ đường chân trời
  for (const e of mo.querySelectorAll('.mo-mep')) cd(e, [{ opacity: 0 }, { opacity: 1 }], 0, 150, 'linear');
  cd(q('.mo-tren'), [{ transform: 'none' }, { transform: 'translateY(-135%)' }], 40, 1150, E.mo);
  cd(q('.mo-duoi'), [{ transform: 'none' }, { transform: 'translateY(150%)' }], 40, 1050, E.mo);

  for (const [bo, tu, dy, dx = 0] of MANH)
    for (const e of document.querySelectorAll(`#root :is(${bo})`)) cd(e, [{ opacity: 0, translate: `${dx}px ${dy}px` }, { opacity: 1, translate: '0 0' }], tu, 560, E.ra, 'backwards');

  let het = false;
  const xong = () => {
    if (het) return;
    het = true;
    hoBus.ho?.hienTroi();
    mo.remove();
    for (const a of ds) a.cancel(); // giao diện đã đứng đúng chỗ, trả lại kiểu dáng thường
    window.removeEventListener('keydown', xong);
  };
  // chạm hay gõ phím là vào thẳng; màn phủ thôi chặn chạm ngay khi các nút đã hiện
  mo.addEventListener('pointerdown', xong);
  window.addEventListener('keydown', xong);
  setTimeout(() => (mo.style.pointerEvents = 'none'), 1500 * k);
  setTimeout(xong, 2080 * k);
}
