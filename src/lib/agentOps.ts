import { GRID_START, eventsOf, overlaps } from './calendar';
import { addDays, fmtClock, fmtDateShort, fromIso, toIso, weekday, type IsoDate } from './time';
import type { AgentOp } from './agentClient';
import { MAX_MEMORIES, memoryRuleSchema, type AppData, type Label, type Memory, type Task, type TaskSeries } from '../store/types';
import { snapshotVersion, taskNameKey } from './agentSnapshot';
import { foldName } from './fold';
import { cutText, storedValue } from './text';
import { nextLabelColor } from '../store/labelColors';
import {
  clashesAt, createSeries, dayOfMonth, defaultSeriesUntil, extendRepeatingTasks, followsSeriesTemplate, isTaskInActiveSeries, moveSeriesFrom, moveSeriesIssue, recurrenceConflict,
  recurrenceConflicts, repeatDates, rescheduleSeriesFrom, seriesInterval, seriesMonthDay, skipSeriesDates, stopSeriesFrom, updateSeriesFrom, validRemind,
  type SeriesChange,
} from '../store/repeat';

/** Các việc, trừ bản ghi của buổi lặp còn đúng mẫu chuỗi: app tự tạo chúng theo khoảng Lịch đang xem. */
function withoutPlainSessions(data: AppData): Task[] {
  const series = new Map((data.taskSeries ?? []).map(s => [s.id, s]));
  return data.tasks.filter(t => {
    const s = t.repeatSeriesId ? series.get(t.repeatSeriesId) : undefined;
    return !(s && followsSeriesTemplate(t, s));
  });
}

/** Các dữ liệu làm thay đổi một ngoại lệ người dùng đã xem trên thẻ, hoặc thay đổi chính việc / chuỗi được chọn. */
export function reviewContext(data: AppData, op: AgentOp): string {
  const a = op.args;
  const seriesId = a.series_id ?? a.source_series_id;
  // buổi lặp còn đúng mẫu tính như chưa có bản ghi: app tự tạo các bản ghi này khi người dùng mở Lịch, dữ liệu không hề đổi
  const tasks = withoutPlainSessions(data);
  const target = a.task_id ? data.tasks.find(t => t.id === a.task_id) : undefined;
  const own = target && tasks.includes(target) ? target : undefined;
  const series = seriesId ? data.taskSeries?.find(s => s.id === seriesId) : undefined;
  const day = typeof a.date === 'string' ? a.date : target?.date ?? VIRTUAL_ID.exec(String(a.task_id ?? ''))?.[2];
  const isSeries = op.type.endsWith('_series');
  const affected = isSeries && seriesId ? tasks.filter(t => t.repeatSeriesId === seriesId
    && (!a.from_date || (t.repeatOn ?? '') >= String(a.from_date))) : [];
  const clashes = clashesOf(data, op).map(c => c.key);
  const rules = (day || isSeries) ? data.memories.filter(m => m.kind === 'rule') : [];
  const labelId = a.label_id ?? placeEdits(a).label_id;
  const label = typeof labelId === 'string' ? data.labels.find(l => l.id === labelId)?.name : undefined;
  const sameTitle = op.type === 'add_task' || op.type === 'add_series'
    ? [...tasks.filter(t => t.status !== 'done'), ...(data.taskSeries ?? [])]
      .filter(t => taskNameKey(t.title) === taskNameKey(String(a.title ?? target?.title ?? ""))).map(t => t.id).sort() : [];
  const start = num(a.start) ?? target?.start;
  const duration = num(a.set_duration) ?? num(a.duration) ?? target?.duration;
  const load = day && start !== undefined && duration !== undefined && ['move','schedule','add_task','update_task'].includes(op.type)
    ? prospectiveLoad(data, day, duration, a.task_id) : 0;
  return storedValue([own, series, affected, rules, clashes, label, sameTitle, load > 600 ? load : null]);
}

/** Vì sao một mục không còn đúng như lúc người dùng xem thẻ. `slot`: do giờ của mục, đổi giờ là duyệt được. */
export interface ReviewIssue { reason: string; slot?: true }

type Fields = Record<string, unknown>;
/** Trường không ảnh hưởng tới việc xếp lịch: sửa ghi chú không làm hỏng thẻ. Riêng xóa việc thì vẫn tính. */
const SIDE_FIELDS = ['moves', 'pinned', 'note', 'links', 'subtasks'];
const omit = (v: unknown, keys: readonly string[]) =>
  (v ? Object.fromEntries(Object.entries(v as Fields).filter(([k]) => !keys.includes(k))) : null);
/** Các phần tử của `now` chưa có lúc xem thẻ. */
const added = (was: unknown, now: unknown) => {
  const known = new Set((was as unknown[]).map(storedValue));
  return (now as unknown[]).filter(x => !known.has(storedValue(x)));
};

/** Việc đã đổi gì so với lúc xem thẻ. */
function taskChange(was: Fields | null, t: Task): string {
  if (t.status === 'done') return 'việc này đã làm xong';
  if (!was) return 'buổi này đã được sửa riêng';
  if (was.title !== t.title) return `việc này đã đổi tên thành “${t.title}”`;
  if (was.date !== t.date || was.start !== t.start || was.status !== t.status) {
    if (t.status !== 'scheduled' || !t.date) return 'việc này đã được đưa ra khỏi lịch';
    return `việc này đã chuyển sang ${fmtDateShort(t.date)}${t.start === undefined ? '' : ` ${fmtClock(t.start)}`}`;
  }
  if (was.duration !== t.duration) return `việc này đã đổi thành ${t.duration} phút`;
  return 'việc này vừa được sửa';
}

/**
 * Lý do mục không còn đúng như lúc người dùng xem thẻ (`seen` là reviewContext lúc đó), hoặc null. Lịch thoáng hơn thì vẫn đúng:
 * việc gây trùng đã xóa hay dời đi, ngày bớt bận, buổi khác của chuỗi đã bỏ. Mỗi mục chỉ xét những gì chính nó dựa vào.
 */
export function reviewIssue(seen: string, data: AppData, op: AgentOp): ReviewIssue | null {
  const now = reviewContext(data, op);
  if (seen === now) return null;
  const [own, series, affected, rules, clashes, label, sameTitle, load] = JSON.parse(now) as unknown[];
  const was = JSON.parse(seen) as unknown[];
  const a = op.args;
  const isSeries = op.type.endsWith('_series');

  const target = findTarget(data, op);
  if (typeof a.task_id === 'string' && !target) return { reason: 'việc này không còn trên lịch' };
  const side = a.discard != null ? ['moves', 'pinned'] : SIDE_FIELDS;
  if (target && storedValue(omit(was[0], side)) !== storedValue(omit(own, side))) return { reason: taskChange(was[0] as Fields | null, target) };

  // bỏ một buổi khác không đụng tới mục này; chuỗi kết thúc sớm mà buổi này còn thì cũng vậy
  const rule = isSeries ? ['skipped'] : ['skipped', 'until'];
  if (storedValue(omit(was[1], rule)) !== storedValue(omit(series, rule))) {
    return { reason: series ? `lịch lặp “${String((series as Fields).title)}” đã đổi` : 'lịch lặp này không còn nữa' };
  }
  if (added(was[2], affected).length) return { reason: 'có buổi của lịch lặp này vừa được sửa riêng' };
  if (added(was[3], rules).length) return { reason: 'bạn vừa đổi điều Nhịp nhớ về cách xếp lịch' };
  if (was[5] !== label) return { reason: 'nhãn của mục này đã đổi' };
  if (added(was[6], sameTitle).length) return { reason: `vừa có thêm “${String(a.title)}” trong lịch hoặc Hộp việc` };

  // thẻ lưu từ bản app cũ ghi chỗ trùng kiểu khác, không so được
  if (!Array.isArray(was[4])) return { reason: 'lịch đã đổi từ lúc Trợ lý đọc, cần đề xuất lại mục này', slot: true };
  if (added(was[4], clashes).length) {
    const known = new Set<unknown>(was[4]);
    const fresh = clashesOf(data, op).find(c => !known.has(c.key))!;
    return { reason: `${isSeries ? `buổi ${fmtDateShort(fresh.date)} ` : ''}trùng giờ với “${fresh.title}” vừa có trên lịch`, slot: true };
  }
  return (num(load) ?? 0) > (num(was[7]) ?? 0) ? { reason: 'ngày này vừa bận thêm, đã quá 10 giờ', slot: true } : null;
}

/** Việc hay buổi lặp mà mục nhắm tới, kể cả buổi chưa có bản ghi. */
export function findTarget(data: AppData, op: AgentOp): Task | undefined {
  const id = str(op.args.task_id);
  return id ? tasksWith(data, id).find(t => t.id === id) : undefined;
}

/** Các việc đang đè lên giờ của một mục có cờ trùng giờ (mục không có cờ thì lúc áp đã chặn mọi chỗ trùng). */
export function clashesOf(data: AppData, op: AgentOp): Array<{ key: string; title: string; date: IsoDate }> {
  const a = op.args;
  if (!Array.isArray(a.conflicts) || !a.conflicts.length) return [];
  const at = (d: AppData, date: IsoDate, start: number, duration: number, own?: string) =>
    clashesAt(d, date, start, duration, own).map(c => ({ key: `${c.id}|${date}|${c.start}|${c.duration}`, title: c.title, date }));
  if (op.type.endsWith('_series')) {
    let found: ReturnType<typeof at> = [];
    const collect = (next: AppData, series: TaskSeries) => {
      found = repeatDates(series, series.firstDate, addDays(series.firstDate, FULL_SCAN_DAYS)).flatMap(day => {
        const session = plainSession(next, series, day);
        return session ? at(next, day, series.start!, session.duration, session.id) : [];
      });
    };
    // soạn thử chuỗi để biết các buổi; ngày đã qua hay chưa thì lúc áp mới xét
    (op.type === 'update_series' ? applyUpdateSeries : applySeries)(data, op, '0000-01-01', () => 'xem-lai', collect);
    return found;
  }
  const id = str(a.task_id);
  const target = findTarget(data, op);
  const date = isDate(a.date) ? a.date : target?.date;
  const start = num(a.start) ?? target?.start;
  const duration = num(a.set_duration) ?? num(a.duration) ?? target?.duration;
  return date && start !== undefined && duration !== undefined ? at(data, date, start, duration, id) : [];
}

export function prospectiveLoad(data: AppData, day: IsoDate, duration: number, ignoreId: unknown): number {
  const events = eventsOf(extendRepeatingTasks(data, day, day).tasks, day).filter(e => e.id !== ignoreId);
  return events.reduce((minutes, event) => minutes + event.duration, duration);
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
/** Phần sửa việc (hạn, nhãn, tên, gấp, nhắc) đi kèm một đề xuất xếp hay dời; độ dài mới nằm ở set_duration. */
export const placeEdits = (a: AgentOp['args']): Args => (a.edits && typeof a.edits === 'object' && !Array.isArray(a.edits) ? a.edits as Args : {});
const PLACE_EDITS = ['due', 'label_id', 'urgent', 'title', 'remind_before'];
/** Hạn chót của việc sau khi áp đề xuất: đổi hạn giữ giờ hạn cũ, bỏ hạn bỏ cả giờ (như editedTask). */
export function dueAfter(t: Pick<Task, 'due' | 'dueTime'> | undefined, a: AgentOp['args']): Pick<Task, 'due' | 'dueTime'> {
  const due = placeEdits(a).due;
  if (due === '') return {};
  return { due: str(due) ?? t?.due, dueTime: t?.dueTime };
}
const isDate = (v: unknown): v is IsoDate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && toIso(fromIso(v)) === v;

export function memoryScope(a: AgentOp['args'], labels?: readonly Label[]): Pick<Memory, 'validFrom' | 'validUntil' | 'labelId'> | null {
  const { valid_from: validFrom, valid_until: validUntil, label_id: labelId } = a;
  if (validFrom == null && validUntil == null && labelId == null) return {};
  if ((validFrom != null && !isDate(validFrom)) || (validUntil != null && !isDate(validUntil))
    || (validFrom && validUntil && validFrom > validUntil)
    || (labelId != null && (typeof labelId !== 'string' || !labelId || (labels && !labels.some(l => l.id === labelId))))) return null;
  return { ...(validFrom ? { validFrom } : {}), ...(validUntil ? { validUntil } : {}), ...(labelId ? { labelId } : {}) };
}

/** Thời lượng tối đa: việc người dùng chỉ định dài tới hết lưới Lịch 0:00–24:00 (khớp MAX_DURATION ở agent/app/tools/base.py). */
export const MAX_DURATION = 1440 - GRID_START;

function lateWithoutApproval(t: Task, date: IsoDate, start: number, args: Record<string, unknown>): boolean {
  if (!t.due) return false;
  const late = date > t.due || (date === t.due && t.dueTime !== undefined && start + t.duration > t.dueTime);
  return late && (args.after_due !== t.due || (t.dueTime ?? null) !== (args.deadline_minute ?? null));
}

/** Tên chỗ trùng máy chủ đã gắn cờ (người dùng chủ động chọn giờ đó). */
function flaggedTitles(a: Record<string, unknown>): Set<string> {
  const list = Array.isArray(a.conflicts) ? a.conflicts : [];
  return new Set(list.flatMap((c) => (c && typeof c === 'object' && typeof (c as { title?: unknown }).title === 'string' ? [norm((c as { title: string }).title)] : [])));
}
const norm = (title: string) => title.trim().toLowerCase();

/**
 * Vi phạm thật (ngày đã qua, ngoài lưới Lịch) luôn bị từ chối. Trùng giờ chỉ được chấp nhận khi đúng các chỗ trùng máy chủ đã gắn
 * cờ lúc đề xuất (người dùng chủ động chọn và tự tích); chỗ trùng mới xuất hiện sau đó nghĩa là dữ liệu đã đổi.
 */
function slotError(d: AppData, date: IsoDate, start: number, duration: number, today: IsoDate, ignoreId?: string, allowed: Set<string> = new Set()): string | null {
  if (date < today) return 'ngày đã qua';
  if (start < GRID_START || start + duration > 1440) return 'ngoài khung giờ';
  const clash = recurrenceConflicts(d, date, start, duration, ignoreId).find((title) => !allowed.has(norm(title)));
  return clash ? `trùng giờ với “${clash}”` : null;
}

/** Chuỗi có mẫu cách tuần hay hằng tháng: kiểu trùng giờ không còn lặp lại sau mỗi 7 ngày. */
const isSpecial = (s: TaskSeries) => seriesInterval(s) > 1 || seriesMonthDay(s) !== undefined;
/** Quét trọn từng buổi trong chừng này ngày đầu của chuỗi khi có mẫu cách tuần / hằng tháng. */
const FULL_SCAN_DAYS = 800;

/** Buổi ngày `day` còn đúng chỗ của chuỗi; undefined khi người dùng đã dời, gỡ hay làm xong riêng buổi đó. */
function plainSession(data: AppData, series: TaskSeries, day: IsoDate): { id: string; duration: number } | undefined {
  const item = data.tasks.find(t => t.repeatSeriesId === series.id && t.repeatOn === day);
  if (item && (item.status !== 'scheduled' || item.date !== day || item.start !== series.start)) return undefined;
  return { id: item?.id ?? `${series.id}:${day}`, duration: item?.duration ?? series.duration };
}

/**
 * Buổi đầu tiên của chuỗi bị trùng giờ. Giữa hai mốc thay đổi, lịch hằng tuần lặp lại y hệt nên chỉ cần kiểm 7 ngày sau mỗi mốc.
 * Có chuỗi cách tuần / hằng tháng thì quét trọn FULL_SCAN_DAYS ngày đầu, rồi kiểm 12 tuần (bội chung của 1..4 tuần) sau mỗi mốc.
 */
function firstSeriesConflict(data: AppData, series: TaskSeries, allowedDates: ReadonlySet<string> = new Set()): string | undefined {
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
  const checked = new Set<string>();
  const ranges: Array<[IsoDate, IsoDate]> = special ? [[series.firstDate, addDays(series.firstDate, FULL_SCAN_DAYS)]] : [];
  for (const anchor of [...anchors].sort()) ranges.push([anchor, addDays(anchor, window)]);
  for (const [anchor, end] of ranges) {
    if (anchor < series.firstDate || (series.until && anchor > series.until)) continue;
    for (const day of repeatDates(series, anchor, end)) {
      if (checked.has(day) || allowedDates.has(day)) continue;
      checked.add(day);
      const session = plainSession(data, series, day);
      if (!session) continue;
      const conflict = recurrenceConflict(data, day, series.start!, session.duration, session.id);
      if (conflict) return `buổi ${fmtDateShort(day)} trùng giờ với “${conflict}”`;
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

/** Được gọi với dữ liệu sau khi áp và chuỗi vừa tạo hay đổi, trước khi xét trùng giờ. */
type OnSeries = (next: AppData, series: TaskSeries) => void;

function applySeries(data: AppData, op: AgentOp, today: IsoDate, makeId: () => string, onSeries?: OnSeries): AppData | string {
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
    if (!repeatDates(series, series.firstDate, until, 1).length) return 'không có buổi nào trong khoảng đã chọn';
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
  onSeries?.(next, series);
  // người dùng chủ động chọn lịch lặp và tự tích đề xuất có cờ trùng giờ: các buổi đã báo trùng được chấp nhận
  if (a.conflicts_all === true && Array.isArray(a.conflicts) && a.conflicts.length) return next;
  return firstSeriesConflict(next, series, flaggedDates(a)) ?? next;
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
function applyUpdateSeries(data: AppData, op: AgentOp, today: IsoDate, makeId: () => string, onSeries?: OnSeries): AppData | string {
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
  if (change.duration !== undefined && change.duration > source.duration && source.start !== undefined) {
    const series = next.taskSeries?.find((s) => s.id === branchId) ?? next.taskSeries?.find((s) => s.id === source.id);
    if (series) onSeries?.(next, series);
    if (a.conflicts_all === true && Array.isArray(a.conflicts) && a.conflicts.length) return next;
    const clash = series ? firstSeriesConflict(next, series, flaggedDates(a)) : undefined;
    if (clash) return clash;
  }
  return next;
}

/** Trần ngày bỏ qua của một chuỗi (khớp max_length của skipped ở agent/app/schemas.py và kiểm ảnh chụp ở agentClient). */
const MAX_SKIPPED = 512;
/** Trần mục và tổng số ngày nghỉ của một đề xuất (khớp MAX_SKIP_ITEMS, MAX_SKIP_DAYS ở agent/app/tools/series.py). */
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

/** Độ dài tối đa tên nhãn mới Trợ lý đề xuất (khớp MAX_LABEL_NAME ở agent/app/tools/base.py). */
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

/** Id của buổi lặp ảo (chưa có bản ghi thật): "chuỗi:ngày". */
const VIRTUAL_ID = /^(.+):(\d{4}-\d{2}-\d{2})$/;

/**
 * peer_ids: các việc chưa xong cùng tên với việc được chọn lúc Trợ lý đọc (máy chủ chỉ chọn một trong số đó khi có bằng chứng).
 * Lúc duyệt (đầu lô) có thêm việc cùng tên thì lựa chọn không còn chắc đúng việc: từ chối, không đoán lại. Bớt đi thì càng rõ.
 */
export function peersChanged(d: AppData, a: AgentOp['args']): boolean {
  if (!Array.isArray(a.peer_ids) || typeof a.task_id !== 'string') return false;
  const id = a.task_id;
  const target = d.tasks.find(t => t.id === id);
  // buổi lặp chưa có bản ghi: tên lúc Trợ lý đọc. a.title của đề xuất sửa là tên MỚI, không phải tên để so
  const read = (a.original as { title?: unknown } | undefined)?.title ?? d.taskSeries?.find(s => s.id === VIRTUAL_ID.exec(id)?.[1])?.title;
  const title = target?.title ?? read ?? a.title;
  if (typeof title !== 'string') return false;
  const key = taskNameKey(title);
  // các buổi khác của cùng chuỗi không phải việc khác: app tự tạo bản ghi của chúng khi mở Lịch
  const own = target?.repeatSeriesId ?? VIRTUAL_ID.exec(id)?.[1];
  const now = d.tasks.filter(t => t.id !== id && t.status !== 'done' && !(own && t.repeatSeriesId === own) && taskNameKey(t.title) === key).map(t => t.id);
  const then = new Set(a.peer_ids);
  return now.some(x => !then.has(x));
}

type Args = AgentOp['args'];

/** Một lần duyệt đang áp dở: dữ liệu tới hiện tại và những gì các đề xuất trước trong cùng lần duyệt đã làm. */
interface Batch {
  /** dữ liệu trước khi áp đề xuất nào */
  readonly before: AppData;
  data: AppData;
  readonly today: IsoDate;
  readonly currentMinute: number;
  readonly checkReviewedLoad: boolean;
  readonly makeId: () => string;
  /** việc đã thêm (tên, ngày, giờ) để không thêm hai bản giống hệt */
  readonly added: Set<string>;
}

/** Áp một đề xuất: trả dữ liệu mới, hoặc lý do không áp được. */
type Applied = AppData | string;

/**
 * Danh sách việc để tìm và sửa. Buổi lặp ảo chưa có bản ghi thật nên được tạo bản ghi cho ngày đó trước;
 * việc thường thì giữ nguyên danh sách.
 */
function tasksWith(data: AppData, id: string | undefined, sourceDate?: unknown): Task[] {
  const match = id ? VIRTUAL_ID.exec(id) : null;
  const date = isDate(sourceDate) ? sourceDate : match && isDate(match[2]) && data.taskSeries?.some((s) => s.id === match[1]) ? match[2] : undefined;
  return date ? extendRepeatingTasks(data, date, date).tasks : data.tasks;
}

const LOAD_CHANGED = 'tải ngày vượt mức đã xem trên thẻ, cần đề xuất lại';
function loadChanged(b: Batch, a: Args, date: IsoDate, duration: number): boolean {
  return b.checkReviewedLoad && prospectiveLoad(b.data, date, duration, a.task_id) > Math.max(600, num(a.over_capacity) ?? 0);
}

/** Việc đã rời ngày giờ lúc Trợ lý đọc: thẻ cũ duyệt muộn không được lặng lẽ sửa theo giờ cũ (cũng là dấu nhận ra đúng việc cùng tên). */
const movedSince = (t: Task, a: Args): boolean =>
  'original_date' in a && ((t.date ?? null) !== (a.original_date ?? null) || (t.start ?? null) !== (a.original_start ?? null));

/** Lý do đề xuất đã hết hạn so với giờ hiện tại hoặc các việc cùng tên, chung cho mọi loại. */
function outdatedReason(b: Batch, op: AgentOp): string | null {
  const a = op.args;
  if ((op.type === 'schedule' || op.type === 'move' || op.type === 'add_task' || op.type === 'move_series')
    && a.date === b.today && typeof a.start === 'number' && a.start < b.currentMinute) return 'giờ bắt đầu đã qua, cần chọn lại giờ';
  if (peersChanged(b.before, a)) return 'các việc cùng tên đã thay đổi từ lúc Trợ lý đọc, cần đề xuất lại';
  if (op.type === 'update_series' && a.stop && !a.include_finished_today && a.first_affected === b.today) {
    const task = b.data.tasks.find(t => t.repeatSeriesId === a.series_id && t.date === b.today && t.status !== 'done');
    const start = task?.start ?? num(a.source_start);
    if (start !== undefined && start + (task?.duration ?? num(a.source_duration) ?? 0) <= b.currentMinute) {
      return 'buổi đầu đã kết thúc từ lúc đề xuất, cần xem lại phạm vi dừng';
    }
  }
  return null;
}

function applySeriesOp(b: Batch, op: AgentOp): Applied {
  const a = op.args;
  const created = op.type === 'add_series' ? resolveNewLabel(b.data.labels, a.new_label, b.makeId) : undefined;
  if (created === 'bad') return 'tên nhãn mới không hợp lệ';
  const base = created ? { ...b.data, labels: created.labels } : b.data;
  const labelled = created ? { ...op, args: { ...a, label_id: created.id } } : op;
  const next = op.type === 'update_series' ? applyUpdateSeries(base, op, b.today, b.makeId) : applySeries(base, labelled, b.today, b.makeId);
  if (typeof next === 'string') return next;
  if ((op.type === 'add_series' || op.type === 'reschedule_series') && typeof a.start === 'number' && a.start < b.currentMinute
    && next.taskSeries?.some(s => !base.taskSeries?.some(old => old.id === s.id) && s.start === a.start
      && repeatDates(s, b.today, b.today).length > 0)) return 'buổi đầu đã qua giờ bắt đầu, cần xem lại lịch lặp';
  return next;
}

function applyRemember(b: Batch, a: Args): Applied {
  const { memories, labels } = b.data;
  const text = cutText(str(a.text)?.trim() ?? '', 200);
  const rule = a.rule ? memoryRuleSchema.safeParse(a.rule) : null;
  const scope = memoryScope(a, labels);
  const replaces = str(a.replaces);
  if (!text || !scope || (rule && !rule.success)) return 'điều cần nhớ không hợp lệ';
  // điều cũ đã bị xóa trước khi duyệt thì việc "thay" coi như xong, vẫn ghi điều mới
  const rest = replaces ? memories.filter((m) => m.id !== replaces) : memories;
  if (rest.some(m => m.text.toLowerCase() === text.toLowerCase() && m.validFrom === scope.validFrom
    && m.validUntil === scope.validUntil && m.labelId === scope.labelId)) return 'đã nhớ điều này rồi';
  if (rest.length >= MAX_MEMORIES) return `đã nhớ đủ ${MAX_MEMORIES} điều, xóa bớt trong Cài đặt`;
  const memory: Memory = {
    id: 'm' + b.makeId(),
    text,
    kind: rule?.success ? 'rule' : 'pref',
    ...(rule?.success ? { rule: rule.data } : {}),
    ...scope,
    createdAt: b.today,
  };
  return { ...b.data, memories: [...rest, memory] };
}

function applyForget(b: Batch, a: Args): Applied {
  const { memories } = b.data;
  if (!memories.some((m) => m.id === a.memory_id)) return 'điều này không còn trong trí nhớ';
  return { ...b.data, memories: memories.filter((m) => m.id !== a.memory_id) };
}

function applyAddTask(b: Batch, a: Args): Applied {
  const title = cutText(str(a.title)?.trim() ?? '', 120);
  const duration = a.duration === undefined ? 30 : num(a.duration);
  if (!title || duration === undefined || duration <= 0 || duration > MAX_DURATION) return 'thông tin việc không hợp lệ';
  if (a.date !== undefined && a.date !== null && !isDate(a.date)) return 'ngày giờ không hợp lệ';
  const date = isDate(a.date) ? a.date : undefined;
  if (a.start !== undefined && a.start !== null && (!date || num(a.start) === undefined)) return 'ngày giờ không hợp lệ';
  if (a.due !== undefined && a.due !== null && !isDate(a.due)) return 'hạn chót không hợp lệ';
  const nameKey = taskNameKey(title);
  // chỉ tính việc có từ trước lô và chưa bị xóa trong lô ("xóa họp cũ, thêm họp mới" cùng tên)
  const left = new Set(b.data.tasks.map(t => t.id));
  const existing = withoutPlainSessions(b.before).find(t => left.has(t.id) && t.status !== 'done' && !(t.status === 'scheduled' && t.date && t.date < b.today)
    && taskNameKey(t.title) === nameKey);
  if (existing && a.duplicate_ok !== true) return `đã có việc “${existing.title}”, cần xác nhận trước khi thêm bản khác`;
  const start = date ? num(a.start) : undefined;
  // cùng tên khác giờ ("uống thuốc 8h và 20h") là hai việc; trùng cả ngày lẫn giờ mới là bản sao
  const draftKey = JSON.stringify([nameKey, date, start ?? null]);
  if (b.added.has(draftKey)) return 'đã thêm việc cùng tên, cùng ngày giờ trong nhóm này';
  if (date && start === undefined && date < b.today) return 'ngày đã qua';
  if (date && start !== undefined) {
    if (loadChanged(b, a, date, duration)) return LOAD_CHANGED;
    const err = slotError(b.data, date, start, duration, b.today, undefined, flaggedTitles(a));
    if (err) return err;
  }
  const remind = remindArg(a.remind_before);
  if (remind === 'bad') return 'số phút nhắc trước không hợp lệ';
  const created = resolveNewLabel(b.data.labels, a.new_label, b.makeId);
  if (created === 'bad') return 'tên nhãn mới không hợp lệ';
  const labels = created?.labels ?? b.data.labels;
  const task: Task = {
    id: b.makeId(),
    title,
    labelId: created ? created.id : labels.some((l) => l.id === a.label_id) ? (a.label_id as string) : 'canhan',
    duration,
    status: date ? 'scheduled' : 'inbox',
    createdAt: b.today,
    ...(date ? { date } : {}),
    ...(start !== undefined ? { start } : {}),
    ...(isDate(a.due) ? { due: a.due } : {}),
    ...(typeof remind === 'number' ? { remindBefore: remind } : {}),
  };
  b.added.add(draftKey);
  return { ...b.data, labels, tasks: [task, ...b.data.tasks] };
}

/** Xóa một việc, hoặc bỏ một buổi của chuỗi (ngày đó thêm vào `skipped`). */
function applyDiscard(b: Batch, a: Args, available: Task[], t: Task): Applied {
  const series = b.data.taskSeries?.find((item) => item.id === t.repeatSeriesId);
  const day = t.repeatOn;
  // buổi còn sót của chuỗi đã dừng là một việc thường
  const inScope = a.discard === 'task' ? !series
    : a.discard === 'occurrence' && series && day && a.source_series_id === series.id && a.source_date === day;
  if (a.clear_time === true || !inScope) return 'phạm vi xóa hoặc bỏ buổi không hợp lệ';
  const tasks = available.filter((item) => item.id !== t.id);
  if (!series || !day) return { ...b.data, tasks };
  const taskSeries = b.data.taskSeries?.map((item) => (item.id === series.id ? { ...item, skipped: [...new Set([...item.skipped, day])] } : item));
  return { ...b.data, tasks, taskSeries };
}

/** Việc sau khi sửa các trường trong đề xuất, hoặc lý do một giá trị không hợp lệ. */
function editedTask(t: Task, a: Args, data: AppData): Task | string {
  const { labels } = data;
  const next: Task = { ...t };
  const given = (key: string) => a[key] !== undefined && a[key] !== null;
  if (a.clear_time === true) {
    if (given('status') || t.status !== 'scheduled' || !t.date || t.start === undefined || isTaskInActiveSeries(t, data.taskSeries)) {
      return 'chỉ bỏ giờ, giữ ngày cho việc có giờ và không lặp';
    }
    delete next.start;
  }
  if (given('title')) {
    const title = cutText(str(a.title)?.replace(/\s+/g, ' ').trim() ?? '', 120);
    if (!title) return 'tên việc không hợp lệ';
    next.title = title;
  }
  if (given('duration')) {
    const duration = num(a.duration);
    if (duration === undefined || duration < 5 || duration > MAX_DURATION) return 'thời lượng không hợp lệ';
    next.duration = duration;
  }
  if (a.due === '') {
    if (t.due !== undefined) {
      delete next.due;
      delete next.dueTime;
    }
  } else if (given('due')) {
    if (!isDate(a.due)) return 'hạn chót không hợp lệ';
    next.due = a.due;
  }
  if (given('label_id')) {
    if (typeof a.label_id !== 'string' || !labels.some((l) => l.id === a.label_id)) return 'nhãn không hợp lệ';
    next.labelId = a.label_id;
  }
  if (given('urgent')) {
    if (typeof a.urgent !== 'boolean') return 'trạng thái gấp không hợp lệ';
    if (a.urgent) next.urgent = true;
    else if (t.urgent) delete next.urgent;
  }
  const remind = remindArg(a.remind_before);
  if (remind === 'bad') return 'số phút nhắc trước không hợp lệ';
  if (remind !== undefined && (remind ?? undefined) !== validRemind(t.remindBefore)) {
    if (remind === null) delete next.remindBefore;
    else next.remindBefore = remind;
  }
  if (given('status')) {
    if (a.status !== 'later' && a.status !== 'inbox') return 'trạng thái mới không hợp lệ';
    if (a.status !== t.status) {
      next.status = a.status;
      delete next.date;
      delete next.start;
    }
  }
  const keys = Object.keys({ ...t, ...next }) as Array<keyof Task>;
  return keys.every((key) => next[key] === t[key]) ? 'chưa có thay đổi nào' : next;
}

/** Việc đang có giờ mà dài ra: kiểm lại tải ngày, hạn chót, lưới Lịch và chỗ trùng như khi xếp giờ mới. */
function longerSlotError(b: Batch, a: Args, available: Task[], next: Task): string | null {
  const { date, start, duration } = next;
  if (next.status !== 'scheduled' || !date || start === undefined) return null;
  if (loadChanged(b, a, date, duration)) return LOAD_CHANGED;
  if (lateWithoutApproval(next, date, start, a)) return 'thời lượng mới vượt hạn chót, cần xem lại';
  if (start + duration > 1440) return 'ngoài khung giờ';
  const allowed = flaggedTitles(a);
  const clash = eventsOf(available, date).find((e) => e.id !== next.id && overlaps(e, { start, duration }) && !allowed.has(norm(e.title)));
  return clash ? `trùng giờ với “${clash.title}”` : null;
}

function applyUpdateTask(b: Batch, a: Args): Applied {
  const id = str(a.task_id);
  const available = tasksWith(b.data, id);
  const t = available.find((x) => x.id === id);
  if (!t) return 'việc không còn nữa';
  if (t.status === 'done' && a.discard !== 'task') return 'việc đã xong';
  // thẻ cũ duyệt muộn không ghi đè thay đổi người dùng đã làm
  if (!sameAsOriginal(t, a.original)) return 'việc đã thay đổi từ lúc Trợ lý đọc';
  if ((a.clear_time === true || a.discard != null)
    && (!a.original || typeof a.original !== 'object' || !('date' in a.original) || !('start' in a.original)
      // bỏ giờ đi cùng sửa trường khác được; xóa thì không còn gì để sửa
      || (a.discard != null ? ['status', 'duration', ...PLACE_EDITS] : ['status']).some((key) => a[key] != null))) {
    return 'đề xuất thiếu dữ liệu đối chiếu hoặc gộp nhiều thao tác';
  }
  if (a.discard != null) return applyDiscard(b, a, available, t);
  const next = editedTask(t, a, b.before);
  if (typeof next === 'string') return next;
  const err = next.duration > t.duration ? longerSlotError(b, a, available, next) : null;
  return err ?? { ...b.data, tasks: available.map((x) => (x.id === t.id ? next : x)) };
}

function applyComplete(b: Batch, a: Args): Applied {
  const id = str(a.task_id);
  const available = tasksWith(b.data, id);
  const t = available.find((x) => x.id === id);
  if (!t) return 'việc không còn nữa';
  if (t.status === 'done') return 'việc đã xong';
  if (movedSince(t, a)) return 'việc đã được dời từ lúc Trợ lý đọc';
  return { ...b.data, tasks: available.map((x) => (x.id === t.id ? { ...x, status: 'done' as const } : x)) };
}

/** Xếp giờ cho việc chưa có giờ (schedule) hoặc dời việc đã có giờ (move). */
function applyPlace(b: Batch, op: AgentOp): Applied {
  const a = op.args;
  const id = str(a.task_id);
  const available = tasksWith(b.data, id, op.type === 'move' && a.source_series_id ? a.source_date : undefined);
  const t = available.find((x) => x.id === id);
  if (!t) return 'việc không còn nữa';
  if (t.status === 'done') return 'việc đã xong';
  const date = a.date;
  const start = num(a.start);
  if (!isDate(date) || start === undefined) return 'ngày giờ không hợp lệ';
  if (op.type === 'schedule' && t.status === 'scheduled' && t.start !== undefined) return 'việc đã được xếp giờ khác';
  if (op.type === 'move' && movedSince(t, a)) return 'việc đã được dời từ lúc Trợ lý đọc';
  if ((typeof a.duration === 'number' && t.duration !== a.duration) || (typeof a.title === 'string' && t.title !== a.title)) {
    return 'tên hoặc thời lượng việc đã đổi từ lúc Trợ lý đọc';
  }
  // độ dài mới: người dùng nói với Trợ lý, hoặc đổi giờ kết thúc ngay trên thẻ đề xuất
  const duration = a.set_duration === undefined ? t.duration : num(a.set_duration);
  if (duration === undefined || duration < 5 || duration > MAX_DURATION) return 'thời lượng không hợp lệ';
  // hạn, nhãn, tên… đổi kèm: kiểm hạn theo việc SAU khi sửa
  let edited: Task = { ...t, duration };
  if (a.edits != null) {
    const edits = placeEdits(a);
    const keys = Object.keys(edits);
    if (!keys.length || keys.some((k) => !PLACE_EDITS.includes(k))) return 'phần sửa đi kèm không hợp lệ';
    if (!sameAsOriginal(t, a.original)) return 'việc đã thay đổi từ lúc Trợ lý đọc';
    const next = editedTask(edited, edits, b.before);
    if (typeof next === 'string') return next;
    edited = next;
  }
  if (loadChanged(b, a, date, duration)) return LOAD_CHANGED;
  if (lateWithoutApproval(edited, date, start, a)) return 'hạn chót đã thay đổi, cần xem lại';
  const err = slotError({ ...b.data, tasks: available }, date, start, duration, b.today, t.id, flaggedTitles(a));
  return err ?? { ...b.data, tasks: available.map((x) => (x.id === t.id ? { ...edited, status: 'scheduled' as const, date, start } : x)) };
}

function applyOne(b: Batch, op: AgentOp): Applied {
  const outdated = outdatedReason(b, op);
  if (outdated) return outdated;
  switch (op.type) {
    case 'add_series':
    case 'move_series':
    case 'reschedule_series':
    case 'update_series':
      return applySeriesOp(b, op);
    case 'remember':
      return applyRemember(b, op.args);
    case 'forget':
      return applyForget(b, op.args);
    case 'add_task':
      return applyAddTask(b, op.args);
    case 'update_task':
      return applyUpdateTask(b, op.args);
    case 'complete':
      return applyComplete(b, op.args);
    case 'schedule':
    case 'move':
      return applyPlace(b, op);
    default:
      return 'loại đề xuất không hợp lệ';
  }
}

/** Đề xuất làm một việc rời chỗ đang chiếm trên lịch: dời đi, xóa, bỏ giờ, đưa về Để sau hay Hộp việc. */
export const vacates = ({ type, args: a }: AgentOp): boolean => type === 'move'
  || (type === 'update_task' && (a.discard != null || a.clear_time === true || a.status === 'later' || a.status === 'inbox'));

/** Đề xuất bị từ chối vì chỗ đang có việc khác: có thể áp được nếu việc đó cũng rời đi trong cùng lần duyệt. */
const noRoom = (reason: string) => reason.startsWith('trùng giờ với') || reason === LOAD_CHANGED;

/**
 * "Đổi chỗ A với B": mục đầu vào chỗ của việc mà mục sau mới dời đi. Thử lại mục đầu với các việc sắp rời đi tạm coi là trống giờ,
 * rồi trả chúng về như cũ; mục sau vẫn được áp và kiểm như thường.
 */
function applyIntoLeaving(b: Batch, op: AgentOp, leaving: readonly AgentOp[]): Applied {
  let tasks = b.data.tasks;
  for (const o of leaving) tasks = tasksWith({ ...b.data, tasks }, str(o.args.task_id));
  const kept = new Map(tasks.filter((t) => leaving.some((o) => o.args.task_id === t.id)).map((t) => [t.id, t]));
  const next = applyOne({ ...b, data: { ...b.data, tasks: tasks.map((t) => (kept.has(t.id) ? { ...t, start: undefined } : t)) } }, op);
  return typeof next === 'string' ? next : { ...next, tasks: next.tasks.map((t) => kept.get(t.id) ?? t) };
}

/** Một lượt áp. `stuck`: các mục đã biết là không rời chỗ được, không mục nào được dựa vào. */
function runOps(b: Batch, ops: readonly AgentOp[], stuck: Set<string>) {
  const effects: Array<[AgentOp, AppData, AppData]> = [];
  const relied = new Set<string>();
  const results = ops.map((op, i): OpResult => {
    let next = applyOne(b, op);
    if (typeof next === 'string' && noRoom(next)) {
      const leaving = ops.slice(i + 1).filter((o) => vacates(o) && !stuck.has(o.id));
      const joint = leaving.length ? applyIntoLeaving(b, op, leaving) : next;
      if (typeof joint !== 'string') {
        next = joint;
        for (const o of leaving) relied.add(o.id);
      }
    }
    if (typeof next === 'string') return { op, ok: false, reason: next };
    effects.push([op, b.data, next]);
    b.data = next;
    return { op, ok: true };
  });
  return { results, effects, broken: results.filter((r) => !r.ok && relied.has(r.op.id)).map((r) => r.op.id) };
}

/**
 * Áp các đề xuất đã duyệt lên dữ liệu hiện tại. App là nơi quyết định cuối: dữ liệu có thể đã đổi từ lúc Trợ lý đọc,
 * nên mỗi đề xuất được kiểm lại; cái nào không còn hợp lệ thì bỏ kèm lý do, phần còn lại vẫn áp.
 */
export function applyOps(d: AppData, ops: AgentOp[], today: IsoDate, makeId: () => string, currentMinute = 0, checkReviewedLoad = false,
  onEffect?: (op: AgentOp, before: AppData, after: AppData) => void,
): { data: AppData; results: OpResult[] } {
  const conflict = selectionConflict(ops, new Set(ops.map(op => op.id)), d.labels);
  if (conflict) return { data: d, results: ops.map(op => ({ op, ok: false, reason: conflict })) };
  const stuck = new Set<string>();
  for (;;) {
    const b: Batch = { before: d, data: { ...d }, today, currentMinute, checkReviewedLoad, makeId, added: new Set() };
    const { results, effects, broken } = runOps(b, ops, stuck);
    // mục được dựa vào mà không áp được thì chỗ của nó không hề trống: áp lại từ đầu, không dựa vào nó nữa
    if (broken.length) {
      for (const id of broken) stuck.add(id);
      continue;
    }
    for (const [op, before, after] of effects) onEffect?.(op, before, after);
    return { data: b.data, results };
  }
}

/** Cờ máy chủ gắn để hiển thị (không phải nội dung thay đổi): bỏ khi so hai đề xuất. Khớp FLAG_KEYS ở agent/app/tools/common.py, thêm `estimated` (độ dài do Trợ lý ước lượng). */
const DISPLAY_ARGS = new Set(['after_due', 'breaks_rule', 'conflicts', 'conflicts_all', 'conflict_counts', 'over_capacity', 'off_hours', 'long_duration', 'user_specified', 'estimated', 'outside_window', 'pick_unconfirmed', 'edit_note']);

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
  const canonical = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim().toLowerCase();
    if (Array.isArray(v)) return v.map(canonical);
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return Object.fromEntries(Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== null).sort().map((k) => [k, canonical(o[k])]));
    }
    return v;
  };
  const args = Object.fromEntries(Object.entries(op.args).filter(([k]) => !DISPLAY_ARGS.has(k)));
  return op.type + ':' + JSON.stringify(canonical(args));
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
/** Người dùng duyệt hay bỏ mục này chung với thẻ mới hơn (proposalMerge). */
export const MOVED = 'đã gộp vào thẻ bên dưới';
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
