import { GRID_START, busyEventsOn, eventsOf, overlaps, type BusyBlock } from './calendar';
import { addDays, fromIso, toIso, type IsoDate } from './time';
import type { AgentOp } from './agentClient';
import { MAX_MEMORIES, memoryRuleSchema, type AppData, type Memory, type Task, type TaskSeries } from '../store/types';
import { createSeries, extendRepeatingTasks, moveSeriesFrom, moveSeriesIssue, recurrenceConflict, repeatDates } from '../store/repeat';

export interface OpResult {
  op: AgentOp;
  ok: boolean;
  reason?: string;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const isDate = (v: unknown): v is IsoDate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && toIso(fromIso(v)) === v;

function slotError(d: AppData, date: IsoDate, start: number, duration: number, today: IsoDate, busy: readonly BusyBlock[], ignoreId?: string): string | null {
  if (date < today) return 'ngày đã qua';
  if (start < GRID_START || start + duration > 1440) return 'ngoài khung giờ';
  const clash = recurrenceConflict(d, date, start, duration, busy, ignoreId);
  return clash ? `trùng giờ với “${clash}”` : null;
}

// Between changes to weekly rules every seven-day window has the same overlap pattern.
function firstSeriesConflict(data: AppData, series: TaskSeries, busy: readonly BusyBlock[]): string | undefined {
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
  for (const anchor of [...anchors].sort()) {
    if (anchor < series.firstDate || (series.until && anchor > series.until)) continue;
    for (const day of repeatDates(series, anchor, addDays(anchor, 7))) {
      if (checked.has(day)) continue;
      checked.add(day);
      const item = data.tasks.find(t => t.repeatSeriesId === series.id && t.repeatOn === day);
      if (item && (item.status !== 'scheduled' || item.date !== day || item.start !== series.start)) continue;
      const conflict = recurrenceConflict(data, day, series.start!, item?.duration ?? series.duration, busy, item?.id ?? `${series.id}:${day}`);
      if (conflict) return `buổi ${day} trùng giờ với “${conflict}”`;
    }
  }
}

function applySeries(data: AppData, op: AgentOp, today: IsoDate, makeId: () => string, busy: readonly BusyBlock[]): AppData | string {
  const a = op.args;
  const start = num(a.start);
  if (start === undefined || start < GRID_START || start % 15) return 'giờ bắt đầu không hợp lệ';
  const seriesId = makeId();
  let next: AppData;
  if (op.type === 'add_series') {
    const title = str(a.title)?.trim();
    const duration = num(a.duration);
    if (!isDate(a.first_date) || !isDate(a.until) || a.first_date < today || a.until < a.first_date) return 'khoảng ngày không hợp lệ';
    if (!title || title.length > 120 || !duration || duration < 5 || duration > 480 || start + duration > 1440) return 'thông tin chuỗi không hợp lệ';
    if (!Array.isArray(a.weekdays) || !a.weekdays.length || a.weekdays.length > 7 ||
      !a.weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6)) return 'các thứ trong tuần không hợp lệ';
    const series: TaskSeries = {
      id: seriesId, title, duration, start, firstDate: a.first_date, until: a.until,
      labelId: data.labels.find(label => label.id === a.label_id)?.id ?? 'canhan',
      cadence: 'weekly', weekdays: [...new Set<number>(a.weekdays)], skipped: [],
    };
    if (!repeatDates(series, series.firstDate, addDays(series.firstDate, 6), 1).length) return 'không có buổi nào trong khoảng đã chọn';
    next = createSeries(data, series);
  } else {
    if (!isDate(a.date) || a.date < today || !isDate(a.source_date)) return 'ngày dời không hợp lệ';
    const expanded = extendRepeatingTasks(data, a.source_date, a.source_date);
    const task = expanded.tasks.find(t => t.id === a.task_id);
    const source = expanded.taskSeries?.find(s => s.id === a.source_series_id);
    if (!source || !task || task.repeatSeriesId !== source.id || task.repeatOn !== a.source_date ||
      task.status !== 'scheduled' || task.date !== a.original_date || task.start !== a.original_start ||
      source.duration !== a.duration || (source.until ?? null) !== (a.until ?? null) || source.firstDate !== a.source_first_date ||
      (source.start ?? null) !== (a.source_start ?? null) ||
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
  return firstSeriesConflict(next, series, busy) ?? next;
}

/**
 * Áp các đề xuất đã duyệt lên dữ liệu hiện tại. App là nơi quyết định cuối: dữ liệu có thể đã đổi từ lúc Trợ lý đọc,
 * nên mỗi đề xuất được kiểm lại; cái nào không còn hợp lệ thì bỏ kèm lý do, phần còn lại vẫn áp.
 */
export function applyOps(d: AppData, ops: AgentOp[], today: IsoDate, makeId: () => string, busy: readonly BusyBlock[] = []): { data: AppData; results: OpResult[] } {
  let tasks = d.tasks;
  let taskSeries = d.taskSeries;
  let memories = d.memories;
  const results: OpResult[] = [];
  const cur = (): AppData => ({ ...d, tasks, memories, ...(taskSeries ? { taskSeries } : {}) });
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
    if (op.type === 'add_series' || op.type === 'move_series') {
      const next = applySeries(cur(), op, today, makeId, busy);
      if (typeof next === 'string') fail(next);
      else {
        tasks = next.tasks;
        taskSeries = next.taskSeries;
        results.push({ op, ok: true });
      }
      continue;
    }
    if (op.type === 'remember') {
      const text = str(a.text)?.trim().slice(0, 200);
      const rule = a.rule ? memoryRuleSchema.safeParse(a.rule) : null;
      const replaces = str(a.replaces);
      if (!text || (rule && !rule.success)) {
        fail('điều cần nhớ không hợp lệ');
        continue;
      }
      // điều cũ đã bị xóa trước khi duyệt thì việc "thay" coi như xong, vẫn ghi điều mới
      const rest = replaces ? memories.filter((m) => m.id !== replaces) : memories;
      if (rest.some((m) => m.text.toLowerCase() === text.toLowerCase())) {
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
        ...(rule?.success ? { rule: rule.data } : {}),
        createdAt: today,
      };
      memories = [...rest, mem];
      results.push({ op, ok: true });
      continue;
    }
    if (op.type === 'forget') {
      const id = str(a.memory_id);
      if (!memories.some((m) => m.id === id)) {
        fail('điều này không còn trong trí nhớ');
        continue;
      }
      memories = memories.filter((m) => m.id !== id);
      results.push({ op, ok: true });
      continue;
    }
    if (op.type === 'add_task') {
      const title = str(a.title)?.trim().slice(0, 120);
      const duration = a.duration === undefined ? 30 : num(a.duration);
      if (!title || duration === undefined || duration <= 0 || duration > 480) {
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
      const start = date ? num(a.start) : undefined;
      if (date && start === undefined && date < today) {
        fail('ngày đã qua');
        continue;
      }
      if (date && start !== undefined) {
        const err = slotError(cur(), date, start, duration, today, busy);
        if (err) {
          fail(err);
          continue;
        }
      }
      const labelId = d.labels.some((l) => l.id === a.label_id) ? (a.label_id as string) : 'canhan';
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
      };
      tasks = [task, ...tasks];
      results.push({ op, ok: true });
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
      if (t.status === 'done') {
        fail('việc đã xong');
        continue;
      }
      const next: Task = { ...t };
      let changed = false;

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
        if (dur === undefined || dur < 5 || dur > 480) {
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
        if (next.start + next.duration > 1440) {
          fail('ngoài khung giờ');
          continue;
        }
        const candidates = [...eventsOf(base, next.date).filter((e) => e.id !== t.id), ...busyEventsOn(busy, next.date)];
        const clash = candidates.find((e) => overlaps(e, { start: next.start!, duration: next.duration }));
        if (clash) {
          fail(`trùng giờ với “${clash.title}”`);
          continue;
        }
      }

      tasks = base.map((x) => (x.id === t.id ? next : x));
      results.push({ op, ok: true });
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
      tasks = available.map((x) => (x.id === t.id ? { ...x, status: 'done' as const } : x));
      results.push({ op, ok: true });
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
    const err = slotError({ ...cur(), tasks: available }, date, start, t.duration, today, busy, t.id);
    if (err) {
      fail(err);
      continue;
    }
    tasks = available.map((x) => (x.id === t.id ? { ...x, status: 'scheduled' as const, date, start } : x));
    results.push({ op, ok: true });
  }
  return { data: cur(), results };
}
