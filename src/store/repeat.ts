import type { BusyBlock } from '../lib/calendar';
import { addDays, diffDays, weekday, WEEKDAY_LONG, type IsoDate } from '../lib/time';
import type { AppData, Task, TaskSeries } from './types';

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
    if (current[field] !== template[field]) return false;
  }
  return true;
}

type Pattern = Pick<TaskSeries, 'cadence' | 'firstDate' | 'until' | 'weekdays' | 'skipped'>;

export function seriesOccursOn(series: Pattern, day: IsoDate): boolean {
  return day >= series.firstDate && (!series.until || day <= series.until) && !series.skipped.includes(day)
    && (series.cadence === 'daily' || (series.weekdays ?? [weekday(series.firstDate)]).includes(weekday(day)));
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
  const ids = new Set(data.tasks.flatMap((task) => [task.id, `${task.repeatSeriesId}:${task.repeatOn}`]));
  const fresh: Task[] = [];
  for (const series of data.taskSeries) {
    for (const date of repeatDates(series, day, last)) {
      const task = occurrence(series, date);
      if (ids.has(task.id)) continue;
      ids.add(task.id);
      fresh.push(task);
    }
  }
  return fresh.length ? { ...data, tasks: [...data.tasks, ...fresh] } : data;
}

export function createSeries(data: AppData, series: TaskSeries): AppData {
  if (data.taskSeries?.some((item) => item.id === series.id)) return data;
  return extendRepeatingTasks({ ...data, taskSeries: [...(data.taskSeries ?? []), series] }, series.firstDate);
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
  const oldDay = weekday(cutoff);
  const newDay = weekday(date);
  if (source.cadence === 'weekly' && newDay !== oldDay && (source.weekdays ?? [weekday(source.firstDate)]).includes(newDay)
      && start !== source.start) {
    return `${WEEKDAY_LONG[newDay]} đã có buổi lặp trong chuỗi này ở giờ khác. Hãy chọn đúng giờ của chuỗi để gộp, hoặc dời riêng buổi này.`;
  }
  return undefined;
}

/**
 * Split at the original recurrence date. Other weekdays and independently moved sessions keep their slots.
 * Dời sang một thứ mà chuỗi vốn đã có (cùng giờ) thì gộp vào đó, không tạo chuỗi trùng.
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
  const isMovedDay = (day: string) => source.cadence === 'daily' || weekday(day) === oldDay;
  const remainingDays = source.cadence === 'weekly'
    ? (source.weekdays ?? [weekday(source.firstDate)]).filter((day) => day !== oldDay)
    : [];
  const merge = source.cadence === 'weekly' && weekday(date) !== oldDay && remainingDays.includes(weekday(date));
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
    skipped: futureSkipped.filter(isMovedDay).map((day) => addDays(day, shift)),
  };
  const taskSeries = data.taskSeries!.flatMap((s) => s.id !== source.id ? [s] : [
    closed, ...(remainingDays.length ? [keep] : []), moved,
  ]);
  const tasks = data.tasks.flatMap((t): Task[] => {
    if (t.repeatSeriesId !== source.id || !t.repeatOn || t.repeatOn < cutoff) return [t];
    if (!isMovedDay(t.repeatOn)) return [{ ...t, repeatSeriesId: keep.id }];
    const repeatOn = addDays(t.repeatOn, shift);
    if (t.id !== selected.id && !followsSeriesTemplate(t, source)) return [{ ...t, repeatSeriesId: moved.id, repeatOn }];
    if (moved.until && repeatOn > moved.until) return [];
    return [{ ...t, repeatSeriesId: moved.id, repeatOn, date: repeatOn, start }];
  });
  return extendRepeatingTasks({ ...data, tasks, taskSeries }, date);
}

/** Chuỗi Trợ lý tạo mà người dùng không nói ngày kết thúc: lặp 12 tuần (khớp SERIES_DEFAULT_WEEKS ở agent/app/tools.py). */
export const SERIES_DEFAULT_WEEKS = 12;

export function defaultSeriesUntil(firstDate: IsoDate): IsoDate {
  return addDays(firstDate, SERIES_DEFAULT_WEEKS * 7 - 1);
}

/**
 * Đổi lịch cả chuỗi từ `from` trở đi: chuỗi cũ dừng trước `from` (buổi quá khứ giữ nguyên), chuỗi mới cùng tên, thời lượng,
 * nhãn, ngày kết thúc chạy theo các thứ và giờ mới. Buổi còn đúng mẫu cũ từ `from` được bỏ để lịch mới thay;
 * các buổi đã sửa riêng hoặc đã xong giữ nguyên.
 */
export function rescheduleSeriesFrom(data: AppData, seriesId: string, from: IsoDate, weekdays: number[], start: number, newSeriesId: string): AppData {
  const source = data.taskSeries?.find((s) => s.id === seriesId);
  if (!source || !weekdays.length || data.taskSeries!.some((s) => s.id === newSeriesId)) return data;
  if (source.until && from > source.until) return data;
  const closed: TaskSeries = { ...source, until: addDays(from, -1), skipped: source.skipped.filter((day) => day < from) };
  const next: TaskSeries = {
    ...source, id: newSeriesId, firstDate: from, start, cadence: 'weekly',
    weekdays: [...new Set(weekdays)].sort((a, b) => a - b), skipped: source.skipped.filter((day) => day >= from),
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

export function recurrenceConflict(data: AppData, date: IsoDate, start: number, duration: number, busy: readonly BusyBlock[] = [], ignoreTaskId?: string): string | undefined {
  return recurrenceConflicts(data, date, start, duration, busy, ignoreTaskId)[0];
}

/** Mọi khối trùng giờ (tên việc, tên chuỗi, hoặc 'Google Calendar'), để so với các chỗ trùng người dùng đã chấp nhận. */
export function recurrenceConflicts(data: AppData, date: IsoDate, start: number, duration: number, busy: readonly BusyBlock[] = [], ignoreTaskId?: string): string[] {
  const overlaps = (other: number, length: number) => start < other + length && other < start + duration;
  const occupied = new Set<string>();
  const out: string[] = [];
  for (const task of data.tasks) {
    if (task.repeatOn === date && task.repeatSeriesId) occupied.add(task.repeatSeriesId);
    if (task.id !== ignoreTaskId && task.date === date && task.start !== undefined
        && (task.status === 'scheduled' || task.status === 'done') && overlaps(task.start, task.duration)) out.push(task.title);
  }
  for (const series of data.taskSeries ?? []) {
    if (!occupied.has(series.id) && `${series.id}:${date}` !== ignoreTaskId && seriesOccursOn(series, date)
        && series.start !== undefined && overlaps(series.start, series.duration)) out.push(series.title);
  }
  if (busy.some((block) => block.date === date && overlaps(block.start, block.duration))) out.push('Google Calendar');
  return out;
}
