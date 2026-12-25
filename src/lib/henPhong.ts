import type { HenPhong, Phong } from './phong';
import type { Reminder } from './reminders';

/** Giờ hẹn của phòng tính theo giờ Việt Nam (không đổi giờ mùa hè). */
const VN = 7 * 3600_000;
const NGAY = 86400_000;
const THU = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
/** Tới giờ hẹn thì thẻ mời còn chờ ngần này. */
const CHO_MS = 10 * 60_000;

export const chuNgayHen = (days: readonly number[]): string => (days.length === 7 ? 'mỗi ngày' : [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => THU[d]).join(' '));
export const THU_HEN = THU;

/** Các lần hẹn bắt đầu trong khoảng [tu, den), mili giây. */
export function lanHen(h: HenPhong, tu: number, den: number): number[] {
  const [g, p] = h.time.split(':').map(Number) as [number, number];
  const ra: number[] = [];
  for (let d = Math.floor((tu + VN) / NGAY) * NGAY; d - VN < den; d += NGAY) {
    const luc = d + (g * 60 + p) * 60_000 - VN;
    if (luc >= tu && luc < den && h.days.includes(new Date(d).getUTCDay())) ra.push(luc);
  }
  return ra;
}

/** Lần hẹn vừa tới, còn trong lúc chờ. */
export const henVuaToi = (h: HenPhong | null | undefined, now: number): number | null => (h ? (lanHen(h, now - CHO_MS, now + 1).pop() ?? null) : null);

/** Màn phòng bạn bè tự hiện thẻ mời lúc tới giờ. Chọn phòng, phòng mở và link mời thì không, nên vẫn phải nhắc. */
export const phongTuMoi = (duong: string): boolean => /^\/phong\/?$/.test(duong);

/** "20", "20h", "8:5", "20.30" thành "20:30"; không ra giờ thì null. */
export function docGioHen(v: string): string | null {
  const m = /^\s*(\d{1,2})(?:\s*[:h.\s]\s*(\d{1,2})?)?\s*$/i.exec(v);
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return null;
  return `${m[1]!.padStart(2, '0')}:${(m[2] ?? '0').padStart(2, '0')}`;
}
export function dichGio(gio: string, phut: number): string {
  const [h, m] = gio.split(':').map(Number) as [number, number];
  const x = (h * 60 + m + phut + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
}

/** Bảy ngày tới, nhắc đúng giờ hẹn của phòng. */
export const nhacHen = (p: Pick<Phong, 'id' | 'name' | 'hen'> | null, tu: number): Reminder[] =>
  p?.hen
    ? lanHen(p.hen, tu, tu + 7 * NGAY).map((luc) => ({
        key: `phong:${p.id}:${luc}`,
        fire_at: new Date(luc).toISOString(),
        title: `${p.hen!.time} rồi, vào học thôi`,
        body: `Phòng “${p.name}” học chung ${p.hen!.minutes} phút`,
        url: '/phong',
        kind: 'phong' as const,
        icon: '/notify/icon-hoc.png',
      }))
    : [];
