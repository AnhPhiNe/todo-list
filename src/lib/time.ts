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

/** "5 giờ 30", "45 phút", "2 giờ" */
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

/** "14:30" -> 870 */
export function parseClock(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = +m[1];
  const r = +m[2];
  return h < 24 && r < 60 ? h * 60 + r : null;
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
