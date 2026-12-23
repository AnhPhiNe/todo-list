import type { AgentOp } from './agentClient';
import { applyOps, vacates } from './agentOps';
import { today } from './time';
import { recurrenceConflicts } from '../store/repeat';
import type { AppData } from '../store/types';
import type { Proposal } from '../store/assistant';

/**
 * Các mục trên thẻ dựa vào nhau: "xóa A, xếp B vào giờ của A" hay "đổi chỗ A với B". Không đọc câu chữ, không cần máy chủ báo:
 * mục X cần mục Y khi thử áp cả thẻ thì X được, mà bỏ Y ra thì X bị từ chối. Tính lại theo lịch hiện tại, nên đổi giờ trên thẻ hay
 * tự xóa A ở nơi khác thì ràng buộc cũng hết.
 */
export type Needs = ReadonlyMap<string, readonly string[]>;
const NONE: Needs = new Map();

const isMemory = (o: AgentOp) => o.type === 'remember' || o.type === 'forget';
/** Mục còn duyệt được, bỏ ghi nhớ và cờ "trái luật mới" (selectionConflict tự lo phần đó). */
const simulated = (p: Pick<Proposal, 'ops' | 'superseded'>): AgentOp[] => p.ops.filter((o) => !isMemory(o) && !p.superseded?.[o.id])
  .map((o) => (o.args.incompatible_with === undefined ? o : { ...o, args: { ...o.args, incompatible_with: undefined } }));

let tmp = 0;
const simulate = (data: AppData, ops: AgentOp[], checkLoad: boolean) => applyOps(data, ops, today(), () => `thu${++tmp}`, 0, checkLoad);

function findNeeds(data: AppData, p: Proposal): Needs {
  const live = simulated(p);
  const leaving = live.filter(vacates).map((o) => o.id);
  if (!leaving.length || live.length < 2) return NONE;
  const passing = (without: ReadonlySet<string>) => new Set(
    simulate(data, live.filter((o) => !without.has(o.id)), Boolean(p.contexts)).results.filter((r) => r.ok).map((r) => r.op.id));
  const all = passing(new Set());
  const needs = new Map<string, string[]>();
  for (const { id } of live) {
    if (!all.has(id)) continue;
    const others = leaving.filter((x) => x !== id && all.has(x));
    if (!others.length || passing(new Set(others)).has(id)) continue;
    // bỏ dần từng mục không cần tới, còn lại là nhóm nhỏ nhất
    const dropped = new Set<string>();
    for (const x of others) {
      if (passing(new Set([...dropped, x])).has(id)) dropped.add(x);
    }
    needs.set(id, others.filter((x) => !dropped.has(x)));
  }
  return needs;
}

const cache = new WeakMap<Proposal, { data: AppData; needs: Needs }>();
export function needsOf(data: AppData, p: Proposal): Needs {
  if (p.state !== 'pending') return NONE;
  const known = cache.get(p);
  if (known?.data === data) return known.needs;
  const needs = findNeeds(data, p);
  cache.set(p, { data, needs });
  return needs;
}

/** `ids` cùng mọi mục chúng cần, kể cả bắc cầu. */
export function withNeeds(needs: Needs, ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  for (const id of out) for (const other of needs.get(id) ?? []) out.add(other);
  return out;
}

/** Bỏ các mục mà mục chúng cần không được chọn. */
export function onlySatisfied(needs: Needs, picked: Iterable<string>): Set<string> {
  const out = new Set(picked);
  for (let size = -1; size !== out.size;) {
    size = out.size;
    for (const id of out) if ((needs.get(id) ?? []).some((x) => !out.has(x))) out.delete(id);
  }
  return out;
}

/**
 * Máy chủ xét từng mục theo thứ tự, nên khi đổi chỗ hai việc thì mục đầu mang cờ trùng giờ với việc sắp rời đi ở mục sau. Bỏ các
 * cờ đó trước khi hiện thẻ; người dùng bỏ mục sau thì mục đầu cũng không được chọn (needsOf).
 */
export function dropSettledClashes(data: AppData, ops: AgentOp[]): AgentOp[] {
  const flagged = (o: AgentOp) => ['schedule', 'move', 'add_task'].includes(o.type) && Array.isArray(o.args.conflicts) && o.args.conflicts.length > 0;
  if (!ops.some(vacates) || !ops.some(flagged)) return ops;
  const live = simulated({ ops });
  const { data: after, results } = simulate(data, live, false);
  const gone = live.filter((o, i) => vacates(o) && results[i]?.ok);
  const titleOf = (o: AgentOp) => data.tasks.find((t) => t.id === o.args.task_id)?.title ?? o.args.title;
  const leaving = new Set<unknown>(gone.map(titleOf));
  const known = new Set(data.tasks.map((t) => t.id));
  return ops.map((o) => {
    const { date, start, conflicts, ...rest } = o.args;
    const minutes = o.args.set_duration ?? o.args.duration;
    if (!flagged(o) || typeof date !== 'string' || typeof start !== 'number' || typeof minutes !== 'number') return o;
    const own = typeof o.args.task_id === 'string' ? o.args.task_id
      : after.tasks.find((t) => !known.has(t.id) && t.title === o.args.title && t.date === date && t.start === start)?.id;
    const still = recurrenceConflicts(after, date, start, minutes, own);
    const kept = (conflicts as unknown[]).filter((c) => {
      const title = (c as { title?: unknown } | null)?.title;
      return typeof title !== 'string' || !leaving.has(title) || still.includes(title);
    });
    if (kept.length === (conflicts as unknown[]).length) return o;
    return { ...o, args: { ...rest, date, start, ...(kept.length ? { conflicts: kept } : {}) } };
  });
}
