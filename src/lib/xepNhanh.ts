import { unscheduledTasks } from './agentViews';
import { brokenRule } from './proposalEdit';
import { ceil15 } from './schedule';
import { soUuTien } from './uuTien';
import { addDays, fmtClock, fmtDateShort, type IsoDate } from './time';
import { extendRepeatingTasks } from '../store/repeat';
import type { AppData, Task } from '../store/types';

/** Xếp nhanh: tìm giờ trống bằng thuật toán có sẵn, không dùng AI, không tốn lượt. Người dùng xem trước rồi mới xếp. */

export type NgayXep = 'nay' | 'mai' | 'ba';
export type BuoiXep = 'ca' | 'sang' | 'chieu' | 'toi';
/** [từ, tới] tính bằng phút trong ngày */
export const BUOI: Record<BuoiXep, readonly [number, number]> = { ca: [480, 1320], sang: [480, 720], chieu: [780, 1080], toi: [1110, 1320] };
const NGHI = 10;

export interface Cho {
  date: IsoDate;
  start: number;
}

export const ngayCua = (k: NgayXep, today: IsoDate): IsoDate[] => (k === 'nay' ? [today] : k === 'mai' ? [addDays(today, 1)] : [0, 1, 2].map((n) => addDays(today, n)));

/** Việc chưa có giờ mà Xếp nhanh lo được; việc đã hẹn một ngày sau ba ngày tới thì giữ nguyên ngày đó. */
export function viecCanXep(tasks: readonly Task[], today: IsoDate): Task[] {
  return unscheduledTasks(tasks, today).filter((t) => !t.date || t.date <= addDays(today, 2));
}

interface Khoi {
  id: string;
  title: string;
  date: IsoDate;
  start: number;
  end: number;
}

/** Lịch đã có trong những ngày này, gồm cả các buổi của lịch lặp chưa sinh ra. */
export function lichCo(data: AppData, today: IsoDate): Khoi[] {
  return extendRepeatingTasks(data, today, addDays(today, 2)).tasks
    .filter((t) => t.status === 'scheduled' && t.date !== undefined && t.start !== undefined)
    .map((t) => ({ id: t.id, title: t.title, date: t.date!, start: t.start!, end: t.start! + t.duration }));
}

export interface BoiCanh {
  today: IsoDate;
  now: number;
  ngay: NgayXep;
  buoi: BuoiXep;
  /** giờ người dùng đã tự đổi: giữ nguyên */
  ghim?: ReadonlyMap<string, Cho>;
}

/**
 * Giờ cho từng việc; thiếu trong kết quả là không còn chỗ. Việc gấp và gần hạn được chọn trước, không việc nào bị xếp sau ngày hạn,
 * việc còn lại rải sang ngày đang nhẹ nhất; giữa hai việc nghỉ ít nhất 10 phút và không trái điều Nhịp đã nhớ.
 */
export function xepNhanh(viec: readonly Task[], data: AppData, b: BoiCanh): Map<string, Cho> {
  const days = ngayCua(b.ngay, b.today);
  const [tu, toi] = BUOI[b.buoi];
  const out = new Map<string, Cho>();
  const ban = lichCo(data, b.today).map((k) => ({ date: k.date, start: k.start, end: k.end }));
  const them = (date: IsoDate, start: number, d: number) => ban.push({ date, start, end: start + d });
  for (const t of viec) {
    const g = b.ghim?.get(t.id);
    if (!g) continue;
    out.set(t.id, g);
    them(g.date, g.start, t.duration);
  }
  const tai = (d: IsoDate) => ban.filter((x) => x.date === d).reduce((n, x) => n + x.end - x.start, 0);
  const thuTu = viec.filter((t) => !out.has(t.id)).sort(soUuTien);
  for (const t of thuTu) {
    let hop: IsoDate[];
    if (t.date && t.date >= b.today) hop = days.filter((d) => d === t.date);
    else {
      const nhe = [...days].sort((x, y) => tai(x) - tai(y) || x.localeCompare(y));
      // gấp hoặc tới hạn hôm nay: ngày sớm nhất; quá hạn rồi thì cũng làm sớm nhất có thể
      if (t.urgent || (t.due !== undefined && t.due <= b.today)) hop = days.filter((d) => !t.due || t.due < b.today || d <= t.due);
      else hop = nhe.filter((d) => !t.due || d <= t.due);
    }
    const cho = hop.map((d) => timCho(d, t)).find((x) => x !== null);
    if (!cho) continue;
    out.set(t.id, cho);
    them(cho.date, cho.start, t.duration);
  }
  return out;

  function timCho(date: IsoDate, t: Task): Cho | null {
    const from = date === b.today ? Math.max(tu, ceil15(b.now + 5)) : tu;
    for (let s = from; s + t.duration <= toi; s += 15) {
      const e = s + t.duration;
      if (t.due === date && t.dueTime !== undefined && e > t.dueTime) return null;
      if (ban.some((x) => x.date === date && x.start - NGHI < e && s < x.end + NGHI)) continue;
      if (!brokenRule(data, date, s, e, t.labelId)) return { date, start: s };
    }
    return null;
  }
}

/** Giờ cứu một việc chưa đủ chỗ: trong 3 ngày tới, đúng hạn nếu còn, không thì sớm nhất dù trễ hạn. Các việc đang xếp đứng yên. */
export function timCuu(t: Task, viec: readonly Task[], data: AppData, dang: ReadonlyMap<string, Cho>, b: { today: IsoDate; now: number }): Cho | null {
  const thu = (x: Task) => xepNhanh([...viec.filter((v) => dang.has(v.id) && v.id !== t.id), x], data, { ...b, ngay: 'ba', buoi: 'ca', ghim: dang }).get(t.id) ?? null;
  return thu(t) ?? thu({ ...t, due: undefined, dueTime: undefined, date: undefined, urgent: true });
}

/** Người dùng tự đổi giờ một việc: các việc khác đứng yên, chỉ việc bị đè lên mới được tìm giờ khác. */
export function doiGio(id: string, cho: Cho, dang: ReadonlyMap<string, Cho>, viec: readonly Task[]): Map<string, Cho> {
  const dai = new Map(viec.map((t) => [t.id, t.duration]));
  const end = cho.start + (dai.get(id) ?? 0);
  const ghim = new Map<string, Cho>([[id, cho]]);
  for (const [k, x] of dang) if (k !== id && !(x.date === cho.date && x.start < end && cho.start < x.start + (dai.get(k) ?? 0))) ghim.set(k, x);
  return ghim;
}

/** Điều cần báo về giờ đang chọn, hoặc chuỗi rỗng. */
export function canhBao(t: Task, cho: Cho, data: AppData, lich: readonly Khoi[]): string {
  const end = cho.start + t.duration;
  const trung = lich.find((k) => k.id !== t.id && k.date === cho.date && k.start < end && cho.start < k.end);
  if (trung) return `Trùng “${trung.title}”`;
  if (t.due && (cho.date > t.due || (cho.date === t.due && t.dueTime !== undefined && end > t.dueTime))) return `Trễ hạn ${fmtDateShort(t.due)}${t.dueTime !== undefined ? ` ${fmtClock(t.dueTime)}` : ''}`;
  const luat = brokenRule(data, cho.date, cho.start, end, t.labelId);
  return luat ? `Trái điều đã nhớ: ${luat}` : '';
}
