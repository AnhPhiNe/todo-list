import { CONSENT_KEY, hasConsent } from './agentConsent';
import { chat, resume, warmAgent, type AgentOp, type ChatTurn } from './agentClient';
import { APPLIED_MEANWHILE, SUPERSEDED, WITHDRAWN, applyOps, selectionConflict, reviewContext, reviewIssue, sharedEntity, splitAlreadyApplied } from './agentOps';
import { ALREADY_DONE, lastingReasons, liveProposal } from './proposalLive';
import { dropSettledClashes } from './proposalLinks';
import { isMergeOnly, isOpen, moveBack, movedOutcomes, moveInto } from './proposalMerge';
import { cutText } from './text';
import { UNVERIFIED_APPLY, UNVERIFIED_UNDO, expectedStoredValue, matchesApprovedEffect, storedValue } from './agentVerification';
import { pendingBlocks } from './agentPending';
import { buildSnapshot } from './agentSnapshot';
import { nowMinutes, today } from './time';
import { unloadChat, useAssistant, type Msg, type Proposal } from '../store/assistant';
import { remainingCredits, useAuth } from '../store/auth';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';
import { workspaceAccount, workspaceKey } from '../store/workspace';
import type { AppData } from '../store/types';
import type { IsoDate } from './time';
import { beginAgentRequest, shouldKeepAgentRequest } from './agentRequest';
import { createTokenBuffer } from './tokenBuffer';

/** Hành động của Trợ lý dùng chung cho trang Trợ lý, khung trượt, Ctrl K và các nút trong app (không phụ thuộc React). */

export { CONSENT_KEY, hasConsent };

function giveConsent(): void {
  try {
    localStorage.setItem(workspaceKey(CONSENT_KEY), '1');
  } catch {
    /* bỏ qua */
  }
}

/** Câu mô tả một mục trong ghi chú. Lịch lặp dài hơn: cắt ngắn thì mất ngày kết thúc, lượt sau Trợ lý không biết lặp tới bao giờ. */
const brief = (op: AgentOp): string => cutText(op.preview, op.type.endsWith('_series') ? 180 : 90);

/** Mã từng mục còn chờ để Trợ lý rút đúng mục người dùng bỏ (withdraw_pending.pending_ids). */
function pendingNote(msgId: number, p: Proposal): string {
  const open = p.ops.filter((o) => !p.superseded?.[o.id]).map((o) => `${msgId}.${o.id}: ${brief(o).replace(/[|\]]/g, ' ')}`);
  return `\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: ${open.join(' | ')}]`;
}

/** Ghi chú kết quả duyệt gửi kèm lượt trước, để Trợ lý biết đề xuất cũ đã được áp hay bị bỏ qua. */
export function outcomeNote(m: Msg): string {
  if (!m.proposal) return '';
  const live = liveProposal(useStore.getState().data, m.proposal);
  // mục gộp từ thẻ cũ được ghi ở ghi chú của thẻ cũ, nơi Trợ lý đã đề xuất chúng
  const p = live.nguon ? { ...live, ops: live.ops.filter((o) => !live.nguon![o.id]) } : live;
  if (!p.ops.length) return '';
  const moved = movedOutcomes(useAssistant.getState().msgs, m.id);
  if (p.state === 'pending' && moved.size) {
    const items = p.ops.flatMap((o) => (moved.has(o.id) ? [`${brief(o)} — ${cutText(moved.get(o.id)!.text, 55)}`] : []));
    const waiting = p.ops.some((o) => !p.superseded?.[o.id]) ? pendingNote(m.id, p) : '';
    return `${waiting}\n\n[Kết quả: đã áp ${[...moved.values()].filter((x) => x.text === 'đã áp').length}/${moved.size}. ${items.join('; ')}]`;
  }
  if (p.state === 'pending' && p.ops.every((o) => p.superseded?.[o.id])) {
    if (p.ops.some((o) => !m.proposal!.superseded?.[o.id])) {
      return `\n\n[Kết quả: không còn mục nào chờ duyệt. ${p.ops.map((o) => `${brief(o)} — ${cutText(p.superseded![o.id]!, 55)}`).join('; ')}]`;
    }
    return '\n\n[Kết quả: các đề xuất của lượt này đã được thay bằng đề xuất sau hoặc rút lại]';
  }
  if (p.state === 'pending') return pendingNote(m.id, p);
  if (p.state === 'dismissed') return '\n\n[Kết quả: người dùng đã bỏ qua các đề xuất của lượt này]';
  const ok = p.results?.filter((r) => r.ok && p.ops.some((o) => o.id === r.op.id)).length ?? 0;
  const items = p.ops.map((op) => {
    const result = p.results?.find((r) => r.op.id === op.id);
    const status = result?.ok ? (p.state === 'undone' ? 'đã hoàn tác' : 'đã áp') : result?.reason ?? p.superseded?.[op.id] ?? 'bỏ qua';
    return brief(op) + ' — ' + cutText(status, 55);
  });
  return `\n\n[Kết quả: ${p.state === 'undone' ? 'đã hoàn tác' : 'đã áp'} ${ok}/${p.ops.length}. ${items.join('; ')}${p.undoIssue ? `. ${p.undoIssue}` : ''}]`;
}

/** Số tin nhắn gần nhất gửi kèm; thẻ cũ hơn thì Trợ lý không thấy nên cũng không giữ giờ. */
const HISTORY_TURNS = 10;

let abort: AbortController | null = null;

export function stopAgent(): void {
  abort?.abort();
}

export function resetAgentWorkspace() {
  stopAgent();
  abort = null;
  cancelPending();
  unloadChat();
  useAssistant.getState().setPanel(false);
}

/** Gửi một câu cho Trợ lý và cập nhật cuộc trò chuyện theo luồng sự kiện. */
export async function sendToAgent(raw: string): Promise<void> {
  const message = raw.trim();
  const st = useAssistant.getState();
  if (!message || st.busy) return;
  const scope = useAuth.getState().user?.id ?? 'guest';
  const talk = st.msgs.filter((m) => m.text && !m.error);
  const history: ChatTurn[] = talk.map((m) => {
    const note = outcomeNote(m);
    return { role: m.role, content: cutText(m.text, Math.max(0, 4000 - note.length)) + note };
  });
  st.forgetPrev();
  const leftBefore = remainingCredits(useAuth.getState().profile);
  const askedId = st.push({ role: 'user', text: message, steps: [] });
  const id = st.push({ role: 'assistant', text: '', steps: [], streaming: true });
  const { patch, setBusy } = useAssistant.getState();
  const baseline = useStore.getState().data;
  const held = pendingBlocks(baseline, talk.slice(-HISTORY_TURNS), today());
  const snapshot = { ...buildSnapshot(baseline, today(), nowMinutes(), message), ...(held.length ? { pendingBusy: held } : {}) };
  const sentAt = Date.now();
  setBusy(true);
  const controller = new AbortController();
  abort = controller;
  // chữ chảy về theo từng mẩu: gom lại, mỗi khung hình ghi một lần; mọi cập nhật khác ghi phần chữ đang chờ trước
  const tokens = createTokenBuffer((text) => patch(id, (m) => ({ ...m, text: m.text + text })));
  let request: Awaited<ReturnType<typeof beginAgentRequest>> | undefined;
  try {
    request = await beginAgentRequest(scope, message);
    if (controller !== abort || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (request.repeated && history.at(-1)?.role === 'user' && history.at(-1)?.content === message) history.pop();
    let draft: { thread_id: string; ops: AgentOp[] } | undefined;
    for await (const ev of chat(message, history.slice(-HISTORY_TURNS), snapshot, request.id, controller.signal)) {
      if (controller !== abort) return;
      if (ev.type === 'token') {
        tokens.push(ev.text);
        continue;
      }
      tokens.flush();
      if (ev.type === 'quota') {
        useAuth.getState().setQuota(ev);
      } else if (ev.type === 'step') {
        patch(id, (m) => {
          const steps = [...m.steps];
          if (ev.phase === 'start') steps.push({ tool: ev.tool, done: false });
          else {
            const i = steps.findIndex((s) => s.tool === ev.tool && !s.done);
            if (i >= 0) steps[i] = { ...steps[i], done: true, ok: ev.ok, error: ev.error };
            else steps.push({ tool: ev.tool, done: true, ok: ev.ok, error: ev.error ?? ev.notes?.join('; ') });
          }
          return { ...m, steps, ...(ev.phase === 'start' ? { textAt: m.text.length } : {}) };
        });
      } else if (ev.type === 'draft') {
        const ops = dropSettledClashes(baseline, ev.ops);
        patch(id, (m) => ({ ...m, draft: ops }));
      } else if (ev.type === 'proposal') {
        draft = ev;
      } else if (ev.type === 'final') {
        request.finish();
        if (ev.pending && draft && draft.thread_id === ev.thread_id) {
          const ops = dropSettledClashes(baseline, draft.ops);
          const meanwhile = appliedMeanwhile(ops, id, sentAt);
          patch(id, (m) => ({
            ...m,
            draft: undefined,
            tuNhap: Boolean(m.draft?.length),
            proposal: {
              threadId: ev.thread_id, ops, version: snapshot.version, state: 'pending',
              proposalMs: Math.max(0, Date.now() - sentAt),
              contexts: Object.fromEntries(ops.map(op => [op.id, reviewContext(baseline, op)])),
              ...(meanwhile.length ? { superseded: Object.fromEntries(meanwhile.map((x) => [x, APPLIED_MEANWHILE])) } : {}),
            },
          }));
          closeOlderProposals(id, ops, SUPERSEDED);
        }
        // Mã "<tin nhắn>.<op>" đóng đúng từng mục; chỉ khi không mã nào ánh xạ được (ghi chú cũ không có mã, "prevN")
        // mới dùng cờ withdraw_pending để đóng mọi thẻ cũ chưa duyệt.
        const ids = (ev.withdrawn ?? []).filter((key) => !key.startsWith('prev'));
        if (ids.length) closeWithdrawn(id, ids);
        else if (ev.withdraw_pending) closeOlderProposals(id, null, WITHDRAWN);
        patch(id, (m) => ({
          ...m, text: ev.text || m.text, streaming: false, draft: undefined, meta: { tokens: ev.tokens, ms: ev.ms },
        }));
      } else if (ev.type === 'error') {
        if (!shouldKeepAgentRequest(ev.code)) request.finish();
        if (ev.quota) useAuth.getState().setQuota(ev.quota);
        else if (shouldKeepAgentRequest(ev.code)) void useAuth.getState().refreshProfile();
        if (ev.code === 'auth_required') useAuth.getState().openAuthModal();
        // chỉ nói "chưa bị trừ lượt" khi máy chủ gửi lại số lượt và số đó không giảm
        const refunded = Boolean(ev.quota) && remainingCredits(useAuth.getState().profile) >= leftBefore;
        patch(id, (m) => ({ ...m, error: ev.message, streaming: false, draft: undefined, ...(refunded ? { refunded } : {}) }));
      }
    }
  } catch (e) {
    tokens.flush();
    // luồng bị đứt giữa chừng: bấm Dừng thì im lặng, còn lại báo rõ để người dùng biết thử lại
    if ((e as Error).name === 'AbortError') {
      // máy chủ đã khép lượt vừa dừng: gửi lại đúng câu cũ phải là một lượt mới
      request?.finish();
      const a = useAssistant.getState();
      const answer = a.msgs.find((m) => m.id === id);
      // chưa kịp trả lời gì thì trả câu về ô nhập để sửa rồi gửi lại
      if (controller === abort && answer && !answer.text && !answer.proposal) {
        if (answer.draft?.length) useStore.getState().say('Đã dừng. Chưa lưu gì vào lịch.');
        useAssistant.setState({ msgs: a.msgs.filter((m) => m.id !== id && m.id !== askedId), draft: a.draft || message });
      }
    }
    else patch(id, (m) => ({ ...m, error: 'Mất kết nối với Trợ lý giữa chừng. Bạn thử lại nhé.' }));
  } finally {
    tokens.flush();
    if (abort === controller) {
      patch(id, (m) => ({ ...m, streaming: false, draft: undefined }));
      setBusy(false);
      abort = null;
    }
  }
}

/**
 * Thẻ mới đến: các mục còn chờ ở thẻ cũ đụng cùng thực thể (cùng việc, cùng chuỗi, cùng tên việc mới) không duyệt được nữa,
 * để duyệt thẻ cũ sau đó không tạo việc thứ hai hay dời về giờ cũ. `newOps` null: Trợ lý rút lại mọi mục còn chờ ở thẻ cũ.
 */
export function closeOlderProposals(newMsgId: number, newOps: readonly AgentOp[] | null, reason: string): void {
  const { msgs, patch } = useAssistant.getState();
  const prev = previousAnswerId(msgs, newMsgId);
  for (const x of msgs) {
    const p = x.proposal;
    if (x.id >= newMsgId || !p || p.state !== 'pending') continue;
    // khớp theo tên chỉ với thẻ của lượt ngay trước; thẻ xa hơn chỉ khớp theo id việc, chuỗi, điều nhớ
    const ids = newOps ? sharedEntity(p.ops, newOps, x.id === prev) : p.ops.map((o) => o.id);
    const fresh = ids.filter((opId) => !p.superseded?.[opId]);
    if (!fresh.length) continue;
    patch(x.id, (msg) => msg.proposal
      ? { ...msg, proposal: { ...msg.proposal, superseded: { ...msg.proposal.superseded, ...Object.fromEntries(fresh.map((opId) => [opId, reason])) } } }
      : msg);
  }
}

/** Trợ lý rút lại đúng các mục này ("<id tin nhắn>.<op_id>") trên thẻ cũ còn chờ; mục khác vẫn duyệt được. */
export function closeWithdrawn(newMsgId: number, keys: readonly string[]): void {
  const { msgs, patch } = useAssistant.getState();
  for (const x of msgs) {
    const p = x.proposal;
    if (x.id >= newMsgId || !p || p.state !== 'pending') continue;
    const ids = p.ops.map((o) => o.id).filter((opId) => keys.includes(`${x.id}.${opId}`) && !p.superseded?.[opId]);
    if (!ids.length) continue;
    patch(x.id, (msg) => msg.proposal
      ? { ...msg, proposal: { ...msg.proposal, superseded: { ...msg.proposal.superseded, ...Object.fromEntries(ids.map((opId) => [opId, WITHDRAWN])) } } }
      : msg);
  }
}

/** Mục của thẻ mới đụng cùng thực thể với đề xuất người dùng đã áp ở thẻ cũ TRONG LÚC Trợ lý đang trả lời câu này. */
function appliedMeanwhile(ops: readonly AgentOp[], msgId: number, sentAt: number): string[] {
  const msgs = useAssistant.getState().msgs;
  const prev = previousAnswerId(msgs, msgId);
  return msgs.flatMap((x) =>
    x.id < msgId && x.proposal?.state === 'applied' && (x.proposal.decidedAt ?? 0) >= sentAt
      ? sharedEntity(ops, (x.proposal.results ?? []).filter((r) => r.ok).map((r) => r.op), x.id === prev)
      : [],
  );
}

/** Câu trả lời của Trợ lý ngay trước câu trả lời `msgId` (lượt kế trước). */
function previousAnswerId(msgs: readonly Msg[], msgId: number): number | undefined {
  return msgs.filter((x) => x.role === 'assistant' && x.id < msgId && !isMergeOnly(x)).at(-1)?.id;
}

export const APPLIED_TOAST = 'Trợ lý đã áp';
const undoOf = new Map<number, () => void>();

/** Lần duyệt này còn là thay đổi mới nhất, nên hoàn tác đúng nó mà không đụng việc khác. */
export const canUndoProposal = (msgId: number, last: (() => void) | undefined): boolean => last !== undefined && undoOf.get(msgId) === last;

export function undoProposal(msgId: number): void {
  const st = useStore.getState();
  if (!canUndoProposal(msgId, st.history.at(-1)?.onUndo)) return;
  st.undo();
  // thẻ đã tự ghi kết quả; chỉ giữ thông báo khi hoàn tác có trục trặc
  if (useStore.getState().toast?.message === 'Đã hoàn tác') st.dismissToast();
}

/** Mở lại thẻ đã bỏ qua hoặc đã hoàn tác để duyệt tiếp. */
export function reopenProposal(msgId: number): void {
  const state = useAssistant.getState().msgs.find((m) => m.id === msgId)?.proposal?.state;
  if (state === 'dismissed' || state === 'undone') moveBack(msgId);
  useAssistant.getState().patch(msgId, (m) => m.proposal && (m.proposal.state === 'dismissed' || m.proposal.state === 'undone')
    ? { ...m, proposal: { ...m.proposal, state: 'pending', superseded: lastingReasons(m.proposal), results: undefined, undoIssue: undefined, decidedAt: undefined } }
    : m);
}

/** Tích thói quen được giữ khi hoàn tác (toggleHabit ghi cả vào các bước hoàn tác), nên không tính khi so đã hoàn tác đúng chưa. */
const withoutHabitLog = (d: AppData): AppData => ({ ...d, habits: d.habits.map((h) => ({ ...h, log: {} })) });

function commitVerifiedProposal(msgId: number, day: IsoDate, before: ReturnType<typeof useStore.getState>, plan: AppData, count: number): string | undefined {
  const account = workspaceAccount();
  const original = storedValue(before.data);
  const planned = storedValue(withoutHabitLog(before.data));
  const expected = expectedStoredValue(before.data, plan, day);
  const checking = 'Đang kiểm tra thay đổi của Trợ lý…';
  let committed = false;
  const onUndo = () => {
    if (!committed) return;
    const verified = workspaceAccount() === account && storedValue(withoutHabitLog(useStore.getState().data)) === planned;
    useAssistant.getState().patch(msgId, msg => msg.proposal ? {
      ...msg,
      proposal: { ...msg.proposal, ...(verified ? { state: 'undone' } : { undoIssue: UNVERIFIED_UNDO }) },
    } : msg);
    if (!verified && workspaceAccount() === account) useStore.getState().say(UNVERIFIED_UNDO);
  };
  if (original === expected) return UNVERIFIED_APPLY;
  let writeThrew = false;
  try {
    before.change(checking, current => {
      if (workspaceAccount() !== account || current !== before.data) throw new Error(UNVERIFIED_APPLY);
      return plan;
    }, onUndo);
  } catch {
    writeThrew = true;
  }
  const actual = useStore.getState();
  const entry = actual.history.at(-1);
  const ownsWrite = entry?.onUndo === onUndo;
  if (workspaceAccount() !== account) return UNVERIFIED_APPLY;
  if (!writeThrew && ownsWrite && storedValue(entry.data) === original && storedValue(actual.data) === expected && actual.toast?.message === checking) {
    committed = true;
    undoOf.set(msgId, onUndo);
    useStore.setState({ toast: { ...actual.toast, message: `${APPLIED_TOAST} ${count} đề xuất` } });
    return;
  }
  // khôi phục trọn lần duyệt để lỗi không để lại nửa chuỗi hay nhãn mới không có việc; nếu đã có thay đổi khác thêm bước
  // hoàn tác thì không ghi đè thay đổi đó bằng dữ liệu cũ
  if (ownsWrite || actual.history === before.history) {
    if (ownsWrite || storedValue(actual.data) !== original) {
      const data = storedValue(before.data) === original ? before.data : JSON.parse(original) as AppData;
      useStore.setState({ data, history: before.history });
    }
    if (storedValue(useStore.getState().data) === original) return `${UNVERIFIED_APPLY} Dữ liệu đã được khôi phục.`;
  }
  return `${UNVERIFIED_APPLY} Hãy kiểm tra dữ liệu trước khi thử lại.`;
}

const deciding = new Set<number>();

/** Duyệt hoặc bỏ qua đề xuất của một câu trả lời. Một đề xuất chỉ áp một lần, cả lô trong một bước Hoàn tác. */
export function decideProposal(m: Msg, chosen: Set<string>): void {
  if (deciding.has(m.id)) return;
  deciding.add(m.id);
  try {
    decidePendingProposal(m.id, chosen);
  } finally {
    deciding.delete(m.id);
  }
}

/**
 * Quyết một lần các mục đang chọn trên thẻ mới nhất (`host`) và trên các thẻ cũ: một bước áp, một bước hoàn tác, một kết quả. Không có
 * thẻ mới nhất đang chờ thì kết quả nằm ở một tin mới cuối cuộc trò chuyện. `accept` false: bỏ qua các mục này.
 */
export function decideTogether(host: number | undefined, picks: ReadonlyMap<number, ReadonlySet<string>>, accept = true): void {
  const { msgs, push } = useAssistant.getState();
  const older = new Map([...picks].filter(([id, ids]) => id !== host && ids.size && isOpen(msgs.find((m) => m.id === id))));
  if (host === undefined && !older.size) return;
  const first = msgs.find((m) => older.has(m.id))?.proposal;
  const target = host ?? push({ role: 'assistant', text: '', steps: [], proposal: { threadId: '', ops: [], version: first?.version ?? '', state: 'pending' } });
  const moved = moveInto(target, older);
  const m = useAssistant.getState().msgs.find((x) => x.id === target);
  if (!m) return;
  decideProposal(m, new Set(accept ? [...(picks.get(target) ?? []), ...moved] : []));
  const after = useAssistant.getState().msgs;
  // chưa quyết được (điều cần nhớ trái nhau): trả mục về thẻ cũ để người dùng chọn lại
  if (after.find((x) => x.id === target)?.proposal?.state === 'pending') return moveBack(target);
  // thẻ cũ không còn mục chờ thì báo máy chủ kết quả của nó
  for (const id of older.keys()) {
    const p = after.find((x) => x.id === id)?.proposal;
    if (!p?.threadId || p.ops.some((o) => !p.superseded?.[o.id])) continue;
    const done = movedOutcomes(after, id);
    const ok = (o: AgentOp) => done.get(o.id)?.ok ?? false;
    void resume(p.threadId, p.ops.map((o) => ({ op_id: o.id, accept: ok(o), applied: ok(o) })), undefined, p.proposalMs);
  }
}

function decidePendingProposal(msgId: number, chosen: Set<string>): void {
  // đọc lại thẻ trong kho: thẻ mới có thể vừa thay vài mục sau lần vẽ cuối
  const stored = useAssistant.getState().msgs.find((x) => x.id === msgId)?.proposal;
  if (!stored || stored.state !== 'pending') return;
  const p = liveProposal(useStore.getState().data, stored);
  // mục đã bị thay hoặc rút lại không áp, kể cả khi giao diện cũ còn tích
  const applyStart = performance.now();
  const accepted = p.ops.filter((o) => chosen.has(o.id) && !stored.superseded?.[o.id]);
  const account = workspaceAccount();
  const st = useStore.getState();
  const conflict = selectionConflict(accepted, chosen, st.data.labels);
  if (conflict) {
    st.say(conflict);
    return;
  }
  let results: Proposal['results'] = [];
  if (accepted.length) {
    // đề xuất đã áp ở một thẻ khác trong cuộc trò chuyện (Trợ lý đề xuất lại khi người dùng bổ sung) thì không áp lần hai
    const appliedBefore = useAssistant
      .getState()
      .msgs.flatMap((x) => (x.id !== msgId && x.proposal?.state === 'applied' ? (x.proposal.results ?? []).filter((r) => r.ok).map((r) => r.op) : []));
    const { fresh, repeats } = splitAlreadyApplied(accepted, appliedBefore);
    const changed = new Map(fresh.flatMap((op): Array<[AgentOp, string]> => {
      const seen = p.contexts?.[op.id];
      const reason = p.superseded?.[op.id] ?? (seen === undefined ? undefined : reviewIssue(seen, st.data, op)?.reason);
      return reason ? [[op, reason]] : [];
    }));
    const applicable = fresh.filter(op => !changed.has(op));
    const day = today();
    const verified = new Set<AgentOp>();
    let failed: string | undefined;
    let applied: NonNullable<Proposal['results']>;
    try {
      const out = applyOps(st.data, applicable, day, () => makeId('t'), nowMinutes(), Boolean(p.contexts), (op, before, after) => {
        if (matchesApprovedEffect(op, before, after, day)) verified.add(op);
      });
      applied = out.results;
      const successes = applied.filter(result => result.ok);
      if (applied.length !== applicable.length || applied.some((result, index) => result.op !== applicable[index])) {
        throw new Error(UNVERIFIED_APPLY);
      }
      if (successes.length) {
        failed = successes.every(result => verified.has(result.op))
          ? commitVerifiedProposal(msgId, day, st, out.data, successes.length) : UNVERIFIED_APPLY;
      }
    } catch {
      failed = UNVERIFIED_APPLY;
      applied = applicable.map(op => ({ op, ok: false, reason: UNVERIFIED_APPLY }));
    }
    if (workspaceAccount() !== account) return;
    if (failed) applied = applied.map(result => result.ok ? { ...result, ok: false, reason: failed } : result);
    const decisions = [...applied, ...[...changed].flatMap(([op, reason]) => (reason === ALREADY_DONE ? [] : [{ op, ok: false, reason }])), ...repeats];
    results = p.ops.flatMap(o => decisions.filter(result => result.op.id === o.id));
    if (failed) useStore.getState().say(failed);
    else if (!fresh.length) st.say('Các đề xuất đã chọn đều đã áp ở đề xuất trước.');
    else if (results.length && !results.some(r => r.ok)) st.say('Không áp được đề xuất nào vì dữ liệu đã đổi.');
  }
  useAssistant.getState().patch(msgId, (x) => ({
    ...x,
    proposal: { ...p, ...x.proposal, superseded: p.superseded, state: x.proposal?.state === 'undone' ? 'undone' : accepted.length ? 'applied' : 'dismissed', results, decidedAt: Date.now() },
  }));
  const acceptedIds = new Set(accepted.map((o) => o.id));
  if (p.threadId) void resume(p.threadId, p.ops.filter((o) => !p.nguon?.[o.id]).map((o) => ({ op_id: o.id, accept: acceptedIds.has(o.id), applied: results?.some((r) => r.ok && r.op.id === o.id) ?? false })), Math.round(performance.now() - applyStart), p.proposalMs);
}

/**
 * Hỏi Trợ lý từ bất cứ đâu trong app: mở khung trượt (trừ khi đang ở trang Trợ lý) rồi gửi câu hỏi.
 * Chưa đồng ý chia sẻ dữ liệu thì khung hiện màn đồng ý trước, câu hỏi được giữ lại và gửi sau khi bật.
 */
export function askAgent(message: string, opts: { onAssistantPage?: boolean } = {}): void {
  warmAgent();
  const st = useAssistant.getState();
  if (!opts.onAssistantPage) st.setPanel(true);
  if (st.busy) {
    // không lặng lẽ bỏ yêu cầu: nói rõ để người dùng hỏi lại sau
    useStore.getState().say('Trợ lý đang trả lời câu trước, bạn đợi chút rồi hỏi lại nhé.');
    return;
  }
  const auth = useAuth.getState();
  if (auth.configured && !auth.user) {
    pendingAsk = message;
    return;
  }
  if (!hasConsent()) {
    pendingAsk = message;
    return;
  }
  void sendToAgent(message);
}

/** Đóng khung khi chưa bật Trợ lý thì bỏ câu hỏi đang chờ, để nó không bị gửi bất ngờ về sau. */
export function cancelPending(): void {
  pendingAsk = null;
}

/** Câu hỏi chờ người dùng bật Trợ lý. */
let pendingAsk: string | null = null;

export function consentAndSendPending(): void {
  giveConsent();
  const q = pendingAsk;
  pendingAsk = null;
  if (q) void sendToAgent(q);
}
