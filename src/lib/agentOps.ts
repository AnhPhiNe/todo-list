import { GRID_START, busyEventsOn, eventsOf, overlaps, type BusyBlock } from './calendar';
import { addDays, fromIso, toIso, weekday, type IsoDate } from './time';
import type { AgentOp } from './agentClient';
import { MAX_MEMORIES, memoryRuleSchema, type AppData, type Label, type Memory, type Task, type TaskSeries } from '../store/types';
import { snapshotVersion, taskNameKey } from './agentSnapshot';
import { nextLabelColor } from '../store/labelColors';
import {
  createSeries, dayOfMonth, defaultSeriesUntil, extendRepeatingTasks, firstRepeatDate, moveSeriesFrom, moveSeriesIssue, recurrenceConflict,
  recurrenceConflicts, repeatDates, rescheduleSeriesFrom, seriesInterval, seriesMonthDay, skipSeriesDates, stopSeriesFrom, updateSeriesFrom, validRemind,
  type SeriesChange,
} from '../store/repeat';

/** Keep the inputs that affect an already-reviewed exception or the identity of its target. */
export function reviewContext(data: AppData, busy: readonly BusyBlock[], op: AgentOp): string {
  const a = op.args;
  const seriesId = a.series_id ?? a.source_series_id;
  const target = a.task_id ? data.tasks.find(t => t.id === a.task_id) : undefined;
  const series = seriesId ? data.taskSeries?.find(s => s.id === seriesId) : undefined;
  const day = typeof a.date === 'string' ? a.date : target?.date;
  const isSeries = op.type.endsWith('_series');
  const affected = isSeries && seriesId ? data.tasks.filter(t => t.repeatSeriesId === seriesId
    && (!a.from_date || (t.repeatOn ?? '') >= String(a.from_date))) : [];
  // Compare identities as well as titles before carrying a flagged conflict into the current calendar.
  const calendar = Array.isArray(a.conflicts) && a.conflicts.length
    ? snapshotVersion(isSeries ? data.tasks : data.tasks.filter(t => t.date === day), [],
      isSeries ? busy : busy.filter(b => b.date === day), data.taskSeries)
    : '';
  const rules = (day || isSeries) ? data.memories.filter(m => m.kind === 'rule') : [];
  const label = typeof a.label_id === 'string' ? data.labels.find(l => l.id === a.label_id)?.name : undefined;
  const sameTitle = op.type === 'add_task' || op.type === 'add_series' || a.alias
    ? [...data.tasks.filter(t => t.status !== 'done'), ...(data.taskSeries ?? [])]
      .filter(t => taskNameKey(t.title) === taskNameKey(String(a.title ?? target?.title ?? ""))).map(t => t.id).sort() : [];
  const start = num(a.start) ?? target?.start;
  const duration = num(a.duration) ?? target?.duration;
  const load = day && start !== undefined && duration !== undefined && ['move','schedule','add_task','update_task'].includes(op.type)
    ? prospectiveLoad(data, busy, day, duration, a.task_id) : 0;
  return JSON.stringify([target, series, affected, rules, calendar, label, sameTitle, load > 600 ? load : null]);
}

function prospectiveLoad(data: AppData, busy: readonly BusyBlock[], day: IsoDate, duration: number, ignoreId: unknown): number {
  const events = eventsOf(extendRepeatingTasks(data, day, day).tasks, day).filter(e => e.id !== ignoreId);
  let minutes = duration;
  const occupied = new Uint8Array(1440);
  for (const event of events) {
    minutes += event.duration;
    occupied.fill(1, event.start, event.start + event.duration);
  }
  for (const block of busy) if (block.date === day) {
    for (let i = block.start; i < Math.min(1440, block.start + block.duration); i++) {
      if (!occupied[i]) minutes++;
      occupied[i] = 1;
    }
  }
  return minutes;
}

export function selectionConflict(ops: readonly AgentOp[], chosen: ReadonlySet<string>, labels?: readonly Label[]): string {
  for (const op of ops) {
    if (!chosen.has(op.id)) continue;
    if (op.type === 'remember' && memoryScope(op.args, labels) === null) return 'Phạm vi điều cần nhớ không hợp lệ.';
    if (!Array.isArray(op.args.incompatible_with)) continue;
    const rule = ops.find(r => chosen.has(r.id) && (op.args.incompatible_with as unknown[]).includes(r.id));
    if (rule) return `“${String(op.args.title ?? op.preview)}” trái luật “${String(rule.args.text)}”. Bỏ chọn một trong hai mục để duyệt.`;
  }
  return '';
}

export interface OpResult {
  op: AgentOp;
  ok: boolean;
  reason?: string;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const isDate = (v: unknown): v is IsoDate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && toIso(fromIso(v)) === v;

function memoryScope(a: AgentOp['args'], labels?: readonly Label[]): Pick<Memory, 'validFrom' | 'validUntil' | 'labelId'> | null {
  const { valid_from: validFrom, valid_until: validUntil, label_id: labelId } = a;
  if (validFrom == null && validUntil == null && labelId == null) return {};
  if (a.alias != null || (validFrom != null && !isDate(validFrom)) || (validUntil != null && !isDate(validUntil))
    || (validFrom && validUntil && validFrom > validUntil)
    || (labelId != null && (typeof labelId !== 'string' || !labelId || (labels && !labels.some(l => l.id === labelId))))) return null;
  return { ...(validFrom ? { validFrom } : {}), ...(validUntil ? { validUntil } : {}), ...(labelId ? { labelId } : {}) };
}

/** Thời lượng tối đa: việc người dùng chỉ định dài tới hết lưới Lịch 0:00–24:00 (khớp MAX_DURATION ở agent/app/tools.py). */
export const MAX_DURATION = 1440 - GRID_START;

function lateWithoutApproval(t: Task, date: IsoDate, start: number, args: Record<string, unknown>): boolean {
  if (!t.due) return false;
  const late = date > t.due || (date === t.due && t.dueTime !== undefined && start + t.duration > t.dueTime);
  return late && (args.after_due !== t.due || (t.dueTime ?? null) !== (args.deadline_minute ?? null));
}

/** Tên chỗ trùng máy chủ đã gắn cờ (người dùng chủ động chọn giờ đó). Giờ bận Google mang tên khác nhau ở hai bên nên quy về một. */
function flaggedTitles(a: Record<string, unknown>): Set<string> {
  const list = Array.isArray(a.conflicts) ? a.conflicts : [];
  return new Set(list.flatMap((c) => (c && typeof c === 'object' && typeof (c as { title?: unknown }).title === 'string' ? [norm((c as { title: string }).title)] : [])));
}
const norm = (title: string) => (/google calendar/i.test(title) ? 'google calendar' : title.trim().toLowerCase());

/**
 * Vi phạm thật (ngày đã qua, ngoài lưới Lịch) luôn bị từ chối. Trùng giờ chỉ được chấp nhận khi đúng các chỗ trùng máy chủ đã gắn
 * cờ lúc đề xuất (người dùng chủ động chọn và tự tích); chỗ trùng mới xuất hiện sau đó nghĩa là dữ liệu đã đổi.
 */
function slotError(d: AppData, date: IsoDate, start: number, duration: number, today: IsoDate, busy: readonly BusyBlock[], ignoreId?: string, allowed: Set<string> = new Set()): string | null {
  if (date < today) return 'ngày đã qua';
  if (start < GRID_START || start + duration > 1440) return 'ngoài khung giờ';
  const clash = recurrenceConflicts(d, date, start, duration, busy, ignoreId).find((title) => !allowed.has(norm(title)));
  return clash ? `trùng giờ với “${clash}”` : null;
}

/** Chuỗi có mẫu cách tuần hay hằng tháng: kiểu trùng giờ không còn lặp lại sau mỗi 7 ngày. */
const isSpecial = (s: TaskSeries) => seriesInterval(s) > 1 || seriesMonthDay(s) !== undefined;
/** Quét trọn từng buổi trong chừng này ngày đầu của chuỗi khi có mẫu cách tuần / hằng tháng. */
const FULL_SCAN_DAYS = 800;

// Between changes to weekly rules every seven-day window has the same overlap pattern. Có chuỗi cách tuần / hằng tháng thì
// quét trọn các buổi trong FULL_SCAN_DAYS ngày đầu, sau đó kiểm 12 tuần (bội chung của 1..4 tuần) quanh mỗi mốc.
function firstSeriesConflict(data: AppData, series: TaskSeries, busy: readonly BusyBlock[], allowedDates: ReadonlySet<string> = new Set()): string | undefined {
  const special = isSpecial(series) || (data.taskSeries ?? []).some(isSpecial);
  const window = special ? 84 : 7;
  const anchors = new Set([series.firstDate]);
  for (const s of data.taskSeries ?? []) {
    anchors.add(s.firstDate);
    if (s.until) anchors.add(s.until);
    for (const day of s.skipped) anchors.add(day);
  }
  for (const t of data.tasks) {
    if (t.date) anchors.add(t.date);
    if (t.repeatOn) anchors.add(t.repeatOn);
  }
  for (const b of busy) anchors.add(b.date);
  const checked = new Set<string>();
  const ranges: Array<[IsoDate, IsoDate]> = special ? [[series.firstDate, addDays(series.firstDate, FULL_SCAN_DAYS)]] : [];
  for (const anchor of [...anchors].sort()) ranges.push([anchor, addDays(anchor, window)]);
  for (const [anchor, end] of ranges) {
    if (anchor < series.firstDate || (series.until && anchor > series.until)) continue;
    for (const day of repeatDates(series, anchor, end)) {
      if (checked.has(day) || allowedDates.has(day)) continue;
      checked.add(day);
      const item = data.tasks.find(t => t.repeatSeriesId === series.id && t.repeatOn === day);
      if (item && (item.status !== 'scheduled' || item.date !== day || item.start !== series.start)) continue;
      const conflict = recurrenceConflict(data, day, series.start!, item?.duration ?? series.duration, busy, item?.id ?? `${series.id}:${day}`);
      if (conflict) return `buổi ${day} trùng giờ với “${conflict}”`;
    }
  }
}

/**
 * Mẫu cách tuần / hằng tháng của chuỗi còn đúng như lúc Trợ lý đọc (source_every_weeks, source_month_day). So cả khi máy chủ
 * cũ không gửi hai khóa này: máy chủ cũ hiểu mọi chuỗi là hằng tuần, nên đề xuất của nó trên chuỗi cách tuần / hằng tháng bị từ chối.
 */
function sameRepeatShape(source: TaskSeries, a: Record<string, unknown>): boolean {
  const n = seriesInterval(source);
  return (n > 1 ? n : null) === (num(a.source_every_weeks) ?? null) && (seriesMonthDay(source) ?? null) === (num(a.source_month_day) ?? null);
}

/** remind_before của đề xuất: undefined = không nói, null = bỏ nhắc riêng (-1), số phút hợp lệ, hoặc 'bad'. */
function remindArg(v: unknown): number | null | undefined | 'bad' {
  if (v === undefined || v === null) return undefined;
  if (v === -1) return null;
  return validRemind(v) ?? 'bad';
}

function applySeries(data: AppData, op: AgentOp, today: IsoDate, makeId: () => string, busy: readonly BusyBlock[]): AppData | string {
  const a = op.args;
  const start = num(a.start);
  // giờ người dùng nói được lẻ 5 phút như ô sửa việc (tiết học 8:55), khớp TIME_STEP của Trợ lý
  if (start === undefined || start < GRID_START || start % 5) return 'giờ bắt đầu không hợp lệ';
  const remind = remindArg(a.remind_before);
  if (remind === 'bad') return 'số phút nhắc trước không hợp lệ';
  const seriesId = makeId();
  let next: AppData;
  if (op.type === 'reschedule_series') {
    const source = data.taskSeries?.find(s => s.id === a.series_id);
    if (!isDate(a.from_date) || a.from_date < today) return 'ngày bắt đầu lịch mới không hợp lệ';
    if (!Array.isArray(a.weekdays) || !a.weekdays.length || a.weekdays.length > 7 ||
      !a.weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6)) return 'các thứ trong tuần không hợp lệ';
    // điều kiện tiên quyết: chuỗi phải còn đúng như lúc Trợ lý đọc
    if (!source || source.cadence !== a.source_cadence || source.duration !== a.source_duration ||
      source.firstDate !== a.source_first_date || (source.until ?? null) !== (a.source_until ?? null) ||
      (source.start ?? null) !== (a.source_start ?? null) || !sameRepeatShape(source, a) ||
      JSON.stringify(source.weekdays ?? null) !== JSON.stringify(a.source_weekdays ?? null)) return 'chuỗi đã thay đổi từ lúc Trợ lý đọc';
    if (start + source.duration > 1440) return 'ngoài khung giờ';
    next = rescheduleSeriesFrom(data, source.id, a.from_date, a.weekdays as number[], start, seriesId, remind);
    if (next === data) return 'không thể đổi lịch chuỗi từ ngày đã chọn';
  } else if (op.type === 'add_series') {
    const title = str(a.title)?.trim();
    const duration = num(a.duration);
    const everyWeeks = a.every_weeks === undefined || a.every_weeks === null ? 1 : num(a.every_weeks);
    if (everyWeeks === undefined || everyWeeks < 1 || everyWeeks > 4 || (a.monthly !== undefined && a.monthly !== null && typeof a.monthly !== 'boolean')) {
      return 'mẫu lặp không hợp lệ';
    }
    const monthDay = a.monthly === true && isDate(a.first_date)
      ? (num(a.month_day) !== undefined && num(a.month_day)! >= 1 && num(a.month_day)! <= 31 ? num(a.month_day)! : dayOfMonth(a.first_date))
      : undefined;
    const shape = { cadence: 'weekly' as const, ...(monthDay !== undefined ? { monthDay } : everyWeeks > 1 ? { interval: everyWeeks } : {}) };
    // bản máy chủ cũ có thể gửi chuỗi không ngày kết thúc: dùng cùng mặc định với Trợ lý
    const until = a.until === undefined || a.until === null ? (isDate(a.first_date) ? defaultSeriesUntil(a.first_date, shape) : undefined) : a.until;
    if (!isDate(a.first_date) || !isDate(until) || a.first_date < today || until < a.first_date) return 'khoảng ngày không hợp lệ';
    if (!title || title.length > 120 || !duration || duration < 5 || duration > MAX_DURATION || start + duration > 1440) return 'thông tin chuỗi không hợp lệ';
    // hằng tháng: thứ chỉ để bản app cũ còn đọc được chuỗi (hiểu thành hằng tuần), mặc định là thứ của ngày đầu
    const weekdays = monthDay !== undefined && !Array.isArray(a.weekdays) ? [weekday(a.first_date)] : a.weekdays;
    if (!Array.isArray(weekdays) || !weekdays.length || weekdays.length > 7 ||
      !weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6)) return 'các thứ trong tuần không hợp lệ';
    // các buổi trùng người dùng muốn bỏ qua (skip_conflicts): chỉ nhận ngày hợp lệ trong khoảng của chuỗi
    const skipped = Array.isArray(a.skipped)
      ? [...new Set(a.skipped.filter((day): day is IsoDate => isDate(day) && day >= a.first_date! && day <= until))].sort().slice(0, 512)
      : [];
    const series: TaskSeries = {
      id: seriesId, title, duration, start, firstDate: a.first_date, until,
      labelId: data.labels.find(label => label.id === a.label_id)?.id ?? 'canhan',
      ...shape, weekdays: [...new Set<number>(weekdays)], skipped,
      ...(typeof remind === 'number' ? { remindBefore: remind } : {}),
    };
    if (!firstRepeatDate(series)) return 'không có buổi nào trong khoảng đã chọn';
    next = createSeries(data, series);
  } else {
    if (!isDate(a.date) || a.date < today || !isDate(a.source_date)) return 'ngày dời không hợp lệ';
    const expanded = extendRepeatingTasks(data, a.source_date, a.source_date);
    const task = expanded.tasks.find(t => t.id === a.task_id);
    const source = expanded.taskSeries?.find(s => s.id === a.source_series_id);
    if (!source || !task || task.repeatSeriesId !== source.id || task.repeatOn !== a.source_date ||
      task.status !== 'scheduled' || task.date !== a.original_date || task.start !== a.original_start ||
      source.duration !== a.duration || (source.until ?? null) !== (a.until ?? null) || source.firstDate !== a.source_first_date ||
      (source.start ?? null) !== (a.source_start ?? null) || !sameRepeatShape(source, a) ||
      JSON.stringify(source.weekdays ?? null) !== JSON.stringify(a.source_weekdays ?? null)) return 'chuỗi hoặc buổi được chọn đã thay đổi';
    if (start + source.duration > 1440) return 'ngoài khung giờ';
    next = moveSeriesFrom(expanded, task.id, a.date, start, seriesId);
    if (next === expanded) {
      const issue = moveSeriesIssue(expanded, task.id, a.date, start);
      return issue ? issue.charAt(0).toLowerCase() + issue.slice(1).replace(/\.$/, '') : 'không thể dời chuỗi đến ngày đã chọn';
    }
  }
  // dời sang một thứ chuỗi đã có thì gộp: chỉ còn chuỗi giữ lại, không có chuỗi mới
  const series = next.taskSeries?.find(s => s.id === seriesId) ?? next.taskSeries?.find(s => s.id === seriesId + ':keep');
  if (!series || next === data) return 'không thể tạo chuỗi';
  // người dùng chủ động chọn lịch lặp và tự tích đề xuất có cờ trùng giờ: các buổi đã báo trùng được chấp nhận
  if (a.conflicts_all === true && Array.isArray(a.conflicts) && a.conflicts.length) return next;
  return firstSeriesConflict(next, series, busy, flaggedDates(a)) ?? next;
}

/** Ngày của các buổi trùng máy chủ đã báo (người dùng tự tích đề xuất có cờ trùng giờ). */
function flaggedDates(a: Record<string, unknown>): Set<string> {
  return new Set(
    (Array.isArray(a.conflicts) ? a.conflicts : []).flatMap((c) => (c && typeof c === 'object' && isDate((c as { date?: unknown }).date) ? [(c as { date: string }).date] : [])),
  );
}

/**
 * Sửa hay dừng cả chuỗi từ from_date (update_series). Điều kiện tiên quyết: chuỗi còn đúng như lúc Trợ lý đọc (source_*).
 * Thời lượng dài hơn thì kiểm trùng giờ các buổi như khi tạo chuỗi; chỗ trùng máy chủ đã báo được chấp nhận.
 */
function applyUpdateSeries(data: AppData, op: AgentOp, today: IsoDate, makeId: () => string, busy: readonly BusyBlock[]): AppData | string {
  const a = op.args;
  const source = data.taskSeries?.find((s) => s.id === a.series_id);
  if (!source || source.title !== a.source_title || source.duration !== a.source_duration || source.labelId !== a.source_label_id
    || source.firstDate !== a.source_first_date || (source.until ?? null) !== (a.source_until ?? null)
    || (source.start ?? null) !== (a.source_start ?? null) || !sameRepeatShape(source, a)
    || (validRemind(source.remindBefore) ?? null) !== (num(a.source_remind_before) ?? null)
    || JSON.stringify(source.weekdays ?? null) !== JSON.stringify(a.source_weekdays ?? null)) return 'chuỗi đã thay đổi từ lúc Trợ lý đọc';
  const edits = ['title', 'duration', 'label_id', 'until', 'remind_before'].filter((k) => a[k] !== undefined && a[k] !== null);
  if (a.skip_dates !== undefined && a.skip_dates !== null) {
    // nghỉ các buổi là một đề xuất riêng: máy chủ đã bỏ các trường gửi lại đúng giá trị hiện tại, còn trường nào là sửa thật
    if (a.stop === true || edits.length) return 'đề xuất gộp nhiều thao tác';
    const ranges = skipRanges(a.skip_dates, today);
    if (typeof ranges === 'string') return ranges;
    const next = skipSeriesDates(data, source.id, ranges);
    if (next === data) return 'chuỗi không còn buổi nào trong những ngày nghỉ';
    if ((next.taskSeries?.find((s) => s.id === source.id)?.skipped.length ?? 0) > MAX_SKIPPED) return 'chuỗi đã bỏ quá nhiều buổi';
    return next;
  }
  if (!isDate(a.from_date) || a.from_date < today) return 'ngày áp dụng không hợp lệ';
  const from = a.from_date;
  if (a.stop === true) {
    if (edits.length) return 'đề xuất gộp nhiều thao tác';
    const next = stopSeriesFrom(data, source.id, from);
    return next === data ? 'không thể dừng chuỗi từ ngày đã chọn' : next;
  }
  const change: SeriesChange = {};
  if (a.title !== undefined && a.title !== null) {
    const title = str(a.title)?.replace(/\s+/g, ' ').trim();
    if (!title || title.length > 120) return 'tên chuỗi không hợp lệ';
    change.title = title;
  }
  if (a.duration !== undefined && a.duration !== null) {
    const dur = num(a.duration);
    if (dur === undefined || dur < 5 || dur > MAX_DURATION) return 'thời lượng không hợp lệ';
    if (source.start !== undefined && source.start + dur > 1440) return 'ngoài khung giờ';
    change.duration = dur;
  }
  if (a.label_id !== undefined && a.label_id !== null) {
    if (!data.labels.some((l) => l.id === a.label_id)) return 'nhãn không hợp lệ';
    change.labelId = a.label_id as string;
  }
  if (a.until !== undefined && a.until !== null) {
    if (a.until === '') change.until = null;
    else if (isDate(a.until) && a.until >= from) change.until = a.until;
    else return 'ngày kết thúc không hợp lệ';
  }
  const remind = remindArg(a.remind_before);
  if (remind === 'bad') return 'số phút nhắc trước không hợp lệ';
  if (remind !== undefined) change.remindBefore = remind;
  const branchId = makeId();
  const next = updateSeriesFrom(data, source.id, from, change, branchId);
  if (next === data) return 'chưa có thay đổi nào';
  if (change.duration !== undefined && change.duration > source.duration && source.start !== undefined
    && !(a.conflicts_all === true && Array.isArray(a.conflicts) && a.conflicts.length)) {
    const series = next.taskSeries?.find((s) => s.id === branchId) ?? next.taskSeries?.find((s) => s.id === source.id);
    const clash = series ? firstSeriesConflict(next, series, busy, flaggedDates(a)) : undefined;
    if (clash) return clash;
  }
  return next;
}

/** Trần ngày bỏ qua của một chuỗi (khớp max_length của skipped ở agent/app/schemas.py và kiểm ảnh chụp ở agentClient). */
const MAX_SKIPPED = 512;
/** Trần mục và tổng số ngày nghỉ của một đề xuất (khớp MAX_SKIP_ITEMS, MAX_SKIP_DAYS ở agent/app/tools.py). */
const MAX_SKIP_ITEMS = 8;
const MAX_SKIP_DAYS = 120;

/**
 * Khoảng nghỉ của đề xuất update_series (skip_dates: "YYYY-MM-DD" hoặc "YYYY-MM-DD/YYYY-MM-DD", gồm hai đầu), cắt bỏ phần đã
 * qua (thẻ duyệt muộn: buổi đã qua giữ nguyên). Sai dạng, quá dài hay đã qua hết thì trả lý do.
 */
function skipRanges(v: unknown, today: IsoDate): Array<[IsoDate, IsoDate]> | string {
  if (!Array.isArray(v) || !v.length || v.length > MAX_SKIP_ITEMS) return 'ngày nghỉ không hợp lệ';
  const out: Array<[IsoDate, IsoDate]> = [];
  let days = 0;
  for (const item of v) {
    const m = typeof item === 'string' ? /^(\d{4}-\d{2}-\d{2})(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(item) : null;
    const from = m?.[1];
    const to = m?.[2] ?? from;
    if (!isDate(from) || !isDate(to) || to < from) return 'ngày nghỉ không hợp lệ';
    days += Math.round((fromIso(to).getTime() - fromIso(from).getTime()) / 86_400_000) + 1;
    if (to >= today) out.push([from < today ? today : from, to]);
  }
  if (days > MAX_SKIP_DAYS) return 'khoảng nghỉ quá dài';
  return out.length ? out : 'những ngày nghỉ đã qua';
}

/** Độ dài tối đa tên nhãn mới Trợ lý đề xuất (khớp MAX_LABEL_NAME ở agent/app/tools.py). */
export const MAX_NEW_LABEL = 30;

/**
 * Nhãn mới (new_label) của đề xuất thêm việc / chuỗi: nhãn đã có cùng tên (bỏ dấu, hoa thường, kể cả nhãn vừa tạo cho đề xuất
 * trước trong cùng thẻ) thì dùng lại, không thì tạo nhãn với màu gợi ý chưa dùng. Không có new_label thì undefined.
 */
function resolveNewLabel(labels: Label[], value: unknown, makeId: () => string): { id: string; labels: Label[] } | 'bad' | undefined {
  if (value === undefined || value === null) return undefined;
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > MAX_NEW_LABEL || !foldName(name)) return 'bad';
  const same = labels.find((l) => foldName(l.name) === foldName(name));
  if (same) return { id: same.id, labels };
  const label: Label = { id: 'l' + makeId(), name, color: nextLabelColor(labels) };
  return { id: label.id, labels: [...labels, label] };
}

/**
 * Áp các đề xuất đã duyệt lên dữ liệu hiện tại. App là nơi quyết định cuối: dữ liệu có thể đã đổi từ lúc Trợ lý đọc,
 * nên mỗi đề xuất được kiểm lại; cái nào không còn hợp lệ thì bỏ kèm lý do, phần còn lại vẫn áp.
 */
const VIRTUAL_ID = /^(.+):\d{4}-\d{2}-\d{2}$/;

/**
 * peer_ids: các việc chưa xong cùng tên với việc được chọn lúc Trợ lý đọc (máy chủ chỉ chọn một trong số đó khi có bằng chứng).
 * Tập việc cùng tên lúc duyệt (đầu lô) khác tập đó thì lựa chọn không còn chắc đúng việc: từ chối, không đoán lại.
 * Buổi lặp ảo (id "chuỗi:ngày" chưa có bản ghi) không có trong dữ liệu app nên không so.
 */
export function peersChanged(d: AppData, a: AgentOp['args']): boolean {
  if (!Array.isArray(a.peer_ids) || typeof a.task_id !== 'string') return false;
  const id = a.task_id;
  const real = new Set(d.tasks.map(t => t.id));
  const isVirtual = (x: string) => !real.has(x) && Boolean(d.taskSeries?.some(s => s.id === VIRTUAL_ID.exec(x)?.[1]));
  const target = d.tasks.find(t => t.id === id);
  const title = target?.title ?? (typeof a.title === 'string' ? a.title : undefined);
  if (title === undefined) return false;
  const key = taskNameKey(title);
  const now = d.tasks.filter(t => t.id !== id && t.status !== 'done' && taskNameKey(t.title) === key).map(t => t.id).sort();
  const then = a.peer_ids.filter((x): x is string => typeof x === 'string' && x !== id && !isVirtual(x)).sort();
  return now.length !== then.length || now.some((x, i) => x !== then[i]);
}

export function applyOps(d: AppData, ops: AgentOp[], today: IsoDate, makeId: () => string, busy: readonly BusyBlock[] = [], currentMinute = 0, checkReviewedLoad = false,
  onEffect?: (op: AgentOp, before: AppData, after: AppData) => void,
): { data: AppData; results: OpResult[] } {
  const conflict = selectionConflict(ops, new Set(ops.map(op => op.id)), d.labels);
  if (conflict) return { data: d, results: ops.map(op => ({ op, ok: false, reason: conflict })) };
  let tasks = d.tasks;
  let taskSeries = d.taskSeries;
  let memories = d.memories;
  let labels = d.labels;
  const results: OpResult[] = [];
  const added = new Set<string>();
  const cur = (): AppData => ({ ...d, labels, tasks, memories, ...(taskSeries ? { taskSeries } : {}) });
  /**
   * Buổi lặp ảo (id "chuỗi:ngày") chưa có bản ghi thật; tạo bản ghi cho ngày đó trước khi tìm việc.
   * Trả về danh sách việc để tìm và sửa; việc thường thì giữ nguyên.
   */
  const withOccurrence = (id: string | undefined, sourceDate?: unknown): Task[] => {
    const match = id ? /^(.+):(\d{4}-\d{2}-\d{2})$/.exec(id) : null;
    const date = isDate(sourceDate) ? sourceDate : match && isDate(match[2]) && taskSeries?.some((s) => s.id === match[1]) ? match[2] : undefined;
    return date ? extendRepeatingTasks(cur(), date, date).tasks : tasks;
  };
  for (const op of ops) {
    const a = op.args;
    const fail = (reason: string) => results.push({ op, ok: false, reason });
    const before = onEffect ? cur() : undefined;
    const succeed = () => {
      if (before) onEffect?.(op, before, cur());
      results.push({ op, ok: true });
    };
    const loadChanged = (date: IsoDate, duration: number) => checkReviewedLoad
      && prospectiveLoad(cur(), busy, date, duration, a.task_id) > Math.max(600, num(a.over_capacity) ?? 0);

    if ((op.type === 'schedule' || op.type === 'move' || op.type === 'add_task' || op.type === 'move_series')
      && a.date === today && typeof a.start === 'number' && a.start < currentMinute) {
      fail('giờ bắt đầu đã qua, cần chọn lại giờ');
      continue;
    }
    if (peersChanged(d, a)) {
      fail('các việc cùng tên đã thay đổi từ lúc Trợ lý đọc, cần đề xuất lại');
      continue;
    }
    if (op.type === 'update_series' && a.stop && !a.include_finished_today && a.first_affected === today) {
      const task = tasks.find(t => t.repeatSeriesId === a.series_id && t.date === today && t.status !== 'done');
      const start = task?.start ?? num(a.source_start);
      if (start !== undefined && start + (task?.duration ?? num(a.source_duration) ?? 0) <= currentMinute) {
        fail('buổi đầu đã kết thúc từ lúc đề xuất, cần xem lại phạm vi dừng');
        continue;
      }
    }
    if (op.type === 'add_series' || op.type === 'move_series' || op.type === 'reschedule_series' || op.type === 'update_series') {
      const created = op.type === 'add_series' ? resolveNewLabel(labels, a.new_label, makeId) : undefined;
      if (created === 'bad') {
        fail('tên nhãn mới không hợp lệ');
        continue;
      }
      const base = created ? { ...cur(), labels: created.labels } : cur();
      const withLabel = created ? { ...op, args: { ...a, label_id: created.id } } : op;
      const next = op.type === 'update_series' ? applyUpdateSeries(base, op, today, makeId, busy) : applySeries(base, withLabel, today, makeId, busy);
      if (typeof next === 'string') fail(next);
      else {
        if ((op.type === 'add_series' || op.type === 'reschedule_series') && typeof a.start === 'number' && a.start < currentMinute
          && next.taskSeries?.some(s => !base.taskSeries?.some(old => old.id === s.id) && s.start === a.start
            && repeatDates(s, today, today).length > 0)) {
          fail('buổi đầu đã qua giờ bắt đầu, cần xem lại lịch lặp');
          continue;
        }
        tasks = next.tasks;
        taskSeries = next.taskSeries;
        labels = next.labels;
        succeed();
      }
      continue;
    }
    if (op.type === 'remember') {
      const text = str(a.text)?.trim().slice(0, 200);
      const rule = a.rule ? memoryRuleSchema.safeParse(a.rule) : null;
      const scope = memoryScope(a, labels);
      const replaces = str(a.replaces);
      const alias = str(a.alias);
      const taskId = str(a.task_id);
      if (alias && taskId) {
        const target = tasks.find(t => t.id === taskId);
        if (target && tasks.some(t => t.id !== taskId && t.status !== 'done' && taskNameKey(t.title) === taskNameKey(target.title))
          && !a.alias_disambiguated) {
          fail('có nhiều việc cùng tên, cần xác nhận ngày hoặc giờ trước khi lưu biệt danh');
          continue;
        }
      }
      if (alias && (!taskId || !tasks.some(t => t.id === taskId && t.status !== 'done')
        || memories.some(m => m.id !== replaces && m.alias && foldName(m.alias) === foldName(alias)))) {
        fail('biệt danh hoặc việc đã thay đổi');
        continue;
      }
      if (!text || !scope || (rule && !rule.success)) {
        fail('điều cần nhớ không hợp lệ');
        continue;
      }
      // điều cũ đã bị xóa trước khi duyệt thì việc "thay" coi như xong, vẫn ghi điều mới
      const rest = replaces ? memories.filter((m) => m.id !== replaces) : memories;
      if (rest.some(m => m.text.toLowerCase() === text.toLowerCase() && m.validFrom === scope.validFrom
        && m.validUntil === scope.validUntil && m.labelId === scope.labelId)) {
        fail('đã nhớ điều này rồi');
        continue;
      }
      if (rest.length >= MAX_MEMORIES) {
        fail(`đã nhớ đủ ${MAX_MEMORIES} điều, xóa bớt trong Cài đặt`);
        continue;
      }
      const mem: Memory = {
        id: 'm' + makeId(),
        text,
        kind: rule?.success ? 'rule' : 'pref',
        ...(alias && taskId ? { alias, taskId } : {}),
        ...(rule?.success ? { rule: rule.data } : {}),
        ...scope,
        createdAt: today,
      };
      memories = [...rest, mem];
      succeed();
      continue;
    }
    if (op.type === 'forget') {
      const id = str(a.memory_id);
      if (!memories.some((m) => m.id === id)) {
        fail('điều này không còn trong trí nhớ');
        continue;
      }
      memories = memories.filter((m) => m.id !== id);
      succeed();
      continue;
    }
    if (op.type === 'add_task') {
      const title = str(a.title)?.trim().slice(0, 120);
      const duration = a.duration === undefined ? 30 : num(a.duration);
      if (!title || duration === undefined || duration <= 0 || duration > MAX_DURATION) {
        fail('thông tin việc không hợp lệ');
        continue;
      }
      if (a.date !== undefined && a.date !== null && !isDate(a.date)) {
        fail('ngày giờ không hợp lệ');
        continue;
      }
      const date = isDate(a.date) ? a.date : undefined;
      if (a.start !== undefined && a.start !== null && (!date || num(a.start) === undefined)) {
        fail('ngày giờ không hợp lệ');
        continue;
      }
      if (a.due !== undefined && a.due !== null && !isDate(a.due)) {
        fail('hạn chót không hợp lệ');
        continue;
      }
      const nameKey = taskNameKey(title);
      const existing = d.tasks.find(t => t.status !== 'done' && !(t.status === 'scheduled' && t.date && t.date < today)
        && taskNameKey(t.title) === nameKey);
      if (existing && a.duplicate_ok !== true) {
        fail(`đã có việc “${existing.title}”, cần xác nhận trước khi thêm bản khác`);
        continue;
      }
      const draftKey = JSON.stringify([nameKey, date]);
      if (added.has(draftKey)) {
        fail('đã thêm việc cùng tên và ngày trong nhóm này');
        continue;
      }
      const start = date ? num(a.start) : undefined;
      if (date && start === undefined && date < today) {
        fail('ngày đã qua');
        continue;
      }
      if (date && start !== undefined) {
        if (loadChanged(date, duration)) {
          fail('tải ngày vượt mức đã xem trên thẻ, cần đề xuất lại');
          continue;
        }
        const err = slotError(cur(), date, start, duration, today, busy, undefined, flaggedTitles(a));
        if (err) {
          fail(err);
          continue;
        }
      }
      const remind = remindArg(a.remind_before);
      if (remind === 'bad') {
        fail('số phút nhắc trước không hợp lệ');
        continue;
      }
      const created = resolveNewLabel(labels, a.new_label, makeId);
      if (created === 'bad') {
        fail('tên nhãn mới không hợp lệ');
        continue;
      }
      if (created) labels = created.labels;
      const labelId = created ? created.id : labels.some((l) => l.id === a.label_id) ? (a.label_id as string) : 'canhan';
      const task: Task = {
        id: makeId(),
        title,
        labelId,
        duration,
        status: date ? 'scheduled' : 'inbox',
        createdAt: today,
        ...(date ? { date } : {}),
        ...(start !== undefined ? { start } : {}),
        ...(isDate(a.due) ? { due: a.due } : {}),
        ...(typeof remind === 'number' ? { remindBefore: remind } : {}),
      };
      added.add(draftKey);
      tasks = [task, ...tasks];
      succeed();
      continue;
    }
    if (op.type === 'update_task') {
      const id = str(a.task_id);
      const base = withOccurrence(id);
      const t = base.find((x) => x.id === id);
      if (!t) {
        fail('việc không còn nữa');
        continue;
      }
      if (t.status === 'done' && a.discard !== 'task') {
        fail('việc đã xong');
        continue;
      }
      // điều kiện tiên quyết: việc phải còn như lúc Trợ lý đọc (thẻ cũ duyệt muộn không ghi đè thay đổi người dùng đã làm)
      if (!sameAsOriginal(t, a.original)) {
        fail('việc đã thay đổi từ lúc Trợ lý đọc');
        continue;
      }
      if (a.clear_time === true || a.discard != null) {
        if (!a.original || typeof a.original !== 'object' || !('date' in a.original) || !('start' in a.original)
          || ['status', 'duration', 'due', 'label_id', 'urgent', 'title', 'remind_before'].some((key) => a[key] != null)) {
          fail('đề xuất thiếu dữ liệu đối chiếu hoặc gộp nhiều thao tác');
          continue;
        }
      }
      if (a.discard != null) {
        const series = taskSeries?.find((item) => item.id === t.repeatSeriesId);
        if (a.clear_time === true || (a.discard === 'task' ? Boolean(t.repeatSeriesId)
          : a.discard !== 'occurrence' || !series || !t.repeatOn || a.source_series_id !== series.id || a.source_date !== t.repeatOn)
          || results.some((item) => item.ok && item.op.type === 'update_task' && item.op.args.discard != null)) {
          fail('phạm vi xóa hoặc bỏ buổi không hợp lệ');
          continue;
        }
        tasks = base.filter((item) => item.id !== id);
        if (series && t.repeatOn) {
          const occurrenceDay = t.repeatOn;
          taskSeries = taskSeries?.map((item) => item.id === series.id
            ? { ...item, skipped: [...new Set([...item.skipped, occurrenceDay])] } : item);
        }
        succeed();
        continue;
      }
      const next: Task = { ...t };
      let changed = false;

      if (a.clear_time === true) {
        if (a.status != null || t.status !== 'scheduled' || !t.date || t.start === undefined || t.repeatSeriesId) {
          fail('chỉ bỏ giờ, giữ ngày cho việc có giờ và không lặp');
          continue;
        }
        delete next.start;
        changed = true;
      }

      if (a.title !== undefined && a.title !== null) {
        const cleaned = str(a.title)?.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!cleaned) {
          fail('tên việc không hợp lệ');
          continue;
        }
        if (cleaned !== t.title) {
          next.title = cleaned;
          changed = true;
        }
      }

      if (a.duration !== undefined && a.duration !== null) {
        const dur = num(a.duration);
        if (dur === undefined || dur < 5 || dur > MAX_DURATION) {
          fail('thời lượng không hợp lệ');
          continue;
        }
        if (dur !== t.duration) {
          next.duration = dur;
          changed = true;
        }
      }

      if (a.due !== undefined && a.due !== null) {
        if (a.due === '') {
          if (t.due !== undefined) {
            delete next.due;
            delete next.dueTime;
            changed = true;
          }
        } else if (isDate(a.due)) {
          if (a.due !== t.due) {
            next.due = a.due;
            changed = true;
          }
        } else {
          fail('hạn chót không hợp lệ');
          continue;
        }
      }

      if (a.label_id !== undefined && a.label_id !== null) {
        if (typeof a.label_id !== 'string' || !d.labels.some((l) => l.id === a.label_id)) {
          fail('nhãn không hợp lệ');
          continue;
        }
        if (a.label_id !== t.labelId) {
          next.labelId = a.label_id;
          changed = true;
        }
      }

      if (a.urgent !== undefined && a.urgent !== null) {
        if (typeof a.urgent !== 'boolean') {
          fail('trạng thái gấp không hợp lệ');
          continue;
        }
        if (a.urgent !== Boolean(t.urgent)) {
          if (a.urgent) next.urgent = true;
          else delete next.urgent;
          changed = true;
        }
      }

      const remind = remindArg(a.remind_before);
      if (remind === 'bad') {
        fail('số phút nhắc trước không hợp lệ');
        continue;
      }
      if (remind !== undefined && (remind ?? undefined) !== validRemind(t.remindBefore)) {
        if (remind === null) delete next.remindBefore;
        else next.remindBefore = remind;
        changed = true;
      }

      if (a.status !== undefined && a.status !== null) {
        if (a.status !== 'later' && a.status !== 'inbox') {
          fail('trạng thái mới không hợp lệ');
          continue;
        }
        if (a.status !== t.status) {
          next.status = a.status;
          delete next.date;
          delete next.start;
          changed = true;
        }
      }

      if (!changed) {
        fail('chưa có thay đổi nào');
        continue;
      }

      if (next.status === 'scheduled' && next.date && next.start !== undefined && next.duration > t.duration) {
        if (loadChanged(next.date, next.duration)) {
          fail('tải ngày vượt mức đã xem trên thẻ, cần đề xuất lại');
          continue;
        }
        if (lateWithoutApproval(next, next.date, next.start, a)) {
          fail('thời lượng mới vượt hạn chót, cần xem lại');
          continue;
        }
        if (next.start + next.duration > 1440) {
          fail('ngoài khung giờ');
          continue;
        }
        const allowed = flaggedTitles(a);
        const candidates = [...eventsOf(base, next.date).filter((e) => e.id !== t.id), ...busyEventsOn(busy, next.date)];
        const clash = candidates.find((e) => overlaps(e, { start: next.start!, duration: next.duration }) && !allowed.has(norm(e.title)));
        if (clash) {
          fail(`trùng giờ với “${clash.title}”`);
          continue;
        }
      }

      tasks = base.map((x) => (x.id === t.id ? next : x));
      succeed();
      continue;
    }
    if (op.type !== 'complete' && op.type !== 'schedule' && op.type !== 'move') {
      fail('loại đề xuất không hợp lệ');
      continue;
    }
    const id = str(a.task_id);
    const available = withOccurrence(id, op.type === 'move' && a.source_series_id ? a.source_date : undefined);
    const t = available.find((x) => x.id === id);
    if (!t) {
      fail('việc không còn nữa');
      continue;
    }
    if (t.status === 'done') {
      fail('việc đã xong');
      continue;
    }
    if (op.type === 'complete') {
      // điều kiện tiên quyết như dời: việc còn ở ngày giờ lúc Trợ lý đọc (giữa các việc cùng tên đây là dấu nhận ra đúng việc)
      if ('original_date' in a && ((t.date ?? null) !== (a.original_date ?? null) || (t.start ?? null) !== (a.original_start ?? null))) {
        fail('việc đã được dời từ lúc Trợ lý đọc');
        continue;
      }
      tasks = available.map((x) => (x.id === t.id ? { ...x, status: 'done' as const } : x));
      succeed();
      continue;
    }
    const date = a.date;
    const start = num(a.start);
    if (!isDate(date) || start === undefined) {
      fail('ngày giờ không hợp lệ');
      continue;
    }
    if (op.type === 'schedule' && t.status === 'scheduled' && t.start !== undefined) {
      fail('việc đã được xếp giờ khác');
      continue;
    }
    // điều kiện tiên quyết của dời: việc còn ở ngày giờ lúc Trợ lý đọc (thẻ cũ duyệt muộn không lặng lẽ dời về giờ cũ)
    if (op.type === 'move' && 'original_date' in a && ((t.date ?? null) !== (a.original_date ?? null) || (t.start ?? null) !== (a.original_start ?? null))) {
      fail('việc đã được dời từ lúc Trợ lý đọc');
      continue;
    }
    if ((typeof a.duration === 'number' && t.duration !== a.duration) || (typeof a.title === 'string' && t.title !== a.title)) {
      fail('tên hoặc thời lượng việc đã đổi từ lúc Trợ lý đọc');
      continue;
    }
    if (loadChanged(date, t.duration)) {
      fail('tải ngày vượt mức đã xem trên thẻ, cần đề xuất lại');
      continue;
    }
    if (lateWithoutApproval(t, date, start, a)) {
      fail('hạn chót đã thay đổi, cần xem lại');
      continue;
    }
    const err = slotError({ ...cur(), tasks: available }, date, start, t.duration, today, busy, t.id, flaggedTitles(a));
    if (err) {
      fail(err);
      continue;
    }
    tasks = available.map((x) => (x.id === t.id ? { ...x, status: 'scheduled' as const, date, start } : x));
    succeed();
  }
  return { data: cur(), results };
}

/** Cờ máy chủ gắn để hiển thị (không phải nội dung thay đổi): bỏ khi so hai đề xuất. Khớp FLAG_KEYS ở agent/app/tools.py. */
const DISPLAY_ARGS = new Set(['after_due', 'breaks_rule', 'conflicts', 'conflicts_all', 'over_capacity', 'off_hours', 'long_duration', 'user_specified', 'recheck']);

const ORIGINAL_FIELDS: Record<string, keyof Task> = {
  status: 'status', date: 'date', start: 'start', duration: 'duration', due: 'due', title: 'title', label_id: 'labelId', urgent: 'urgent', due_time: 'dueTime', remind_before: 'remindBefore',
};

/** Việc còn đúng các giá trị máy chủ ghi lại lúc đề xuất (bản máy chủ cũ không gửi `original` thì bỏ qua). */
function sameAsOriginal(t: Task, original: unknown): boolean {
  if (!original || typeof original !== 'object') return true;
  return Object.entries(original as Record<string, unknown>).every(([k, v]) => {
    const field = ORIGINAL_FIELDS[k];
    if (!field) return true;
    const now = t[field];
    if (k === 'urgent') return Boolean(now) === Boolean(v);
    return (now ?? null) === (v ?? null);
  });
}

/** Khóa so trùng của một đề xuất: cùng loại và cùng tham số (chuẩn hóa thứ tự khóa, khoảng trắng và hoa thường của chữ). */
export function opKey(op: AgentOp): string {
  const norm = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim().toLowerCase();
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return Object.fromEntries(Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== null).sort().map((k) => [k, norm(o[k])]));
    }
    return v;
  };
  const args = Object.fromEntries(Object.entries(op.args).filter(([k]) => !DISPLAY_ARGS.has(k)));
  return op.type + ':' + JSON.stringify(norm(args));
}

export const ALREADY_APPLIED = 'đã áp ở đề xuất trước';

/**
 * Người dùng bổ sung khi thẻ cũ chưa duyệt thì Trợ lý đề xuất lại cả mục cũ ở thẻ mới. Nếu thẻ cũ vẫn được duyệt sau đó,
 * mục trùng hệt một đề xuất đã áp ở thẻ trước không được áp lần hai (tránh tạo bản sao việc hay chuỗi).
 */
export function splitAlreadyApplied(ops: AgentOp[], appliedBefore: readonly AgentOp[]): { fresh: AgentOp[]; repeats: OpResult[] } {
  const seen = new Set(appliedBefore.map(opKey));
  const fresh: AgentOp[] = [];
  const repeats: OpResult[] = [];
  for (const op of ops) {
    if (seen.has(opKey(op))) repeats.push({ op, ok: false, reason: ALREADY_APPLIED });
    else fresh.push(op);
  }
  return { fresh, repeats };
}

/** Chuẩn hóa tên để so: bỏ dấu, chữ thường, gộp khoảng trắng ("Gọi  Mẹ" và "goi me" là một). */
function foldName(v: unknown): string {
  return typeof v === 'string'
    ? v.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').replace(/\s+/g, ' ').trim().toLowerCase()
    : '';
}

/**
 * Thực thể mà một đề xuất đụng tới: cùng việc (task_id), cùng chuỗi, cùng điều nhớ, hoặc cùng loại thêm mới với tên chuẩn hóa.
 * Hai thẻ có đề xuất chung thực thể thì thẻ mới thay mục đó ở thẻ cũ.
 */
export function entityKeys(op: AgentOp): string[] {
  const a = op.args;
  const keys: string[] = [];
  if (typeof a.task_id === 'string') keys.push(`task:${a.task_id}`);
  const series = op.type === 'reschedule_series' || op.type === 'update_series' ? a.series_id : op.type === 'move_series' ? a.source_series_id : undefined;
  if (typeof series === 'string') keys.push(`series:${series}`);
  // Theo tên, kể cả chuỗi cùng tên khác thứ: khi sửa kế hoạch chưa duyệt, Trợ lý đề xuất lại MỌI mục còn muốn (xem lời nhắc),
  // nên thẻ mới luôn chứa đủ các chuỗi cùng tên. Khóa theo cả thứ thì đổi thứ một chuỗi sẽ để sót bản cũ, duyệt cả hai thành trùng.
  if ((op.type === 'add_task' || op.type === 'add_series') && foldName(a.title)) keys.push(`${op.type}:${foldName(a.title)}`);
  if (op.type === 'remember' && foldName(a.text)) keys.push(`remember:${foldName(a.text)}`);
  const memoryId = op.type === 'forget' ? a.memory_id : op.type === 'remember' ? a.replaces : undefined;
  if (typeof memoryId === 'string' && memoryId) keys.push(`memory:${memoryId}`);
  return keys;
}

export const SUPERSEDED = 'đã thay bằng đề xuất mới bên dưới';
export const WITHDRAWN = 'Trợ lý đã rút lại theo yêu cầu của bạn';
export const APPLIED_MEANWHILE = 'mục cùng việc đã được áp ở thẻ trước trong lúc Trợ lý trả lời';

/** Khóa theo id thật (việc, chuỗi, điều nhớ); còn lại là khóa theo tên chuẩn hóa của mục thêm mới. */
const isIdKey = (k: string) => k.startsWith('task:') || k.startsWith('series:') || k.startsWith('memory:');

/**
 * Mục nào trong `ops` đụng cùng thực thể với một đề xuất trong `others`. Khớp theo tên (việc hay chuỗi thêm mới, điều nhớ)
 * chỉ tính khi `byName` (thẻ mới đến ngay lượt kế tiếp, tức là người dùng đang bổ sung hay sửa chính thẻ đó); lượt xa hơn
 * thì chỉ khớp theo id, để thêm một việc cùng tên ở chuyện khác không khóa nhầm mục cũ.
 */
export function sharedEntity(ops: readonly AgentOp[], others: readonly AgentOp[], byName = true): string[] {
  const keys = new Set(others.flatMap(entityKeys).filter((k) => byName || isIdKey(k)));
  return ops.filter((o) => entityKeys(o).some((k) => keys.has(k))).map((o) => o.id);
}
