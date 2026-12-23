import type { AgentOp } from './agentClient';
import { applyOps, dueAfter, placeEdits, prospectiveLoad, reviewContext } from './agentOps';
import { ceil15 } from './schedule';
import { fmtClock, fmtDateShort, fmtEndClock, nowMinutes, today, weekday, type IsoDate } from './time';
import { recurrenceConflicts } from '../store/repeat';
import { DAY_CODES, type AppData } from '../store/types';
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

const FLAGS = ['conflicts', 'conflicts_all', 'after_due', 'deadline_minute', 'breaks_rule', 'outside_window', 'off_hours', 'over_capacity', 'long_duration'];

/** Đề xuất với khung giờ mới, cờ cảnh báo tính lại theo lịch hiện tại. */
export function withSlot(data: AppData, op: AgentOp, others: readonly AgentOp[], slot: Slot): AgentOp {
  const a: AgentOp['args'] = { ...op.args };
  for (const k of FLAGS) delete a[k];
  const duration = slot.end - slot.start;
  a.start = slot.start;
  a.user_specified = true;
  if (op.type === 'add_series') return { ...op, args: { ...a, duration } };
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
  const load = prospectiveLoad(data, date, duration, a.task_id);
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

/** Giờ trống gần nhất sau giờ bị trùng, trong cùng ngày, xong trước 22:00 và không trái điều đã nhớ. */
export function nextFree(data: AppData, op: AgentOp, others: readonly AgentOp[]): number | null {
  const duration = durationOf(op);
  const date = op.args.date;
  if (!isPlace(op) || typeof date !== 'string' || duration === undefined || date < today()) return null;
  const world = withOthers(data, others);
  const id = typeof op.args.task_id === 'string' ? op.args.task_id : undefined;
  const task = data.tasks.find((t) => t.id === id);
  const from = Math.max(Number(op.args.start) + 1, date === today() ? nowMinutes() + 5 : 0);
  for (let s = ceil15(from); s + duration <= 22 * 60; s += 15) {
    if (!recurrenceConflicts(world, date, s, duration, id).length && !brokenRule(data, date, s, s + duration, labelAfter(task, op.args))) return s;
  }
  return null;
}

/* ---------- thao tác trên thẻ (kho Trợ lý) ---------- */

export const chosenOf = (p: Proposal): Set<string> =>
  new Set([...(p.picked ?? initialChoice(p))].filter((id) => !p.superseded?.[id]));

const patchProposal = (msgId: number, fn: (p: Proposal) => Proposal) =>
  useAssistant.getState().patch(msgId, (m) => (m.proposal?.state === 'pending' ? { ...m, proposal: fn(m.proposal) } : m));

const add = (list: Iterable<string>, ids: readonly string[]) => [...new Set([...list, ...ids])];
const without = (list: Iterable<string>, ids: readonly string[]) => [...list].filter((x) => !ids.includes(x));

export function pickOps(msgId: number, ids: readonly string[], on: boolean): void {
  patchProposal(msgId, (p) => ({ ...p, picked: on ? add(chosenOf(p), ids) : without(chosenOf(p), ids) }));
}

/** Các mục khác đang chọn trên cùng thẻ, để mục đang sửa không đè lên chúng. */
export const othersOf = (p: Proposal, op: AgentOp): AgentOp[] => {
  const chosen = chosenOf(p);
  return p.ops.filter((o) => o.id !== op.id && chosen.has(o.id));
};

/** Đổi giờ một mục. Trả câu báo nếu giờ không dùng được; trùng giờ thì mục chuyển lên phần cần chọn. */
export function editSlot(msgId: number, opId: string, slot: Slot): string | null {
  const p = useAssistant.getState().msgs.find((m) => m.id === msgId)?.proposal;
  const op = p?.ops.find((o) => o.id === opId);
  if (!p || !op || p.state !== 'pending') return null;
  const data = useStore.getState().data;
  const next = withSlot(data, op, othersOf(p, op), slot);
  const issue = slotIssue(data, next);
  if (issue) return issue;
  const known = p.contexts?.[opId];
  const clash = Array.isArray(next.args.conflicts);
  patchProposal(msgId, (x) => ({
    ...x,
    ops: x.ops.map((o) => (o.id === opId ? next : o)),
    // việc đã đổi từ lúc Trợ lý đọc thì giữ dấu cũ, để lúc duyệt vẫn bị phát hiện
    ...(known !== undefined && known === reviewContext(data, op) ? { contexts: { ...x.contexts, [opId]: reviewContext(data, next) } } : {}),
    picked: clash ? without(chosenOf(x), [opId]) : add(chosenOf(x), [opId]),
    settled: without(x.settled ?? [], [opId]),
  }));
  return null;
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
    return {
      ...p,
      ops: p.ops.map((o) => (hit.includes(o.id) ? { ...o, args: { ...o.args, conflicts: [...(Array.isArray(o.args.conflicts) ? o.args.conflicts : []), mark] } } : o)),
      picked: add(chosenOf(p), [opId]),
      settled: add(p.settled ?? [], [opId, ...hit]),
    };
  });
}

export function dropClash(msgId: number, opId: string): void {
  patchProposal(msgId, (p) => ({ ...p, picked: without(chosenOf(p), [opId]), settled: add(p.settled ?? [], [opId]) }));
}
