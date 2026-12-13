/** Tiện ích ngày giờ. Ngày lưu dạng 'YYYY-MM-DD' (giờ địa phương), giờ trong ngày lưu bằng số phút từ 0h. */

export type IsoDate = string;

const pad = (n: number) => (n < 10 ? '0' : '') + n;

export function toIso(d: Date): IsoDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromIso(s: IsoDate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: IsoDate, n: number): IsoDate {
  const d = fromIso(s);
  d.setDate(d.getDate() + n);
  return toIso(d);
}

export function diffDays(a: IsoDate, b: IsoDate): number {
  return Math.round((fromIso(a).getTime() - fromIso(b).getTime()) / 86400000);
}

/** Thứ trong tuần kiểu Việt Nam: 0 = Thứ 2 ... 6 = Chủ nhật */
export function weekday(s: IsoDate): number {
  return (fromIso(s).getDay() + 6) % 7;
}

export function startOfWeek(s: IsoDate): IsoDate {
  return addDays(s, -weekday(s));
}

export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
export const WEEKDAY_LONG = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'] as const;

/** Tên thứ đầy đủ, viết hoa theo chuẩn chính tả: dùng cho dạng ngày dài. */
export const WEEKDAY_NAME = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'] as const;

/*
 * Bộ định dạng ngày dùng chung. Không dựa vào locale của trình duyệt (Chrome tiếng Anh sẽ ra kiểu Mỹ).
 * Quy ước: ngày/tháng không thêm số 0 đầu, năm chỉ hiện khi khác năm của `ref` (mặc định hôm nay).
 *  - dài:   "Thứ Hai, 7 tháng 12"     fmtDateLong
 *  - ngắn:  "T2 7/12"                 fmtDateShort
 *  - số:    "7/12" hoặc "7/3/2027"     fmtDate
 *  - chữ:   "7 tháng 3, 2027"         fmtDateWords
 */
const yearSuffix = (d: Date, ref: IsoDate | undefined, sep: string) => {
  const refYear = ref ? fromIso(ref).getFullYear() : fromIso(today()).getFullYear();
  return d.getFullYear() === refYear ? '' : `${sep}${d.getFullYear()}`;
};

/** "Thứ Hai, 7 tháng 12" (thêm ", 2027" khi khác năm) */
export function fmtDateLong(s: IsoDate, ref?: IsoDate): string {
  const d = fromIso(s);
  return `${WEEKDAY_NAME[weekday(s)]}, ${d.getDate()} tháng ${d.getMonth() + 1}${yearSuffix(d, ref, ', ')}`;
}

/** "T2 7/12" (thêm "/2027" khi khác năm) */
export function fmtDateShort(s: IsoDate, ref?: IsoDate): string {
  return `${WEEKDAY_SHORT[weekday(s)]} ${fmtDate(s, ref)}`;
}

/** "7/12", hoặc "7/3/2027" khi khác năm */
export function fmtDate(s: IsoDate, ref?: IsoDate): string {
  const d = fromIso(s);
  return `${d.getDate()}/${d.getMonth() + 1}${yearSuffix(d, ref, '/')}`;
}

/** "7/3/2027": luôn có năm */
export function fmtDateFull(s: IsoDate): string {
  const d = fromIso(s);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

/** "7 tháng 3" hoặc "7 tháng 3, 2027" khi khác năm */
export function fmtDateWords(s: IsoDate, ref?: IsoDate): string {
  const d = fromIso(s);
  return `${d.getDate()} tháng ${d.getMonth() + 1}${yearSuffix(d, ref, ', ')}`;
}

/** Mốc thời gian (timestamp hoặc chuỗi ISO) theo giờ máy: "7/12 19:30", có năm khi khác năm. */
export function fmtStamp(at: string | number | Date): string {
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return `${fmtDate(toIso(d))} ${fmtClock(d.getHours() * 60 + d.getMinutes())}`;
}

/** "Tháng 12, 2026" */
export function fmtMonthYear(s: IsoDate): string {
  const d = fromIso(s);
  return `Tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
}

/** Thời lượng dạng gọn cho chỗ chật (chip, nhãn cột): "45p", "2g", "1g15". Dùng nhất quán trong cùng một khối. */
export function fmtDurationShort(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}p`;
  return r ? `${h}g${pad(r)}` : `${h}g`;
}

/** Thời lượng dạng đầy đủ (mặc định ở mọi nơi): "5 giờ 30", "45 phút", "2 giờ" */
export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} phút`;
  return r ? `${h} giờ ${pad(r)}` : `${h} giờ`;
}

/** 870 -> "14:30" */
export function fmtClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Định dạng giờ kết thúc: giữ "24:00" khi chạm cuối ngày thay vì "00:00". */
export function fmtEndClock(min: number): string {
  return min >= 1440 ? '24:00' : fmtClock(min);
}

/** "14:30" -> 870 */
export function parseClock(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = +m[1];
  const r = +m[2];
  return h < 24 && r < 60 ? h * 60 + r : null;
}

/**
 * Đọc giờ gõ tay theo kiểu 24 giờ, dễ dãi: "9" "09" "930" "0930" "9:30" "9h30" "9h" "21.30" -> số phút.
 * Trả null nếu không hiểu được.
 */
export function parseClockLoose(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  let m = /^(\d{1,2})(?:[:h.](\d{1,2})?)?$/.exec(t);
  if (m) {
    const h = +m[1];
    const r = m[2] === undefined ? 0 : +m[2];
    if (m[2] !== undefined && m[2].length === 1) return null;
    return h < 24 && r < 60 ? h * 60 + r : null;
  }
  m = /^(\d{1,2})(\d{2})$/.exec(t);
  if (m) {
    const h = +m[1];
    const r = +m[2];
    return h < 24 && r < 60 ? h * 60 + r : null;
  }
  return null;
}

/** Ngày ngắn "22/11" */
export function fmtDayMonth(s: IsoDate): string {
  const d = fromIso(s);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

/**
 * Hôm nay và giờ hiện tại. Có thể ghim bằng ?d=2026-11-22 và ?t=870 để chụp ảnh và kiểm thử.
 */
export function clockOverride(search: string = typeof location === 'undefined' ? '' : location.search) {
  // ghim ngày giờ chỉ để chụp ảnh và kiểm thử, không có tác dụng ở bản chạy thật
  if (!import.meta.env.DEV) return { date: null, minute: null };
  const q = new URLSearchParams(search);
  const d = q.get('d');
  const t = q.get('t');
  return {
    date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null,
    minute: t !== null && t !== '' && !Number.isNaN(+t) ? +t : null,
  };
}

export function today(): IsoDate {
  return clockOverride().date ?? toIso(new Date());
}

export function nowMinutes(): number {
  const o = clockOverride().minute;
  if (o !== null) return o;
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
}

/** Làm tròn lên bội số của `step` phút. */
export function ceilTo(min: number, step: number): number {
  return Math.ceil(min / step) * step;
}
