import type { AgentOp } from './agentClient';
import { placeEdits } from './agentOps';
import { foldName } from './fold';
import { bumpMoves } from './insights';
import { addDays, weekday, type IsoDate } from './time';
import { dayOfMonth, defaultSeriesUntil, phaseStart, repeatDates, seriesHasOccurrenceBefore, validRemind } from '../store/repeat';
import { memoryRuleSchema, type AppData, type Task, type TaskSeries } from '../store/types';

export const UNVERIFIED_APPLY = 'Không xác nhận được thay đổi trên lịch và dữ liệu của bạn.';
export const UNVERIFIED_UNDO = 'Không xác nhận được việc hoàn tác các thay đổi của Trợ lý.';

/** Chuỗi để so hai giá trị đã lưu: không phụ thuộc thứ tự khóa, nhưng giữ thứ tự của danh sách. */
export function storedValue(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const fields = item as Record<string, unknown>;
    return Object.fromEntries(Object.keys(fields).sort().map(key => [key, fields[key]]));
  }) ?? '';
}

/** Dữ liệu kho sẽ có sau khi áp: kho còn tự ghi ngày xong và đếm số lần dời. */
export function expectedStoredValue(before: AppData, next: AppData, day: IsoDate): string {
  if (next.tasks === before.tasks) return storedValue(next);
  const previous = new Map(before.tasks.map(task => [task.id, task]));
  const tasks = next.tasks.map(task => {
    const old = previous.get(task.id);
    const stamped = bumpMoves(old, task);
    if (task.status === 'done' && !task.doneAt && old?.status !== 'done') return { ...stamped, doneAt: day };
    if (task.status !== 'done' && task.doneAt) return { ...stamped, doneAt: undefined };
    return stamped;
  });
  return storedValue({ ...next, tasks });
}

function newRecord<T extends { id: string }>(before: readonly T[] = [], after: readonly T[] = []): T | undefined {
  const oldIds = new Set(before.map(item => item.id));
  const added = after.filter(item => !oldIds.has(item.id));
  return added.length === 1 ? added[0] : undefined;
}

function hasFields(record: object, fields: Record<string, unknown>): boolean {
  const actual = record as Record<string, unknown>;
  return Object.entries(fields).every(([key, value]) => storedValue(actual[key]) === storedValue(value));
}

function checkLabel(data: AppData, labelId: string, args: AgentOp['args']): boolean {
  if (typeof args.new_label !== 'string') return labelId === (data.labels.some(label => label.id === args.label_id) ? args.label_id : 'canhan');
  return data.labels.some(label => label.id === labelId && foldName(label.name) === foldName(args.new_label));
}

function checkSeries(op: AgentOp, before: AppData, after: AppData, day: IsoDate): boolean {
  const a = op.args;
  const all = after.taskSeries ?? [];
  const added = all.filter(item => !before.taskSeries?.some(old => old.id === item.id));
  if (op.type === 'add_series') {
    const series = newRecord(before.taskSeries, all);
    if (!series || !checkLabel(after, series.labelId, a)) return false;
    const monthDay = a.monthly === true
      ? typeof a.month_day === 'number' && Number.isInteger(a.month_day) && a.month_day >= 1 && a.month_day <= 31 ? a.month_day : dayOfMonth(series.firstDate)
      : undefined;
    const interval = monthDay === undefined && typeof a.every_weeks === 'number' && a.every_weeks > 1 ? a.every_weeks : undefined;
    const shape = { cadence: 'weekly' as const, monthDay, interval };
    const weekdays = Array.isArray(a.weekdays) ? [...new Set(a.weekdays)] : [weekday(series.firstDate)];
    return hasFields(series, { ...shape, weekdays, title: String(a.title).trim(), duration: a.duration, start: a.start,
      firstDate: a.first_date, until: a.until ?? defaultSeriesUntil(series.firstDate, shape), remindBefore: validRemind(a.remind_before) });
  }

  const id = op.type === 'move_series' ? a.source_series_id : a.series_id;
  const old = before.taskSeries?.find(series => series.id === id);
  const source = all.find(series => series.id === id);
  if (!old) return false;
  const from = String(op.type === 'move_series' ? a.source_date : a.from_date);
  const closed = source?.until === addDays(from, -1);
  const sameTemplate = (series: TaskSeries) => hasFields(series, { title: old.title, duration: old.duration, labelId: old.labelId, until: old.until });

  if (op.type === 'reschedule_series') {
    const series = newRecord(before.taskSeries, all);
    return Boolean(closed && series && sameTemplate(series) && hasFields(series, {
      firstDate: phaseStart(old, from), start: a.start, weekdays: [...new Set(a.weekdays as number[])].sort((x, y) => x - y),
      remindBefore: a.remind_before == null ? validRemind(old.remindBefore) : validRemind(a.remind_before),
    }));
  }
  if (op.type === 'move_series') {
    const moved = added.find(series => !series.id.endsWith(':keep'));
    const kept = added.find(series => series.id.endsWith(':keep'));
    return closed && (moved ? sameTemplate(moved) && hasFields(moved, {
      firstDate: a.date, start: a.start, remindBefore: old.remindBefore,
    }) && after.tasks.some(task => task.id === a.task_id && task.repeatSeriesId === moved.id
      && task.date === a.date && task.start === a.start && task.status === 'scheduled')
      : Boolean(kept && sameTemplate(kept) && kept.weekdays?.includes(weekday(String(a.date)))
        && !kept.weekdays.includes(weekday(from))));
  }
  if (Array.isArray(a.skip_dates)) {
    const inRange = (date: IsoDate) => date >= day && (a.skip_dates as string[]).some(range => {
      const [start, end = start] = range.split('/');
      return date >= start && date <= end;
    });
    const dropped = before.tasks.filter(task => task.repeatSeriesId === id && task.status === 'scheduled'
      && task.repeatOn && task.date && inRange(task.repeatOn) && inRange(task.date));
    const expectedSkips = (a.skip_dates as string[]).flatMap(range => {
      const [start, end = start] = range.split('/');
      return end < day ? [] : repeatDates(old, start < day ? day : start, end);
    }).filter(date => !before.tasks.some(task => task.repeatSeriesId === id && task.repeatOn === date && !dropped.includes(task)));
    return Boolean(source && sameTemplate(source)
      && source.skipped.length === new Set([...old.skipped, ...expectedSkips]).size
      && [...old.skipped, ...expectedSkips].every(date => source.skipped.includes(date))
      && dropped.every(task => !after.tasks.some(saved => saved.id === task.id)));
  }
  const split = seriesHasOccurrenceBefore(old, from);
  if (a.stop === true) {
    return (split ? closed : !source) && !after.tasks.some(task => task.repeatSeriesId === id && task.status !== 'done'
      && task.repeatOn && task.repeatOn >= from);
  }
  const updated = split ? newRecord(before.taskSeries, all) : source;
  const until = a.until === '' ? undefined : a.until ?? old.until;
  if (split && !closed) return false;
  // ngày kết thúc sớm hơn có thể không để lại buổi nào để tách thành chuỗi mới
  if (split && !updated) return typeof until === 'string' && !repeatDates(old, from, until, 1).length;
  return Boolean(updated && hasFields(updated, {
    title: typeof a.title === 'string' ? a.title.trim().replace(/\s+/g, ' ') : old.title,
    duration: a.duration ?? old.duration, labelId: a.label_id ?? old.labelId, start: old.start, until,
    remindBefore: a.remind_before == null ? validRemind(old.remindBefore) : validRemind(a.remind_before),
  }));
}

/** Thay đổi thật có đúng những gì người dùng đã duyệt không, kiểm trước khi báo là đã áp. */
export function matchesApprovedEffect(op: AgentOp, before: AppData, after: AppData, day: IsoDate): boolean {
  const a = op.args;
  if (op.type.endsWith('_series')) return checkSeries(op, before, after, day);
  if (op.type === 'forget') return !after.memories.some(item => item.id === a.memory_id);
  if (op.type === 'remember') {
    const memory = newRecord(before.memories, after.memories);
    return Boolean(memory && hasFields(memory, {
      text: String(a.text).trim().slice(0, 200), kind: a.rule ? 'rule' : 'pref', createdAt: day,
      rule: a.rule ? memoryRuleSchema.parse(a.rule) : undefined,
      validFrom: a.valid_from ?? undefined, validUntil: a.valid_until ?? undefined, labelId: a.label_id ?? undefined,
    }) && !after.memories.some(item => item.id === a.replaces));
  }
  if (op.type === 'add_task') {
    const task = newRecord(before.tasks, after.tasks);
    return Boolean(task && checkLabel(after, task.labelId, a) && hasFields(task, {
      title: String(a.title).trim().slice(0, 120), duration: a.duration ?? 30, status: a.date ? 'scheduled' : 'inbox',
      date: a.date ?? undefined, start: a.start ?? undefined, due: a.due ?? undefined,
      createdAt: day, remindBefore: validRemind(a.remind_before),
    }));
  }

  const task = after.tasks.find(item => item.id === a.task_id);
  if (op.type === 'update_task' && a.discard != null) {
    return !task && (a.discard === 'task'
      || Boolean(after.taskSeries?.some(series => series.id === a.source_series_id && series.skipped.includes(String(a.source_date)))));
  }
  if (!task) return false;
  if (op.type === 'complete') return task.status === 'done';
  if (op.type === 'schedule' || op.type === 'move') {
    return hasFields(task, { date: a.date, start: a.start, status: 'scheduled',
      ...(a.set_duration ?? a.duration) != null ? { duration: a.set_duration ?? a.duration } : {}, ...(a.title != null ? { title: a.title } : {}),
      ...editedFields(placeEdits(a)),
    }) && sameUrgent(task, placeEdits(a));
  }
  if (op.type !== 'update_task') return false;
  const fields = editedFields(a);
  if (a.status != null) fields.status = a.status;
  if (a.status != null || a.clear_time === true) fields.start = undefined;
  if (a.status != null) fields.date = undefined;
  if (a.clear_time === true) fields.date = (a.original as Record<string, unknown>).date;
  return hasFields(task, fields) && sameUrgent(task, a);
}

const sameUrgent = (task: Task, a: AgentOp['args']): boolean => a.urgent == null || Boolean(task.urgent) === a.urgent;

/** Giá trị các trường được sửa phải có trong kho sau khi áp (đề xuất sửa việc, hay phần sửa kèm khi dời). */
function editedFields(a: AgentOp['args']): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  if (a.title != null) fields.title = String(a.title).trim().replace(/\s+/g, ' ').slice(0, 120);
  if (a.duration != null) fields.duration = a.duration;
  if (a.label_id != null) fields.labelId = a.label_id;
  if (a.due != null) fields.due = a.due || undefined;
  if (a.due === '') fields.dueTime = undefined;
  if (a.remind_before != null) fields.remindBefore = validRemind(a.remind_before);
  return fields;
}
