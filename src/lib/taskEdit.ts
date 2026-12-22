import { MAX_DURATION } from './agentOps';
import { busyEventsOn, eventsOf, GRID_START, overlaps, type BusyBlock, type Ev } from './calendar';
import { fmtClock, fromIso, parseClock, toIso } from './time';
import { createSeries, dayOfMonth, firstRepeatDate, seriesMonthDay, seriesOccursOn, setSeriesRemind, updateSeriesFrom, validRemind, type SeriesChange } from '../store/repeat';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';
import { MAX_SERIES_TITLE, type RepeatRule, type Subtask, type Task, type TaskLink, type TaskSeries } from '../store/types';

/** Giới hạn khớp với trợ lý (agentOps) và lưới Lịch. */
export const TITLE_MAX = 300;
export const DURATION_MIN = 5;
export { MAX_DURATION };
export const TIME_SNAP = 5;

/** Bản nháp trong trình sửa việc: mọi ô đều là chữ, rỗng nghĩa là không đặt. */
export interface TaskDraft {
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  /** phút, dạng chữ để gõ dở không bị ép số */
  duration: string;
  due: string;
  dueTime: string;
  labelId: string;
  urgent: boolean;
  done: boolean;
  /** việc đang đặt ở Để sau (chỉ có nghĩa khi chưa có ngày và chưa xong) */
  later: boolean;
  /** nhắc riêng, số phút dạng chữ; rỗng = theo cài đặt chung */
  remind: string;
  /** ghi chú ngắn */
  note: string;
  /** đường dẫn đính kèm */
  links: TaskLink[];
  /** các bước nhỏ */
  subtasks: Subtask[];
}

export type DraftField = 'title' | 'date' | 'time' | 'duration' | 'due' | 'dueTime';

export interface DraftResult {
  errors: Partial<Record<DraftField, string>>;
  /** chỉ có khi không có lỗi; khóa mang giá trị undefined nghĩa là xóa trường */
  patch?: Partial<Record<keyof Task, unknown>>;
  /** bản vá có làm đổi gì so với việc hiện tại */
  dirty: boolean;
  /** ngày, giờ và thời lượng sau khi lưu, để kiểm trùng giờ */
  placed?: { date: string; start: number; duration: number };
  warnings: string[];
  message?: string;
}

export const snap5 = (m: number) => Math.round(m / TIME_SNAP) * TIME_SNAP;

const isIso = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && toIso(fromIso(v)) === v;

/** Buổi có đang thuộc một chuỗi lặp còn hoạt động trong taskSeries hay không. */
/**
 * Chuỗi còn phủ buổi này (buổi nằm trong khoảng tới ngày kết thúc của chuỗi), nên "Buổi này và các buổi sau" có nghĩa.
 * Buổi sửa riêng còn sót lại sau ngày kết thúc (sau khi tách hay rút ngắn chuỗi) thì chỉ sửa được riêng buổi đó.
 */
export function seriesCoversOccurrence(task: Pick<Task, 'repeatSeriesId' | 'repeatOn'>, taskSeries?: readonly TaskSeries[]): boolean {
  const series = task.repeatSeriesId ? taskSeries?.find((s) => s.id === task.repeatSeriesId) : undefined;
  return Boolean(series && task.repeatOn && (!series.until || task.repeatOn <= series.until));
}

export function isTaskInActiveSeries(task: Pick<Task, 'repeatSeriesId'>, taskSeries?: readonly TaskSeries[]): boolean {
  return Boolean(task.repeatSeriesId && taskSeries?.some((s) => s.id === task.repeatSeriesId));
}

/**
 * Bản nháp từ việc. `seriesRemind`: nhắc riêng của chuỗi lặp đang hoạt động chứa buổi này; buổi không mang nhắc riêng thì ô
 * nhắc hiện nhắc của chuỗi (buổi không chép nhắc của chuỗi, xem occurrence trong repeat.ts).
 */
export function draftFromTask(t: Task, seriesRemind?: number): TaskDraft {
  const remind = validRemind(t.remindBefore) ?? validRemind(seriesRemind);
  return {
    title: t.title,
    date: t.date ?? '',
    time: t.start !== undefined ? fmtClock(t.start) : '',
    duration: String(t.duration),
    due: t.due ?? '',
    dueTime: t.dueTime !== undefined ? fmtClock(t.dueTime) : '',
    labelId: t.labelId,
    urgent: Boolean(t.urgent),
    done: t.status === 'done',
    later: t.status === 'later',
    remind: remind !== undefined ? String(remind) : '',
    note: t.note ?? '',
    links: t.links ? t.links.map((lk) => ({ ...lk })) : [],
    subtasks: t.subtasks ? t.subtasks.map((s) => ({ ...s })) : [],
  };
}

function sameDraftValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

export function mergeTaskDraft(base: TaskDraft, edited: TaskDraft, latest: TaskDraft) {
  const draft = { ...latest };
  const conflicts: Array<keyof TaskDraft> = [];
  for (const field of Object.keys(edited) as Array<keyof TaskDraft>) {
    if (sameDraftValue(edited[field], base[field])) continue;
    Object.assign(draft, { [field]: edited[field] });
    if (!sameDraftValue(latest[field], base[field]) && !sameDraftValue(latest[field], edited[field])) conflicts.push(field);
  }
  return { draft, conflicts };
}

/** Giờ gõ vào -> phút làm tròn 5 phút; giữ nguyên giá trị cũ nếu người dùng không đổi chữ. */
function readTime(text: string, original: number | undefined): number | null | 'bad' {
  if (!text.trim()) return null;
  if (original !== undefined && text === fmtClock(original)) return original;
  const m = parseClock(text);
  if (m === null) return 'bad';
  return snap5(m) >= 1440 ? 1435 : snap5(m);
}

/** Làm tròn giờ đang gõ theo 5 phút để hiển thị lại khi rời ô; trả null nếu rỗng hoặc sai định dạng. */
export function snapTimeText(text: string, original?: number): string | null {
  const m = readTime(text, original);
  return typeof m === 'number' ? fmtClock(m) : null;
}

/** Trạng thái mới theo luật: tích xong -> done; có ngày -> scheduled; không có ngày -> later hoặc inbox. */
export function nextStatus(task: Task, draft: Pick<TaskDraft, 'date' | 'done'> & { later?: boolean }): Task['status'] {
  if (draft.done) return 'done';
  if (draft.date) return 'scheduled';
  if (draft.later !== undefined) return draft.later ? 'later' : 'inbox';
  return task.status === 'later' ? 'later' : 'inbox';
}

/** Kiểm tra bản nháp và dựng bản vá cho việc. Không ghi gì. */
export function evaluateDraft(task: Task, draft: TaskDraft, inActiveSeries = false, seriesRemind?: number): DraftResult {
  const errors: DraftResult['errors'] = {};
  const warnings: string[] = [];
  const original = draftFromTask(task, inActiveSeries ? seriesRemind : undefined);

  const title = draft.title.trim();
  if (!title) errors.title = 'Hãy đặt tên cho việc.';
  else if (draft.title !== original.title && title.length > TITLE_MAX) errors.title = `Tên tối đa ${TITLE_MAX} ký tự.`;

  const date = draft.date;
  if (date && !isIso(date)) errors.date = 'Ngày chưa hợp lệ.';
  if (!date && inActiveSeries) errors.date = 'Buổi lặp luôn có ngày. Muốn bỏ buổi này, dùng “Bỏ qua kỳ này” trong Lịch.';

  let start: number | undefined;
  if (draft.time && !date) errors.time = 'Chọn ngày trước khi chọn giờ.';
  else if (draft.time) {
    const s = readTime(draft.time, task.start);
    if (s === 'bad' || s === null) errors.time = 'Giờ chưa hợp lệ.';
    else start = s;
  }

  const durText = draft.duration.trim();
  const durNum = Number(durText);
  let duration = task.duration;
  if (!durText || !Number.isInteger(durNum)) errors.duration = 'Nhập số phút, ví dụ 30.';
  else if (durNum !== task.duration && (durNum < DURATION_MIN || durNum > MAX_DURATION)) {
    errors.duration = `Thời lượng từ ${DURATION_MIN} đến ${MAX_DURATION} phút.`;
  } else duration = durNum;

  // việc cũ nằm ngoài khung vẫn sửa được tên, nhãn...: chỉ kiểm khung giờ khi giờ hoặc thời lượng đổi
  const timeChanged = start !== task.start || duration !== task.duration;
  if (start !== undefined && !errors.time && !errors.duration && timeChanged) {
    if (start < GRID_START) errors.time = `Giờ bắt đầu từ ${fmtClock(GRID_START)}.`;
    else if (start + duration > 1440) errors.time = 'Việc phải kết thúc chậm nhất lúc 24:00.';
  }

  let due: string | undefined;
  let dueTime: number | undefined;
  if (draft.due && !isIso(draft.due)) errors.due = 'Hạn chót chưa hợp lệ.';
  else if (draft.due) due = draft.due;
  if (draft.dueTime && !draft.due) errors.dueTime = 'Chọn ngày hạn trước khi chọn giờ hạn.';
  else if (draft.dueTime) {
    const s = readTime(draft.dueTime, task.dueTime);
    if (s === 'bad' || s === null) errors.dueTime = 'Giờ hạn chưa hợp lệ.';
    else dueTime = s;
  }

  if (due && date && date > due) warnings.push('Ngày làm nằm sau hạn chót.');

  if (Object.keys(errors).length) return { errors, dirty: false, warnings };

  const status = nextStatus(task, draft);
  const patch: NonNullable<DraftResult['patch']> = {};
  if (draft.title !== original.title && title !== task.title) patch.title = title;
  if (draft.labelId !== task.labelId) patch.labelId = draft.labelId;
  if (duration !== task.duration) patch.duration = duration;
  if (draft.date !== original.date) patch.date = date || undefined;
  if ((draft.date !== original.date || draft.time !== original.time) && start !== task.start) patch.start = start;
  if (draft.due !== original.due) patch.due = due;
  if ((draft.due !== original.due || draft.dueTime !== original.dueTime) && dueTime !== task.dueTime) patch.dueTime = dueTime;
  if (draft.urgent !== original.urgent) patch.urgent = draft.urgent ? true : undefined;
  if (draft.remind !== original.remind) patch.remindBefore = validRemind(draft.remind === '' ? undefined : Number(draft.remind));
  const cleanNote = draft.note.trim();
  const origNote = (task.note ?? '').trim();
  if (cleanNote !== origNote) patch.note = cleanNote || undefined;
  const cleanLinks = draft.links.filter((lk) => lk.url.trim());
  if (!sameDraftValue(cleanLinks, original.links)) patch.links = cleanLinks.length ? cleanLinks : undefined;
  const cleanSubs = draft.subtasks.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim() }));
  if (!sameDraftValue(cleanSubs, original.subtasks)) patch.subtasks = cleanSubs.length ? cleanSubs : undefined;
  if (status !== task.status && (draft.date !== original.date || draft.done !== original.done || draft.later !== original.later)) patch.status = status;
  const dirty = Object.keys(patch).length > 0;

  let message: string | undefined;
  if (dirty) {
    if (patch.status === 'done') message = `Đã xong “${title}”`;
    else if (patch.status && task.status === 'done') message = `Đã bỏ dấu xong “${title}”`;
    else message = `Đã lưu “${title}”`;
  }
  const placed = date && start !== undefined ? { date, start, duration } : undefined;
  return { errors, patch, dirty, placed, warnings, message };
}

/** Áp bản vá lên việc; khóa mang giá trị undefined bị xóa hẳn khỏi việc. */
export function applyTaskPatch(task: Task, patch: Partial<Record<keyof Task, unknown>>): Task {
  const next: Record<string, unknown> = { ...task };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  return next as unknown as Task;
}

/** Nhắc riêng của chuỗi `seriesId` (undefined nếu không có chuỗi đó hay chuỗi theo cài đặt chung). */
export function seriesRemindOf(taskSeries: readonly TaskSeries[] | undefined, seriesId: string | undefined): number | undefined {
  return seriesId ? validRemind(taskSeries?.find((s) => s.id === seriesId)?.remindBefore) : undefined;
}

/** Phạm vi khi sửa một buổi của chuỗi lặp: chỉ buổi này, hoặc buổi này và các buổi sau (tên, thời lượng, nhãn). */
export type EditScope = 'one' | 'future';

/** Bản vá có đổi trường áp được cho cả chuỗi (tên, thời lượng, nhãn). */
export const touchesSeriesFields = (patch: DraftResult['patch']) =>
  Boolean(patch && ('title' in patch || 'duration' in patch || 'labelId' in patch));

/**
 * Lưu trong đúng một lần change, nên một Ctrl+Z hoàn tác cả lần sửa. Buổi của chuỗi lặp đang hoạt động (`seriesId`): nhắc riêng
 * đổi cho cả chuỗi và chỉ ghi vào chuỗi (buổi này bỏ nhắc riêng của nó để đi theo chuỗi). Tên, thời lượng, nhãn: chỉ buổi này,
 * hoặc với `scope` 'future' cho cả chuỗi từ buổi này trở đi (updateSeriesFrom; buổi đã sửa riêng giữ nguyên). Ngày, giờ, hạn,
 * trạng thái luôn chỉ cho buổi này.
 */
export function saveTaskEdit(
  taskId: string,
  patch: NonNullable<DraftResult['patch']>,
  message: string,
  seriesId?: string,
  scope: EditScope = 'one',
  newRepeat?: RepeatRule,
) {
  useStore.getState().change(message, (d) => {
    const forSeries = Boolean(seriesId) && 'remindBefore' in patch;
    let base = forSeries ? setSeriesRemind(d, seriesId!, patch.remindBefore as number | undefined) : d;
    const own = forSeries ? { ...patch, remindBefore: undefined } : patch;
    let targetId = taskId;
    const task = base.tasks.find((t) => t.id === taskId);
    if (seriesId && scope === 'future' && task?.repeatOn && task.repeatSeriesId === seriesId && touchesSeriesFields(patch)) {
      const change: SeriesChange = {};
      if ('title' in patch) change.title = patch.title as string;
      if ('duration' in patch) change.duration = patch.duration as number;
      if ('labelId' in patch) change.labelId = patch.labelId as string;
      const branchId = makeId('repeat');
      base = updateSeriesFrom(base, seriesId, task.repeatOn, change, branchId);
      // tách chuỗi thì buổi này mang id mới của nhánh mới; buổi đã sửa riêng giữ id cũ
      const owner = base.taskSeries?.some((s) => s.id === branchId) ? branchId : seriesId;
      targetId = base.tasks.find((t) => t.repeatSeriesId === owner && t.repeatOn === task.repeatOn)?.id ?? taskId;
    }
    const updatedTasks = base.tasks.map((t) => (t.id === targetId ? applyTaskPatch(t, own) : t));
    const updated = updatedTasks.find((t) => t.id === targetId);
    // Bật lặp lại cho việc thường đã có ngày giờ: chuyển việc này thành buổi đầu tiên của chuỗi mới (giữ nguyên note/links/subtasks)
    if (!seriesId && newRepeat && updated && updated.date && updated.status === 'scheduled') {
      const remind = validRemind(updated.remindBefore);
      const series: TaskSeries = {
        id: makeId('repeat'),
        title: updated.title.slice(0, MAX_SERIES_TITLE),
        labelId: updated.labelId,
        duration: updated.duration,
        start: updated.start,
        firstDate: updated.date,
        ...newRepeat,
        ...(seriesMonthDay(newRepeat) !== undefined ? { monthDay: dayOfMonth(updated.date) } : {}),
        skipped: [],
        ...(remind !== undefined ? { remindBefore: remind } : {}),
      };
      const first = firstRepeatDate(series);
      if (first) {
        const withoutOld = { ...base, tasks: updatedTasks.filter((t) => t.id !== targetId) };
        const withSeries = createSeries(withoutOld, series);
        const firstId = `${series.id}:${first}`;
        return {
          ...withSeries,
          tasks: withSeries.tasks.map((t) =>
            t.id === firstId
              ? {
                  ...t,
                  ...(updated.note ? { note: updated.note } : {}),
                  ...(updated.links?.length ? { links: updated.links } : {}),
                  ...(updated.subtasks?.length ? { subtasks: updated.subtasks } : {}),
                  ...(updated.urgent ? { urgent: true } : {}),
                  ...(updated.due ? { due: updated.due } : {}),
                  ...(updated.dueTime !== undefined ? { dueTime: updated.dueTime } : {}),
                }
              : t,
          ),
        };
      }
    }
    return { ...base, tasks: updatedTasks };
  });
}

/** Các việc (gồm cả buổi lặp chưa mở trên lịch và giờ bận Google) trùng với khoảng giờ sắp lưu, không tính chính việc này. */
export function clashesFor(
  taskId: string,
  placed: { date: string; start: number; duration: number },
  tasks: Task[],
  busy: readonly BusyBlock[] = [],
  taskSeries: readonly TaskSeries[] = [],
): Ev[] {
  return occupiedOn(taskId, placed.date, tasks, busy, taskSeries).filter((e) => overlaps(e, placed));
}

/** Mọi thứ đang chiếm giờ trong một ngày (việc chưa xong, buổi lặp chưa mở, giờ bận Google), không tính chính việc này. */
export function occupiedOn(taskId: string, date: string, tasks: Task[], busy: readonly BusyBlock[] = [], taskSeries: readonly TaskSeries[] = []): Ev[] {
  const occupiedSeries = new Set<string>();
  const materializedIds = new Set<string>();
  for (const t of tasks) {
    materializedIds.add(t.id);
    if (t.repeatOn === date && t.repeatSeriesId) occupiedSeries.add(t.repeatSeriesId);
  }
  const virtual: Ev[] = [];
  for (const s of taskSeries) {
    const vid = `${s.id}:${date}`;
    if (occupiedSeries.has(s.id) || materializedIds.has(vid) || vid === taskId || s.start === undefined || !seriesOccursOn(s, date)) continue;
    virtual.push({ id: vid, title: s.title, labelId: s.labelId, date, start: s.start, duration: s.duration, done: false });
  }
  return [...eventsOf(tasks, date), ...virtual, ...busyEventsOn(busy, date)].filter((e) => e.id !== taskId && !e.done);
}
