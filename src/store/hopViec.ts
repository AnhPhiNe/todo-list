import { useStore } from './store';
import { makeId } from './seed';
import { createSeries, dayOfMonth, firstRepeatDate, seriesMonthDay, validRemind } from './repeat';
import { fold, parseQuickAdd, quickTaskSchedule, type QuickAddResult } from '../lib/quickadd';
import { addDays, fmtClock, fmtDateShort, type IsoDate } from '../lib/time';
import { doneKey } from '../lib/hopViec';
import { LABEL_SWATCHES } from './labelColors';
import { MAX_SERIES_TITLE, type AppData, type Label, type Task, type TaskSeries } from './types';

/**
 * Thêm nhiều việc một lần từ danh sách dán: MỘT bước hoàn tác cho cả lần.
 * Việc có giờ vào Lịch, việc chỉ có ngày ở lại Hộp việc. Trả về số việc đã thêm và số việc có giờ.
 * Một dòng sai (ví dụ giờ đã qua) bị bỏ qua và nói rõ trong thông báo.
 */
export function addManyTasks(lines: string[], ctx: { today: IsoDate; now: number }): { added: number; timed: number; skipped: number } {
  const st = useStore.getState();
  return addManyParsed(lines.map((l) => parseQuickAdd(l, { today: ctx.today, now: ctx.now, labels: st.data.labels })), ctx.today);
}

/** Như addManyTasks nhưng từ các câu đã hiểu (và đã áp chip): một bước hoàn tác cho cả lô. */
export function addManyParsed(parsedAll: QuickAddResult[], today: IsoDate): { added: number; timed: number; skipped: number } {
  const st = useStore.getState();
  const ok = parsedAll.filter((p) => p.title && !quickTaskSchedule(p).issue);
  const skipped = parsedAll.length - ok.length;
  if (!ok.length) {
    st.say(skipped ? 'Chưa thêm được: giờ hẹn đã qua hoặc dòng trống.' : 'Chưa có gì để thêm.');
    return { added: 0, timed: 0, skipped };
  }
  let timed = 0;
  for (const p of ok) if (p.date && p.start !== undefined) timed++;
  const msg = `Đã thêm ${ok.length} việc${timed ? ` · ${timed} việc có giờ đã vào Lịch` : ''}${skipped ? ` · bỏ ${skipped} dòng chưa hợp lệ` : ''}`;
  st.change(msg, (d) => ok.reduce((acc, p) => addParsed(acc, p, today), d));
  return { added: ok.length, timed, skipped };
}

function addParsed(d: AppData, parsed: QuickAddResult, td: IsoDate): AppData {
  const { date, start, duration } = quickTaskSchedule(parsed);
  let labels: Label[] = d.labels;
  let labelId = parsed.labelId ?? 'canhan';
  if (!parsed.labelId && parsed.newLabel) {
    const name = parsed.newLabel.charAt(0).toUpperCase() + parsed.newLabel.slice(1);
    const hit = labels.find((l) => fold(l.name) === fold(name));
    if (hit) labelId = hit.id;
    else {
      labelId = makeId('l');
      labels = [...labels, { id: labelId, name, color: LABEL_SWATCHES[(labels.length - 4 + LABEL_SWATCHES.length) % LABEL_SWATCHES.length] }];
    }
  }
  const remind = validRemind(parsed.remindBefore);
  if (parsed.repeat && date) {
    const weekdays = parsed.repeat.weekdays?.length ? parsed.repeat.weekdays : undefined;
    const extra = {
      ...(parsed.repeat.interval && parsed.repeat.interval > 1 ? { interval: parsed.repeat.interval } : {}),
      ...(parsed.repeat.monthDay !== undefined ? { monthDay: seriesMonthDay(parsed.repeat) ?? dayOfMonth(date) } : {}),
    };
    const series: TaskSeries = {
      id: makeId('repeat'),
      title: parsed.title.slice(0, MAX_SERIES_TITLE),
      labelId,
      duration,
      ...(start !== undefined ? { start } : {}),
      firstDate: date,
      cadence: parsed.repeat.cadence,
      ...(weekdays ? { weekdays } : {}),
      ...extra,
      skipped: [],
      ...(remind !== undefined ? { remindBefore: remind } : {}),
    };
    if (firstRepeatDate(series)) return createSeries({ ...d, labels }, series);
  }
  const dueTime = parsed.dueTime !== undefined ? Math.max(0, Math.min(1439, Math.round(parsed.dueTime))) : undefined;
  const task: Task = {
    id: makeId('t'),
    title: parsed.title,
    labelId,
    duration,
    status: date ? 'scheduled' : 'inbox',
    ...(date ? { date } : {}),
    ...(start !== undefined ? { start } : {}),
    createdAt: td,
    ...(parsed.due ? { due: parsed.due } : {}),
    ...(dueTime !== undefined ? { dueTime } : {}),
    ...(parsed.urgent ? { urgent: true } : {}),
    ...(remind !== undefined ? { remindBefore: remind } : {}),
  };
  return { ...d, labels, tasks: [task, ...d.tasks] };
}

const quoted = (t: Task) => `“${t.title}”`;
const toInbox = { status: 'inbox', date: undefined, start: undefined } as const;

/** Chuyển sang Để sau: luôn xóa ngày và giờ. */
export function laterTask(t: Task) {
  useStore.getState().patchTask(t.id, { status: 'later', date: undefined, start: undefined }, `Đã để sau ${quoted(t)}`);
}
export function laterTasks(ids: string[]) {
  useStore.getState().patchTasks(ids, { status: 'later', date: undefined, start: undefined }, `Đã để sau ${ids.length} việc`);
}
export function backToInbox(t: Task) {
  useStore.getState().patchTask(t.id, { ...toInbox }, `Đã đưa ${quoted(t)} về Hộp việc`);
}
export function backAllToInbox(ids: string[]) {
  useStore.getState().patchTasks(ids, { ...toInbox }, `Đã đưa ${ids.length} việc về Hộp việc`);
}
export function doneTask(t: Task) {
  useStore.getState().patchTask(t.id, { status: 'done' }, `Đã hoàn thành ${quoted(t)}`);
}

/** Đích của việc khi mở lại: còn lịch (có giờ, hoặc ngày chưa qua) thì về lịch, không thì về Hộp việc. */
export function reopenTarget(t: Task, today: IsoDate): { patch: Partial<Task>; where: string } {
  const keep = Boolean(t.date && (t.start !== undefined || t.date >= today));
  if (!keep) return { patch: { ...toInbox }, where: 'vào Hộp việc' };
  const where = t.start !== undefined ? `${fmtDateShort(t.date as string, today)} ${fmtClock(t.start)}` : `${fmtDateShort(t.date as string, today)}`;
  return { patch: { status: 'scheduled' }, where };
}
export function reopenTask(t: Task, today: IsoDate) {
  const { patch, where } = reopenTarget(t, today);
  useStore.getState().patchTask(t.id, patch, `Đã mở lại · ${where}`);
}

export function togglePin(t: Task) {
  useStore.getState().patchTask(t.id, { pinned: t.pinned ? undefined : true }, t.pinned ? 'Đã bỏ ghim' : 'Đã ghim lên đầu');
}
export function toggleUrgent(t: Task) {
  useStore.getState().patchTask(t.id, { urgent: t.urgent ? undefined : true }, t.urgent ? 'Đã bỏ gấp' : 'Đã đánh dấu gấp');
}

/** Nhân bản: bản sao nằm ngay sau việc gốc trong Hộp việc, không mang theo chuỗi lặp, thói quen hay trạng thái xong. */
export function duplicateTask(t: Task, today: IsoDate) {
  useStore.getState().change('Đã nhân bản', (d) => {
    const i = d.tasks.findIndex((x) => x.id === t.id);
    const { id: _id, repeatSeriesId: _r, repeatOn: _o, habitId: _h, doneAt: _d, moves: _m, pinned: _p, date: _dt, start: _s, ...rest } = t;
    const copy: Task = { ...rest, id: makeId('t'), title: `${t.title} (bản sao)`, status: 'inbox', createdAt: today };
    const tasks = [...d.tasks];
    tasks.splice(i < 0 ? 0 : i + 1, 0, copy);
    return { ...d, tasks };
  });
}

/** Xóa nhiều việc, một bước hoàn tác. Buổi của việc lặp thì ghi vào chuỗi là đã bỏ, để lần mở app sau không sinh lại. */
export function removeTasks(ids: string[]) {
  const set = new Set(ids);
  const { data, change } = useStore.getState();
  const series = new Set((data.taskSeries ?? []).map((s) => s.id));
  const skips = new Map<string, IsoDate[]>();
  for (const t of data.tasks) {
    if (!set.has(t.id) || !t.repeatSeriesId || !t.repeatOn || !series.has(t.repeatSeriesId)) continue;
    skips.set(t.repeatSeriesId, [...(skips.get(t.repeatSeriesId) ?? []), t.repeatOn]);
  }
  const note = skips.size ? '. Việc lặp chỉ bỏ buổi này' : '';
  change(`Đã xóa ${ids.length} việc${note}`, (d) => ({
    ...d,
    tasks: d.tasks.filter((t) => !set.has(t.id)),
    ...(skips.size
      ? { taskSeries: d.taskSeries?.map((s) => (skips.has(s.id) ? { ...s, skipped: [...new Set([...s.skipped, ...skips.get(s.id)!])] } : s)) }
      : {}),
  }));
}

/** Đặt ngày làm cho nhiều việc (chưa chọn giờ), một bước hoàn tác. */
export function setDateFor(ids: string[], date: IsoDate, today: IsoDate) {
  const word = date === today ? 'hôm nay' : date === addDays(today, 1) ? 'mai' : fmtDateShort(date, today);
  useStore.getState().patchTasks(ids, { status: 'scheduled', date, start: undefined }, `Đã đặt ${ids.length} việc làm ${word}`);
}

/** Khôi phục lại các việc trong `ids` về trạng thái trước lượt Dọn (kể cả việc đã bị xóa). Một bước hoàn tác. */
export function restoreTasks(before: readonly Task[], ids: readonly string[], message: string) {
  const set = new Set(ids);
  useStore.getState().change(message, (d) => {
    const keep = d.tasks.filter((t) => !set.has(t.id));
    const back = before.filter((t) => set.has(t.id));
    return { ...d, tasks: [...back, ...keep] };
  });
}

export { doneKey };
