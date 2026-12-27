import type { AgentOp } from './agentClient';
import { MOVED } from './agentOps';
import { useAssistant, type Msg, type Proposal } from '../store/assistant';

/**
 * Gộp mục còn chờ ở thẻ cũ vào một thẻ để duyệt một lần, hoàn tác một lần. Mục chỉ chuyển nhà lúc người dùng bấm: thẻ nhận ghi
 * `nguon`, thẻ cũ đánh dấu MOVED. Mở lại thẻ đã gộp thì mục về đúng thẻ cũ, nên lúc chờ duyệt mỗi mục luôn ở thẻ gốc của nó.
 */

/** Chỉ gom thẻ trong chừng này tin gần nhất, bằng đoạn Trợ lý còn nhớ. */
const NEAR = 10;

const liveOps = (p: Proposal): AgentOp[] => p.ops.filter((o) => !p.superseded?.[o.id]);
/** Còn mục duyệt được. */
export const isOpen = (m: Msg | undefined): boolean => Boolean(m?.proposal && m.proposal.state === 'pending' && liveOps(m.proposal).length);

/** Thẻ của câu trả lời cuối (nếu còn chờ) và các thẻ cũ còn chờ sẽ hiện chung với nó ở cuối cuộc trò chuyện. */
export function waitingOf(msgs: readonly Msg[]): { fresh: Msg | undefined; older: Msg[] } {
  const last = msgs.at(-1);
  const fresh = isOpen(last) ? last : undefined;
  return { fresh, older: msgs.slice(-NEAR).filter((m) => m !== fresh && isOpen(m)) };
}

const patchProposal = (id: number, fn: (p: Proposal) => Proposal) =>
  useAssistant.getState().patch(id, (m) => (m.proposal ? { ...m, proposal: fn(m.proposal) } : m));

/** Chuyển các mục đã chọn ở thẻ cũ sang thẻ `target` (đang chờ). Trả mã mới của chúng trên thẻ đó. */
export function moveInto(target: number, picks: ReadonlyMap<number, ReadonlySet<string>>): string[] {
  const { msgs } = useAssistant.getState();
  const added: AgentOp[] = [];
  const contexts: Record<string, string> = {};
  const settled: string[] = [];
  const nguon: NonNullable<Proposal['nguon']> = {};
  for (const [from, ids] of picks) {
    const p = msgs.find((m) => m.id === from)?.proposal;
    if (from === target || p?.state !== 'pending') continue;
    const ops = liveOps(p).filter((o) => ids.has(o.id));
    if (!ops.length) continue;
    const next = (id: unknown) => `${from}-${String(id)}`;
    for (const o of ops) {
      const rules = o.args.incompatible_with;
      added.push({ ...o, id: next(o.id), ...(Array.isArray(rules) ? { args: { ...o.args, incompatible_with: rules.map(next) } } : {}) });
      const seen = p.contexts?.[o.id];
      if (seen !== undefined) contexts[next(o.id)] = seen;
      if (p.settled?.includes(o.id)) settled.push(next(o.id));
      nguon[next(o.id)] = { msg: from, op: o.id };
    }
    patchProposal(from, (x) => ({ ...x, superseded: { ...x.superseded, ...Object.fromEntries(ops.map((o) => [o.id, MOVED])) } }));
  }
  if (added.length) {
    patchProposal(target, (p) => ({
      ...p,
      ops: [...p.ops, ...added],
      ...(Object.keys(contexts).length ? { contexts: { ...p.contexts, ...contexts } } : {}),
      settled: [...(p.settled ?? []), ...settled],
      nguon: { ...p.nguon, ...nguon },
    }));
  }
  return added.map((o) => o.id);
}

/** Trả các mục đã gộp về thẻ cũ của chúng. Thẻ chỉ gồm mục gộp thì biến mất. */
export function moveBack(target: number): void {
  const { msgs } = useAssistant.getState();
  const m = msgs.find((x) => x.id === target);
  const p = m?.proposal;
  if (!m || !p?.nguon) return;
  const home = Object.entries(p.nguon).filter(([, src]) => msgs.find((x) => x.id === src.msg)?.proposal?.state === 'pending');
  for (const [, src] of home) {
    patchProposal(src.msg, (x) => ({ ...x, superseded: Object.fromEntries(Object.entries(x.superseded ?? {}).filter(([id]) => id !== src.op)) }));
  }
  const gone = new Set(home.map(([id]) => id));
  const ops = p.ops.filter((o) => !gone.has(o.id));
  if (!ops.length && !m.text) return useAssistant.setState((s) => ({ msgs: s.msgs.filter((x) => x.id !== target) }));
  patchProposal(target, (x) => ({ ...x, ops, nguon: Object.fromEntries(Object.entries(x.nguon ?? {}).filter(([id]) => !gone.has(id))) }));
}

/** Thẻ chỉ sinh ra để gộp mục cũ, không phải câu trả lời của Trợ lý. */
export const isMergeOnly = (m: Msg): boolean => !m.text && Boolean(m.proposal?.nguon);

export interface Outcome {
  ok: boolean;
  text: string;
  state: Proposal['state'];
}
/** Kết quả các mục của `id` đã được quyết ở thẻ gộp: mã mục -> kết quả. */
export function movedOutcomes(msgs: readonly Msg[], id: number): Map<string, Outcome> {
  const out = new Map<string, Outcome>();
  for (const { proposal: p } of msgs) {
    for (const [now, src] of Object.entries(p?.nguon ?? {})) {
      if (src.msg !== id || !p) continue;
      const r = p.results?.find((x) => x.op.id === now);
      out.set(src.op, { ok: Boolean(r?.ok), state: p.state, text: r?.ok ? (p.state === 'undone' ? 'đã hoàn tác' : 'đã áp') : r?.reason ?? p.superseded?.[now] ?? 'bỏ qua' });
    }
  }
  return out;
}
