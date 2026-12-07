import { addDays, diffDays, fmtDayMonth, WEEKDAY_SHORT, weekday, type IsoDate } from './time';
import type { FocusSession, Habit, Task } from '../store/types';

export type Range = 7 | 30 | 90;

export interface SeriesPoint {
  /** ngày của điểm (với chế độ theo tuần là ngày cuối tuần) */
  date: IsoDate;
  /** phút tập trung (trung bình mỗi ngày nếu theo tuần) */
  minutes: number;
  /** nhãn đầy đủ cho chú thích: "T6 20/11" hoặc "Tuần đến 22/11" */
  label: string;
  /** nhãn ngắn cho trục: "20/11" */
  short: string;
  isToday: boolean;
}

const dmShort = fmtDayMonth;

/** Tổng phút tập trung theo ngày. */
export function minutesByDay(focus: FocusSession[]): Map<IsoDate, number> {
  const m = new Map<IsoDate, number>();
  for (const f of focus) m.set(f.date, (m.get(f.date) ?? 0) + f.minutes);
  return m;
}

/** Số ngày mà khoảng xem bao phủ (3 tháng = 12 tuần = 84 ngày). */
export const windowDays = (r: Range): number => (r === 90 ? 84 : r);

export function buildSeries(range: Range, today: IsoDate, focus: FocusSession[]): SeriesPoint[] {
  const byDay = minutesByDay(focus);
  const day = (d: IsoDate) => byDay.get(d) ?? 0;
  if (range === 90) {
    return Array.from({ length: 12 }, (_, i) => {
      const k = 11 - i;
      const end = addDays(today, -k * 7);
      let total = 0;
      for (let j = 0; j < 7; j++) total += day(addDays(end, -j));
      return { date: end, minutes: Math.round(total / 7), label: `Tuần đến ${dmShort(end)}`, short: dmShort(end), isToday: k === 0 };
    });
  }
  return Array.from({ length: range }, (_, i) => {
    const d = addDays(today, -(range - 1 - i));
    return { date: d, minutes: day(d), label: `${WEEKDAY_SHORT[weekday(d)]} ${dmShort(d)}`, short: dmShort(d), isToday: d === today };
  });
}

/** Tổng phút trong [today - days + 1, today] hoặc khoảng liền trước đó (offset = 1). */
export function totalMinutes(focus: FocusSession[], today: IsoDate, days: number, offset = 0): number {
  const to = addDays(today, -offset * days);
  const from = addDays(to, -(days - 1));
  return focus.filter((f) => f.date >= from && f.date <= to).reduce((a, f) => a + f.minutes, 0);
}

export interface Summary {
  avgMinutes: number;
  totalMinutes: number;
  /** chênh lệch trung bình so với khoảng liền trước; null nếu khoảng trước chưa có dữ liệu */
  deltaMinutes: number | null;
}

export function summarize(focus: FocusSession[], today: IsoDate, range: Range): Summary {
  const days = windowDays(range);
  const total = totalMinutes(focus, today, days);
  const prev = totalMinutes(focus, today, days, 1);
  const avg = Math.round(total / days);
  return { avgMinutes: avg, totalMinutes: total, deltaMinutes: prev > 0 ? avg - Math.round(prev / days) : null };
}

/** Số việc đã xong trong khoảng xem. */
export function tasksDone(tasks: Task[], today: IsoDate, range: Range): number {
  const days = windowDays(range);
  const from = addDays(today, -(days - 1));
  // ngày xong ưu tiên; việc xong từ trước khi có ngày xong thì theo ngày đã xếp
  return tasks.filter((t) => {
    const d = t.doneAt ?? t.date;
    return t.status === 'done' && d !== undefined && d >= from && d <= today;
  }).length;
}

/** Tỉ lệ hoàn thành thói quen 0..100, so với số buổi mong đợi theo `perWeek`. */
export function habitRate(habits: Habit[], today: IsoDate, range: Range): number {
  return habitRateOver(habits, today, windowDays(range));
}

/** Như habitRate nhưng cho một cửa sổ `days` ngày bất kỳ kết thúc ở `today` (1 = riêng ngày đó). */
export function habitRateOver(habits: Habit[], today: IsoDate, days: number): number {
  let got = 0;
  let want = 0;
  for (const h of habits) {
    const logged = Object.keys(h.log).filter((k) => h.log[k] && k <= today);
    if (!logged.length) continue;
    // thói quen mới chỉ tính từ ngày làm đầu tiên, khớp với trang Thói quen
    const first = logged.reduce((a, b) => (a < b ? a : b));
    const from = addDays(today, -(days - 1));
    const begin = first > from ? first : from;
    const span = diffDays(today, begin) + 1;
    let n = 0;
    for (let k = 0; k < span; k++) if (h.log[addDays(today, -k)]) n++;
    got += n;
    want += (span * h.perWeek) / 7;
  }
  return want ? Math.min(100, Math.round((got / want) * 100)) : 0;
}

export interface LabelShare {
  labelId: string;
  minutes: number;
}

/** Giờ tập trung theo nhãn trong khoảng xem, giảm dần. */
export function byLabel(focus: FocusSession[], today: IsoDate, range: Range): LabelShare[] {
  const from = addDays(today, -(windowDays(range) - 1));
  const m = new Map<string, number>();
  for (const f of focus) if (f.date >= from && f.date <= today) m.set(f.labelId, (m.get(f.labelId) ?? 0) + f.minutes);
  return [...m.entries()].map(([labelId, minutes]) => ({ labelId, minutes })).filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes);
}

export const GOLD_FIRST_HOUR = 5;
export const GOLD_HOURS = 19; // 5g đến 23g

export interface GoldenHours {
  /** phút trung bình mỗi ngày của từng giờ, từ 5g đến 23g */
  values: number[];
  /** khung tốt nhất, giờ bắt đầu và giờ kết thúc (giờ tròn) */
  from: number;
  to: number;
  /** đủ dữ liệu để nói chắc chắn hay chưa */
  enough: boolean;
}

/** Phân bổ phút của mỗi phiên vào các giờ mà nó đi qua. */
export function goldenHours(focus: FocusSession[], today: IsoDate, range: Range): GoldenHours {
  const days = windowDays(range);
  const from = addDays(today, -(days - 1));
  const minutes = new Array<number>(GOLD_HOURS).fill(0);
  let total = 0;
  for (const f of focus) {
    if (f.date < from || f.date > today) continue;
    total += f.minutes;
    for (let m = f.start; m < f.start + f.minutes; m++) {
      const h = Math.floor(m / 60) - GOLD_FIRST_HOUR;
      if (h >= 0 && h < GOLD_HOURS) minutes[h] += 1;
    }
  }
  const values = minutes.map((v) => Math.round(v / days));
  const max = Math.max(...values);
  // cần ít nhất ~2 giờ tổng và vài ngày có phiên mới nói là "giờ vàng"
  const enough = total >= 120 && max > 0;
  if (!enough) return { values, from: GOLD_FIRST_HOUR, to: GOLD_FIRST_HOUR, enough: false };
  const peak = values.indexOf(max);
  let s = peak;
  while (s > 0 && values[s - 1] >= max * 0.75) s--;
  let e = peak;
  while (e < GOLD_HOURS - 1 && values[e + 1] >= max * 0.75) e++;
  return { values, from: s + GOLD_FIRST_HOUR, to: Math.min(23, e + GOLD_FIRST_HOUR + 1), enough: true };
}

/** Cung gần nhất theo đồ thị monotone cubic (Fritsch-Carlson) để đường biểu đồ mượt mà không vọt lố. */
export function monotonePath(pts: Array<[number, number]>): string {
  const n = pts.length;
  if (n < 2) return '';
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1);
  }
  const c: number[] = [m[0]];
  for (let j = 1; j < n - 1; j++) {
    if (m[j - 1] * m[j] <= 0) c[j] = 0;
    else {
      const common = dx[j - 1] + dx[j];
      c[j] = (3 * common) / ((common + dx[j]) / m[j - 1] + (common + dx[j - 1]) / m[j]);
    }
  }
  c[n - 1] = m[n - 2];
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let k = 0; k < n - 1; k++) {
    const [x0, y0] = pts[k];
    const [x1, y1] = pts[k + 1];
    const h = dx[k] / 3;
    d += `C${(x0 + h).toFixed(1)} ${(y0 + c[k] * h).toFixed(1)} ${(x1 - h).toFixed(1)} ${(y1 - c[k + 1] * h).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}

/** Số ngày giữa hai mốc, dùng cho chú thích. */
export const daysBetween = diffDays;
