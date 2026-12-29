import { hoBus } from '../components/ho/feed';
import type { Canh } from './canh';
import { useMay } from './mayYeu';
import { daHoSan, khiHoSan } from './moMan';

/*
 * Cảnh mở app (mẫu mo-app-25-12-v8.html, duyệt 25/12/2026). Vịt và mặt hồ do public/mo-canh.js vẽ ở luồng riêng từ lúc trang còn đang tải.
 * Ở đây chỉ báo khi hồ thật đã vẽ xong; vịt hất mặt trời lên chữ ị rồi bay xuyên qua, nhìn thấy hồ thật lớn dần trong ô cửa, chữ và nút theo sau.
 */

const KEY_CANH = 'nhip-canh';
/** Bộ vẽ im quá lâu (tab ẩn, máy treo) thì bỏ cảnh, không để ai kẹt lại. */
const TREO_MS = 7000;
/** Bay xong, hồ đợi thêm chừng này (ms) mới chạy lại, để chữ và nút hiện ra không tranh máy với nó. */
const HO_NGHI_THEM = 420;
/** Trước khi vịt tung mặt trời, hồ vẽ thử chừng này (ms) rồi dừng; card hình cần thêm một chút để vẽ xong. */
const HO_VE_THU_MS = 120;
const CARD_NGHI_MS = 160;

interface MoVe {
  BAY: number;
  QUA: number;
  /** chạm trong bấy nhiêu giây đầu là lỡ tay */
  LO_TAY: number;
  /** không bay vào hồ nữa: mặt trời đáp xuống chữ ị là xong */
  gon: () => void;
  boCuc: (w: number, h: number) => unknown;
  oCua: (b: unknown, t: number) => { X: number; Y: number; s: number };
  /** tin mới nhất từ bộ vẽ */
  trang: 'cho' | 'hien' | 'bay' | 'xong' | 'het' | 'hong';
  /** `luc`: lúc bộ vẽ bắt đầu bay, tính theo giờ chung của máy (chỉ có ở tin 'bay') */
  khi: ((tin: MoVe['trang'], luc?: number) => void) | null;
  /** vịt đã tới dưới chữ ị, đang nhấp nhô đợi */
  noi?: boolean;
  /** người dùng chạm muốn vào ngay */
  voi?: boolean;
  khiBen?: ((tin: 'noi' | 'voi') => void) | null;
  /** phím này có nghĩa là muốn vào ngay không */
  phimQua: (e: KeyboardEvent) => boolean;
  san: () => void;
  dung: () => void;
}
declare global {
  interface Window {
    NhipMo?: MoVe;
    /** dịp lễ hôm nay, do public/boot-sky.js đặt */
    NhipLe?: string;
  }
}
/** Các mảnh giao diện hiện theo sau: [bộ chọn, bắt đầu (ms), lệch dọc, lệch ngang]. */
const MANH: ReadonlyArray<[string, number, number, number?]> = [
  ['.m-head-logo, .brand2', 640, -8],
  ['.m-head-acts, .hn-bar', 880, -10],
  ['.rail', 640, 0, -24],
  ['.hn-gio', 760, 14],
  ['.hn-chao h1', 860, 14],
  ['.hn-sub', 1000, 14],
  ['.hn-hero > :not(.hn-chao, .hn-sub, .hn-work)', 1040, 14],
  ['.m-nav', 820, 26],
  ['.hn-work', 960, 16],
  ['.hn-hits', 1500, 0],
  ['.chaoCard, .chaoVit', 700, 22],
  ['.chaoNoi', 1100, 10],
];
const RA = 'cubic-bezier(.16,.84,.3,1)';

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

/** Có vịt bơi: cảnh đủ ở Hôm nay, bản ngắn ở trang khác. */
const coVit = (): boolean => /^(du|ngan)$/.test(document.documentElement.dataset.mo ?? '');

/** Mở từ widget hay thông báo của app Android: vào thẳng, không chạy cảnh. */
export function vaoThang(): void {
  document.documentElement.dataset.mo = 'thang';
}

/** Điện thoại hoặc máy bảng: màn cảm ứng. */
export const manCham = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/**
 * Dựng hồ dồn một lúc là vịt đứng hình, rõ nhất trên Android vì mọi thứ vẽ chung một luồng đồ họa. Nên hồ dựng rải theo cảnh mở:
 * vịt đang bơi thì chỉ nạp tranh, mỗi lần một dải nhỏ; vịt tới nơi, nhấp nhô đợi thì làm phần nặng (dịch mã, vẽ thử).
 * Hồ xong vịt mới tung mặt trời, bay vào là thấy đủ cảnh. Quá `CHO_HO_MS` hoặc người dùng chạm thì vào luôn với tranh tĩnh, phần còn lại đợi cảnh mở xong.
 */
export const hoDungSau = (): boolean => dangMo() && coVit();
/**
 * Điện thoại: lần vẽ đầu tiên của cả trang (tranh, chữ, nút) chiếm card hình vài trăm mili giây, dù màn mở app còn che kín.
 * Giấu trang tới khi vịt bơi xong, để phần đó rơi vào lúc vịt nhấp nhô đợi. Luật nằm ở `html.mo-giau` trong ho.css.
 */
function giauTrang(): void {
  if (document.documentElement.dataset.mo === 'du' && dangMo() && manCham()) document.documentElement.classList.add('mo-giau');
}
const hienTrang = (): void => document.documentElement.classList.remove('mo-giau');
if (typeof document !== 'undefined') giauTrang();

const doiXong = new Set<() => void>();
let dangBay = false;
/** Gọi `f` một lần khi cảnh mở đã xong và giao diện đã đứng yên. Trả về hàm hủy. */
export function khiMoXong(f: () => void): () => void {
  if (!dangMo() && !dangBay) f();
  else doiXong.add(f);
  return () => void doiXong.delete(f);
}
/** Việc chuẩn bị ngầm (tải trước trang khác, dựng sẵn chữ): để sau khi cảnh mở xong thêm `ms`, kẻo khựng đúng lúc người dùng vừa thấy trang. */
export function sauCanhMo(ms: number, f: () => void): () => void {
  let hen = 0;
  const huy = khiMoXong(() => (hen = window.setTimeout(f, ms)));
  return () => {
    huy();
    clearTimeout(hen);
  };
}
function baoXong(): void {
  const ds = [...doiXong];
  doiXong.clear();
  for (const f of ds) f();
}

/** Vịt nhấp nhô đợi hồ lâu nhất chừng này (ms); người dùng đã chạm muốn vào thì chỉ thêm một chút. */
const CHO_HO_MS = 1500;
const CHO_HO_VOI_MS = 500;
/** Hai dải tranh nạp cách nhau ít nhất chừng này (ms) khi vịt đang bơi. */
const NAP_CACH_MS = 24;
/** boi: chỉ nạp dải nhỏ. noi: làm được mọi việc. dong: vịt đang tung mặt trời hoặc đang bay, đừng động vào card hình. */
let nhipHo: 'boi' | 'noi' | 'dong' = 'boi';
const doiNoi = new Set<() => void>();
const doiMo = new Set<() => void>();
let napTruoc = 0;
function chuyenNhip(v: typeof nhipHo): void {
  nhipHo = v;
  hienTrang();
  if (v === 'dong') return;
  const ds = [...doiMo, ...(v === 'noi' ? doiNoi : [])];
  doiMo.clear();
  if (v === 'noi') doiNoi.clear();
  for (const f of ds) f();
}
const ranh = () => !dangMo() && !dangBay;
/** Bộ vẽ hồ gọi trước mỗi việc nhỏ (nạp một dải, vẽ một khung). */
export async function nhuongVit(): Promise<void> {
  if (ranh()) return;
  if (nhipHo === 'dong')
    return new Promise((r) => {
      doiMo.add(r);
      khiMoXong(r);
    });
  if (nhipHo === 'noi') return;
  const con = napTruoc + NAP_CACH_MS - performance.now();
  if (con > 0) await new Promise((r) => setTimeout(r, con));
  napTruoc = performance.now();
}
/** Trang khác Hôm nay: hồ chỉ là nền, tranh tĩnh đã đủ đẹp; đợi trang đứng yên thêm chừng này (ms) rồi mới làm phần nặng. */
const NEN_SAU_MS = 700;
/** Bộ vẽ hồ gọi trước phần nặng: đợi vịt tới nơi, hoặc cảnh mở xong. */
export function doiVitToiNoi(): Promise<void> {
  if (ranh() || nhipHo === 'noi') return Promise.resolve();
  const nen = document.documentElement.dataset.mo === 'ngan';
  if (!nen && !manCham()) return Promise.resolve(); // máy tính dịch mã ở luồng khác, làm song song được; đợi thì lần đầu vịt đứng chờ cả giây
  return new Promise((r) => {
    doiNoi.add(r);
    sauCanhMo(nen ? NEN_SAU_MS : 0, r);
  });
}
/** Đợi hồ dựng xong lúc vịt nhấp nhô. */
function khiVitDoiHo(mo: () => void): void {
  let hen = 0;
  const thoi = khiHoSan(() => {
    clearTimeout(hen);
    const ve = window.NhipMo;
    if (ve) ve.khiBen = null;
    chuyenNhip('dong');
    mo();
  }, TREO_MS + CHO_HO_MS);
  choVe(() => {
    const ve = window.NhipMo;
    if (!ve || ve.trang === 'hong') return thoi();
    const nghe = (tin: 'noi' | 'voi') => {
      if (nhipHo === 'boi') chuyenNhip('noi');
      clearTimeout(hen);
      hen = window.setTimeout(thoi, tin === 'voi' ? CHO_HO_VOI_MS : CHO_HO_MS);
    };
    ve.khiBen = nghe;
    if (ve.voi) nghe('voi');
    else if (ve.noi) nghe('noi');
  });
}

/** Bỏ màn mở app ngay lập tức. */
export function boMan(): void {
  window.NhipMo?.dung();
  man()?.remove();
  hienTrang();
  if (!dangBay) baoXong();
}

function tan(mo: HTMLElement): void {
  hienTrang();
  if (typeof mo.animate !== 'function') return boMan();
  mo.style.pointerEvents = 'none';
  mo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
  setTimeout(boMan, 440);
}

/** Đợi tranh hồ tải xong (mạng chậm), quá lâu hoặc hỏng thì thôi. */
function choTranh(xong: () => void): void {
  const anh = document.querySelector<HTMLImageElement>('.ho[data-trang=nay]:not([data-san]) .ho-tranh');
  const giai = () => void (typeof anh?.decode === 'function' ? anh.decode() : Promise.resolve()).then(xong, xong); // giải nén trước, kẻo khựng đúng lúc bay
  if (anh?.complete && hoDungSau() && !daHoSan()) return giai();
  if (!anh || anh.complete || document.documentElement.dataset.mo !== 'du') return xong();
  let roi = false;
  const f = () => {
    if (roi) return;
    roi = true;
    xong();
  };
  anh.addEventListener('load', f, { once: true });
  anh.addEventListener('error', f, { once: true });
  setTimeout(f, 6000);
}

/** Số trang đang tải tệp. Mở thẳng bằng link thì màn mở app đợi trang có rồi mới tan, quá lâu thì thôi. */
let dangTai = 0;
let khiDu: (() => void) | null = null;
const TAI_TOI_DA = 3000;
export function giuMan(): () => void {
  dangTai++;
  let da = false;
  return () => {
    if (da) return;
    da = true;
    if (--dangTai === 0) khiDu?.();
  };
}
function khiTrangDu(lam: () => void): void {
  if (!dangTai) return lam();
  const f = () => {
    clearTimeout(hen);
    khiDu = null;
    lam();
  };
  const hen = setTimeout(f, TAI_TOI_DA);
  khiDu = f;
}

let goi = false;
/** Trang đã dựng xong: mở màn. Chỉ lần gọi đầu tiên có tác dụng. */
export function moMan(): void {
  if (goi || !man()) return;
  goi = true;
  khiTrangDu(() => {
    // vào thẳng (link, thông báo, máy giảm chuyển động): nội dung có rồi thì cho thấy ngay, hồ hiện dần phía sau
    if (document.documentElement.dataset.mo === 'ngan') return moNgan();
    if (document.documentElement.dataset.mo !== 'du') return void requestAnimationFrame(() => requestAnimationFrame(() => {
      const mo = man();
      if (mo) tan(mo);
    }));
    moCanh();
  });
}

/** Mã vẽ vịt là tệp riêng, có lúc về sau cả app (app nằm sẵn trong máy, tệp kia còn hỏi lại máy chủ): đợi một chút, đừng bỏ cảnh. */
const CHO_VE_MS = 2500;
function choVe(xong: () => void): void {
  const dau = performance.now();
  const xem = () => {
    if (window.NhipMo || !coVit() || performance.now() - dau > CHO_VE_MS) xong();
    else setTimeout(xem, 30);
  };
  xem();
}

/**
 * Trang khác Hôm nay, hoặc ở Hôm nay mà chưa có hồ để bay vào: vịt bơi vào, tung mặt trời lên chữ ị rồi màn tan vào trang.
 * Chạy đúng nhịp như cảnh đủ và luôn chạy tới hết, không cắt giữa chừng.
 */
const NGAN_TREO_MS = 6000;
function moNgan(): void {
  choVe(() => {
    const mo = man();
    if (mo) ketGon(mo);
  });
}
function ketGon(mo: HTMLElement): void {
  const ve = window.NhipMo;
  let hienTu = performance.now(); // vịt có thể đã lên hình trước lúc này; tính từ đây thì chỉ chặn chạm thêm một chút
  let roi = false;
  const xong = () => {
    if (roi) return;
    roi = true;
    clearTimeout(hen);
    if (ve) ve.khi = null;
    window.removeEventListener('keydown', phim);
    tan(mo);
  };
  const cham = () => performance.now() - hienTu >= (ve?.LO_TAY ?? 0) * 1000 && xong();
  const phim = (e: KeyboardEvent) => ve?.phimQua(e) && cham();
  let hen = setTimeout(xong, NGAN_TREO_MS);
  if (!ve || ve.trang === 'hong' || !coVit()) return xong();
  ve.khi = (tin) => {
    if (tin === 'xong' || tin === 'hong') xong();
    else if (tin === 'hien') {
      clearTimeout(hen);
      hienTu = performance.now();
      hen = setTimeout(xong, NGAN_TREO_MS);
    }
  };
  // chạm hay bấm phím thì vào ngay
  mo.addEventListener('pointerdown', cham);
  window.addEventListener('keydown', phim);
  ve.gon();
  ve.san();
}

/**
 * Điện thoại: phóng hồ lên phải ghép năm lớp cỡ toàn màn hình (tranh, lớp dịu, hai khung vẽ, lớp phủ), WebView trên máy A25 khựng 250-400 ms.
 * Hồ đang dừng nên chụp lại thành một tấm, bay với tấm đó rồi trả hồ động về. Kiểu dáng ở `.ho-anh` trong ho.css.
 */
function chupHo(ho: HTMLElement): void {
  const [gl, fx] = ho.querySelectorAll<HTMLCanvasElement>('.ho-gl, .ho-fx');
  if (!manCham() || !ho.dataset.san || !gl?.width || !fx?.width || !hoBus.ho) return;
  const anh = document.createElement('canvas');
  anh.className = 'ho-anh';
  anh.width = gl.width;
  anh.height = gl.height;
  const x = anh.getContext('2d', { alpha: false });
  if (!x) return;
  hoBus.ho.veLai(true); // khung WebGL chỉ đọc được ngay sau khi vẽ
  for (const lop of [gl, fx]) x.drawImage(lop, 0, 0, anh.width, anh.height);
  ho.insertBefore(anh, ho.querySelector('.ho-man'));
  ho.dataset.anh = '1';
}
/** Hồ động đã chạy lại bên dưới thì bỏ tấm chụp. */
function boAnhHo(): void {
  const ho = document.querySelector<HTMLElement>('.ho[data-anh]');
  if (!ho) return;
  delete ho.dataset.anh;
  const anh = ho.querySelector('.ho-anh');
  setTimeout(() => anh?.remove(), 120);
}

/** Mở vào Hôm nay: đợi hồ vẽ xong rồi vịt mới bay qua mặt trời. */
function moCanh(): void {
  (hoDungSau() ? khiVitDoiHo : khiHoSan)(() => choTranh(() => choVe(() => {
    const mo = man();
    if (!mo) return;
    const ho = document.querySelector<HTMLElement>('.ho');
    const ve = window.NhipMo;
    // mạng chậm thì hồ động chưa kịp vẽ, nhưng có tranh hồ là đủ để bay vào
    const tranh = ho?.querySelector<HTMLImageElement>('.ho-tranh');
    const coHo = Boolean(ho?.dataset.san || (tranh?.complete && tranh.naturalWidth));
    if (document.documentElement.dataset.mo !== 'du' || !ve || ve.trang === 'hong') return tan(mo);
    // trang khác, máy yếu, chưa có hồ để bay vào: vịt vẫn làm xong phần của nó rồi màn mới tan
    if (!ho || !coHo || ho.dataset.trang !== 'nay' || ho.style.visibility === 'hidden' || useMay.getState().bac > 1) return ketGon(mo);
    // hồ đang bị che: cho thuyền về chỗ xuất phát, vẽ thêm vài khung rồi dừng, nhường máy cho cảnh mở tới khi bay xong
    hoBus.ho?.moDau(true, false, manCham()); // điện thoại: ô cửa mở ra là đã thấy đủ hạc, không đợi chúng hiện dần
    const nghi = setTimeout(() => {
      hoBus.ho?.pause(true);
      chupHo(ho);
    }, HO_VE_THU_MS);
    // điện thoại: đợi mấy khung đó vẽ xong hẳn rồi vịt mới tung mặt trời
    const tung = setTimeout(() => ve.san(), manCham() ? HO_VE_THU_MS + CARD_NGHI_MS : 0);
    const thoi = () => {
      clearTimeout(nghi);
      clearTimeout(tung);
      ve.khi = null;
      hoBus.ho?.pause(false);
      boAnhHo();
      tan(mo);
    };
    let hen = 0;
    const canh = () => {
      hen = window.setTimeout(() => (document.hidden ? canh() : thoi()), TREO_MS); // tab đang ẩn thì cảnh cũng dừng, đợi mở lại
    };
    canh();
    ve.khi = (tin, luc) => {
      if (tin === 'hong') {
        clearTimeout(hen);
        thoi();
      } else if (tin === 'bay') {
        clearTimeout(hen);
        clearTimeout(nghi);
        hoBus.ho?.pause(true);
        bay(mo, ho, ve, luc);
        // ô cửa vừa hé: vẽ lại vài khung khi hồ đã lộ ra, không thì có máy chỉ thấy một khoảng đen cho tới lúc hồ chạy lại
        if (!ho.dataset.anh) for (const ms of [0, 60, 160]) setTimeout(() => dangMo() && hoBus.ho?.veLai(), ms);
      }
    };
  })));
}

/** Bay qua mặt trời: phóng hồ thật cho khớp ô cửa mo-canh.js đang khoét, rồi cho giao diện hiện dần. */
function bay(mo: HTMLElement, ho: HTMLElement, ve: MoVe, luc?: number): void {
  dangBay = true;
  const ds: Animation[] = [];
  /** một chuyển động: phần tử, khung hình, bắt đầu, độ dài (ms) */
  const cd = (el: Element, kf: Keyframe[], tu: number, lau: number, easing: string, fill: FillMode) => ds.push(el.animate(kf, { delay: tu, duration: lau, easing, fill }));
  const qua = (ve.QUA - ve.BAY) * 1000;
  const b = ve.boCuc(innerWidth, innerHeight);
  const N = 40;
  const kf = Array.from({ length: N + 1 }, (_, i) => {
    const { X, Y, s } = ve.oCua(b, ve.BAY + ((ve.QUA - ve.BAY) * i) / N);
    return { transform: `translate(${(X - innerWidth / 2).toFixed(2)}px,${(Y - innerHeight / 2).toFixed(2)}px) scale(${s.toFixed(4)})` };
  });
  cd(ho, kf, 0, qua, 'linear', 'both');
  cd(ho, [{ transform: 'scale(1.05)' }, { transform: 'none' }], qua, 620, RA, 'forwards');
  for (const [bo, tu, dy, dx = 0] of MANH)
    for (const e of document.querySelectorAll(`#root :is(${bo})`)) cd(e, [{ opacity: 0, translate: `${dx}px ${dy}px` }, { opacity: 1, translate: '0 0' }], tu, 560, RA, 'backwards');

  // Ô cửa do luồng khác vẽ và đã mở từ `luc`; máy yếu thì trang này bắt đầu trễ hơn cả trăm mili giây, tranh hồ nhỏ hơn ô cửa, lộ nền đen quanh nó.
  // Nên cho mọi chuyển động tính từ đúng lúc đó.
  const goc = luc === undefined ? NaN : luc - performance.timeOrigin;
  if (goc <= performance.now() && performance.now() - goc < 700) for (const a of ds) a.startTime = goc;

  // hồ đứng yên trong lúc bay (vẽ hai cảnh nặng cùng lúc thì khựng), qua khỏi mặt trời là chạy lại
  let chay = false;
  const hoChay = () => {
    if (chay) return;
    chay = true;
    if (nhipHo === 'dong') chuyenNhip('boi'); // hồ còn dở thì nạp tiếp từng dải nhỏ
    hoBus.ho?.pause(false);
    boAnhHo();
  };
  let het = false;
  const xong = () => {
    if (het) return;
    het = true;
    hoChay();
    boMan();
    dangBay = false;
    baoXong();
    for (const a of ds) a.cancel(); // giao diện đã đứng đúng chỗ, trả lại kiểu dáng thường
    window.removeEventListener('keydown', phim);
  };
  const phim = (e: KeyboardEvent) => ve.phimQua(e) && xong();
  // đang bay mà chạm hay gõ phím nữa thì vào thẳng
  mo.addEventListener('pointerdown', xong);
  window.addEventListener('keydown', phim);
  ve.khi = (tin) => {
    if (tin === 'het') {
      boMan();
      setTimeout(hoChay, HO_NGHI_THEM);
    }
    if (tin === 'hong') xong();
  };
  setTimeout(boMan, qua + 400);
  setTimeout(xong, 2080);
}
