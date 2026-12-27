import type { Canh } from './canh';
import type { TodayKey } from './todayState';

/**
 * Hồ ở trang Hôm nay: mỗi việc là một chiếc thuyền buồm; chập tối thuyền đổi thành hoa đăng; cảnh mưa là thuyền giấy.
 * Ở đây chỉ có phần tính toán (giờ của cảnh, câu chữ, tuổi trăng), không vẽ gì, để dùng chung và kiểm thử được.
 */

/** Giờ của cảnh (0..24) cho bộ vẽ hồ. Tự động thì trời trôi theo giờ thật; người dùng chọn tay một cảnh thì đứng ở giờ của cảnh đó. */
export function gioCanh(canh: Canh, tuDong: boolean, phut: number): { h: number; rain: boolean } {
  if (tuDong) return { h: phut / 60, rain: false };
  const h: Record<Canh, number> = { dawn: 6.2, day: 11, sunset: 18.4, night: 21.6, rain: 14 };
  return { h: h[canh], rain: canh === 'rain' };
}

/** Từ giờ này thuyền đổi thành hoa đăng, gọi là "chiếc đèn". */
export const GIO_THAP = 17.6;
export type Vat = 'chiếc đèn' | 'chiếc thuyền';
export function vatCua(h: number, rain: boolean): Vat {
  if (rain) return 'chiếc thuyền';
  return h >= GIO_THAP || h < 4.3 ? 'chiếc đèn' : 'chiếc thuyền';
}

const SO = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười', 'mười một', 'mười hai'];
/** Số viết bằng chữ tới mười hai, sau đó dùng chữ số cho dễ đọc. */
export const soChu = (n: number): string => SO[n] ?? String(n);
export const hoaDau = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Câu lớn ở đầu trang: [phần thường, phần nhấn (nghiêng, màu mơ)]. */
export type Cau = readonly [string, string];

export function cauHo(o: { key: TodayKey; open: number; done: number; late: number; /** việc còn chưa tới giờ hôm nay */ toi?: number; h: number; rain: boolean; name: string; hour: number }): Cau {
  const v = vatCua(o.h, o.rain);
  const n = `${soChu(o.open)} ${v}`;
  const N = hoaDau(n);
  switch (o.key) {
    case 'lan-dau':
      return [`Chào ${o.name},`, 'mình là Nhịp.'];
    case 'viec-dau':
      return [`${hoaDau(soChu(1))} ${v}`, 'vừa chạm nước.'];
    case 'trong':
      return ['Hồ đang lặng.', `Thả ${v} đầu tiên?`];
    case 'xong':
      return ['Hết việc rồi.', o.hour >= 17 || o.hour < 4 ? 'Đêm nay là của bạn.' : 'Phần còn lại là của bạn.'];
    case 'khuya':
      return o.open ? [o.hour < 22 ? 'Tối rồi.' : 'Khuya rồi.', `Còn ${soChu(o.open)} việc.`] : [o.hour < 22 ? 'Hết việc rồi.' : 'Khuya rồi,', o.hour < 22 ? 'Đêm nay là của bạn.' : 'ngủ ngon nhé.'];
    case 'tre':
      // nói thẳng: người vừa mở app cần biết ngay là có việc lỡ, không phải đoán qua hình ảnh
      return [`${hoaDau(soChu(o.late))} việc đã lỡ,`, o.toi ? `${soChu(o.toi)} việc sắp tới.` : o.open > o.late ? `còn ${soChu(o.open - o.late)} việc nữa.` : 'xếp lại nhé.'];
    case 'trung-gio':
      return ['Hai việc', 'cùng một lúc.'];
    case 'qua-tai':
      return ['Hôm nay', 'hồ hơi chật.'];
    case 'phien':
      return ['Hồ yên rồi.', 'Bạn cứ tập trung.'];
    case 'dang-lam':
      return ['Tới giờ rồi.', v === 'chiếc đèn' ? 'Đèn đang sáng.' : o.rain ? 'Thuyền ra khơi.' : 'Buồm đã căng.'];
    default:
      if (o.rain) return ['Mưa trên hồ.', `Còn ${n}.`];
      if (v === 'chiếc đèn') return [o.h >= 19.4 || o.h < 4.3 ? 'Đêm xuống rồi.' : 'Chiều buông rồi.', `Còn ${n}.`];
      if (o.h < 8 && !o.done) return ['Chào buổi sớm.', `${hoaDau(soChu(o.open))} chiếc thuyền đang chờ ra khơi.`];
      return o.open > 7 ? [`${N}.`, 'Cứ từng chiếc một.'] : [`Còn ${n}.`, 'Cứ thong thả.'];
  }
}

/** Căn nhà bên hồ lúc chiều tối: ba ô cửa sổ dưới sáng dần theo phần việc đã xong (0..1 mỗi ô). Ô tròn trên gác luôn sáng, nhà không bao giờ tối hẳn. Ngày không có việc thì sáng cả. */
export function sangNha(xong: number, tong: number): [number, number, number] {
  const v = tong > 0 ? (xong / tong) * 3 : 3;
  const o = (i: number) => Math.min(1, Math.max(0, v - i));
  return [o(0), o(1), o(2)];
}

/** Ngày sóc thứ k (công thức Meeus rút gọn), trả về ngày Julius. */
function soc(k: number): number {
  const T = k / 1236.85;
  const r = Math.PI / 180;
  const M = (359.2242 + 29.10535608 * k) * r;
  const N = (306.0253 + 385.81691806 * k) * r;
  const F = (21.2964 + 390.67050646 * k) * r;
  const { sin } = Math;
  return (
    2415020.75933 + 29.53058868 * k + 1.178e-4 * T * T + 0.00033 * sin((166.56 + 132.87 * T) * r) +
    (0.1734 - 0.000393 * T) * sin(M) + 0.0021 * sin(2 * M) - 0.4068 * sin(N) + 0.0161 * sin(2 * N) + 0.0104 * sin(2 * F) -
    0.0051 * sin(M + N) - 0.0074 * sin(M - N) + 0.0004 * sin(2 * F + M) - 0.0004 * sin(2 * F - M) - 0.0006 * sin(2 * F + N) +
    0.001 * sin(2 * F - N) + 0.0005 * sin(2 * N + M)
  );
}

/** Ngày âm lịch (1..30, múi giờ Việt Nam) của một ngày ISO, và pha trăng 0..2π (π là trăng tròn). */
export function trang(iso: string): { ngay: number; pha: number } {
  const [y = 2000, m = 1, d = 1] = iso.split('-').map(Number);
  const jd = Date.UTC(y, m - 1, d) / 864e5 + 2440588;
  const dau = (k: number) => Math.floor(soc(k) + 0.5 + 7 / 24);
  let k = Math.floor((jd - 2415021) / 29.530588853) + 1;
  while (dau(k) > jd) k -= 1;
  const ngay = jd - dau(k) + 1;
  return { ngay, pha: 2 * Math.PI * Math.min(1, (ngay - 0.5) / 29.53) };
}

/** Tranh nằm ở đâu trên màn. Màn dọc: tranh cao 88,5% màn, canh vào nhà bên hồ; màn ngang: phủ kín, canh phải.
 * Điện thoại thấp: nâng tranh lên để mặt nước đủ chỗ cho các chiếc thuyền và giờ (cùng số với .ho-tranh trong ho.css). */
export function oTranh(vw: number, vh: number) {
  const doc = vw / vh < 0.8;
  const h = doc ? vh * 0.885 : Math.max(vw / 1.6, vh) * 1.025;
  const w = h * 1.6;
  return { x: doc ? Math.max(vw - w, vw / 2 - w * 0.755) : (vw - w) * 0.88, y: doc ? (vh <= 780 ? vh * -0.08 : 0) : (vh - h) * 0.62, w, h };
}
