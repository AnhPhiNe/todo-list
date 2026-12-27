import type { AgentOp } from './agentClient';
import { needsOf, onlySatisfied, withNeeds } from './proposalLinks';
import { liveProposal } from './proposalLive';
import { applyOps, dueAfter, memoryScope, placeEdits, prospectiveLoad, reviewContext, reviewIssue } from './agentOps';
import { ceil15 } from './schedule';
import { addDays, fmtClock, fmtDateShort, fmtEndClock, nowMinutes, today, weekday, type IsoDate } from './time';
import { blocksOn, newSeriesDates, plannedOff } from './seriesOp';
import { recurrenceConflicts } from '../store/repeat';
import { DAY_CODES, memoryRuleSchema, type AppData } from '../store/types';
import { useAssistant, type Proposal } from '../store/assistant';
import { useStore } from '../store/store';
import { initialChoice } from '../components/agent/proposalParts';

/** Người dùng đổi giờ ngay trên thẻ đề xuất. Mọi kiểm tra lúc áp vẫn chạy lại như với đề xuất gốc. */

const int = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const isPlace = (o: AgentOp) => o.type === 'schedule' || o.type === 'move' || o.type === 'add_task';

export const durationOf = (o: AgentOp): number | undefined => int(o.args.set_duration) ?? int(o.args.duration);
export const canEditTime = (o: AgentOp): boolean =>
  int(o.args.start) !== undefined && durationOf(o) !== undefined && (o.type === 'add_series' || (isPlace(o) && typeof o.args.date === 'string'));

export interface Slot {
  /** bỏ trống với lịch lặp */
  date?: IsoDate;
  start: number;
  end: number;
}

/** Câu luật đã nhớ mà khung giờ này trái, hoặc undefined. */
export function brokenRule(data: AppData, date: IsoDate, start: number, end: number, labelId?: string): string | undefined {
  return data.memories.find((m) => {
    const r = m.rule;
    if (!r || (m.validFrom && date < m.validFrom) || (m.validUntil && date > m.validUntil) || (m.labelId && m.labelId !== labelId)) return false;
    if (r.days?.length && !r.days.includes(DAY_CODES[weekday(date)])) return false;
    if (r.type === 'day_off') return true;
    if (r.type === 'no_before') return r.start !== undefined && start < r.start;
    if (r.type === 'no_after') return r.end !== undefined && end > r.end;
    return r.start !== undefined && r.end !== undefined && start < r.end && end > r.start;
  })?.text;
}

let tmp = 0;
/** Lịch sẽ có nếu các mục khác đang chọn trên thẻ được áp trước. */
const withOthers = (data: AppData, others: readonly AgentOp[]): AppData =>
  others.length ? applyOps(data, [...others], today(), () => `tam${++tmp}`, 0).data : data;

/** Nhãn của việc sau khi áp đề xuất: nhãn đổi kèm, nhãn hiện tại, hay nhãn của việc mới. */
const labelAfter = (task: { labelId: string } | undefined, a: AgentOp['args']): string | undefined =>
  [placeEdits(a).label_id, task?.labelId, a.label_id].find((x): x is string => typeof x === 'string');

const FLAGS = ['conflicts', 'conflicts_all', 'conflict_counts', 'after_due', 'deadline_minute', 'breaks_rule', 'outside_window', 'off_hours', 'over_capacity', 'long_duration'];

/** Các ngày mà chuỗi mới (chưa áp) trùng giờ việc khác. */
function clashingDates(world: AppData, a: AgentOp['args'], start: number, duration: number): IsoDate[] {
  const dates = newSeriesDates(a);
  const taken = blocksOn(world, dates);
  return dates.filter((day) => taken.get(day)!.some((b) => b.start < start + duration && start < b.end));
}

/** Điều nhớ mới trên cùng thẻ mà khung giờ này trái (máy chủ gắn incompatible_with theo giờ cũ). */
function clashingRules(data: AppData, ops: readonly AgentOp[], op: AgentOp): string[] {
  const { date, start } = op.args;
  if (typeof date !== 'string' || typeof start !== 'number') return [];
  const label = labelAfter(data.tasks.find((t) => t.id === op.args.task_id), op.args);
  return ops.filter((o) => {
    const rule = o.type === 'remember' ? memoryRuleSchema.safeParse(o.args.rule) : null;
    const scope = memoryScope(o.args);
    if (!rule?.success || !scope) return false;
    const memory = { id: o.id, text: o.id, kind: 'rule' as const, rule: rule.data, createdAt: '', ...scope };
    return brokenRule({ ...data, memories: [memory] }, date, start, start + (durationOf(op) ?? 0), label) !== undefined;
  }).map((o) => o.id);
}

/** Chuỗi mới hằng tuần bắt đầu hôm nay: lùi ngày đầu sang mai không làm lệch mẫu lặp. */
const movesToTomorrow = (a: AgentOp['args']): boolean => a.first_date === today() && a.monthly !== true && (int(a.every_weeks) ?? 1) === 1;

const firstBrokenRule = (data: AppData, a: AgentOp['args'], dates: readonly IsoDate[], start: number, end: number): string | undefined => {
  for (const d of data.memories.length ? dates : []) {
    const rule = brokenRule(data, d, start, end, labelAfter(undefined, a));
    if (rule) return rule;
  }
};

const isSeriesChange = (o: AgentOp) => o.type === 'reschedule_series' || o.type === 'move_series';

/** Các buổi của chuỗi sau khi đổi; chuỗi không có ngày kết thúc thì xét 12 tuần đầu. */
const changedDates = (a: AgentOp['args']): IsoDate[] =>
  newSeriesDates(typeof a.until === 'string' || typeof a.first_date !== 'string' ? a : { ...a, until: addDays(a.first_date, 83) });

/**
 * Kéo dài một việc mà bị trùng: muốn dời sang giờ khác thì phải là đề xuất dời kèm độ dài mới. Chỉ khi thẻ chỉ đổi độ dài của một
 * việc thường đang có giờ; còn lại trả null.
 */
function asMove(data: AppData, op: AgentOp): AgentOp | null {
  const a = op.args;
  const t = data.tasks.find((x) => x.id === a.task_id);
  const duration = int(a.duration);
  const more = ['title', 'due', 'label_id', 'urgent', 'remind_before', 'status', 'clear_time', 'discard'].some((k) => a[k] !== undefined && a[k] !== null);
  if (op.type !== 'update_task' || more || !t || t.repeatSeriesId || t.status !== 'scheduled' || !t.date || t.start === undefined || !duration) return null;
  return {
    ...op, type: 'move', preview: `Dời “${t.title}” sang `,
    args: {
      task_id: t.id, title: t.title, duration: t.duration, set_duration: duration, date: t.date, start: t.start,
      original_date: t.date, original_start: t.start, ...(Array.isArray(a.peer_ids) ? { peer_ids: a.peer_ids } : {}), ...(a.group === true ? { group: true } : {}),
    },
  };
}

/** Đề xuất với khung giờ mới, cờ cảnh báo tính lại theo lịch hiện tại. */
export function withSlot(data: AppData, op: AgentOp, others: readonly AgentOp[], slot: Slot): AgentOp {
  const a: AgentOp['args'] = { ...op.args };
  for (const k of FLAGS) delete a[k];
  const duration = slot.end - slot.start;
  a.start = slot.start;
  a.user_specified = true;
  delete a.estimated;
  if (isSeriesChange(op)) {
    const next = { ...op, args: a };
    const dates = changedDates(a);
    const rule = firstBrokenRule(data, a, dates, slot.start, slot.end);
    if (rule) a.breaks_rule = rule;
    const after = blocksOn(applyOps(withOthers(data, others), [next], today(), () => `tam${++tmp}`, nowMinutes()).data, dates);
    const busy = dates.filter((d) => after.get(d)!.reduce((sum, b) => sum + b.end - b.start, 0) > 600);
    if (busy.length) a.over_capacity = busy;
    return next;
  }
  if (op.type === 'add_series') {
    // các buổi bỏ vì trùng tính theo giờ cũ: tính lại theo giờ mới
    const world = withOthers(data, others);
    // chuỗi hằng tuần bắt đầu hôm nay mà giờ mới đã qua: tính từ mai, như Trợ lý
    if (movesToTomorrow(a) && slot.start < nowMinutes()) a.first_date = addDays(today(), 1);
    if (Array.isArray(a.skipped)) {
      // ngày nghỉ lễ người dùng nói thì giữ nguyên dù đổi giờ; thẻ chỉ có ngày nghỉ thì không tự bỏ thêm buổi trùng
      const off = plannedOff(a);
      const clash = Array.isArray(a.skip_dates) && a.skip_conflicts !== true ? [] : clashingDates(world, a, slot.start, duration);
      a.skipped = [...new Set([...off, ...clash])].sort();
    }
    const skipped = Array.isArray(a.skipped) ? a.skipped : [];
    const dates = newSeriesDates(a).filter((d) => !skipped.includes(d));
    const rule = firstBrokenRule(data, a, dates, slot.start, slot.end);
    if (rule) a.breaks_rule = rule;
    const taken = blocksOn(world, dates);
    const busy = dates.filter((d) => taken.get(d)!.reduce((sum, b) => sum + b.end - b.start, duration) > 600);
    if (busy.length) a.over_capacity = busy;
    return { ...op, args: { ...a, duration } };
  }
  const date = slot.date ?? String(op.args.date);
  a.date = date;
  delete a.set_duration;
  if (op.type === 'add_task') a.duration = duration;
  else if (duration !== a.duration) a.set_duration = duration;
  const task = data.tasks.find((t) => t.id === a.task_id);
  const clash = recurrenceConflicts(withOthers(data, others), date, slot.start, duration, typeof a.task_id === 'string' ? a.task_id : undefined);
  if (clash.length) a.conflicts = clash.map((title) => ({ title }));
  // hạn và nhãn của việc sau khi áp (đề xuất dời có thể đổi kèm)
  const { due, dueTime } = dueAfter(task, a);
  if (task && due && (date > due || (date === due && dueTime !== undefined && slot.end > dueTime))) {
    a.after_due = due;
    if (dueTime !== undefined) a.deadline_minute = dueTime;
  }
  const rule = brokenRule(data, date, slot.start, slot.end, labelAfter(task, a));
  if (rule) a.breaks_rule = rule;
  const load = prospectiveLoad(withOthers(data, others), date, duration, a.task_id);
  if (load > 600) a.over_capacity = load;
  // giữ phần đầu câu (tên việc, dấu hiệu phân biệt việc trùng tên), chỉ thay ngày giờ
  const cut = Math.max(op.preview.lastIndexOf(' vào '), op.preview.lastIndexOf(' sang '));
  const preview = `${cut > 0 ? op.preview.slice(0, cut) : op.preview} ${op.type === 'move' ? 'sang' : 'vào'} ${fmtDateShort(date)} ${fmtClock(slot.start)}–${fmtEndClock(slot.end)}`;
  return { ...op, args: a, preview };
}

/** Lý do khung giờ mới không dùng được (đã qua, ngoài ngày, lịch lặp vướng buổi nào đó); trùng giờ thường thì để người dùng quyết. */
export function slotIssue(data: AppData, op: AgentOp): string | null {
  const start = Number(op.args.start);
  const end = start + (durationOf(op) ?? 0);
  if (end <= start) return 'Giờ kết thúc phải sau giờ bắt đầu.';
  if (end - start < 5) return 'Cần ít nhất 5 phút.';
  const r = applyOps(data, [op], today(), () => `tam${++tmp}`, nowMinutes(), true).results[0];
  if (r.ok || !r.reason) return null;
  return r.reason.charAt(0).toUpperCase() + r.reason.slice(1) + '.';
}

const EARLIEST = 8 * 60;
const LATEST = 22 * 60;

/** Giờ gần giờ bị trùng nhất mà mọi buổi của chuỗi mới đều trống, trong 8:00–22:00 và không trái điều đã nhớ. */
function nextFreeSeries(data: AppData, op: AgentOp, others: readonly AgentOp[], duration: number): number | null {
  const wantedStart = Number(op.args.start);
  const off = plannedOff(op.args);
  const dates = newSeriesDates(op.args).filter((d) => !off.includes(d));
  if (!dates.length || dates[0]! < today()) return null;
  const busy = [...blocksOn(withOthers(data, others), dates).values()].flat();
  const from = dates[0] === today() && !movesToTomorrow(op.args) ? Math.max(EARLIEST, nowMinutes() + 5) : EARLIEST;
  const starts: number[] = [];
  for (let s = ceil15(from); s + duration <= LATEST; s += 15) {
    if (!busy.some((b) => b.start < s + duration && s < b.end)) starts.push(s);
  }
  return starts.sort((x, y) => Math.abs(x - wantedStart) - Math.abs(y - wantedStart))
    .find((s) => !firstBrokenRule(data, op.args, dates, s, s + duration)) ?? null;
}

/** Dời hay đổi lịch cả chuỗi: giờ gần nhất mà app áp được trọn vẹn và không trái điều đã nhớ, trong 8:00–22:00. */
function nextFreeChange(data: AppData, op: AgentOp, others: readonly AgentOp[], duration: number): number | null {
  const wantedStart = Number(op.args.start);
  const world = withOthers(data, others);
  const dates = changedDates(op.args);
  const args = { ...op.args };
  for (const k of FLAGS) delete args[k];
  const starts: number[] = [];
  for (let s = EARLIEST; s + duration <= LATEST; s += 15) starts.push(s);
  return starts.sort((x, y) => Math.abs(x - wantedStart) - Math.abs(y - wantedStart)).find((s) => !firstBrokenRule(data, args, dates, s, s + duration)
    && applyOps(world, [{ ...op, args: { ...args, start: s } }], today(), () => `tam${++tmp}`, nowMinutes()).results[0]?.ok) ?? null;
}

/** Thẻ đổi được giờ của mục trùng này ngay (nút "Dời sang"). */
export const canShift = (data: AppData, op: AgentOp): boolean => canEditTime(op) || isSeriesChange(op) || asMove(data, op) !== null;

/**
 * Giờ trống để gợi ý dời khi trùng giờ, xong trước 22:00 và không trái điều đã nhớ. Việc một lần: gần nhất sau giờ bị trùng trong
 * cùng ngày, hết thì lùi về trước (từ 8:00). Chuỗi mới: giờ mọi buổi đều trống.
 */
export function nextFree(data: AppData, given: AgentOp, others: readonly AgentOp[]): number | null {
  const op = asMove(data, given) ?? given;
  const duration = durationOf(op);
  if (isSeriesChange(op)) return duration === undefined || int(op.args.start) === undefined ? null : nextFreeChange(data, op, others, duration);
  if (op.type === 'add_series') return duration === undefined || int(op.args.start) === undefined ? null : nextFreeSeries(data, op, others, duration);
  const date = op.args.date;
  if (!isPlace(op) || typeof date !== 'string' || duration === undefined || date < today()) return null;
  const world = withOthers(data, others);
  const id = typeof op.args.task_id === 'string' ? op.args.task_id : undefined;
  const task = data.tasks.find((t) => t.id === id);
  const soonest = date === today() ? nowMinutes() + 5 : 0;
  const ok = (s: number) => !recurrenceConflicts(world, date, s, duration, id).length
    && !brokenRule(data, date, s, s + duration, labelAfter(task, op.args));
  const start = Number(op.args.start);
  for (let s = ceil15(Math.max(start + 1, soonest)); s + duration <= LATEST; s += 15) if (ok(s)) return s;
  const first = ceil15(Math.max(EARLIEST, soonest));
  for (let s = Math.floor(Math.min(start - 1, LATEST - duration) / 15) * 15; s >= first; s -= 15) if (ok(s)) return s;
  return null;
}

/* ---------- thao tác trên thẻ (kho Trợ lý) ---------- */

/** Các mục người dùng muốn (hay được tích sẵn), chưa xét mục nào phải đi cùng mục nào. */
const wanted = (p: Proposal): string[] => [...(p.picked ?? initialChoice(p))].filter((id) => !p.superseded?.[id]);

/** Các mục đang chọn. Mục dùng chỗ của việc ở mục khác chỉ được tính khi mục kia cũng được chọn. */
export const chosenOf = (given: Proposal): Set<string> => {
  const { data } = useStore.getState();
  const p = liveProposal(data, given);
  return onlySatisfied(needsOf(data, p), wanted(p));
};

const patchProposal = (msgId: number, fn: (p: Proposal) => Proposal) =>
  useAssistant.getState().patch(msgId, (m) => (m.proposal?.state === 'pending' ? { ...m, proposal: fn(m.proposal) } : m));

const add = (list: Iterable<string>, ids: readonly string[]) => [...new Set([...list, ...ids])];
const without = (list: Iterable<string>, ids: readonly string[]) => [...list].filter((x) => !ids.includes(x));

export function pickOps(msgId: number, ids: readonly string[], on: boolean): void {
  // tích một mục thì tích luôn các mục nó cần; bỏ một mục thì chosenOf tự bỏ các mục cần nó, tích lại là chúng trở lại
  patchProposal(msgId, (p) => ({
    ...p, picked: on ? add(wanted(p), [...withNeeds(needsOf(useStore.getState().data, p), ids)]) : without(wanted(p), ids),
  }));
}

/** Các mục khác đang chọn trên cùng thẻ, để mục đang sửa không đè lên chúng. */
export const othersOf = (p: Proposal, op: AgentOp): AgentOp[] => {
  const chosen = chosenOf(p);
  return p.ops.filter((o) => o.id !== op.id && chosen.has(o.id));
};

/**
 * Thay vài mục trên thẻ. Dấu dữ liệu đã xem (contexts) tính lại cho các mục đó; mục nào có việc đã đổi từ lúc Trợ lý đọc thì giữ
 * dấu cũ, để lúc duyệt vẫn bị phát hiện.
 */
function replaceOps(p: Proposal, data: AppData, changed: ReadonlyMap<string, AgentOp>): Pick<Proposal, 'ops' | 'contexts'> {
  const contexts = { ...p.contexts };
  for (const o of p.ops) {
    const next = changed.get(o.id);
    const seen = contexts[o.id];
    if (next && seen !== undefined && !reviewIssue(seen, data, o)) contexts[o.id] = reviewContext(data, next);
  }
  return { ops: p.ops.map((o) => changed.get(o.id) ?? o), ...(p.contexts ? { contexts } : {}) };
}

/**
 * Mục vừa đổi giờ, và các mục cùng ngày có cờ "ngày bận hơn 10 giờ" không còn đúng. Tính cả mục đang bỏ trống như máy chủ: người
 * dùng tích thêm sau đó thì cờ vẫn đủ.
 */
function reloaded(p: Proposal, data: AppData, next: AgentOp, days: ReadonlySet<unknown>): Map<string, AgentOp> {
  const ops = p.ops.filter((o) => !p.superseded?.[o.id]).map((o) => (o.id === next.id ? next : o));
  return new Map([[next.id, next], ...ops.flatMap((o): Array<[string, AgentOp]> => {
    const { date, over_capacity: was, ...rest } = o.args;
    const minutes = durationOf(o);
    if (!isPlace(o) || typeof date !== 'string' || !days.has(date) || int(o.args.start) === undefined || !minutes) return [];
    const load = prospectiveLoad(withOthers(data, ops.filter((x) => x.id !== o.id)), date, minutes, o.args.task_id);
    const now = load > 600 ? load : undefined;
    return now === was ? [] : [[o.id, { ...o, args: { ...rest, date, ...(now ? { over_capacity: now } : {}) } }]];
  })]);
}

/** Đổi giờ một mục. Trả câu báo nếu giờ không dùng được; trùng giờ thì mục chuyển lên phần cần chọn. */
export function editSlot(msgId: number, opId: string, slot: Slot): string | null {
  const p = useAssistant.getState().msgs.find((m) => m.id === msgId)?.proposal;
  const op = p?.ops.find((o) => o.id === opId);
  if (!p || !op || p.state !== 'pending') return null;
  const data = useStore.getState().data;
  const next = withSlot(data, asMove(data, op) ?? op, othersOf(p, op), slot);
  if (isPlace(next)) {
    const rules = clashingRules(data, p.ops, next);
    delete next.args.incompatible_with;
    if (rules.length) next.args.incompatible_with = rules;
  }
  const issue = slotIssue(data, next);
  if (issue) return issue;
  const clash = Array.isArray(next.args.conflicts);
  patchProposal(msgId, (x) => ({
    ...x,
    ...replaceOps(x, data, reloaded(x, data, next, new Set([op.args.date, next.args.date]))),
    picked: clash ? without(wanted(x), [opId]) : add(wanted(x), [opId]),
    settled: without(x.settled ?? [], [opId]),
  }));
  return null;
}

/** Đặt lại một mục đúng như bản đã có (đổi qua đổi lại giữa giờ trống và giờ đang trùng). */
export function restoreOp(msgId: number, op: AgentOp): void {
  patchProposal(msgId, (p) => ({ ...p, ...replaceOps(p, useStore.getState().data, new Map([[op.id, op]])) }));
}

/**
 * Thẻ cũ nhìn theo lịch lúc này cộng `others` (các mục sẽ duyệt cùng): mục có giờ mà chỗ đó đã có việc thì mang cờ trùng giờ, để
 * người dùng chọn giờ trước thay vì bấm duyệt rồi mới bị từ chối.
 */
export function markClashes(data: AppData, p: Proposal, others: readonly AgentOp[]): Proposal {
  let world: AppData | undefined;
  const ops = p.ops.map((o) => {
    const start = int(o.args.start);
    const duration = durationOf(o);
    if (!isPlace(o) || typeof o.args.date !== 'string' || start === undefined || !duration || p.superseded?.[o.id] || p.settled?.includes(o.id)
      || (Array.isArray(o.args.conflicts) && o.args.conflicts.length)) return o;
    world ??= withOthers(data, others);
    const clash = recurrenceConflicts(world, o.args.date, start, duration, typeof o.args.task_id === 'string' ? o.args.task_id : undefined);
    return clash.length ? { ...o, args: { ...o.args, conflicts: clash.map((title) => ({ title })) } } : o;
  });
  return ops.some((o, i) => o !== p.ops[i]) ? { ...p, ops } : p;
}

/** Vẫn dùng giờ đang trùng. Mục khác trên thẻ bị trùng cũng được đánh dấu, để lúc áp không từ chối lẫn nhau. */
export function keepClash(msgId: number, opId: string): void {
  patchProposal(msgId, (p) => {
    const op = p.ops.find((o) => o.id === opId);
    if (!op) return p;
    const s = Number(op.args.start);
    const e = s + (durationOf(op) ?? 0);
    const hit = isPlace(op) ? othersOf(p, op).filter((o) => isPlace(o) && o.args.date === op.args.date
      && Number(o.args.start) < e && s < Number(o.args.start) + (durationOf(o) ?? 0)).map((o) => o.id) : [];
    const mark = { title: String(op.args.title ?? '') };
    const marked = p.ops.filter((o) => hit.includes(o.id))
      .map((o): [string, AgentOp] => [o.id, { ...o, args: { ...o.args, conflicts: [...(Array.isArray(o.args.conflicts) ? o.args.conflicts : []), mark] } }]);
    return {
      ...p,
      ...replaceOps(p, useStore.getState().data, new Map(marked)),
      picked: add(wanted(p), [opId]),
      settled: add(p.settled ?? [], [opId, ...hit]),
    };
  });
}
