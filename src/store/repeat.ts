import { addDays, diffDays, startOfWeek, weekday, WEEKDAY_LONG, WEEKDAY_SHORT, type IsoDate } from '../lib/time';
import { MAX_SERIES_TITLE, type AppData, type RepeatRule, type Task, type TaskSeries } from './types';

/** Số phút nhắc trước hợp lệ của một việc hay chuỗi (số nguyên 0..1440), hoặc undefined = theo cài đặt chung. */
export function validRemind(minutes: unknown): number | undefined {
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440 ? minutes : undefined;
}

/** Số tuần giữa hai buổi của chuỗi hằng tuần (1 = mỗi tuần). Giá trị lạ hoặc thiếu coi như mỗi tuần. */
export function seriesInterval(series: Pick<TaskSeries, 'cadence' | 'interval'>): number {
  const n = series.interval;
  return series.cadence === 'weekly' && typeof n === 'number' && Number.isInteger(n) && n > 1 && n <= 52 ? n : 1;
}

/** Ngày trong tháng của chuỗi hằng tháng (1..31), hoặc undefined nếu không phải chuỗi hằng tháng. */
export function seriesMonthDay(series: Pick<TaskSeries, 'monthDay'>): number | undefined {
  const d = series.monthDay;
  return typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 31 ? d : undefined;
}

const MONDAY_EPOCH = '2001-01-01';
/** Số thứ tự tuần (thứ 2–CN) để so tuần mốc của chuỗi cách tuần. */
const weekIndex = (day: IsoDate) => Math.round(diffDays(startOfWeek(day), MONDAY_EPOCH) / 7);
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Hai ngày rơi vào cùng pha của chuỗi mỗi `n` tuần (tuần cách nhau bội số của n). */
export const sameWeekPhase = (a: IsoDate, b: IsoDate, n: number) => n <= 1 || mod(weekIndex(a) - weekIndex(b), n) === 0;

export const monthIndex = (day: IsoDate) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const pad2 = (n: number) => (n < 10 ? '0' : '') + n;
/** Buổi hằng tháng của tháng có chỉ số `index` (năm * 12 + tháng - 1): ngày `day`, tháng thiếu ngày đó thì ngày cuối tháng. */
export function monthlyDate(index: number, day: number): IsoDate {
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  const last = new Date(year, month + 1, 0).getDate();
  return `${year}-${pad2(month + 1)}-${pad2(Math.min(day, last))}`;
}
export const dayOfMonth = (day: IsoDate) => Number(day.slice(8, 10));

/**
 * Ngày trong tháng của chuỗi hằng tháng sau khi dời từ buổi `from` (ngày lặp gốc của buổi) sang `to`.
 * Giữ `monthDay` cũ khi `to` vẫn là buổi của mẫu cũ trong tháng đó và hoặc ngày không đổi (chỉ đổi giờ, hay sang tháng khác
 * cùng ngày), hoặc buổi gốc là ngày cuối của tháng thiếu ngày (31 → 30/4) và `to` cũng là ngày cuối tháng. Còn lại theo ngày
 * của `to`. Khớp moved_month_day ở agent/app/recurrence.py.
 */
export function movedMonthDay(monthDay: number, from: IsoDate, to: IsoDate): number {
  const fromDay = dayOfMonth(from);
  const toDay = dayOfMonth(to);
  const onPattern = to === monthlyDate(monthIndex(to), monthDay);
  return onPattern && (toDay === fromDay || fromDay < monthDay) ? monthDay : toDay;
}

/** Mô tả ngắn mẫu lặp: "Hằng ngày", "Mỗi T2, T4", "Cách tuần · T2", "3 tuần một lần · T5", "Ngày 15 hằng tháng". */
export function repeatSummary(rule: Pick<RepeatRule, 'cadence' | 'weekdays' | 'interval' | 'monthDay'>, firstDate?: IsoDate): string {
  const md = seriesMonthDay(rule);
  if (md) return `Ngày ${md} hằng tháng`;
  if (rule.cadence === 'daily') return 'Hằng ngày';
  const days = rule.weekdays?.length ? rule.weekdays : firstDate ? [weekday(firstDate)] : [];
  const list = [...new Set(days)].sort((a, b) => a - b).map((d) => WEEKDAY_SHORT[d]).join(', ');
  const n = seriesInterval(rule);
  if (n === 1) return list ? `Mỗi ${list}` : 'Mỗi tuần';
  const every = n === 2 ? 'Cách tuần' : `${n} tuần một lần`;
  return list ? `${every} · ${list}` : every;
}

/**
 * Bản ghi theo mẫu của buổi `date`. KHÔNG chép `remindBefore` của chuỗi: nhắc của buổi lấy theo chuỗi lúc tính (xem
 * computeReminders). Bản app cũ so mọi trường với mẫu (followsSeriesTemplate), nên buổi mang nhắc chép từ chuỗi bị nó coi là
 * đã sửa riêng và bị bỏ lại thành buổi ma khi dời chuỗi.
 */
export function occurrence(series: TaskSeries, date: IsoDate): Task {
  return {
    id: `${series.id}:${date}`,
    title: series.title,
    labelId: series.labelId,
    duration: series.duration,
    status: 'scheduled',
    date,
    ...(series.start !== undefined ? { start: series.start } : {}),
    createdAt: date,
    repeatSeriesId: series.id,
    repeatOn: date,
  };
}

/** Buổi có thay đổi riêng cần được giữ khi thay mẫu của chuỗi, kể cả trường từ bản app mới hơn. */
export function followsSeriesTemplate(task: Task, series: TaskSeries): boolean {
  if (!task.repeatOn) return false;
  const current: Record<string, unknown> = task;
  const template: Record<string, unknown> = occurrence(series, task.repeatOn);
  const fields = new Set([...Object.keys(current), ...Object.keys(template)]);
  for (const field of fields) {
    if (field === 'id' || field === 'createdAt' || field === 'moves') continue;
    if (field === 'urgent' && !current.urgent) continue;
    // buổi không có nhắc riêng, hoặc mang đúng nhắc của chuỗi (bản trước chép sang mọi buổi): vẫn là đúng mẫu
    if (field === 'remindBefore' && (current.remindBefore === undefined || stampedRemind(task, series))) continue;
    if (current[field] !== template[field]) return false;
  }
  return true;
}

/** Buổi mang đúng nhắc riêng của chuỗi: do bản trước chép từ chuỗi sang, không phải nhắc người dùng đặt riêng cho buổi. */
function stampedRemind(task: Task, series: Pick<TaskSeries, 'remindBefore'>): boolean {
  const own = validRemind(task.remindBefore);
  return own !== undefined && own === validRemind(series.remindBefore);
}

/**
 * Bỏ nhắc mà bản trước đã chép từ chuỗi sang buổi (cùng giá trị với chuỗi, nên giờ nhắc không đổi). Để bản app cũ (so mọi
 * trường với mẫu) vẫn nhận các buổi đó là đúng mẫu khi dời chuỗi, không để lại buổi ma.
 */
function dropStampedReminds(data: AppData): AppData {
  const series = new Map((data.taskSeries ?? []).filter((s) => validRemind(s.remindBefore) !== undefined).map((s) => [s.id, s]));
  if (!series.size) return data;
  let changed = false;
  const tasks = data.tasks.map((t) => {
    const s = t.repeatSeriesId ? series.get(t.repeatSeriesId) : undefined;
    if (!s || !stampedRemind(t, s)) return t;
    changed = true;
    const { remindBefore: _r, ...plain } = t;
    return plain;
  });
  return changed ? { ...data, tasks } : data;
}

/** Chuỗi chứa buổi này còn đó. Buổi còn sót của chuỗi đã dừng được coi là một việc thường. */
export function isTaskInActiveSeries(task: Pick<Task, 'repeatSeriesId'>, taskSeries?: readonly TaskSeries[]): boolean {
  return Boolean(task.repeatSeriesId && taskSeries?.some((s) => s.id === task.repeatSeriesId));
}

type Pattern = Pick<TaskSeries, 'cadence' | 'firstDate' | 'until' | 'weekdays' | 'skipped' | 'interval' | 'monthDay'>;

/** Mẫu lặp như bản app chưa có lặp cách tuần / hằng tháng hiểu (bỏ qua interval, monthDay). */
function legacyOccursOn(series: Pattern, day: IsoDate): boolean {
  return day >= series.firstDate && (!series.until || day <= series.until) && !series.skipped.includes(day)
    && (series.cadence === 'daily' || (series.weekdays ?? [weekday(series.firstDate)]).includes(weekday(day)));
}

export function seriesOccursOn(series: Pattern, day: IsoDate): boolean {
  const md = seriesMonthDay(series);
  if (md !== undefined) {
    return day >= series.firstDate && (!series.until || day <= series.until) && !series.skipped.includes(day)
      && day === monthlyDate(monthIndex(day), md);
  }
  return legacyOccursOn(series, day) && sameWeekPhase(day, series.firstDate, seriesInterval(series));
}

/** Số ngày cần nhìn tới để chắc gặp buổi kế tiếp của một mẫu lặp (cách 4 tuần: 28 ngày; hằng tháng: hơn một tháng). */
export function repeatLookahead(rule: Pick<RepeatRule, 'cadence' | 'interval' | 'monthDay'>): number {
  return seriesMonthDay(rule) !== undefined ? 62 : 7 * seriesInterval(rule);
}

/** Buổi đầu tiên của mẫu lặp kể từ `from` (mặc định ngày bắt đầu), hoặc undefined nếu không có buổi nào trong một chu kỳ. */
export function firstRepeatDate(series: Pattern, from: IsoDate = series.firstDate): IsoDate | undefined {
  return repeatDates(series, from, addDays(from, repeatLookahead(series)), 1)[0];
}

/**
 * Bản app cũ hiểu chuỗi cách tuần / hằng tháng thành hằng tuần, nên có thể đã tạo bản ghi cho các buổi chuỗi không có.
 * Bỏ những bản ghi đó khi chúng còn đúng mẫu (chưa sửa, chưa xong, chưa dời); buổi đã sửa riêng thì giữ.
 * Chỉ xét chuỗi có interval / monthDay, nên chuỗi kiểu cũ không bị đụng tới. Không bao giờ bỏ buổi đúng ngày bắt đầu của
 * chuỗi: bản app cũ dời chuỗi thì tạo chuỗi mới bắt đầu đúng ngày được dời tới (có thể lệch mẫu hằng tháng / cách tuần), và
 * buổi đó là buổi người dùng vừa chủ động dời (xem ghi chú ở src/store/types.ts).
 */
export function pruneStrayOccurrences(data: AppData): AppData {
  const special = new Map((data.taskSeries ?? [])
    .filter((s) => seriesInterval(s) > 1 || seriesMonthDay(s) !== undefined)
    .map((s) => [s.id, s]));
  if (!special.size) return data;
  const tasks = data.tasks.filter((t) => {
    const series = t.repeatSeriesId ? special.get(t.repeatSeriesId) : undefined;
    if (!series || !t.repeatOn || t.status !== 'scheduled' || t.repeatOn === series.firstDate) return true;
    if (seriesOccursOn(series, t.repeatOn) || !legacyOccursOn(series, t.repeatOn)) return true;
    return !followsSeriesTemplate(t, series);
  });
  return tasks.length === data.tasks.length ? data : { ...data, tasks };
}

export function repeatDates(series: Pattern, from: IsoDate, to: IsoDate, limit = Infinity): IsoDate[] {
  const dates: IsoDate[] = [];
  const last = series.until && series.until < to ? series.until : to;
  let day = from < series.firstDate ? series.firstDate : from;
  while (day <= last && dates.length < limit) {
    if (seriesOccursOn(series, day)) dates.push(day);
    if (day === last) break;
    day = addDays(day, 1);
  }
  return dates;
}

/** Materialize the requested calendar window; a moved occurrence keeps its original recurrence key. */
export function extendRepeatingTasks(data: AppData, day: IsoDate, last = addDays(day, 7)): AppData {
  if (!data.taskSeries?.length) return data;
  const base = dropStampedReminds(pruneStrayOccurrences(data));
  const ids = new Set(base.tasks.flatMap((task) => [task.id, `${task.repeatSeriesId}:${task.repeatOn}`]));
  const fresh: Task[] = [];
  for (const series of data.taskSeries) {
    for (const date of repeatDates(series, day, last)) {
      const task = occurrence(series, date);
      if (ids.has(task.id)) continue;
      ids.add(task.id);
      fresh.push(task);
    }
  }
  return fresh.length ? { ...base, tasks: [...base.tasks, ...fresh] } : base;
}

export function createSeries(data: AppData, series: TaskSeries): AppData {
  if (data.taskSeries?.some((item) => item.id === series.id)) return data;
  return extendRepeatingTasks({ ...data, taskSeries: [...(data.taskSeries ?? []), series] }, series.firstDate);
}

/**
 * Đặt (hoặc bỏ, khi `minutes` undefined) nhắc riêng cho cả chuỗi. Chỉ đổi chuỗi: các buổi không mang nhắc riêng nên tự đi
 * theo (xem occurrence). Buổi còn mang đúng nhắc cũ của chuỗi (bản trước chép sang) thì bỏ giá trị chép đó để đi theo nhắc
 * mới; buổi có nhắc riêng khác (người dùng đặt cho riêng buổi đó) giữ nguyên. Không tách chuỗi.
 */
export function setSeriesRemind(data: AppData, seriesId: string, minutes: number | undefined): AppData {
  const source = data.taskSeries?.find((s) => s.id === seriesId);
  const remind = validRemind(minutes);
  if (!source || validRemind(source.remindBefore) === remind) return data;
  const { remindBefore: _old, ...rest } = source;
  const next: TaskSeries = remind === undefined ? rest : { ...rest, remindBefore: remind };
  const tasks = data.tasks.map((t) => {
    if (t.repeatSeriesId !== seriesId || !stampedRemind(t, source)) return t;
    const { remindBefore: _r, ...plain } = t;
    return plain;
  });
  return { ...data, tasks, taskSeries: data.taskSeries!.map((s) => (s.id === seriesId ? next : s)) };
}

/**
 * Lý do không thể dời chuỗi từ một buổi tới (date, start), hoặc undefined nếu dời được.
 * Dùng chung cho moveSeriesFrom (bỏ qua yêu cầu), trình soạn dời lịch lặp (hiện thông báo) và Trợ lý.
 */
export function moveSeriesIssue(data: AppData, taskId: string, date: IsoDate, start: number): string | undefined {
  const selected = data.tasks.find((t) => t.id === taskId);
  const source = data.taskSeries?.find((s) => s.id === selected?.repeatSeriesId);
  const cutoff = selected?.repeatOn;
  if (!selected || !source || !cutoff || selected.status !== 'scheduled') return 'Buổi này không còn nằm trong chuỗi lặp.';
  if (source.until && date > source.until) return 'Ngày mới nằm sau ngày kết thúc của chuỗi lặp.';
  if (source.cadence === 'daily' && date < cutoff) {
    return 'Chuỗi hằng ngày không dời lùi được về trước buổi này, vì sẽ trùng các buổi đã có. Hãy chọn từ ngày này trở đi hoặc dời riêng buổi này.';
  }
  if (seriesMonthDay(source) !== undefined) {
    // sang tháng trước thì tháng đó có hai buổi (buổi cũ và buổi dời tới)
    return monthIndex(date) < monthIndex(cutoff)
      ? 'Chuỗi hằng tháng không dời lùi sang tháng trước được, vì tháng đó đã có buổi. Hãy chọn từ tháng này trở đi hoặc dời riêng buổi này.'
      : undefined;
  }
  const oldDay = weekday(cutoff);
  const newDay = weekday(date);
  if (source.cadence === 'weekly' && newDay !== oldDay && (source.weekdays ?? [weekday(source.firstDate)]).includes(newDay)
      && sameWeekPhase(date, cutoff, seriesInterval(source)) && start !== source.start) {
    return `${WEEKDAY_LONG[newDay]} đã có buổi lặp trong chuỗi này ở giờ khác. Hãy chọn đúng giờ của chuỗi để gộp, hoặc dời riêng buổi này.`;
  }
  return undefined;
}

/**
 * Split at the original recurrence date. Other weekdays and independently moved sessions keep their slots.
 * Dời sang một thứ mà chuỗi vốn đã có (cùng giờ, cùng pha với chuỗi cách tuần) thì gộp vào đó, không tạo chuỗi trùng.
 * Chuỗi hằng tháng: mọi buổi từ buổi này dời theo, chuỗi mới lặp vào ngày (trong tháng) của ngày mới; chỉ đổi giờ thì
 * giữ ngày cũ (31 vẫn là 31 dù buổi được chọn là 30/4), xem movedMonthDay.
 * Không dời được thì trả nguyên dữ liệu; xem moveSeriesIssue để biết lý do.
 */
export function moveSeriesFrom(data: AppData, taskId: string, date: IsoDate, start: number, newSeriesId: string): AppData {
  if (moveSeriesIssue(data, taskId, date, start)) return data;
  const selected = data.tasks.find((t) => t.id === taskId)!;
  const source = data.taskSeries!.find((s) => s.id === selected.repeatSeriesId)!;
  const cutoff = selected.repeatOn!;
  if (data.taskSeries?.some((s) => s.id === newSeriesId || s.id === newSeriesId + ':keep')) return data;
  const oldDay = weekday(cutoff);
  const shift = diffDays(date, cutoff);
  const sourceMonthDay = seriesMonthDay(source);
  const monthly = sourceMonthDay !== undefined;
  const newMonthDay = monthly ? movedMonthDay(sourceMonthDay, cutoff, date) : dayOfMonth(date);
  // buổi thứ k từ buổi được chọn thành buổi thứ k của chuỗi mới (hằng tháng: theo tháng; còn lại: dời đúng số ngày)
  const shifted = monthly
    ? (day: IsoDate) => monthlyDate(monthIndex(date) + monthIndex(day) - monthIndex(cutoff), newMonthDay)
    : (day: IsoDate) => addDays(day, shift);
  const weekly = source.cadence === 'weekly' && !monthly;
  const isMovedDay = (day: string) => !weekly || weekday(day) === oldDay;
  const remainingDays = weekly
    ? (source.weekdays ?? [weekday(source.firstDate)]).filter((day) => day !== oldDay)
    : [];
  const merge = weekly && weekday(date) !== oldDay && remainingDays.includes(weekday(date))
    && sameWeekPhase(date, cutoff, seriesInterval(source));
  const futureSkipped = source.skipped.filter((day) => day >= cutoff);
  const keep: TaskSeries = {
    ...source, id: newSeriesId + ':keep', firstDate: cutoff, weekdays: remainingDays,
    skipped: futureSkipped.filter((day) => !isMovedDay(day)),
  };
  const closed: TaskSeries = { ...source, until: addDays(cutoff, -1), skipped: source.skipped.filter((day) => day < cutoff) };
  if (merge) {
    // Thứ mới đã có trong chuỗi: bỏ thứ cũ, các buổi theo mẫu của thứ cũ đã được thứ mới thay.
    const taskSeries = data.taskSeries!.flatMap((s) => (s.id !== source.id ? [s] : [closed, keep]));
    const tasks = data.tasks.flatMap((t): Task[] => {
      if (t.repeatSeriesId !== source.id || !t.repeatOn || t.repeatOn < cutoff) return [t];
      if (isMovedDay(t.repeatOn) && followsSeriesTemplate(t, source)) return [];
      return [{ ...t, repeatSeriesId: keep.id }];
    });
    return extendRepeatingTasks({ ...data, tasks, taskSeries }, date);
  }
  const moved: TaskSeries = {
    ...source, id: newSeriesId, firstDate: date, start,
    weekdays: source.cadence === 'weekly' ? [weekday(date)] : undefined,
    ...(monthly ? { monthDay: newMonthDay } : {}),
    skipped: futureSkipped.filter(isMovedDay).map(shifted),
  };
  const taskSeries = data.taskSeries!.flatMap((s) => s.id !== source.id ? [s] : [
    closed, ...(remainingDays.length ? [keep] : []), moved,
  ]);
  const tasks = data.tasks.flatMap((t): Task[] => {
    if (t.repeatSeriesId !== source.id || !t.repeatOn || t.repeatOn < cutoff) return [t];
    if (!isMovedDay(t.repeatOn)) return [{ ...t, repeatSeriesId: keep.id }];
    const repeatOn = shifted(t.repeatOn);
    if (t.id !== selected.id && !followsSeriesTemplate(t, source)) return [{ ...t, repeatSeriesId: moved.id, repeatOn }];
    if (moved.until && repeatOn > moved.until) return [];
    return [{ ...t, repeatSeriesId: moved.id, repeatOn, date: repeatOn, start }];
  });
  return extendRepeatingTasks({ ...data, tasks, taskSeries }, date);
}

/**
 * Chuỗi Trợ lý tạo mà người dùng không nói ngày kết thúc: lặp 12 chu kỳ — 12 tuần với chuỗi hằng tuần / hằng ngày,
 * 12 × N tuần với chuỗi N tuần một lần, 12 tháng với chuỗi hằng tháng (khớp default_series_until ở agent/app/recurrence.py).
 */
export const SERIES_DEFAULT_WEEKS = 12;

export function defaultSeriesUntil(firstDate: IsoDate, rule: Pick<RepeatRule, 'cadence' | 'interval' | 'monthDay'> = { cadence: 'weekly' }): IsoDate {
  if (seriesMonthDay(rule) !== undefined) {
    // ngày trước cùng ngày đó 12 tháng sau (tháng thiếu ngày đó thì tính từ ngày cuối tháng)
    return addDays(monthlyDate(monthIndex(firstDate) + SERIES_DEFAULT_WEEKS, dayOfMonth(firstDate)), -1);
  }
  return addDays(firstDate, SERIES_DEFAULT_WEEKS * seriesInterval(rule) * 7 - 1);
}

/** Ngày bắt đầu của nhánh chuỗi cách tuần tách ra từ `from`: giữ pha của chuỗi gốc (tuần nghỉ thì sang thứ 2 tuần có buổi). */
export function phaseStart(source: Pick<TaskSeries, 'cadence' | 'interval' | 'monthDay' | 'firstDate'>, from: IsoDate): IsoDate {
  const n = seriesInterval(source);
  if (seriesMonthDay(source) !== undefined || n === 1) return from;
  const k = mod(weekIndex(from) - weekIndex(source.firstDate), n);
  return k ? addDays(startOfWeek(from), 7 * (n - k)) : from;
}

/**
 * Đổi lịch cả chuỗi từ `from` trở đi: chuỗi cũ dừng trước `from` (buổi quá khứ giữ nguyên), chuỗi mới cùng tên, thời lượng,
 * nhãn, ngày kết thúc, mẫu cách tuần / hằng tháng, chạy theo các thứ và giờ mới. Buổi còn đúng mẫu cũ từ `from` được bỏ để
 * lịch mới thay; các buổi đã sửa riêng hoặc đã xong giữ nguyên. Chuỗi cách tuần giữ pha (xem phaseStart).
 * `remindBefore`: số phút nhắc mới, null để bỏ nhắc riêng, bỏ trống để giữ như chuỗi cũ.
 */
export function rescheduleSeriesFrom(
  data: AppData, seriesId: string, from: IsoDate, weekdays: number[], start: number, newSeriesId: string, remindBefore?: number | null,
): AppData {
  const source = data.taskSeries?.find((s) => s.id === seriesId);
  if (!source || !weekdays.length || data.taskSeries!.some((s) => s.id === newSeriesId)) return data;
  if (source.until && from > source.until) return data;
  const closed: TaskSeries = { ...source, until: addDays(from, -1), skipped: source.skipped.filter((day) => day < from) };
  const { remindBefore: oldRemind, ...plain } = source;
  const remind = remindBefore === undefined ? validRemind(oldRemind) : validRemind(remindBefore);
  const next: TaskSeries = {
    ...plain, id: newSeriesId, firstDate: phaseStart(source, from), start, cadence: 'weekly',
    weekdays: [...new Set(weekdays)].sort((a, b) => a - b), skipped: source.skipped.filter((day) => day >= from),
    ...(remind !== undefined ? { remindBefore: remind } : {}),
  };
  const taskSeries = data.taskSeries!.flatMap((s) => (s.id !== source.id ? [s] : [closed, next]));
  const tasks = data.tasks.flatMap((t) => {
    if (t.repeatSeriesId !== source.id || !t.repeatOn || t.repeatOn < from) return [t];
    if (followsSeriesTemplate(t, source)) return [];
    // Nếu lịch mới vẫn có kỳ này, dùng buổi đã sửa thay cho buổi theo mẫu.
    return [seriesOccursOn(next, t.repeatOn) ? { ...t, repeatSeriesId: next.id } : t];
  });
  return extendRepeatingTasks({ ...data, tasks, taskSeries }, from);
}

/** Chuỗi đã có buổi (theo mẫu, trừ buổi bỏ qua) trước ngày `from`: sửa hay dừng từ `from` thì phải tách, giữ phần quá khứ. */
export function seriesHasOccurrenceBefore(series: Pattern, from: IsoDate): boolean {
  return from > series.firstDate && repeatDates(series, series.firstDate, addDays(from, -1), 1).length > 0;
}

/** Thay đổi mẫu của cả chuỗi. Trường bỏ trống giữ như cũ; `until` / `remindBefore` là null thì bỏ (lặp mãi / theo cài đặt chung). */
export interface SeriesChange {
  title?: string;
  duration?: number;
  labelId?: string;
  until?: IsoDate | null;
  remindBefore?: number | null;
}

/**
 * Sửa tên, thời lượng, nhãn, ngày kết thúc hay nhắc của chuỗi từ `from` trở đi. Chuỗi chưa có buổi nào trước `from` thì sửa
 * ngay trên chuỗi (cùng id); còn lại tách như rescheduleSeriesFrom: chuỗi cũ dừng trước `from` (buổi quá khứ giữ nguyên), chuỗi
 * mới `newSeriesId` cùng mẫu lặp (thứ, giờ, cách tuần, hằng tháng, buổi bỏ qua từ `from`) mang các giá trị mới. Buổi còn đúng
 * mẫu cũ từ `from` được dựng lại theo mẫu mới; buổi đã sửa riêng hoặc đã xong giữ nguyên. Nhắc chỉ ghi trên chuỗi, không chép
 * sang buổi (xem occurrence). Không có gì đổi, ngày kết thúc mới trước `from` hay `from` sau ngày kết thúc thì trả nguyên dữ liệu.
 */
export function updateSeriesFrom(data: AppData, seriesId: string, from: IsoDate, change: SeriesChange, newSeriesId: string): AppData {
  const source = data.taskSeries?.find((s) => s.id === seriesId);
  if (!source || (source.until && from > source.until)) return data;
  const { remindBefore: oldRemind, until: oldUntil, ...plain } = source;
  const title = change.title?.replace(/\s+/g, ' ').trim().slice(0, MAX_SERIES_TITLE) || source.title;
  const d = change.duration;
  const duration = typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 1440 ? d : source.duration;
  const labelId = change.labelId && data.labels.some((l) => l.id === change.labelId) ? change.labelId : source.labelId;
  const until = change.until === undefined ? oldUntil : (change.until ?? undefined);
  const remind = change.remindBefore === undefined ? validRemind(oldRemind) : validRemind(change.remindBefore ?? undefined);
  if (until && until < from) return data;
  if (title === source.title && duration === source.duration && labelId === source.labelId && until === oldUntil
      && remind === validRemind(oldRemind)) return data;
  const updated: TaskSeries = {
    ...plain, title, duration, labelId, ...(until ? { until } : {}), ...(remind !== undefined ? { remindBefore: remind } : {}),
  };
  const inPlace = !seriesHasOccurrenceBefore(source, from);
  let next = updated;
  let taskSeries: TaskSeries[];
  if (inPlace) {
    taskSeries = data.taskSeries!.map((s) => (s.id === source.id ? updated : s));
  } else {
    if (data.taskSeries!.some((s) => s.id === newSeriesId)) return data;
    const monthDay = seriesMonthDay(source);
    const branchFirst = monthDay !== undefined ? (firstRepeatDate(source, from) ?? from) : phaseStart(source, from);
    next = {
      ...updated, id: newSeriesId, firstDate: branchFirst, skipped: source.skipped.filter((day) => day >= from),
      // thứ ghi rõ: chuỗi thiếu weekdays lặp theo thứ của firstDate, mà firstDate của nhánh mới có thể khác thứ
      ...(source.cadence === 'weekly' ? { weekdays: monthDay !== undefined ? [weekday(branchFirst)] : (source.weekdays ?? [weekday(source.firstDate)]) } : {}),
    };
    const closed: TaskSeries = { ...source, until: addDays(from, -1), skipped: source.skipped.filter((day) => day < from) };
    const alive = repeatDates(next, next.firstDate, next.until ?? addDays(next.firstDate, 400), 1).length > 0;
    taskSeries = data.taskSeries!.flatMap((s) => (s.id !== source.id ? [s] : [closed, ...(alive ? [next] : [])]));
  }
  const tasks = data.tasks.flatMap((t) => {
    if (t.repeatSeriesId !== source.id || !t.repeatOn || t.repeatOn < from) return [t];
    if (followsSeriesTemplate(t, source)) return [];
    // buổi đã sửa riêng: thuộc nhánh mới nếu nhánh mới vẫn có kỳ này
    return [!inPlace && taskSeries.includes(next) && seriesOccursOn(next, t.repeatOn) ? { ...t, repeatSeriesId: next.id } : t];
  });
  return extendRepeatingTasks({ ...data, tasks, taskSeries }, from);
}

/**
 * Dừng chuỗi từ `from`: chuỗi kết thúc hôm trước, hoặc bị xóa hẳn nếu chưa có buổi nào trước `from` (chuỗi vừa thêm không để
 * lại chuỗi rỗng). Như stopRepeat: các buổi chưa xong từ `from` bị bỏ, buổi đã xong và các buổi trước `from` giữ nguyên.
 */
export function stopSeriesFrom(data: AppData, seriesId: string, from: IsoDate): AppData {
  const source = data.taskSeries?.find((s) => s.id === seriesId);
  if (!source || (source.until && from > source.until)) return data;
  const taskSeries = seriesHasOccurrenceBefore(source, from)
    ? data.taskSeries!.map((s) => (s.id === seriesId ? { ...s, until: addDays(from, -1), skipped: s.skipped.filter((day) => day < from) } : s))
    : data.taskSeries!.filter((s) => s.id !== seriesId);
  const tasks = data.tasks.filter((t) => t.repeatSeriesId !== seriesId || !t.repeatOn || t.repeatOn < from || t.status === 'done');
  return { ...data, tasks, taskSeries };
}

/**
 * Nghỉ mọi buổi của chuỗi trong các khoảng ngày (lễ, Tết, tuần nghỉ; mỗi khoảng gồm hai đầu), sau đó chuỗi lặp tiếp. Ngày chuỗi
 * có buổi theo mẫu được thêm vào `skipped`. Bản ghi buổi chưa xong có ngày gốc và ngày đang xếp đều trong khoảng nghỉ bị bỏ, kể
 * cả buổi đã sửa riêng (đổi giờ, đổi tên): người dùng đã nói cả khoảng đó nghỉ. Giữ nguyên buổi đã xong, buổi đã dời ra ngoài
 * khoảng nghỉ và buổi đã gỡ khỏi lịch (Để sau, Hộp việc) vì người dùng đã tự xử lý riêng buổi đó; ngày của chúng không thêm vào
 * `skipped`. Khớp _skip_days ở agent/app/tools/series.py. Không có buổi nào để nghỉ thì trả nguyên dữ liệu.
 */
export function skipSeriesDates(data: AppData, seriesId: string, ranges: ReadonlyArray<readonly [IsoDate, IsoDate]>): AppData {
  const source = data.taskSeries?.find((s) => s.id === seriesId);
  if (!source) return data;
  const inRange = (day?: IsoDate) => day !== undefined && ranges.some(([a, b]) => a <= day && day <= b);
  const records = data.tasks.filter((t) => t.repeatSeriesId === seriesId && inRange(t.repeatOn));
  const dropped = new Set(records.filter((t) => t.status === 'scheduled' && inRange(t.date)).map((t) => t.id));
  const kept = new Set(records.filter((t) => !dropped.has(t.id)).map((t) => t.repeatOn));
  const off = ranges.flatMap(([a, b]) => repeatDates(source, a, b)).filter((day) => !kept.has(day));
  if (!off.length && !dropped.size) return data;
  const skipped = [...new Set([...source.skipped, ...off])];
  return {
    ...data,
    tasks: dropped.size ? data.tasks.filter((t) => !dropped.has(t.id)) : data.tasks,
    taskSeries: data.taskSeries!.map((s) => (s.id === seriesId ? { ...s, skipped } : s)),
  };
}

export function recurrenceConflict(data: AppData, date: IsoDate, start: number, duration: number, ignoreTaskId?: string): string | undefined {
  return recurrenceConflicts(data, date, start, duration, ignoreTaskId)[0];
}

/** Khối đang chiếm giờ. Buổi lặp có cùng id dù app đã tạo bản ghi hay chưa. */
export interface Clash { id: string; title: string; start: number; duration: number }

/** Mọi khối trùng giờ (tên việc hoặc tên chuỗi), để so với các chỗ trùng người dùng đã chấp nhận. */
export function recurrenceConflicts(data: AppData, date: IsoDate, start: number, duration: number, ignoreTaskId?: string): string[] {
  return clashesAt(data, date, start, duration, ignoreTaskId).map((c) => c.title);
}

export function clashesAt(data: AppData, date: IsoDate, start: number, duration: number, ignoreTaskId?: string): Clash[] {
  const overlaps = (other: number, length: number) => start < other + length && other < start + duration;
  const occupied = new Set<string>();
  const out: Clash[] = [];
  for (const task of data.tasks) {
    if (task.repeatOn === date && task.repeatSeriesId) occupied.add(task.repeatSeriesId);
    if (task.id !== ignoreTaskId && task.date === date && task.start !== undefined
        && (task.status === 'scheduled' || task.status === 'done') && overlaps(task.start, task.duration)) {
      out.push({ id: task.id, title: task.title, start: task.start, duration: task.duration });
    }
  }
  for (const series of data.taskSeries ?? []) {
    if (!occupied.has(series.id) && `${series.id}:${date}` !== ignoreTaskId && seriesOccursOn(series, date)
        && series.start !== undefined && overlaps(series.start, series.duration)) {
      out.push({ id: `${series.id}:${date}`, title: series.title, start: series.start, duration: series.duration });
    }
  }
  return out;
}
