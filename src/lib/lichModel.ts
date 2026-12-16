/**
 * Logic thuần của trang Lịch (khung trống, mực nước, việc bị lỡ, gợi ý giờ, đẩy việc sau xuống), dùng chung cho máy tính và điện thoại.
 * Không đọc kho dữ liệu: nhận việc và giờ hiện tại làm tham số để dễ kiểm thử.
 */
import { CAP, busyEventsOn, clashes, eventsOf, overlaps, toEv, type BusyBlock, type Ev } from './calendar';
import { isLiveAt, isPastAt } from './nextUp';
import { freeSlots, type Slot } from './schedule';
import { addDays, ceilTo, type IsoDate } from './time';
import type { Task } from '../store/types';

export { CAP };
/** Khung làm việc để tính khung trống: 8:00 đến 22:00, khoảng trống ngắn hơn 30 phút bị bỏ. */
export const WORK_FROM = 480;
export const WORK_TO = 1320;
export const FREE_MIN = 30;
/** Mặc định lưới hiện 6:00 đến 23:00, hai đầu gập lại. */
export const VIEW_FROM = 360;
export const VIEW_TO = 1380;
/** Chỉ xét việc bị lỡ trong chừng này ngày gần đây. */
export const MISSED_DAYS = 7;

export const isMissed = (e: Pick<Ev, 'date' | 'start' | 'duration' | 'done'>, today: IsoDate, now: number) =>
  !e.done && (e.date < today || (e.date === today && isPastAt(e.start, e.duration, now)));

/** Việc đang diễn ra (hôm nay, chưa xong, đúng giờ). */
export const isLiveEv = (e: Pick<Ev, 'date' | 'start' | 'duration' | 'done'>, today: IsoDate, now: number) =>
  !e.done && e.date === today && isLiveAt(e.start, e.duration, now);

/** Tải trong ngày (phút): việc đã xếp, bỏ việc đã lỡ của ngày đã qua. */
export function dayLoad(evs: readonly Ev[], date: IsoDate, today: IsoDate, now: number): number {
  return evs.filter((e) => e.date === date && (date >= today || !isMissed(e, today, now))).reduce((s, e) => s + e.duration, 0);
}

/** Khoảng trống để hiện trên lưới: 8:00 đến 22:00, đủ 30 phút, hôm nay tính từ giờ hiện tại, ngày đã qua không có. */
export function freeGaps(blocks: ReadonlyArray<{ start: number; duration: number }>, date: IsoDate, today: IsoDate, now: number): Slot[] {
  if (date < today) return [];
  const from = date === today ? Math.max(WORK_FROM, ceilTo(now + 1, 15)) : WORK_FROM;
  return freeSlots([...blocks], from, WORK_TO, FREE_MIN);
}

/** Khoảng trống chứa phút `minute` (cả ngày 0–24h, đủ 15 phút còn lại): hôm nay tính từ giờ hiện tại, ngày đã qua không có. Trả về từ `minute` tới hết khoảng. */
export function freeAt(blocks: ReadonlyArray<{ start: number; duration: number }>, date: IsoDate, today: IsoDate, now: number, minute: number): Slot | null {
  if (date < today) return null;
  const from = date === today ? ceilTo(now, 15) : 0;
  for (const g of freeSlots([...blocks], from, 1440, 15)) {
    if (minute >= g.start && minute < g.end && g.end - minute >= 15) return { start: minute, end: g.end };
  }
  return null;
}

/** Việc chưa xếp giờ vừa khít khoảng trống `minutes`: gấp trước, hạn gần trước, dài trước. */
export function fitTasks(tray: readonly Task[], minutes: number): Task[] {
  return tray
    .filter((t) => t.duration <= minutes)
    .sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || (a.due ?? '9').localeCompare(b.due ?? '9') || b.duration - a.duration);
}

export interface PlaceOption {
  date: IsoDate;
  start: number;
  /** ngày này sẽ hơi dày nếu thêm việc */
  dense: boolean;
}

/** "Nhịp gợi ý": tối đa `max` giờ trống trong 4 ngày tới, mỗi ngày một giờ (giờ trống sớm nhất đủ dài) để các gợi ý
 *  khác nhau thật sự; bỏ ngày vượt mức 8 giờ + 60 phút và ngày sau hạn chót. Ngày còn chỗ thì lấy thêm giờ thứ hai. */
export function placeOptions(
  task: Pick<Task, 'id' | 'duration'> & { due?: IsoDate },
  tasks: readonly Task[],
  busy: readonly BusyBlock[],
  today: IsoDate,
  now: number,
  max = 3,
): PlaceOption[] {
  const perDay: PlaceOption[][] = [];
  for (let i = 0; i < 4; i++) {
    const date = addDays(today, i);
    if (task.due && date > task.due) break;
    const evs = [...eventsOf(tasks.filter((t) => t.id !== task.id), date), ...busyEventsOn(busy, date)];
    const load = dayLoad(evs, date, today, now);
    if (load + task.duration > CAP + 60) continue;
    perDay.push(freeGaps(evs, date, today, now).filter((g) => g.end - g.start >= task.duration).map((g) => ({ date, start: g.start, dense: load + task.duration > CAP })));
  }
  const out: PlaceOption[] = [];
  for (let round = 0; out.length < max && perDay.some((d) => d.length > round); round++) {
    for (const d of perDay) if (d[round] && out.length < max) out.push(d[round]);
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.start - b.start));
}

/** Giờ trống đầu tiên đủ `need` phút trong ngày, bắt đầu không sớm hơn `after`. */
export function nextFreeIn(blocks: ReadonlyArray<{ start: number; duration: number }>, date: IsoDate, today: IsoDate, now: number, need: number, after = 0): number | null {
  for (const g of freeGaps(blocks, date, today, now)) {
    const s = Math.max(g.start, ceilTo(after, 15));
    if (g.end - s >= need) return s;
  }
  return null;
}

/** Danh sách việc bị lỡ gần đây (chưa xong, đã qua giờ), sớm trước. Không tính khối nhắc thói quen. */
export function missedList(tasks: readonly Task[], today: IsoDate, now: number): Task[] {
  const from = addDays(today, -MISSED_DAYS);
  return tasks
    .filter((t) => {
      if (t.status !== 'scheduled' || t.habitId || t.date === undefined || t.start === undefined || t.date < from) return false;
      return isMissed({ date: t.date, start: t.start, duration: t.duration, done: false }, today, now);
    })
    .sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : a.start! - b.start!));
}

export interface MovePatch {
  id: string;
  date: IsoDate;
  start: number;
}

/**
 * Dời hết việc lỡ vào giờ trống đầu tiên hôm nay (không sớm hơn bây giờ); hết chỗ thì sang mai, hết chỗ nữa thì sang ngày kế.
 * Mỗi việc được xếp vào chỗ vừa tìm được nên hai việc không đè nhau.
 */
export function rescuePlan(tasks: readonly Task[], busy: readonly BusyBlock[], today: IsoDate, now: number): MovePatch[] {
  const miss = missedList(tasks, today, now);
  const ids = new Set(miss.map((t) => t.id));
  const taken = new Map<IsoDate, Array<{ start: number; duration: number }>>();
  const blocksOn = (d: IsoDate) => {
    let list = taken.get(d);
    if (!list) {
      list = [...eventsOf(tasks.filter((t) => !ids.has(t.id)), d), ...busyEventsOn(busy, d)];
      taken.set(d, list);
    }
    return list;
  };
  const out: MovePatch[] = [];
  for (const t of miss) {
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      const s = nextFreeIn(blocksOn(d), d, today, now, t.duration);
      if (s !== null) {
        blocksOn(d).push({ start: s, duration: t.duration });
        out.push({ id: t.id, date: d, start: s });
        break;
      }
    }
  }
  return out;
}

/** Ngày nhẹ nhất trong 7 ngày tới (sau `date`) và danh sách việc nên dời để ngày `date` hết quá sức. */
export function lightenPlan(
  date: IsoDate,
  tasks: readonly Task[],
  today: IsoDate,
  now: number,
  isRepeat: (t: Task) => boolean = (t) => Boolean(t.repeatSeriesId),
): { pick: Task[]; to: IsoDate; load: number; toLoad: number } {
  const evs = eventsOf(tasks as Task[], date);
  const load = dayLoad(evs, date, today, now);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const cand = evs
    .map((e) => byId.get(e.id)!)
    .filter((t) => t.status === 'scheduled' && !isRepeat(t) && !t.habitId && date >= today && !isLiveEv({ date, start: t.start!, duration: t.duration, done: false }, today, now) && !isMissed({ date, start: t.start!, duration: t.duration, done: false }, today, now))
    .sort((a, b) => b.start! - a.start!);
  const pick: Task[] = [];
  let left = load;
  for (const t of cand) {
    if (left <= CAP) break;
    if (t.duration <= 30) continue;
    pick.push(t);
    left -= t.duration;
  }
  let to = addDays(date, 1);
  let toLoad = dayLoad(eventsOf(tasks as Task[], to), to, today, now);
  for (let i = 2; i <= 7; i++) {
    const d = addDays(date, i);
    const l = dayLoad(eventsOf(tasks as Task[], d), d, today, now);
    if (l < toLoad) {
      to = d;
      toLoad = l;
    }
  }
  return { pick, to, load, toLoad };
}

/**
 * Đẩy các việc chồng phía sau việc `t` xuống ngay sau nó để hết trùng (chỉ việc bắt đầu từ `t` trở đi, chưa xong).
 * Trả về giờ mới cho các việc phải dời; chuỗi dời nối đuôi nhau nên không tạo trùng mới trong nhóm.
 */
export function pushDownPlan(dayEvs: readonly Ev[], t: Pick<Ev, 'id' | 'start' | 'duration'>): Map<string, number> {
  const out = new Map<string, number>();
  const list = dayEvs.filter((x) => !x.done && x.id !== t.id).sort((a, b) => a.start - b.start);
  let cur = t.start + t.duration;
  for (const x of list) {
    if (x.start >= t.start && x.start < cur) {
      const s = ceilTo(cur, 15);
      out.set(x.id, s);
      cur = s + x.duration;
    } else if (x.start >= cur) cur = Math.max(cur, x.start + x.duration);
  }
  return out;
}

/**
 * Như pushDownPlan nhưng cho việc CHƯA nằm ở (date, start): đặt việc `probe.id` vào chỗ mới trước rồi mới tính việc phía sau phải dời.
 * Dùng khi vừa dời/xếp và đẩy việc sau xuống trong cùng một bước, nên không phụ thuộc dữ liệu của lần vẽ trước.
 */
export function pushDownAt(tasks: readonly Task[], probe: { id: string; date: IsoDate; start: number; duration: number }): Map<string, number> {
  const placed = tasks.map((t) => (t.id === probe.id ? { ...t, date: probe.date, start: probe.start, status: 'scheduled' as const } : t));
  return pushDownPlan(eventsOf(placed, probe.date), { id: probe.id, start: probe.start, duration: probe.duration });
}

/**
 * Giờ mới cho các việc `ids` khi dời sang ngày `to` (Nhẹ bớt): lần lượt vào giờ trống đầu tiên của ngày đó,
 * tính cả việc đang có và lịch bận Google; hết chỗ thì giữ giờ cũ.
 */
export function lightenSlots(ids: readonly string[], tasks: readonly Task[], busy: readonly BusyBlock[], to: IsoDate, today: IsoDate, now: number): Map<string, number> {
  const taken: Array<{ start: number; duration: number }> = [...eventsOf(tasks as Task[], to), ...busyEventsOn(busy, to)];
  const out = new Map<string, number>();
  for (const id of ids) {
    const t = tasks.find((x) => x.id === id);
    if (!t) continue;
    const s = nextFreeIn(taken, to, today, now, t.duration) ?? t.start ?? WORK_FROM;
    taken.push({ start: s, duration: t.duration });
    out.set(id, s);
  }
  return out;
}

/** Việc trong `others` mà khối ở (start, duration) sẽ đè lên. Bỏ việc đã xong. */
export function hitsAt(others: readonly Ev[], probe: { id: string; date: IsoDate; start: number; duration: number }): Ev[] {
  const p: Ev = { id: probe.id, title: '', labelId: '', date: probe.date, start: probe.start, duration: probe.duration, done: false };
  return clashes(p, others.filter((o) => !o.done));
}

export { overlaps, toEv };

/** Ngày hiện thị ngắn: hôm nay, mai, hôm qua hoặc "T5 10/12". */
export function dayWord(iso: IsoDate, today: IsoDate, weekdayShort: string): string {
  if (iso === today) return 'hôm nay';
  if (iso === addDays(today, 1)) return 'mai';
  if (iso === addDays(today, -1)) return 'hôm qua';
  return `${weekdayShort} ${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
}
