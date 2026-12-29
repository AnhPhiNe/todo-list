import type { HieuUng } from '../../lib/canh';
import { hoBus, type HoFeed, type HoHit, type HoTapTrung, type HoTask } from './feed';
import { oTranh } from '../../lib/ho';
import { CANH, FULL, HOA_F, HOA_V, MAN, NET, VAT_F, VAT_V } from './shaders';

/**
 * Bộ vẽ hồ (WebGL2) cho trang Hôm nay, Tập trung và làm nền các trang khác. Ba bước mỗi khung: cảnh vào khung nhỏ, phóng lên màn, rồi thuyền/đèn/vịt đúng độ nét màn hình.
 * Máy chậm chỉ hạ độ nét của nền, hoa luôn nét. Đứng yên thì 30 khung/giây, đang có chuyển động thì theo màn hình.
 * Mức hiệu ứng "tắt" hoặc giảm chuyển động: không có vòng lặp, chỉ vẽ lại khi dữ liệu đổi.
 * Toạ độ của vật tính theo tranh: x, y từ 0 đến 1; `s` là cỡ ô vẽ theo chiều cao tranh.
 */
const { sin, cos, PI, min, max, abs, floor, hypot } = Math;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const cl = (x: number, a = 0, b = 1) => min(b, max(a, x));
const ss = (a: number, b: number, v: number) => {
  const x = cl((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type Tranh = 'dawn' | 'day' | 'sunset' | 'night' | 'rain' | 'snow';
type Troi = Exclude<Tranh, 'rain' | 'snow'>;
type Trong = Record<Troi, number>;
const STOP: ReadonlyArray<readonly [number, Troi]> = [[0, 'night'], [4.3, 'night'], [5.7, 'dawn'], [6.9, 'dawn'], [8.6, 'day'], [15.6, 'day'], [17.2, 'sunset'], [18.3, 'sunset'], [19.6, 'night'], [24, 'night']];

/** Màu cành hoa ở từng cảnh, tính từ hoa ban ngày (scripts/gen_canh_hoa.py in ra). */
const MAU_HOA: Record<Tranh, readonly number[]> = {
  dawn: [0.651, 0.058, 0.124, 0.138, 0.608, -0.016, 0.065, 0.125, 0.65, 0.165, 0.076, 0.119],
  day: [0.957, 0.023, 0.018, -0.006, 0.949, 0.141, 0.035, 0.015, 0.823, -0.005, 0.002, 0.03],
  sunset: [0.714, 0.132, 0.157, 0.388, 0.626, 0.148, -0.176, -0.125, 0.207, 0.021, 0.004, 0.096],
  night: [0.594, 0.11, 0.224, 0.519, 0.686, 0.341, -0.24, -0.119, 0.246, -0.101, -0.039, 0.02],
  rain: [0.502, 0.176, 0.173, 0.228, 0.285, 0.068, 0.078, 0.213, 0.473, -0.033, 0.037, 0.015],
  // mùa đông có cành hoa mận trắng vẽ riêng (hoa-snow.webp) nên giữ nguyên màu
  snow: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
};

/** Hai tranh đang hòa vào nhau ở giờ `h` và tỉ lệ của tranh sau. */
export function capTranh(h: number): [Troi, Troi, number] {
  const x = cl(h, 0, 24);
  for (let i = 1; i < STOP.length; i++) {
    const [a, ta] = STOP[i - 1]!;
    const [b, tb] = STOP[i]!;
    if (x <= b) return [ta, tb, ta === tb ? 0 : (x - a) / (b - a)];
  }
  return ['night', 'night', 0];
}
const trongSo = (h: number): Trong => {
  const [a, b, m] = capTranh(h);
  const o: Trong = { dawn: 0, day: 0, sunset: 0, night: 0 };
  o[a] += 1 - m;
  o[b] += m;
  return o;
};


type RGB = [number, number, number];
const AMB: Record<Tranh, [RGB, RGB]> = {
  dawn: [[0.94, 0.8, 0.9], [1.05, 0.74, 0.58]],
  day: [[1, 1.04, 1.08], [1.25, 1.16, 0.98]],
  sunset: [[0.66, 0.44, 0.6], [1.8, 0.86, 0.48]],
  night: [[0.24, 0.27, 0.56], [0.62, 0.7, 1.05]],
  rain: [[0.7, 0.84, 0.84], [0.22, 0.26, 0.26]],
  snow: [[0.74, 0.8, 1.02], [0.3, 0.32, 0.44]],
};

/* chỗ của từng chiếc: [ngang trong vùng nước nhìn thấy, dọc theo tranh, cỡ] */
type Cho = readonly [number, number, number];
/** Hành trình một ngày: thuyền xếp trái sang phải theo giờ, chiếc của việc đang nói tới to nhất. Hàng thứ n là ngày có n chiếc hiện rõ. */
const DAI = [[], [0.5], [0.27, 0.73], [0.15, 0.5, 0.85], [0.11, 0.37, 0.63, 0.88]];
const DAI_DT = [[], [0.44], [0.26, 0.74], [0.14, 0.5, 0.86], [0.11, 0.42, 0.74, 0.93]];
/* máy tính: khối việc ở trên trời nên thuyền to và gần hơn; điện thoại: khối việc ở dưới nên thuyền nép lên */
const DAI_Y = [0.75, 0.765, 0.77, 0.752];
const DAI_S = [0.135, 0.145, 0.155, 0.13];
const DAI_Y_DT = [0.7, 0.708, 0.712, 0.698];
/* điện thoại đủ cao: xếp so le, chiếc xa nhỏ và sát chân trời, chiếc gần to và thấp hơn */
const SO_LE: Cho[] = [[0, 0.732, 0.122], [0, 0.684, 0.086], [0, 0.738, 0.126], [0, 0.69, 0.09]];
const DAI_S_DT = [0.097, 0.105, 0.118, 0.084];
/* khép ngày: đèn của việc đã xong về phía trước. Điện thoại nép sát chân trời vì thẻ nằm ở nửa dưới; máy tính đứng bên phải thẻ */
const KHEP: Cho[] = [[0.6, 0.72, 0.125], [0.71, 0.785, 0.145], [0.82, 0.715, 0.125], [0.93, 0.785, 0.145], [0.655, 0.668, 0.06], [0.765, 0.662, 0.056], [0.875, 0.668, 0.06]];
const KHEP_DT: Cho[] = [[0.38, 0.69, 0.094], [0.64, 0.672, 0.084], [0.14, 0.676, 0.086], [0.87, 0.692, 0.094], [0.26, 0.655, 0.05], [0.52, 0.654, 0.048], [0.75, 0.655, 0.05]];
const XA: Cho[] = [[-0.03, 0.668, 0.04], [0.03, 0.677, 0.046], [-0.004, 0.689, 0.052], [-0.064, 0.686, 0.05], [0.068, 0.697, 0.057], [-0.038, 0.705, 0.061], [0.026, 0.714, 0.066], [-0.08, 0.7, 0.055], [0.095, 0.681, 0.046], [-0.014, 0.661, 0.034], [0.05, 0.662, 0.034], [-0.055, 0.664, 0.036]];
/** mỗi nhóm nhỏ ở xa vẽ nhiều nhất từng này chiếc */
const XA_TOI_DA = 5;
/** hạc bay lên trời: chỗ tới của từng chiếc. Hạc quay mặt sang phải nên chỗ tới luôn chếch về bên phải chỗ cất cánh lúc khép ngày. */
const BAY: Array<readonly [number, number]> = [[0.665, 0.3], [0.765, 0.43], [0.86, 0.47], [0.95, 0.44], [0.7, 0.5], [0.81, 0.53], [0.9, 0.55]];
const BAY_DT = [0.5, 0.76, 0.27, 0.92, 0.36, 0.62, 0.84];
const CO_BAY = [0.115, 0.082, 0.092, 0.07, 0.076, 0.062, 0.068];
/** một tấm cảnh chia thành từng này dải ngang, vẽ rải qua nhiều nhịp để không nhịp nào phải gánh cả tấm */
const SO_DAI = 10;
/** Mức vẽ tiết kiệm: số điểm ảnh của nền và của cả màn, thời gian giữa hai hình (ms), thời gian vẽ xong một lượt nền (ms). */
const MEM = { nen: 0.3e6, man: 0.9e6, nhip: 64, dai: 400 };
/** số chiếc hiện rõ; nhiều hơn thì nhỏ dần ở xa */
const GAN = 4;

/** nhịp cánh khi hạc đậu trên mặt nước (cùng thang với canh() lúc vẽ) */
const CANH_NGHI = 0.676;

type Khoa = 'x' | 'y' | 's' | 'op' | 'mo' | 'lit' | 'al' | 'tilt';
type Em = (t: number) => number;
const io: Em = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const ra: Em = (t) => 1 - (1 - t) ** 3;
interface Tw { a: number; b: number; t0: number; d: number; e: Em }

interface Bong {
  id: string;
  x: number;
  y: number;
  s: number;
  /** buồm kéo tới đâu 0..1 (buổi tối là độ sáng) */
  op: number;
  /** 0..1: mờ đi vì đã lỡ giờ */
  mo: number;
  lit: number;
  al: number;
  tilt: number;
  fly: boolean;
  ph: number;
  i: number;
  data: HoTask;
  xa: boolean;
  /** đang rơi từ trên cao xuống: chưa có bóng nước, chưa hiện giờ và tên */
  roi?: { y: number; s: number; tilt: number; tren: boolean };
  /** hạc bay: lúc cất cánh, và hướng mặt (-1 là quay trái) */
  cat?: number;
  quay?: number;
  /** đang trôi đi sau khi xong */
  di: number;
  bo: boolean;
  tw: Partial<Record<Khoa, Tw>>;
}

export interface HoOpts {
  level: HieuUng;
  /** mép trái của vùng nhìn thấy (chừa thanh bên trên máy tính) */
  left: () => number;
  pha: number;
  /** trang Tập trung: khoảng trống (px) giữa hàng nút và các nút dưới cùng, chiếc giữa hồ nằm gọn trong đó */
  khe: () => { tren: number; duoi: number; giua?: boolean } | null;
  onFrame: (hits: HoHit[], more: { n: number; x: number; y: number } | null, xong: { n: number; x: number; y: number } | null) => void;
  /** máy này đã biết là yếu: vẽ ở độ nét vừa phải ngay từ đầu */
  kem: boolean;
  /** điện thoại: lúc không có gì di chuyển thì vẽ thưa hơn, để dành sức cho cú chạm */
  nho?: boolean;
  /** không có card hình, bộ xử lý phải vẽ thay: hồ tự chuyển sang vẽ tiết kiệm */
  onMem: () => void;
  /** máy không theo kịp: 1 là nên chạy nhẹ, 2 là nên đứng yên */
  onCham: (bac: 1 | 2) => void;
  onReady: () => void;
  /** đợi tới lượt trước mỗi việc nhỏ đụng tới card hình; lúc mở app thì nhường cho cảnh vịt */
  nhuong?: () => Promise<void>;
  /** đợi trước phần nặng (dịch mã) */
  doiNang?: () => Promise<void>;
  onLost: () => void;
}

export interface Ho {
  feed: (f: HoFeed | null) => void;
  /** `tuyet`: mùa đông, đi cùng `rain` */
  canh: (h: number, rain: boolean, tuyet?: boolean) => void;
  level: (v: HieuUng) => void;
  /** `sach`: chạy lại sau khi bị trang khác che kín, thuyền đang tan dở thì bỏ và vẽ lại cả cảnh ngay. */
  pause: (v: boolean, sach?: boolean) => void;
  /** Vẽ lại đúng khung đang dừng. Khung vẽ lúc hồ còn bị che kín có thể bị trình duyệt bỏ, hiện ra chỉ thấy đen. */
  /** `du`: vẽ lại cả vệt sáng quanh hạc, thuyền trên mặt nước (bình thường phần đó rải qua nhiều khung) */
  veLai: (du?: boolean) => void;
  /** nền trang làm việc: lặng dần rồi đứng yên */
  yen: (v: boolean) => void;
  poke: (x: number, y: number, move: boolean) => void;
  /** màn mở đầu: sương tan, cảnh lùi ra, từng chiếc trôi vào rồi căng buồm (đèn thì sáng dần). `nhe`: bản ngắn cho các lần mở sau.
   * `anTroi`: tạm giấu trăng, mặt trời vì màn mở app đang vẽ hộ; gọi hienTroi() khi trả lại. */
  /** `coSan`: hạc, thuyền đã nằm sẵn trên hồ, không hiện ra từng chiếc nữa */
  moDau: (nhe?: boolean, anTroi?: boolean, coSan?: boolean) => void;
  hienTroi: () => void;
  /** chỗ (px) và bán kính của trăng hay mặt trời đang vẽ trên hồ; không có thì null */
  troi: () => { x: number; y: number; r: number } | null;
  /** trời đủ tối và tạnh: xong hết việc thì hạc trên hồ tự bay lên */
  hacBay: () => boolean;
  destroy: () => void;
}

interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }

export function taoHo(cv: HTMLCanvasElement, fc: HTMLCanvasElement, opts: HoOpts): Ho | null {
  const g0 = cv.getContext('webgl2', { alpha: false, antialias: false });
  const f0 = fc.getContext('2d');
  if (!g0 || !f0) return null;
  const gl = g0;
  const fg = f0;
  const giam = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let level = opts.level;
  let kem = opts.kem;
  /** vẽ tiết kiệm: nét vừa đủ, khoảng 15 hình/giây, đều và nhẹ máy, để máy không có card hình vẫn thấy hồ sống */
  let mem = false;
  const tinh = () => giam || level === 'off';

  let VW = innerWidth;
  let VH = innerHeight;
  let map = { x: 0, y: 0, w: 1, h: 1 };
  const nar = () => VW <= 900;
  /** S.rain đang là mưa hay tuyết */
  let uot: 'rain' | 'snow' = 'rain';
  let uotDich: 'rain' | 'snow' = 'rain';
  const S = { h: 12, rain: 0, zoom: 1, mist: 0, gust: 0, tap: 0, px: 0, py: 0, troi: 1, khep: 0 };
  let troiDich = 1;
  let troiNay: { x: number; y: number; r: number; ro: number } | null = null;
  let doi: { tu: number; m: number } | null = null; // đổi hẳn sang cảnh khác (chọn tay): hòa thẳng, không tua qua cả ngày
  let T = 0;
  let coCanh = false;
  let bongs: Bong[] = [];
  let sel: string | null = null;
  let phien = false;
  let lanDau = true;
  let choMo = false;
  let tt: HoTapTrung | null = null;
  let khep: HoFeed['khep'];
  /** ba ô cửa sổ của căn nhà sáng tới đâu (hiện tại, đích) */
  /** trang làm việc: hồ lặng dần rồi đứng yên cho đỡ tốn máy (mốc bắt đầu, ms) */
  let yen = 0;
  const tro = [0, 0];

  const mapping = () => {
    const o = oTranh(VW, VH);
    const z = S.zoom;
    map = { x: o.x + o.w * 0.72 * (1 - z), y: o.y + o.h * 0.6 * (1 - z), w: o.w * z, h: o.h * z };
    if (z > 1) {
      map.x = min(0, max(VW - map.w, map.x));
      map.y = min(0, map.y);
    }
  };
  const sau = (y: number) => 0.14 + 0.5 * cl((y - 0.641) / 0.2, 0, 1.6) ** 0.8;
  const toPx = (x: number, y: number, d = sau(y)): [number, number] => [map.x + (x - S.px * (d - 0.12)) * map.w, map.y + (y - S.py * (d - 0.12)) * map.h];
  const sx = (f: number) => {
    const o = oTranh(VW, VH);
    const l = max(0, (opts.left() - o.x) / o.w);
    const r = min(1, (VW - o.x) / o.w);
    return l + (r - l) * f;
  };

  /* ---------- gợn nước, chuyển động ---------- */
  const rip = Array.from({ length: 8 }, () => [0, 0, -99]);
  let ri = 0;
  const gon = (x: number, y: number) => {
    if (!tinh()) rip[ri++ % 8] = [x, y, T];
  };
  const hen: Array<{ t: number; f: () => void }> = [];
  const sauDo = (d: number, f: () => void) => (tinh() ? f() : void hen.push({ t: T + d, f }));
  const tw = (o: Bong, k: Khoa, b: number, d: number, delay = 0, e: Em = io) => {
    if (tinh() || d <= 0) {
      delete o.tw[k];
      o[k] = b;
      return;
    }
    o.tw[k] = { a: NaN, b, t0: T + delay, d, e };
  };
  const tien = () => {
    let con = false;
    for (const o of bongs)
      for (const k of Object.keys(o.tw) as Khoa[]) {
        const w = o.tw[k]!;
        con = true;
        if (T < w.t0) continue;
        if (Number.isNaN(w.a)) w.a = o[k];
        const t = cl((T - w.t0) / w.d);
        o[k] = lerp(w.a, w.b, w.e(t));
        if (t >= 1) delete o.tw[k];
      }
    for (let i = hen.length; i--; )
      if (T >= hen[i]!.t) hen.splice(i, 1)[0]!.f();
    bongs = bongs.filter((o) => !(o.bo && o.al < 0.02 && !o.tw.al));
    return con || hen.length > 0;
  };

  /* ---------- xếp chỗ ---------- */
  const no = (o: Bong) => (o.data.done || o.id === sel || o.data.live !== undefined ? 1 : o.data.late ? 0.62 : o.data.t === undefined ? 0.35 : cl(0.86 - (o.data.t - S.h) / 6.5, 0.02, 0.86));
  const sang = (o: Bong) => (o.data.done ? 1 : phien && o.id === sel ? 0.85 : o.data.live !== undefined ? 0.3 + 0.55 * o.data.live : o.id === sel ? 0.4 : 0);
  const dem = () => S.h >= 18 || S.h < 4.5;
  /** chỗ các chiếc đã xong tụ lại (ngang theo tranh): khoảng nước trống giữa hai chiếc phía trước, để không nấp sau chiếc nào */
  let ben = 0.709;
  /** chỗ các chiếc chưa tới lượt: khoảng nước trống kế bên, không chung chỗ với nhóm đã xong */
  let benXa = 0.709;
  /** một chiếc vừa xong đang lùi ra xa: tới lúc này các chiếc khác mới dịch chỗ, để không có hai chiếc chồng nhau */
  let khoaXep = 0;
  /** điện thoại đã kín chỗ: cất nhóm đã xong (số việc xong có ở đầu trang) */
  let cat = false;
  /** điện thoại, từ ba chiếc trở lên: chia theo bề ngang thật của từng chiếc, chiếc to ở mép cũng không bị cắt */
  const chiaDeu = (co: number[]): number[] => {
    const h = oTranh(VW, VH).h;
    const rong = co.map((s) => s * 0.74 * h);
    const ho = (VW - rong.reduce((a, b) => a + b, 0)) / (co.length + 1);
    let x = 0;
    return rong.map((r) => {
      const giua = x + ho + r / 2;
      x += ho + r;
      return giua / VW;
    });
  };
  /** thả một chiếc lên trời, chiếc thứ k chậm hơn chiếc trước nửa giây */
  const thaTroi = (o: Bong, k: number) => {
    const n = nar();
    // điện thoại: bay dưới các dòng chữ đầu trang (máy thấp thì tranh được nâng lên, xem oTranh)
    const yy = n ? (VH <= 780 ? 0.46 : 0.39) + ((k * 3) % 7) * 0.024 : BAY[k]![1];
    const xx = sx(n ? BAY_DT[k]! : BAY[k]![0]);
    const dd = tinh() ? 0 : 9;
    const tre = k * 0.5;
    if (!o.fly) {
      if (!tinh()) gon(o.x, o.y);
      o.fly = true;
      o.cat = T + tre;
      o.quay = xx < o.x - 0.02 ? -1 : 1;
    }
    tw(o, 'x', xx, dd, tre, ra);
    tw(o, 'y', yy, dd, tre, ra);
    tw(o, 's', CO_BAY[k]!, dd, tre, ra);
    tw(o, 'tilt', 0, 1);
  };
  /** Khép ngày: việc đã xong là đèn sáng phía trước rồi bay lên; việc chưa làm là vài chiếc nhỏ, tối, ở xa. */
  const xepKhep = (d: number) => {
    const xong = bongs.filter((o) => !o.bo && o.data.done);
    const con = bongs.filter((o) => !o.bo && !o.data.done);
    const troiDuoc = dem() && S.rain < 0.5;
    // hết việc từ trước nên đèn đã ở trên trời: để yên, không kéo xuống rồi lại thả
    const bay = troiDuoc && (khep === 'bay' || (xong.length > 0 && xong.slice(0, 7).every((o) => o.fly)));
    let chua = 0;
    xong.forEach((o, k) => {
      const c = (nar() ? KHEP_DT : KHEP)[k];
      o.roi = undefined;
      o.di = 0;
      if (bay && c) thaTroi(o, k);
      else if (c) {
        o.fly = false;
        tw(o, 'x', sx(c[0]), d);
        tw(o, 'y', c[1], d);
        tw(o, 's', c[2], d);
        tw(o, 'tilt', 0, d);
      }
      tw(o, 'al', c ? 1 : 0, d ? 0.8 : 0);
      tw(o, 'mo', 0, d);
      tw(o, 'op', 1, d);
      // sáng lần lượt từng chiếc, chiếc đã sáng thì thôi
      if (o.lit < 0.95 || o.tw.lit) tw(o, 'lit', 1, 0.7, d ? 0.5 + chua++ * 0.35 : 0);
    });
    con.forEach((o, k) => {
      o.roi = undefined;
      o.xa = true;
      o.fly = false;
      tw(o, 'x', sx((nar() ? 0.36 : 0.7) + (k % 5) * 0.06), d);
      tw(o, 'y', 0.652 + (k % 2) * 0.005, d);
      tw(o, 's', 0.03, d);
      tw(o, 'al', k < 5 ? 0.8 : 0, d ? 0.8 : 0);
      tw(o, 'op', 0, d);
      tw(o, 'lit', 0, 1);
    });
  };
  const xep = (d: number) => {
    if (khep) return xepKhep(d);
    const cho = bongs.filter((o) => !o.bo && !o.data.done);
    const thuong = [...cho].sort((a, b) => (a.data.t ?? 99) - (b.data.t ?? 99) || a.i - b.i);
    // đông việc: giữ một chiếc ngay trước việc đang nói tới và các chiếc sau nó, còn lại nhỏ dần ở xa
    const dau = max(0, min(thuong.findIndex((o) => o.id === sel) - 1, thuong.length - GAN));
    const nGan = min(GAN, thuong.length);
    const den = (o: Bong, x: number, y: number, s: number, tilt = 0) => {
      tw(o, 'x', x, d);
      if (o.roi) return void Object.assign(o.roi, { y, s, tilt }); // đang rơi: chỉ đổi chỗ đáp
      tw(o, 'y', y, d);
      tw(o, 's', s, d);
      tw(o, 'tilt', tilt, d);
    };
    const soLe = nar() && VH >= 600 && nGan > 1;
    const coDT = thuong.slice(dau, dau + nGan).map((o, k) => (o.id === sel ? 0.145 : soLe ? SO_LE[k]![2] : DAI_S_DT[k]!));
    const ngang = nar() ? (nGan > 2 ? chiaDeu(coDT) : DAI_DT[nGan]!) : DAI[nGan]!;
    // nhóm đã xong và nhóm chưa tới lượt: mỗi nhóm một khoảng nước trống giữa hai chiếc phía trước
    const khe = (k: number) => sx((ngang[k]! + ngang[k + 1]!) / 2);
    ben = nGan < 2 ? 0.709 : khe(nGan === 3 ? 1 : 0);
    benXa = nGan === 4 ? khe(1) : ben;
    cat = nar() && nGan > 2;
    const soXa = min(thuong.length - nGan, nar() ? 3 : XA_TOI_DA);
    let xa = 0;
    const thap = !nar() && VH < 800; // màn máy tính thấp: thuyền nép lên để đủ chỗ cho giờ và dòng ngày
    thuong.forEach((o, j) => {
      const k = j - dau;
      o.xa = k < 0 || k >= GAN;
      o.fly = false;
      if (!o.xa) {
        if (o.al < 1 && !o.tw.al) tw(o, 'al', 1, d ? 0.8 : 0);
        const to = o.id === sel;
        const x = ngang[k]!;
        const s = nar() ? coDT[k]! : to ? (thap ? 0.19 : 0.21) : DAI_S[k]!;
        den(o, sx(x), to ? (soLe ? 0.742 : nar() ? 0.73 : thap ? 0.73 : 0.785) : (soLe ? SO_LE[k]![1] : (nar() ? DAI_Y_DT : DAI_Y)[k]!) - (thap ? 0.026 : 0), s);
        // việc lỡ: thuyền vẫn đủ buồm, chỉ mờ hơn; đang chọn thì rõ như thường
        tw(o, 'mo', o.data.late && !to ? 1 : 0, d);
        tw(o, 'op', no(o), d);
      } else {
        // chỉ vẽ vài chiếc cách nhau cho thoáng, số còn lại đã ghi trên thẻ
        const q = xa++;
        const v = min(q, soXa - 1);
        den(o, benXa + (v - (soXa - 1) / 2) * 0.031, 0.664 + (v % 2) * 0.009, 0.034 + (v % 2) * 0.005);
        tw(o, 'op', 0, d);
        tw(o, 'al', q < soXa ? 1 : 0, d ? 0.8 : 0);
      }
      tw(o, 'lit', sang(o), 1.2);
    });
    const xong = bongs.filter((o) => !o.bo && o.data.done);
    const bay = xong.length > 0 && !cho.length && dem() && S.rain < 0.5;
    xong.forEach((o, k) => {
      if (T < o.di) return;
      if (bay && k < 7) {
        thaTroi(o, k);
      } else {
        const [a, y, s] = XA[k % XA.length]!;
        o.fly = false;
        den(o, ben + a, y, s);
      }
      tw(o, 'al', (cat || k >= XA_TOI_DA) && !o.fly ? 0 : 1, d ? 0.8 : 0);
      tw(o, 'mo', 0, d);
      tw(o, 'op', 1, d);
      tw(o, 'lit', 1, 1.2);
    });
  };

  /* ---------- Tập trung: một chiếc giữa hồ ---------- */
  const choTT = (xong: boolean): Cho => {
    const thap = VH < 700;
    const k = opts.khe();
    if (xong && !k?.giua) return nar() ? [0.5, 0.735, 0.17] : [0.5, 0.73, 0.17];
    const to = xong ? 0.2 : nar() ? 0.24 : 0.34;
    if (!k) return [0.5, thap ? 0.77 : 0.81, to * 0.85];
    // cao nhất là thuyền: từ đỉnh buồm tới mặt nước khoảng 0,8 lần cỡ; chừa 24px mỗi đầu cho thoáng
    const { y: goc, h } = oTranh(VW, VH);
    const trong = max(0, k.duoi - k.tren - 48);
    const s = cl(trong / (0.8 * h), 0.09, to);
    const day = k.tren + 24 + (trong + 0.8 * s * h) / 2;
    return [0.5, max(0.68, (day - goc) / h), s];
  };
  const xepTT = (d: number) => {
    const o = bongs.find((b) => b.id === 'tt' && !b.bo);
    if (!o || !tt) return;
    const [a, y, s] = choTT(tt.xong);
    tw(o, 'x', sx(a), d);
    tw(o, 'y', y, d);
    tw(o, 's', s, d);
  };
  const nhanTT = (t: HoTapTrung) => {
    const cu = tt;
    tt = t;
    let o = bongs.find((b) => b.id === 'tt' && !b.bo);
    const data: HoTask = { id: 'tt', done: false, late: false };
    if (!o) {
      const [a, y, s] = choTT(t.xong);
      o = { id: 'tt', x: sx(a), y, s: s * 0.8, op: dem() ? 0 : 1, mo: 0, lit: 0, al: 0, tilt: 0, fly: false, ph: 0, i: 0, data, xa: false, di: 0, bo: false, tw: {} };
      bongs.push(o);
      tw(o, 'al', 1, 0.8);
      tw(o, 's', s, 1.6, 0, ra);
    }
    // thuyền luôn căng buồm; đèn sáng dần theo phần đã làm
    tw(o, 'op', t.xong || !dem() ? 1 : Math.max(0.35, t.qua), cu ? 1.1 : 1.8);
    tw(o, 'lit', t.xong ? 1 : t.chay ? 0.2 + 0.6 * t.qua : 0, 1.4);
    if (!cu) return;
    if (t.xong && !cu.xong) {
      // trọn phiên: gió nổi, cánh hoa bay qua, thuyền ra khơi; buổi tối thả thêm vài cánh hạc trời
      tw(o, 'lit', 1.3, 0.8, 0, ra);
      tw(o, 'lit', 1, 2, 3);
      const [a, y, s] = choTT(true);
      tw(o, 'x', sx(a), 7, 0.8);
      tw(o, 'y', y, 7, 0.8);
      tw(o, 's', s, 7, 0.8);
      gon(o.x, o.y);
      for (let j = 1; j < 6; j++) sauDo(j * 0.9, () => gon(o.x, o.y));
      if (S.rain < 0.5) {
        S.gust = 1.1;
        for (let j = 0; j < 3; j++) sauDo(j * 0.5, () => hoaRoi(VW * (0.62 + j * 0.12), VH * (0.16 + j * 0.05), nar() ? 7 : 12));
      }
      if (dem() && S.rain < 0.5 && !tinh())
        for (let j = 0; j < 5; j++) {
          const x = sx([0.2, 0.36, 0.64, 0.8, 0.5][j]!);
          const q: Bong = { id: `bay${j}`, x, y: 0.69, s: 0.045, op: 1, mo: 0, lit: 1, al: 0, tilt: 0, fly: true, ph: j * 1.9, i: j, data: { ...data, id: `bay${j}`, done: true }, xa: false, di: 0, bo: false, tw: {} };
          bongs.push(q);
          const tre = 0.8 + j * 0.55;
          q.cat = T + tre;
          tw(q, 'al', 1, 1, tre);
          tw(q, 'x', x + (j - 2) * 0.012, 11, tre, ra);
          tw(q, 'y', 0.5 - ((j * 3) % 5) * 0.045, 11, tre, ra);
          tw(q, 's', 0.058 + ((j * 2) % 3) * 0.012, 11, tre, ra);
        }
    } else if (!t.xong && cu.xong) {
      for (const q of bongs)
        if (q !== o) {
          q.bo = true;
          tw(q, 'al', 0, 1.2);
        }
      xepTT(2.2);
    } else if (t.bo !== cu.bo) xepTT(0.9);
  };

  /** Thả một chiếc mới xuống hồ: hiện ra trên cao, rơi nhanh dần, chạm nước thì chìm nhẹ, bập bềnh rồi yên. */
  const tha = (o: Bong, dich: { y: number; s: number; tilt: number }, tre: number) => {
    const ROI = 0.72;
    const r = { ...dich, tren: true };
    o.roi = r;
    o.y = dich.y - (nar() ? 0.24 : 0.36);
    o.s = dich.s;
    o.tilt = -0.16;
    tw(o, 'al', 1, 0.22, tre);
    tw(o, 'y', dich.y, ROI, tre, (t) => t * t);
    tw(o, 's', dich.s, 0);
    tw(o, 'tilt', 0.05, ROI, tre);
    const sauRoi = (d: number, f: () => void) => sauDo(tre + ROI + d, () => { if (!o.bo && o.roi === r) f(); });
    // chìm xuống một chút rồi nổi lên, mỗi nhịp nhẹ dần
    sauRoi(0, () => {
      r.tren = false;
      gon(o.x, o.y);
      tw(o, 'y', r.y + 0.1 * r.s, 0.2, 0, ra);
      tw(o, 'tilt', -0.05, 0.3);
    });
    sauRoi(0.2, () => { tw(o, 'y', r.y - 0.035 * r.s, 0.42); gon(o.x, o.y); });
    sauRoi(0.62, () => {
      o.roi = undefined;
      tw(o, 'y', r.y, 0.5);
      tw(o, 's', r.s, 0.5);
      tw(o, 'tilt', r.tilt, 0.8);
      gon(o.x, o.y);
    });
  };

  const nhan = (f: HoFeed | null) => {
    if (f?.tt) {
      for (const o of bongs)
        if (o.id !== 'tt' && !o.id.startsWith('bay') && !o.bo) {
          o.bo = true;
          tw(o, 'al', 0, 0.6);
        }
      lanDau = true;
      nhanTT(f.tt);
      veNgay(); // hồ đang đứng yên (mức Đứng yên, đang mở bảng) cũng phải thấy chiếc hạc mới
      return;
    }
    tt = null;
    if (!f) {
      khep = undefined;
      for (const o of bongs) {
        o.bo = true;
        tw(o, 'al', 0, 0.5);
      }
      if (tinh()) {
        bongs = [];
        veNgay();
      }
      lanDau = true;
      sel = null;
      return;
    }
    const cu = new Map(bongs.filter((o) => !o.bo).map((o) => [o.id, o]));
    sel = f.sel;
    khep = f.khep;
    phien = f.session;
    const moi: Bong[] = [];
    let vuaXong = false;
    f.tasks.forEach((t, i) => {
      const o = cu.get(t.id);
      if (!o) {
        const b: Bong = { id: t.id, x: 0.7, y: 0.7, s: 0.05, op: 0, mo: 0, lit: 0, al: 0, tilt: 0, fly: false, ph: i * 1.7, i, data: t, xa: false, di: 0, bo: false, tw: {} };
        bongs.push(b);
        moi.push(b);
        return;
      }
      cu.delete(t.id);
      const xongTruoc = o.data.done;
      o.data = t;
      o.i = i;
      if (t.done && !xongTruoc && !lanDau && khep) {
        gon(o.x, o.y);
        const [X, Y] = toPx(o.x, o.y);
        if (S.rain < 0.5) hoaRoi(X, Y - 10, 8);
      } else if (t.done && !xongTruoc && !lanDau) {
        // vừa xong: sáng bừng, gợn sóng, rồi trôi về phía ánh trăng
        vuaXong = true;
        o.roi = undefined;
        const k = f.tasks.filter((q) => q.done).length - 1;
        const [a, y, s] = XA[k % XA.length]!;
        o.di = T + 4.6;
        khoaXep = T + 2.7;
        tw(o, 'op', 1, 1);
        tw(o, 'lit', 1.25, 1, 0, ra);
        gon(o.x, o.y);
        for (let j = 1; j < 5; j++) sauDo(0.4 + j * 0.8, () => gon(o.x, o.y));
        // lùi xa và nhỏ lại trước, rồi mới trôi ngang về nhóm đã xong
        tw(o, 'y', y, 2.4, 0.7);
        tw(o, 's', s, 2.4, 0.7);
        tw(o, 'x', ben + a, 3.4, 1.2);
        tw(o, 'tilt', 0, 2, 0.9);
        const [X, Y] = toPx(o.x, o.y);
        if (S.rain < 0.5) hoaRoi(X, Y - o.s * map.h * 0.2, 8);
        sauDo(4.7, () => xep(2.4));
      }
      if (!t.done && xongTruoc) o.di = 0;
    });
    for (const o of cu.values()) {
      o.bo = true;
      tw(o, 'al', 0, 0.9);
      tw(o, 's', o.s * 0.6, 0.9);
    }
    if (lanDau) {
      lanDau = false;
      // chỉ lúc vừa mở app; quay lại Hôm nay thì vịt bơi tiếp từ chỗ đang bơi, không nhảy chỗ
      if (vit.moi) Object.assign(vit, { x: sx(0.12), y: 0.674 });
      xep(0);
      noRa(choMo ? 0.25 : 0.05, choMo ? 0.2 : 0.1);
      choMo = false;
    } else {
      // vừa có chiếc xong thì chờ nó lùi ra xa đã
      const cho = tinh() ? 0 : max(0, khoaXep - T);
      const lam = () => {
        if (!moi.length) return xep(vuaXong ? 3 : 2.2);
        const them = moi.filter((o) => !o.bo);
        for (const o of them) o.al = tinh() ? 1 : 0;
        xep(cho ? 3 : 2.4);
        for (const [j, o] of them.entries()) {
          const dich = { x: o.tw.x?.b ?? o.x, y: o.tw.y?.b ?? o.y, s: o.tw.s?.b ?? o.s, tilt: o.tw.tilt?.b ?? o.tilt };
          const hien = o.tw.al ? o.tw.al.b : o.al;
          o.x = dich.x;
          delete o.tw.x;
          if (tinh() || o.xa || !hien) continue;
          tha(o, dich, 0.1 + min(j, 6) * 0.22);
        }
      };
      if (cho) sauDo(cho, lam);
      else lam();
    }
    veNgay();
  };
  /** từng chiếc hiện ra: nhỏ rồi lớn dần, đèn sáng lên sau */
  const noRa = (t0: number, cach: number, troi = 0) => {
    // chiếc của trang trước đang tan đi (bo) thì để nó tan, không gọi hiện lại
    const A = bongs.filter((o) => !o.bo && !o.data.done).sort((a, b) => Number(a.xa) - Number(b.xa) || a.x - b.x);
    const Z = bongs.filter((o) => !o.bo && o.data.done && o.al > 0.5);
    if (tinh()) {
      for (const o of A) if (!o.xa) o.al = 1;
      return;
    }
    A.forEach((o, i) => {
      const { s, op, lit } = o;
      const al = o.xa ? o.al : 1;
      const t = t0 + min(i, 8) * cach;
      o.al = 0;
      o.op = 0;
      o.lit = 0;
      o.s = s * 0.35;
      tw(o, 'al', al, 0.7, t);
      tw(o, 's', s, 1.8, t, ra);
      tw(o, 'op', op, 2.4, t + 0.3);
      if (troi && !o.xa) {
        const x = o.x;
        o.x = x - troi;
        tw(o, 'x', x, 1.7, t, ra);
      }
      if (lit) tw(o, 'lit', lit, 2, t + 0.9);
      if (i < GAN) sauDo(t + 0.2, () => gon(o.x, o.y));
    });
    Z.forEach((o, i) => {
      o.al = 0;
      tw(o, 'al', 1, 1.2, t0 + 0.4 + i * 0.12);
    });
  };

  /* ---------- vịt ---------- */
  const vit = { x: 0.6, y: 0.682, s: 0.06, dir: -1, tx: 0.6, ty: 0.682, t: 0, thuyen: null as string | null, nhay: 0, hien: 0, wx: 0.6, wy: 0.682, moi: true };
  /** việc kế tiếp: đang trong giờ, không thì việc sớm nhất chưa tới giờ */
  const keTiep = () => {
    let k: Bong | null = null;
    for (const o of bongs) {
      if (o.bo || o.fly || o.xa || o.data.done || o.data.late || o.data.t === undefined) continue;
      if (!k || Number(o.data.live !== undefined) - Number(k.data.live !== undefined) > 0 || (Number(o.data.live !== undefined) === Number(k.data.live !== undefined) && o.data.t < k.data.t!)) k = o;
    }
    return k;
  };
  /** ban ngày vịt ngồi thuyền của việc kế tiếp; tối và mưa là hạc, thuyền giấy, không chở được vịt */
  const choVit = () => (tt || khep || S.rain > 0.3 || S.h < 4.6 || S.h > 17.25 ? null : keTiep());
  /** chỗ vịt ngồi trên thuyền */
  const cho = (o: Bong) => [o.x + (0.135 * 1.12 * o.s) / 1.6, o.y - 0.063 * 1.12 * o.s] as const;
  /** chỗ bơi cạnh một chiếc; phía đó khuất mép màn thì sang phía kia */
  const benCanh = (o: Bong, ben: number, kc: number) => {
    const x = o.x + ben * (o.s * 0.36 + kc);
    return x < sx(0.06) || x > sx(0.94) ? o.x - ben * (o.s * 0.36 + kc) : x;
  };
  /** Lên, xuống, chuyển thuyền. Trả về true khi vịt đang ở trên thuyền hoặc đang nhảy. */
  const vitThuyen = (dt: number): boolean => {
    const k = choVit();
    if ((vit.moi || tinh()) && (k || tinh())) {
      // vừa mở app (hoặc đã tắt hiệu ứng): ngồi sẵn, không diễn cảnh nhảy
      vit.moi = false;
      vit.thuyen = k?.id ?? null;
      vit.nhay = vit.hien = k ? 1 : 0;
      if (k) vit.wx = k.x - k.s * 0.42;
      if (k) vit.wy = k.y;
    }
    if (vit.moi && bongs.length) {
      vit.moi = false;
      // tối và mưa: mở ra đã thấy vịt bơi bên việc kế tiếp
      const q = tt || khep ? null : keTiep();
      if (q) {
        vit.x = vit.tx = benCanh(q, -1, 0.05);
        vit.t = rnd(9, 16);
      }
    }
    if (vit.thuyen === null) {
      if (!k) return false;
      // bơi tới cạnh thuyền: đi phía sau hàng thuyền, gần tới mới ra mạn
      const ben = vit.x < k.x ? -1 : 1;
      const wx = k.x + ben * (k.s * 0.42 + 0.012);
      const dx = wx - vit.x;
      if (abs(dx) > 0.002) vit.dir = dx > 0 ? 1 : -1;
      vit.x += cl(dx, -dt * (0.05 + 0.3 * abs(dx)), dt * (0.05 + 0.3 * abs(dx)));
      vit.y += ((abs(dx) > 0.05 ? 0.682 : k.y) - vit.y) * min(1, dt * 2.2);
      vit.s += (0.056 + 0.05 * cl((vit.y - 0.7) / 0.11) - vit.s) * min(1, dt * 4);
      vit.t = 0;
      if (Math.random() < dt * 1.2) gon(vit.x, vit.y);
      if (abs(dx) < 0.004 && abs(k.y - vit.y) < 0.006) Object.assign(vit, { thuyen: k.id, nhay: 0, hien: 0, wx: vit.x, wy: vit.y });
      return true;
    }
    const o = bongs.find((q) => q.id === vit.thuyen);
    if (!o) {
      Object.assign(vit, { thuyen: null, nhay: 0, hien: 0 });
      return false;
    }
    if (o === k) {
      if (vit.nhay < 1) vit.nhay = min(1, vit.nhay + dt / 0.62);
      else vit.hien = min(1, vit.hien + dt / 0.16);
    } else if (vit.hien > 0) {
      vit.hien = max(0, vit.hien - dt / 0.12);
      if (vit.hien === 0) {
        // nhảy xuống phía có thuyền kế tiếp
        const ben = k ? (k.x > o.x ? 1 : -1) : 1;
        vit.wx = o.x + ben * (o.s * 0.42 + 0.012);
        vit.wy = o.y;
        vit.dir = ben;
      }
    } else if ((vit.nhay -= dt / 0.55) <= 0) {
      gon(vit.wx, vit.wy);
      Object.assign(vit, { x: vit.wx, y: vit.wy, thuyen: null, nhay: 0, t: 0 });
      return false;
    }
    const [cx, cy] = cho(o);
    const h = vit.nhay;
    vit.x = lerp(vit.wx, cx, h);
    vit.y = lerp(vit.wy, cy, h) - sin(h * PI) * 0.035;
    vit.s = lerp(0.056 + 0.05 * cl((vit.wy - 0.7) / 0.11), o.s * 0.34, h);
    return true;
  };
  const boi = (dt: number) => {
    if (vitThuyen(dt)) return;
    if ((vit.t -= dt) < 0 || hypot(vit.tx - vit.x, vit.ty - vit.y) < 0.004) {
      vit.t = rnd(9, 16);
      const k = tt || khep ? null : keTiep();
      // tối và mưa: quanh quẩn bên việc kế tiếp; hết việc thì bơi thong thả khắp hồ
      vit.tx = k ? benCanh(k, Math.random() < 0.5 ? -1 : 1, rnd(0.036, 0.07)) : sx(rnd(0.06, 0.94));
      for (const o of bongs) if (!o.fly && o.s > 0.1 && abs(o.x - vit.tx) < o.s * 0.36 + 0.03) vit.tx = o.x + (vit.tx < o.x ? -1 : 1) * (o.s * 0.36 + 0.035);
      // có thuyền thì bơi phía sau hàng thuyền, khỏi che giờ và tên việc
      vit.ty = bongs.some((o) => !o.fly && !o.xa) ? rnd(0.676, 0.688) : nar() ? rnd(0.71, 0.738) : rnd(0.74, 0.8);
    }
    const dx = vit.tx - vit.x;
    if (abs(dx) > 0.002) vit.dir = dx > 0 ? 1 : -1;
    vit.x += cl(dx, -1, 1) * min(1, dt * 0.18);
    // gặp thuyền lớn thì bơi ra phía trước, không chui sau cột buồm
    const ty = vit.ty;
    vit.y += (ty - vit.y) * dt * 0.5;
    vit.s = 0.056 + 0.05 * cl((vit.y - 0.7) / 0.11);
    if (Math.random() < dt * 0.4) gon(vit.x, vit.y);
  };

  /* ---------- lớp 2D: cánh hoa, đom đóm, chim, mưa ---------- */
  const PT = Array.from({ length: 22 }, () => ({ x: rnd(-0.1, 1.1), y: rnd(-0.2, 1), z: rnd(0.35, 1), a: rnd(0, 6), b: rnd(0, 6), v: rnd(0.6, 1.3) }));
  const FF = Array.from({ length: 20 }, () => ({ x: Math.random(), y: rnd(0.7, 0.97), a: rnd(0, 6), v: rnd(0.4, 1) }));
  const RN = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(0.4, 1) }));
  let burst: Array<{ x: number; y: number; vx: number; vy: number; a: number; b: number; z: number; l: number }> = [];
  let chim = rnd(-0.3, 0.6);
  function hoaRoi(x: number, y: number, n: number) {
    if (tinh()) return;
    for (let i = 0; i < n; i++) burst.push({ x, y, vx: rnd(-90, 130), vy: rnd(-150, 10), a: rnd(0, 6), b: rnd(0, 6), z: rnd(0.5, 1.05), l: 1 });
  }
  const canhHoa = (x: number, y: number, k: number, a: number, b: number, mau: string, al: number) => {
    fg.save();
    fg.globalAlpha = al;
    fg.translate(x, y);
    fg.rotate(a);
    fg.scale(k, k * (0.25 + 0.75 * abs(cos(b))));
    fg.fillStyle = mau;
    fg.beginPath();
    fg.moveTo(0, 7);
    fg.bezierCurveTo(-8, 2, -7, -7, -1.6, -8);
    fg.lineTo(0, -6);
    fg.lineTo(1.6, -8);
    fg.bezierCurveTo(7, -7, 8, 2, 0, 7);
    fg.fill();
    fg.restore();
  };
  /** đốm sáng của đom đóm, dựng sẵn một lần */
  const dom = document.createElement('canvas');
  dom.width = dom.height = 52;
  {
    const c = dom.getContext('2d');
    if (c) {
      const r = c.createRadialGradient(26, 26, 0, 26, 26, 26);
      r.addColorStop(0, 'rgba(255,236,160,1)');
      r.addColorStop(0.16, 'rgba(255,214,120,.55)');
      r.addColorStop(1, 'rgba(255,190,90,0)');
      c.fillStyle = r;
      c.fillRect(0, 0, 52, 52);
    }
  }
  const ve2d = (dt: number, o: Trong) => {
    const d = min(devicePixelRatio || 1, 1.5);
    const w = Math.round(VW * d);
    const h = Math.round(VH * d);
    if (fc.width !== w || fc.height !== h) {
      fc.width = w;
      fc.height = h;
    }
    fg.setTransform(d, 0, 0, d, 0, 0);
    fg.clearRect(0, 0, VW, VH);
    if (tinh()) return;
    const kho = 1 - S.rain;
    const it = level === 'light' || mem ? 0.4 : 1;
    const gio = 1 + S.gust * 5;
    if (kho > 0.01) {
      const cs = o.night > 0.5 ? ['#c98bd0', '#b678c4'] : ['#ffc4d2', '#f7a0b8', '#ffdbe2'];
      PT.slice(0, Math.round((nar() ? 11 : 22) * it)).forEach((p, i) => {
        p.x -= dt * 0.03 * p.v * gio * (0.7 + 0.5 * sin(T * 0.5 + p.b));
        p.y += dt * 0.042 * p.v;
        p.a += dt * 0.8 * p.v;
        p.b += dt * 1.7 * p.v;
        if (p.y > 1.05 || p.x < -0.12) {
          const [X, Y] = toPx(rnd(0.72, 1.02), rnd(-0.05, 0.3), 0.92);
          p.x = X / VW;
          p.y = Y / VH;
        }
        canhHoa(p.x * VW, p.y * VH, p.z * (nar() ? 0.75 : 1), p.a, p.b, cs[i % cs.length]!, 0.85 * kho);
      });
    }
    burst = burst.filter((p) => (p.l -= dt * 0.38) > 0);
    for (const p of burst) {
      p.vx *= 1 - dt * 0.9;
      p.vy = (p.vy + dt * 70) * (1 - dt * 0.8);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a += dt * 2;
      p.b += dt * 3;
      canhHoa(p.x, p.y, p.z, p.a, p.b, '#ffc1d0', min(1, p.l * 2));
    }
    const nf = (o.night + o.sunset * 0.55) * kho;
    if (nf > 0.02)
      FF.slice(0, Math.round(20 * it)).forEach((p, i) => {
        p.x += sin(T * 0.31 * p.v + i) * dt * 0.01;
        p.y += cos(T * 0.43 * p.v + i * 2) * dt * 0.012;
        const X = p.x * VW;
        const Y = p.y * VH;
        const q = max(0, sin(T * 1.1 * p.v + p.a)) ** 2 * nf;
        if (q < 0.02) return;
        fg.globalAlpha = min(1, q);
        fg.drawImage(dom, X - 13, Y - 13, 26, 26);
        fg.globalAlpha = 1;
      });
    if (S.rain > 0.02 && uot === 'snow') {
      // tuyết: hạt gần to và mờ, hạt xa nhỏ, lượn theo gió
      fg.fillStyle = '#f4f8ff';
      for (const p of RN.slice(0, Math.round((nar() ? 44 : 84) * it))) {
        p.y += dt * (0.028 + 0.05 * p.z * p.z) * (nar() ? 1 : 1.15);
        p.x += dt * (0.012 * sin(T * 0.6 + p.z * 40) - 0.01 * p.z * gio);
        if (p.y > 1.03) {
          p.y = -0.03;
          p.x = Math.random() * 1.12;
        }
        if (p.x < -0.05) p.x = 1.06;
        const gan = p.z > 0.93;
        fg.globalAlpha = (gan ? 0.22 : 0.42 + 0.42 * p.z) * S.rain;
        fg.beginPath();
        fg.arc(p.x * VW, p.y * VH, gan ? 3.4 : 0.8 + 1.9 * p.z * p.z, 0, 6.3);
        fg.fill();
      }
      fg.globalAlpha = 1;
    } else if (S.rain > 0.02) {
      fg.strokeStyle = `rgba(214,232,236,${0.34 * S.rain})`;
      fg.lineWidth = 1.1;
      fg.beginPath();
      for (const p of RN.slice(0, Math.round((nar() ? 46 : 90) * it))) {
        p.y += dt * 1.5 * p.z;
        p.x -= dt * 0.1 * p.z;
        if (p.y > 1) {
          p.y = -0.05;
          p.x = Math.random() * 1.1;
        }
        const X = p.x * VW;
        const Y = p.y * VH;
        fg.moveTo(X, Y);
        fg.lineTo(X - 1.6 * p.z, Y + 16 * p.z);
      }
      fg.stroke();
    }
    const nd = (1 - o.night) * kho;
    if (nd > 0.3) {
      chim += dt * 0.018;
      if (chim > 1.3) chim = -0.4;
      fg.strokeStyle = `rgba(38,28,62,${0.62 * nd})`;
      fg.lineWidth = 1.5;
      fg.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const X = (chim + ((i * 37) % 9) * 0.012 - 0.1) * VW;
        const Y = VH * (0.36 + 0.02 * sin(chim * 7)) + ((i * 53) % 8) * 6;
        const f = sin(T * 5 + i) * 4;
        const s = 5 + (i % 3);
        fg.beginPath();
        fg.moveTo(X - s, Y - f * 0.6);
        fg.quadraticCurveTo(X - s * 0.4, Y - 2 - f * 0.3, X, Y);
        fg.quadraticCurveTo(X + s * 0.4, Y - 2 - f * 0.3, X + s, Y - f * 0.6);
        fg.stroke();
      }
    }
  };

  /* ---------- WebGL ---------- */
  const TX: Record<string, WebGLTexture> = {};
  const dangTai = new Set<string>();
  const PR = {} as Record<'canh' | 'net' | 'man' | 'vat' | 'hoa', Prog>;
  let fbo: WebGLFramebuffer | null = null;
  /** tấm nét của nhà, cây, núi (cỡ màn hình) và dấu của lần tính gần nhất */
  let tNet: WebGLTexture | null = null;
  let dauNet = '';
  /** ba tấm cảnh (tranh, nước, trời): tấm trước, tấm mới và tấm đang vẽ dở. Màn hình luôn hòa từ tấm trước sang tấm mới nên nước trôi mượt */
  const tam: Array<{ t: WebGLTexture; map: typeof map; px: number; py: number }> = [];
  let iTr = 0;
  let iMoi = 0;
  /** tấm đang vẽ đã xong mấy dải */
  let dai = 0;
  let quy = 0;
  let coAnh = false;
  let mocDoi = 0;
  let chuKy = 34;
  let datCanh: (() => void) | null = null;
  let fw = 0;
  let fh = 0;
  let ready = false;
  let huy = false;
  /** độ nét của nền: tranh vẽ nên không cần đủ từng điểm ảnh, nhất là trang làm việc (nền đã phủ tối); máy chậm thì tự hạ thêm */
  let ha = 1;
  // một cỡ cho mọi trang: đổi cỡ lúc chuyển trang là phải cấp lại bộ nhớ hình, khựng một nhịp
  const doNet = () => min(devicePixelRatio || 1, 1.35, Math.sqrt((mem ? MEM.nen : kem ? 0.6e6 : 1.25e6) / (VW * VH))) * ha;
  const bind = (i: number, t: WebGLTexture | null) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };
  /** Việc nặng xếp hàng, mỗi khung hình một việc, để lúc mở app không dồn thành một nhịp đứng hình. */
  let hangDoi: Promise<unknown> = Promise.resolve();
  const luot = () => {
    const nay = hangDoi.then(() => opts.nhuong?.()).then(
      () =>
        new Promise<void>((xong) => {
          const hen = setTimeout(xong, 60); // tab ẩn không có khung hình
          requestAnimationFrame(() => {
            clearTimeout(hen);
            xong();
          });
        }),
    );
    hangDoi = nay;
    return nay;
  };
  /** số điểm ảnh nạp vào card hình trong một khung hình */
  const DAI_NAP = 0.5e6;
  /** Giải nén tranh ở luồng khác; trình duyệt không có thì dùng ảnh thường. */
  const layAnh = async (url: string, nhan: boolean): Promise<TexImageSource> => {
    if (typeof createImageBitmap === 'function') {
      try {
        const r = await fetch(url);
        if (r.ok) return await createImageBitmap(await r.blob(), { premultiplyAlpha: nhan ? 'premultiply' : 'none' });
      } catch {
        /* dùng cách dưới */
      }
    }
    const im = new Image();
    im.decoding = 'async';
    im.src = url;
    await im.decode();
    return im;
  };
  const tai = async (ten: string) => {
    if (TX[ten] || dangTai.has(ten)) return;
    dangTai.add(ten);
    const nhan = ten.startsWith('hoa');
    let anh: TexImageSource;
    let mieng: TexImageSource | null;
    try {
      // tranh cảnh: vá trời vào chỗ cành hoa, vì cành hoa vẽ thành lớp riêng
      [anh, mieng] = await Promise.all([layAnh(`/ho/${ten}.webp`, nhan), ten in MAU_HOA ? layAnh(`/ho/troi-${ten}.webp`, false) : null]);
    } catch {
      dangTai.delete(ten);
      throw new Error(`Không tải được ${ten}`);
    }
    const rong = 'naturalWidth' in anh ? anh.naturalWidth : (anh as ImageBitmap).width;
    const cao = 'naturalHeight' in anh ? anh.naturalHeight : (anh as ImageBitmap).height;
    const t = gl.createTexture();
    bind(7, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(max(rong, cao))) + 1, gl.RGBA8, rong, cao);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // nạp từng dải, mỗi khung hình một dải: tấm thuyền 3072 × 2048 mà nạp một lần là cả màn chờ đứng hình
    const hang = max(64, Math.floor(DAI_NAP / rong));
    for (let y = 0; y < cao; y += hang) {
      await luot();
      if (huy) return;
      bind(7, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, nhan);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, rong, min(hang, cao - y), gl.RGBA, gl.UNSIGNED_BYTE, anh);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    await luot();
    dangTai.delete(ten);
    if (huy) return;
    bind(7, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, nhan);
    if (mieng) gl.texSubImage2D(gl.TEXTURE_2D, 0, 992, 0, gl.RGBA, gl.UNSIGNED_BYTE, mieng);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const a of [anh, mieng]) if (a && 'close' in a) (a as ImageBitmap).close();
    TX[ten] = t;
    if (ready) veNgay();
  };
  /** Giao mã cho card hình dịch; chưa hỏi kết quả, vì hỏi ngay là phải đứng chờ. */
  const giaoMa = (v: string, f: string) => {
    const p = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const o = gl.createShader(k)!;
      gl.shaderSource(o, s);
      gl.compileShader(o);
      gl.attachShader(p, o);
    }
    gl.linkProgram(p);
    return p;
  };
  const prog = (p: WebGLProgram): Prog => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'shader');
    gl.useProgram(p);
    const u: Prog['u'] = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; i < n; i++) {
      const a = gl.getActiveUniform(p, i)!;
      u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name);
    }
    ['uA', 'uB', 'uM', 'uS', 'uV'].forEach((n, i) => u[n] && gl.uniform1i(u[n], i));
    if (u.uT0) gl.uniform1i(u.uT0, 6);
    if (u.uN0) gl.uniform1i(u.uN0, 7);
    if (u.uT1) gl.uniform1i(u.uT1, 5);
    return { p, u };
  };

  const uL = new Float32Array(120);
  const uP = new Float32Array(120);
  const DPR = () => mem ? min(devicePixelRatio || 1, Math.sqrt(MEM.man / (VW * VH)) * max(ha, 0.7)) : min(devicePixelRatio || 1, kem ? (nar() ? 1.75 : 1) : nar() ? 2.6 : 2);
  /** tranh cần có cho cảnh mưa hoặc tuyết */
  const canUot = () => (uotDich === 'snow' ? ['snow', 'hoa-snow'] : ['rain']);
  const canTai = () => {
    const [a, b] = capTranh(S.h);
    for (const k of [a, b, ...(S.rain > 0 ? canUot() : [])]) void tai(k).catch(() => undefined);
  };

  const iLam = () => (iTr === iMoi ? (iMoi + 1) % 3 : 3 - iTr - iMoi);
  /** Vẽ tiếp n dải của tấm cảnh đang làm; đủ dải thì đưa tấm đó lên màn. */
  const veDai = (n: number) => {
    if (!datCanh) return;
    if (dai >= SO_DAI) {
      // xong sớm: chờ tấm trước hòa hết rồi mới đổi, để không có bước nhảy
      if (performance.now() - mocDoi < chuKy) return;
      const luc = performance.now();
      const i = iLam();
      iTr = iMoi;
      iMoi = i;
      chuKy = cl(luc - mocDoi, 24, 90);
      mocDoi = luc;
      dai = 0;
    }
    if (!dai) datCanh();
    gl.useProgram(PR.canh.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tam[iLam()]!.t, 0);
    gl.viewport(0, 0, fw, fh);
    gl.disable(gl.BLEND);
    const den = min(SO_DAI, dai + n);
    const y0 = Math.round((fh * dai) / SO_DAI);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, y0, fw, Math.max(0, Math.round((fh * den) / SO_DAI) - y0));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    dai = den;
  };

  const ve = (dt: number) => {
    mapping();
    if (tinh()) vitThuyen(0);
    const hits: HoHit[] = [];
    const xaHon = { n: 0, x: 0, y: VH };
    const daXong = { n: 0, x: 0, y: VH };
    let veXong = 0;
    for (const o of bongs) {
      if (tt || o.bo) continue;
      if (o.data.done) {
        // chỉ đếm các chiếc đã về chỗ (không tính chiếc đang trôi hay đang bay)
        if (o.fly || cat || T < o.di) continue;
        daXong.n++;
        if (o.al < 0.5) continue;
        const [x, y] = toPx(o.x, o.y);
        veXong++;
        daXong.x += x;
        daXong.y = min(daXong.y, y - o.s * map.h * 0.5);
        continue;
      }
      const [x, y] = toPx(o.x, o.y);
      const s = o.s * map.h;
      if (o.xa) {
        xaHon.n++;
        xaHon.x += x;
        xaHon.y = min(xaHon.y, y - s * 0.5);
      }
      const w = max(48, s * 0.86);
      hits.push({ id: o.id, x: x - w / 2, y: y - s * 0.5, w, h: max(48, s * 0.62), show: !o.xa && !o.roi?.tren && o.al > 0.5, di: !!o.tw.x && abs(o.tw.x.b - o.x) > 0.03 });
    }
    // nhãn đứng giữa cụm, ngay trên chiếc cao nhất
    daXong.x /= veXong || 1;
    xaHon.x /= xaHon.n || 1;
    opts.onFrame(hits, xaHon.n ? xaHon : null, veXong ? daXong : null);

    let [a, b, m] = capTranh(S.h) as [string, string, number];
    let o = trongSo(S.h);
    let sangTroi = 1;
    let hh = S.h;
    if (doi) {
      const [a0, b0, m0] = capTranh(doi.tu);
      const o0 = trongSo(doi.tu);
      const t = io(doi.m);
      const [a1, b1, m1] = capTranh(S.h);
      a = m0 > 0.5 ? b0 : a0;
      b = m1 > 0.5 ? b1 : a1;
      m = t;
      o = { dawn: lerp(o0.dawn, o.dawn, t), day: lerp(o0.day, o.day, t), sunset: lerp(o0.sunset, o.sunset, t), night: lerp(o0.night, o.night, t) };
      hh = t < 0.5 ? doi.tu : S.h;
      sangTroi = abs(2 * t - 1);
    }
    ve2d(dt, o);
    if (!ready) return;
    const D = DPR();
    const W = Math.round(VW * D);
    const H = Math.round(VH * D);
    const net = doNet();
    const w = Math.round(VW * net);
    const h = Math.round(VH * net);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    if (fw !== w || fh !== h) {
      fw = w;
      fh = h;
      coAnh = false;
      for (let i = 0; i < 3; i++) {
        tam[i] ??= { t: gl.createTexture(), map, px: 0, py: 0 };
        bind(6, tam[i]!.t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      }
    }
    const rn = S.rain;
    const k = 1 - rn;
    const co = (n: string, thay: string) => TX[n] ?? TX[thay] ?? TX.dawn ?? TX.day ?? TX.sunset ?? TX.night ?? TX.rain ?? TX.snow ?? null;
    const A = rn > 0 ? (m > 0.5 ? b : a) : a;
    const B = rn > 0 ? uot : b;
    const mua = uot === 'rain' ? rn : 0;
    const tA = co(A, B);
    const tB = co(B, A);
    bind(2, TX['mat-na-3'] ?? null);
    bind(3, TX.thuyen ?? null);
    bind(4, TX.vat ?? null);
    const mau = (j: 0 | 1): RGB => [0, 1, 2].map((i) => lerp(o.dawn * AMB.dawn[j][i]! + o.day * AMB.day[j][i]! + o.sunset * AMB.sunset[j][i]! + o.night * AMB.night[j][i]!, AMB[uot][j][i]!, rn)) as RGB;
    const am = mau(0);
    const su = mau(1);

    const T0 = tinh() ? 1.5 : T;
    const vis: number[][] = [];
    const put = (x: number, y: number, s: number, lit: number, col: number, tilt: number, al: number, dir: number, fly: number) => {
      if (al > 0.01 && s > 0.004) vis.push([x, y, s, lit, col, tilt, al, dir, fly]);
    };
    const nhun = (ph: number, s: number) => (tinh() ? 0 : sin(T * 1.05 + ph) * 0.0014 * (s / 0.13) * (1 + mua));
    // trôi lững lờ qua lại một chút, mỗi chiếc một nhịp
    const troi = (ph: number) => (tinh() || tt ? 0 : (sin(T * 0.31 + ph) + 0.5 * sin(T * 0.19 + ph * 2.3)) * 0.0028);
    // nhịp cánh lúc bay, 1 là giương cao, -1 là hạ dưới thân: vỗ đều lúc cất cánh, lên cao thì lượn và chỉ vỗ từng đợt
    const canh = (q: Bong) => {
      const t = T - (q.cat ?? 0);
      if (tinh() || t < 0) return CANH_NGHI;
      const cao = ss(4, 8, t);
      const manh = min(1, t * 2.5) * lerp(1, 0.12 + 0.6 * ss(0.1, 0.7, sin(T * 0.55 + q.ph)), cao);
      return cl(lerp(CANH_NGHI, Math.cos(t * lerp(6.4, 4.6, cao) * (1 + 0.05 * sin(q.ph)) + 0.83), manh), -1, 1);
    };
    const lac = (ph: number) => (tinh() ? 0 : sin(T * 0.8 + ph) * 0.022 * (1 + mua * 1.6));
    
    for (const q of bongs) {
      // chập tối: thuyền lần lượt đổi thành hạc giấy, nến sáng dần khi gần tới giờ
      const chap = q.fly ? 0 : (1 - (tinh() ? (khep ? 1 : 0) : S.khep)) * (hh < 4.5 ? 1 : ss(17.6 + min(q.i, 9) * 0.045, 17.8 + min(q.i, 9) * 0.045, hh)) * 0.92 * k;
      const lit = max(q.lit * (q.data.done && !q.fly ? lerp(1, 0.55, o.day * k) : 1), chap) * (tinh() ? 1 : 0.91 + 0.09 * sin(T * 7 + q.ph * 3) * sin(T * 3.1 + q.ph));
      const ro = 1 - 0.25 * q.mo;
      // đợi tới lượt cất cánh thì vẫn dập dềnh theo nước; bay rồi mới lững lờ lên xuống
      const daBay = q.fly ? cl((T - (q.cat ?? 0)) / 3) : 0;
      const y = q.y + (tinh() ? 0 : lerp(nhun(q.ph, q.s), sin(T * 0.35 + q.ph) * 0.008, daBay));
      // hạc sắp bay vẫn đậu trên nước tới lượt mình; vừa rời mặt nước thì bóng nước tan trong chốc lát
      const roiNuoc = q.fly ? (tinh() ? 1 : cl((T - (q.cat ?? 0)) / 0.3)) : 0;
      if (roiNuoc > 0) {
        const c = canh(q);
        const len = tinh() ? 0 : cl((T - (q.cat ?? 0)) * 2) * cl(1 - (T - (q.cat ?? 0) - 1) / 5);
        put(q.x, y - c * 0.03 * q.s, q.s * 0.94, lit, (q.i % 2 ? 6.5 : 7) + (Math.round((Math.acos(c) * 15) / Math.PI) + 0.3) / 32, q.tilt + (lac(q.ph) - 0.2 * len) * (q.quay ?? 1), q.al, q.quay ?? 1, 1);
      }
      if (roiNuoc < 1) {
        const al = q.al * (1 - roiNuoc);
        {
          const e = hh < 4.5 ? 1 : ss(17.3 + min(q.i, 9) * 0.04, 17.5 + min(q.i, 9) * 0.04, hh);
          // thuyền luôn căng hết buồm; việc đã xong nhận ra bằng đèn sáng trên thuyền
          if (e < 1) put(q.x + troi(q.ph), y, q.s * 1.12, q.lit * (q.data.done ? 1.15 : 0.8), q.id === vit.thuyen ? 4.98 - 0.98 * vit.hien : 4.98, q.tilt + lac(q.ph), al * k * ro * (1 - e), 1, 0);
          if (e > 0) put(q.x + troi(q.ph), y, q.s * 0.94, lit * (0.6 + 0.4 * cl(q.op)), q.i % 2 ? 11 : 8, q.tilt * 0.6 + lac(q.ph), al * k * ro * e, 1, 0);
        }
        put(q.x + troi(q.ph), y, q.s * 0.92, lit, 6, q.tilt + lac(q.ph), al * ro * rn, 1, 0);
      }
    }
    put(vit.x, vit.y + nhun(0, vit.s), vit.s, 0, o.night > 0.5 && k > 0.5 ? 10 : 9, lac(0), 1 - vit.hien, vit.dir, vit.thuyen === null ? 0 : 1);
    vis.sort((p, q) => p[8]! - q[8]! || p[1]! - q[1]!);
    if (vis.length > 30) vis.splice(0, vis.length - 30);
    vis.forEach((v, i) => {
      uL.set(v.slice(0, 4), i * 4);
      uP.set(v.slice(4, 8), i * 4);
    });
    const chung = (u: Prog['u']) => {
      gl.uniform4f(u.uMap!, map.x, map.y, map.w, map.h);
      gl.uniform2f(u.uPar!, S.px, S.py);
      gl.uniform3f(u.uAmb!, ...am);
      gl.uniform3f(u.uSunC!, ...su);
      gl.uniform4fv(u.uL!, uL);
      gl.uniform4fv(u.uP!, uP);
      // lớp dịu sau chữ: máy tính bên trái, điện thoại phía trên; vào Tập trung thì tan dần, tắt ngay sẽ lộ một vệt ngang trên trời
      gl.uniform1f(u.uDim!, (1 - (tinh() ? (tt ? 1 : 0) : S.tap)) * (nar() ? 0.7 : 0.56));
      gl.uniform1f(u.uDimX!, nar() ? 0.34 : 0.74);
      gl.uniform1f(u.uNar!, nar() ? 1 : 0);
    };
    // chốt mọi số liệu cho một tấm cảnh; các dải của tấm đó vẽ sau, rải qua vài nhịp màn hình
    const canhNay = { map: { ...map }, px: S.px, py: S.py };
    // chỗ và độ rõ của mặt trời, trăng: tấm cảnh vẽ quầng sáng, bước đưa lên màn vẽ đĩa cho nét
    const sun = ss(16.2, 17.2, hh) * (1 - ss(18.9, 19.2, hh)) * k * sangTroi;
    const moon = (hh < 5 ? 1 - ss(4.4, 5, hh) : ss(18.9, 19.7, hh)) * k * sangTroi;
    // điện thoại: trăng, mặt trời hạ bớt cho khỏi nằm sau chữ đầu trang; trang Tập trung chỉ hạ khi tranh được nâng lên (máy thấp).
    // Không dựa vào map.y: lúc cảnh đang lùi ra nó âm, trăng sẽ nhảy chỗ giữa chừng.
    const ha0 = nar() ? 0.09 : 0;
    const haTT = nar() && oTranh(VW, VH).y < 0 ? 0.09 : 0;
    const ySun = min(0.6, lerp(0.4, 0.6, cl((hh - 17.6) / 1.5)) + ha0);
    const yMoon = min(0.56, (hh < 5 ? 0.4 : lerp(0.56, 0.37, ss(18.7, 21.4, hh))) + ha0);
    // trăng, mặt trời không trượt ngang trời khi đổi trang: tan ở chỗ cũ rồi hiện ở chỗ mới
    const tap = tinh() ? (tt ? 1 : 0) : S.tap;
    const oTT = tap > 0.5;
    const ro = ss(0.15, 1, abs(tap * 2 - 1));
    const [tx, ty, tr, tro2] = moon > sun ? [0.709, yMoon, 0.04, moon] : [0.7153, ySun, 0.05, sun];
    troiNay = tro2 > 0.4 && !oTT ? { x: tx, y: ty, r: tr, ro: tro2 } : null;
    const lod = max(0, Math.log2(1600 / ((map.w * w) / VW)));
    const troiSang = (u: Prog['u']) => {
      gl.uniform4f(u.uSun!, 0.7153, oTT ? max(ySun - ha0 + haTT, 0.51) : ySun, 0.05, sun * ro * S.troi);
      gl.uniform4f(u.uMoon!, oTT ? (nar() ? 0.655 : 0.33) : 0.709, oTT ? (nar() ? 0.62 + haTT : yMoon - 0.06) : yMoon, 0.04, moon * ro * S.troi);
      gl.uniform1f(u.uPhase!, opts.pha);
      gl.uniform1f(u.uDay!, o.day * k);
      gl.uniform1f(u.uMix!, rn > 0 ? rn : m);
    };
    datCanh = () => {
      const { p, u } = PR.canh;
      const f = (n: string, v: number) => u[n] && gl.uniform1f(u[n], v);
      bind(0, tA);
      bind(1, tB);
      Object.assign(tam[iLam()]!, canhNay);
      gl.useProgram(p);
      chung(u);
      gl.uniform2f(u.uRes!, w, h);
      f('uDpr', w / VW);
      f('uT', T0);
      f('uLod', lod);
      troiSang(u);
      f('uRain', mua);
      f('uNight', o.night * k);
      f('uMist', (o.dawn * 0.75 + o.sunset * 0.06) * k + S.mist);
      gl.uniform1i(u.uN!, vis.length);
      gl.uniform3fv(u.uR!, rip.flat());
    };
    if (!dt || !coAnh) {
      dai = 0;
      veDai(SO_DAI);
      iMoi = iLam();
      iTr = iMoi;
      dai = 0;
      mocDoi = performance.now();
      coAnh = true;
    }
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    {
      const { px, py } = tam[iMoi]!;
      const q = rn > 0 ? rn : m;
      const dau = [W, H, w, map.x, map.y, map.w, S.px, S.py, px, py, A, B, !!TX[A], !!TX[B], Math.round(q * 400)].join();
      if (dau !== dauNet) {
        if (!dauNet.startsWith(`${W},${H},`)) {
          if (tNet) gl.deleteTexture(tNet);
          tNet = gl.createTexture();
          bind(7, tNet);
          gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB10_A2, W, H);
          for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
        }
        dauNet = dau;
        const { p, u } = PR.net;
        gl.useProgram(p);
        bind(7, null);
        bind(0, tA);
        bind(1, tB);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tNet, 0);
        gl.uniform2f(u.uOut!, W, H);
        gl.uniform4f(u.uMap!, map.x, map.y, map.w, map.h);
        gl.uniform2f(u.uPar!, S.px, S.py);
        gl.uniform2f(u.uPar0!, px, py);
        gl.uniform1f(u.uDpr!, W / VW);
        gl.uniform1f(u.uLod!, max(0, Math.log2(1600 / ((map.w * W) / VW))));
        gl.uniform1f(u.uLod0!, lod);
        gl.uniform1f(u.uMix!, q);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    bind(7, tNet);
    bind(5, tam[iTr]!.t);
    bind(6, tam[iMoi]!.t);
    {
      const { p, u } = PR.man;
      gl.useProgram(p);
      gl.uniform2f(u.uOut!, W, H);
      gl.uniform1f(u.uHoa!, iTr === iMoi ? 1 : cl((performance.now() - mocDoi) / chuKy));
      // tấm vẽ lúc cảnh đang phóng/lùi: đặt lại cho khớp với vị trí thuyền lúc này
      const khop = (n: 'uK0' | 'uK1', q: typeof map) => {
        const kx = q.w / map.w;
        const ky = q.h / map.h;
        gl.uniform4f(u[n]!, kx, ky, (q.x - map.x * kx) / VW, 1 - ky - (q.y - map.y * ky) / VH);
      };
      khop('uK0', tam[iMoi]!.map);
      khop('uK1', tam[iTr]!.map);
      chung(u);
      troiSang(u);
      gl.uniform1f(u.uDpr!, W / VW);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    {
      const { p, u } = PR.vat;
      gl.enable(gl.BLEND);
      gl.useProgram(p);
      chung(u);
      gl.uniform2f(u.uCss!, VW, VH);
      gl.uniform1f(u.uDpr!, W / VW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, vis.length);
    }
    {
      const { p, u } = PR.hoa;
      // hoa mận trắng thay hoa anh đào từ giữa lúc chuyển cảnh
      const man = uot === 'snow' && rn > 0.5 ? TX['hoa-snow'] : undefined;
      const mau = (n: string) => MAU_HOA[(man ? 'snow' : n === 'snow' ? 'rain' : TX[n] ? n : 'dawn') as Tranh];
      gl.useProgram(p);
      bind(5, man ?? TX.hoa ?? null);
      gl.uniform4f(u.uMap!, map.x, map.y, map.w, map.h);
      gl.uniform2f(u.uPar!, S.px, S.py);
      gl.uniform2f(u.uCss!, VW, VH);
      gl.uniform1f(u.uDpr!, W / VW);
      gl.uniform1f(u.uT!, T0);
      gl.uniform1f(u.uGust!, S.gust);
      gl.uniform1f(u.uMix!, rn > 0 ? rn : m);
      gl.uniform1f(u.uDim!, (1 - (tinh() ? (tt ? 1 : 0) : S.tap)) * (nar() ? 0.7 : 0.56));
      gl.uniform1f(u.uDimX!, nar() ? 0.34 : 0.74);
      gl.uniform1f(u.uNar!, nar() ? 1 : 0);
      gl.uniformMatrix4x3fv(u.uCA!, false, mau(A));
      gl.uniformMatrix4x3fv(u.uCB!, false, mau(B));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  };

  /* ---------- vòng lặp ---------- */
  let raf = 0;
  let last = 0;
  let cham = 0;
  /** Có máy tự khóa ở 30 hình/giây (iPhone tiết kiệm pin). Thử giảm nét hai lần mà nhịp vẫn y nguyên thì là bị khóa chứ không phải chậm: trả lại độ nét và chấp nhận nhịp đó */
  let khoa30 = false;
  let nhipTb = 16;
  let nhipTruoc = 0;
  /** khoảng cách ít nhất giữa hai hình (ms). Màn hình nhanh mà máy đang bận thì giãn ra một bậc: ít hình hơn nhưng cách đều, đỡ khựng hơn là lúc nhanh lúc chậm */
  let gian = 12;
  let tre = 0;
  let lucGian = 0;
  let nhipMan = 99;
  /** đo tốc độ thật theo từng đợt 1,5 giây. Mặc định là đầy đủ: phải chậm rõ năm đợt liền, sau khi đã tự giảm độ nét, mới xin hạ một bậc */
  const doTre = { n: 0, ms: 0, lien: 0 };
  const canNhe = (khoang: number) => {
    if (khoang > 700) return void (doTre.n = doTre.ms = 0); // vừa bị treo hoặc chuyển thẻ, không tính
    doTre.n++;
    doTre.ms += khoang;
    if (doTre.ms < 1500) return;
    const tb = doTre.ms / doTre.n;
    doTre.n = doTre.ms = 0;
    const nhe = level === 'light' || mem;
    doTre.lien = tb > (mem ? 260 : nhe ? 100 : 48) ? doTre.lien + 1 : 0;
    if (doTre.lien < 5) return;
    doTre.lien = 0;
    const bac = nhe ? 2 : 1;
    kem = true;
    opts.onCham(bac);
  };
  /** lần gần nhất có gì đó chuyển động nhanh (rê chuột, thuyền đổi chỗ, đổi cảnh). Lặng quá một giây thì màn hình nhanh cũng chỉ cần 48 hình/giây */
  let dong = 0;
  let nhuong = 0;
  let truoc = 0;
  let dung = false;
  let dich = { h: 12, rain: 0 };
  function veNgay() {
    if (tinh() || dung || !raf) ve(0);
  }
  const buoc = (ms: number) => {
    raf = requestAnimationFrame(buoc);
    const nhip = min(100, ms - truoc);
    truoc = ms;
    if (nhip > 3) nhipMan = min(nhipMan, nhip);
    if (ms < nhuong) return;
    const nhe = yen > 0 || level === 'light' || mem;
    const khoang = ms - last;
    // thuyền, vịt, cánh hoa: theo nhịp màn hình, tối đa khoảng 80 hình/giây. Nhịp nào không trình bày thì dồn cho việc vẽ cảnh
    const thua = !!opts.nho && ms - dong > 1000;
    const trinh = khoang >= (mem ? MEM.nhip : nhe || thua ? 31 : nhipMan < 10 && ms - dong > 1000 ? 19 : gian);
    if (ready && coAnh) {
      quy = min(SO_DAI, quy + (nhip / (mem ? MEM.dai : nhe ? 60 : 33)) * SO_DAI);
      if (!trinh || nhip > 12) {
        const n = Math.floor(quy);
        quy -= n;
        if (n) veDai(n);
      }
    }
    if (!trinh) return;
    let dt = min(0.1, khoang / 1000);
    last = ms;
    if (ready && !yen && T > 6) canNhe(khoang); // lúc mới mở app bận nhiều thứ, đo sẽ oan cho máy
    if (yen && ready) {
      const con = 1 - ss(900, 1400, ms - yen);
      if (con <= 0 && !doi && !bongs.some((o) => o.bo) && S.h === dich.h && S.rain === dich.rain) {
        cancelAnimationFrame(raf);
        raf = 0;
        ve(0);
        return;
      }
      dt *= max(con, 0.25);
    }
    T += dt;
    const e = (k: 'rain' | 'zoom' | 'mist' | 'gust' | 'tap' | 'troi' | 'khep', b: number, toc: number) => (S[k] = abs(b - S[k]) < 0.002 ? b : S[k] + (b - S[k]) * min(1, dt * toc));
    if (doi) {
      doi.m += dt / 1.8;
      if (doi.m >= 1) doi = null;
    }
    S.h += cl(dich.h - S.h, -dt * 0.35, dt * 0.35);
    e('rain', dich.rain, 1.6);
    e('zoom', tt?.chay ? 1.06 : 1, tt ? 0.5 : 1.5);
    e('mist', 0, 0.75);
    e('gust', 0, 1.1);
    e('troi', troiDich, 7);
    e('tap', tt ? 1 : 0, 2.2);
    e('khep', khep ? 1 : 0, 2.4);
    const em = 1 - Math.exp(-dt * 2.6);
    // gần tới nơi thì dừng hẳn, để tấm nét khỏi phải tính lại mãi vì những nhích nhỏ không thấy được
    S.px = abs(tro[0]! - S.px) < 0.0002 ? tro[0]! : S.px + (tro[0]! - S.px) * em;
    S.py = abs(tro[1]! - S.py) < 0.0002 ? tro[1]! : S.py + (tro[1]! - S.py) * em;
    boi(dt);
    if (tien() || doi || burst.length || S.gust > 0.01 || S.px !== tro[0] || S.py !== tro[1]) dong = ms;
    // máy chậm: hạ độ nét của nền, hoa vẫn nét
    if (ready && T > 4 && !nhe && nhipMan < 10) {
      if (gian > 12) {
        if (ms - lucGian > 15000) gian = 12;
      } else {
        tre = khoang > 20.5 && ms - dong < 1000 ? tre + 1 : max(0, tre - 0.25);
        if (tre > 10) {
          gian = 19;
          tre = 0;
          lucGian = ms;
        }
      }
    }
    if (ready && T > 4) {
      nhipTb += (min(khoang, 100) - nhipTb) * 0.15;
      if (khoang > (mem ? 130 : nhe || thua || khoa30 ? 46 : 27)) cham++;
      else if (cham > 0) cham -= 0.5;
      if (cham > 24 && ha > 0.5) {
        if (ha === 1) nhipTruoc = nhipTb;
        const biKhoa = !mem && !nhe && ha < 0.75 && nhipTb > 31 && nhipTb < 36 && abs(nhipTb - nhipTruoc) < 1.5;
        if (biKhoa) khoa30 = true;
        ha = biKhoa ? 1 : ha * 0.84;
        cham = 0;
      }
    }
    ve(dt);
  };
  const chay = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (huy || dung || document.hidden) return;
    if (tinh()) {
      S.zoom = 1;
      S.mist = 0;
      S.troi = 1;
      S.h = dich.h;
      S.rain = dich.rain;
      doi = null;
      for (const o of bongs)
        for (const k of Object.keys(o.tw) as Khoa[]) {
          o[k] = o.tw[k]!.b;
          delete o.tw[k];
        }
      ve(0);
      return;
    }
    last = performance.now();
    truoc = last;
    raf = requestAnimationFrame(buoc);
  };
  const onResize = () => {
    // máy cũ co trang theo bàn phím: hồ giữ nguyên cỡ, không dựng lại
    if (innerWidth === VW && innerHeight < VH && document.documentElement.dataset.phim) return;
    VW = innerWidth;
    VH = innerHeight;
    if (tt) xepTT(0);
    else if (bongs.length) xep(0);
    if (tinh() || !raf) ve(0);
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || yen || dung || tinh()) return;
    tro[0] = -(e.clientX / VW - 0.5) * 0.034;
    tro[1] = -(e.clientY / VH - 0.5) * 0.02;
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    huy = true;
    cancelAnimationFrame(raf);
    hoBus.onFrame?.([], null, null); // không còn hồ thì cất luôn giờ và tên việc trên mặt nước
    opts.onLost();
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('visibilitychange', chay);
  cv.addEventListener('webglcontextlost', onLost);

  const batDau = async () => {
    const [a, b] = capTranh(dich.h);
    const choTranh = Promise.all(['mat-na-3', 'hoa', 'thuyen', 'vat', ...(dich.rain ? canUot() : [a, b])].map(tai));
    choTranh.catch(() => undefined); // lỗi được báo ở chỗ chờ bên dưới
    await opts.doiNang?.();
    if (huy) return;
    const ma = { canh: giaoMa(FULL, CANH), net: giaoMa(FULL, NET), man: giaoMa(FULL, MAN), vat: giaoMa(VAT_V, VAT_F), hoa: giaoMa(HOA_V, HOA_F) };
    const song = gl.getExtension('KHR_parallel_shader_compile');
    for (const k of Object.keys(ma) as Array<keyof typeof ma>) {
      const het = performance.now() + 3000;
      do await luot();
      while (song && !huy && performance.now() < het && !gl.getProgramParameter(ma[k], song.COMPLETION_STATUS_KHR));
      if (huy) return;
      PR[k] = prog(ma[k]);
    }
    gl.bindVertexArray(gl.createVertexArray());
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    fbo = gl.createFramebuffer();
    await choTranh;
    if (huy) return;
    ready = true;
    // không có card hình thật, bộ xử lý phải vẽ thay: vẽ tiết kiệm ngay từ đầu, thật sự không kham nổi mới dừng
    const ten = gl.getExtension('WEBGL_debug_renderer_info');
    if (/swiftshader|llvmpipe|basic render|software/i.test(String(gl.getParameter(ten ? ten.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) {
      kem = mem = true;
      opts.onMem();
    }
    S.tap = tt ? 1 : 0;
    canTai();
    chay();
    // đang có bảng che thì hồ dừng, chưa vẽ khung nào: đợi chạy lại đã, kẻo đóng bảng là lộ khung đen
    while (dung && !tinh() && !huy) await luot();
    // vài khung đầu là nặng nhất: vẽ xong dưới màn chờ rồi mới báo sẵn sàng
    for (let i = 0; i < 3; i++) await luot();
    if (!huy) opts.onReady();
  };

  return {
    feed: nhan,
    canh(h, rain, tuyet) {
      dich = { h, rain: rain ? 1 : 0 };
      if (rain) uotDich = tuyet ? 'snow' : 'rain';
      if (!coCanh || S.rain < 0.02) uot = uotDich;
      if (!coCanh) {
        coCanh = true;
        S.h = h;
        S.rain = dich.rain;
        batDau().catch(() => {
          if (!huy) opts.onLost();
        });
        return;
      }
      const xa = abs(h - S.h) > 1.2;
      if (xa && !tinh()) {
        doi = { tu: S.h, m: 0 };
        S.h = h;
      }
      const [a, b] = capTranh(h);
      const can = rain ? canUot() : [a, b];
      void Promise.all(can.map(tai))
        .then(() => {
          // mưa sang tuyết hay ngược lại: đủ tranh mới đổi, kẻo nháy qua cảnh khác
          if (uot === uotDich || !can.every((k) => TX[k])) return;
          uot = uotDich;
          if (!huy) veNgay();
        })
        .catch(() => undefined);
      if (xa && bongs.length && !tt) xep(2.4);
      if (yen) {
        yen = performance.now();
        if (!raf) chay();
      }
      if (tinh()) {
        S.h = h;
        S.rain = dich.rain;
        ve(0);
      }
    },
    level(v) {
      if (v === level) return;
      if (v === 'full') {
        // được thử lại hoặc người dùng tự bật: bắt đầu lại từ nét đầy đủ
        kem = mem;
        ha = 1;
      }
      level = v;
      doTre.n = doTre.ms = doTre.lien = 0;
      chay();
    },
    veLai(du = false) {
      if (ready && !huy) ve(du ? 0 : 1e-4);
    },
    pause(v, sach = false) {
      if (v === dung) return;
      dung = v;
      if (sach) {
        bongs = bongs.filter((o) => !o.bo);
        veNgay();
      }
      chay();
    },
    yen(v) {
      if (v === yen > 0) return;
      yen = v ? performance.now() : 0;
      nhuong = performance.now() + (v ? 380 : 160); // nhường nhịp cho trang vừa mở dựng xong đã
      if (!raf && !tinh()) chay();
    },
    poke(x, y, move) {
      if (tinh()) return;
      const a = (x - map.x) / map.w;
      const b = (y - map.y) / map.h;
      if (b > 0.642 && b < 0.95) {
        const cuoi = rip[(ri + 7) % 8]![2]!;
        if (move && T - cuoi < 0.16) return;
        gon(a, b);
        if (!move) {
          sauDo(0.28, () => gon(a, b));
          vit.tx = a;
          vit.ty = cl(b, 0.7, 0.8);
          vit.t = 9;
        }
      } else if (!move && b < 0.4 && a > 0.7) {
        S.gust = 1.1;
        hoaRoi(x, y, 22);
      }
    },
    moDau(nhe = false, anTroi = false, coSan = false) {
      if (tinh()) return;
      S.zoom = nhe ? 1.07 : 1.22;
      S.mist = nhe ? 0.35 : 1;
      S.gust = nhe ? 0.4 : 0.9;
      if (anTroi) S.troi = troiDich = 0;
      if (lanDau) {
        choMo = !nhe;
        return;
      }
      // thuyền đã đặt sẵn dưới màn chờ: đưa về chỗ cuối rồi cho vào lại từ đầu
      for (const o of bongs)
        for (const k of Object.keys(o.tw) as Khoa[]) {
          o[k] = o.tw[k]!.b;
          delete o.tw[k];
        }
      if (!tt && !coSan) noRa(nhe ? 0.05 : 0.3, nhe ? 0.05 : 0.14, nhe ? 0.03 : 0.1);
    },
    hienTroi() {
      troiDich = 1;
    },
    hacBay: () => dem() && S.rain < 0.5,
    troi() {
      if (!troiNay) return null;
      const o = oTranh(VW, VH);
      return { x: o.x + troiNay.x * o.w, y: o.y + troiNay.y * o.h, r: troiNay.r * o.h };
    },
    destroy() {
      huy = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', chay);
      cv.removeEventListener('webglcontextlost', onLost);
      for (const t of Object.values(TX)) gl.deleteTexture(t);
      for (const t of tam) gl.deleteTexture(t.t);
      gl.deleteTexture(tNet);
      gl.deleteFramebuffer(fbo);
    },
  };
}
