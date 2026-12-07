import { CONSENT_KEY, hasConsent } from './agentConsent';
import { chat, resume, warmAgent, type AgentOp, type ChatTurn } from './agentClient';
import { APPLIED_MEANWHILE, SUPERSEDED, WITHDRAWN, applyOps, sharedEntity, splitAlreadyApplied } from './agentOps';
import { buildSnapshot } from './agentSnapshot';
import { nowMinutes, today } from './time';
import { useAssistant, type Fallback, type Msg, type Proposal } from '../store/assistant';
import { useAuth } from '../store/auth';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';
import { workspaceKey } from '../store/workspace';
import { currentGoogleBusy } from './googleCalendar';
import { recordAppliedReplan } from './betaInterest';
import { beginAgentRequest, shouldKeepAgentRequest } from './agentRequest';
import { DEFAULT_IMAGE_PROMPT, IMAGE_HISTORY_MARKER } from './imageAttach';
import { createTokenBuffer } from './tokenBuffer';

/** Hành động của Trợ lý dùng chung cho trang Trợ lý, khung trượt, Ctrl K và các nút trong app (không phụ thuộc React). */

export { CONSENT_KEY, hasConsent };

export function giveConsent(): void {
  try {
    localStorage.setItem(workspaceKey(CONSENT_KEY), '1');
  } catch {
    /* bỏ qua */
  }
}

/** Ghi chú kết quả duyệt gửi kèm lượt trước, để Trợ lý biết đề xuất cũ đã được áp hay bị bỏ qua. */
export function outcomeNote(m: Msg): string {
  const p = m.proposal;
  if (!p) return '';
  if (p.state === 'pending' && p.ops.every((o) => p.superseded?.[o.id])) {
    return '\n\n[Kết quả: các đề xuất của lượt này đã được thay bằng đề xuất sau hoặc rút lại]';
  }
  if (p.state === 'pending') return '\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]';
  if (p.state === 'dismissed') return '\n\n[Kết quả: người dùng đã bỏ qua các đề xuất của lượt này]';
  const ok = p.results?.filter((r) => r.ok).length ?? 0;
  return `\n\n[Kết quả: người dùng đã duyệt ${ok}/${p.ops.length} đề xuất]`;
}

let abort: AbortController | null = null;

export function stopAgent(): void {
  abort?.abort();
}

export function resetAgentWorkspace() {
  stopAgent();
  abort = null;
  cancelPending();
  useAssistant.getState().clear();
  useAssistant.getState().setPanel(false);
}

/** Câu người dùng trong lịch sử gửi lại Trợ lý: câu từng kèm ảnh chỉ mang dấu "[đã gửi kèm 1 ảnh]", không gửi lại ảnh. */
function historyText(m: Pick<Msg, 'text' | 'image'>): string {
  return m.image ? `${IMAGE_HISTORY_MARKER} ${m.text}` : m.text;
}

/**
 * Gửi một câu cho Trợ lý và cập nhật cuộc trò chuyện theo luồng sự kiện.
 * `image`: một ảnh đã nén (data URL) gửi kèm; chỉ chọn ảnh mà không gõ gì thì gửi kèm câu mặc định.
 */
export async function sendToAgent(raw: string, image?: string): Promise<void> {
  const message = raw.trim() || (image ? DEFAULT_IMAGE_PROMPT : '');
  const st = useAssistant.getState();
  if (!message || st.busy) return;
  const scope = useAuth.getState().user?.id ?? 'guest';
  const history: ChatTurn[] = st.msgs
    .filter((m) => m.text && !m.error)
    .map((m) => {
      const note = outcomeNote(m);
      return { role: m.role, content: historyText(m).slice(0, Math.max(0, 4000 - note.length)) + note };
    });
  st.push({ role: 'user', text: message, ...(image ? { image } : {}), steps: [] });
  const id = st.push({ role: 'assistant', text: '', steps: [], streaming: true });
  const { patch, setBusy, setFallback } = useAssistant.getState();
  // phương án dự phòng chỉ thuộc về câu này; câu gõ tay thì không có
  setFallback(nextFallback ? { ...nextFallback, msgId: id } : null);
  nextFallback = null;
  const snapshot = buildSnapshot(useStore.getState().data, today(), nowMinutes(), currentGoogleBusy());
  const sentAt = Date.now();
  setBusy(true);
  const controller = new AbortController();
  abort = controller;
  // chữ chảy về theo từng mẩu: gom lại, mỗi khung hình ghi một lần; mọi cập nhật khác ghi phần chữ đang chờ trước
  const tokens = createTokenBuffer((text) => patch(id, (m) => ({ ...m, text: m.text + text })));
  try {
    // cùng câu nhưng khác ảnh là lượt khác: dấu vân tay gồm cả ảnh
    const request = await beginAgentRequest(scope, image ? `${message}\n${image}` : message);
    if (controller !== abort || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const sent = historyText({ text: message, image });
    if (request.repeated && history.at(-1)?.role === 'user' && history.at(-1)?.content === sent) history.pop();
    for await (const ev of chat(message, history.slice(-10), snapshot, request.id, controller.signal, image)) {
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
          return { ...m, steps };
        });
      } else if (ev.type === 'proposal') {
        const meanwhile = appliedMeanwhile(ev.ops, id, sentAt);
        patch(id, (m) => ({
          ...m,
          proposal: {
            threadId: ev.thread_id, ops: ev.ops, version: snapshot.version, state: 'pending',
            ...(meanwhile.length ? { superseded: Object.fromEntries(meanwhile.map((x) => [x, APPLIED_MEANWHILE])) } : {}),
          },
        }));
        closeOlderProposals(id, ev.ops, SUPERSEDED);
      } else if (ev.type === 'final') {
        request.finish();
        if (ev.withdraw_pending) closeOlderProposals(id, null, WITHDRAWN);
        patch(id, (m) => ({ ...m, text: ev.text || m.text, streaming: false, meta: { tokens: ev.tokens, ms: ev.ms } }));
      } else if (ev.type === 'error') {
        if (!shouldKeepAgentRequest(ev.code)) request.finish();
        if (ev.quota) useAuth.getState().setQuota(ev.quota);
        else if (shouldKeepAgentRequest(ev.code)) void useAuth.getState().refreshProfile();
        if (ev.code === 'auth_required') useAuth.getState().openAuthModal();
        patch(id, (m) => ({ ...m, error: ev.message, streaming: false }));
      }
    }
  } catch (e) {
    tokens.flush();
    // luồng bị đứt giữa chừng: bấm Dừng thì im lặng, còn lại báo rõ để người dùng biết thử lại
    if ((e as Error).name === 'AbortError') patch(id, (m) => ({ ...m, text: m.text || 'Đã dừng.' }));
    else patch(id, (m) => ({ ...m, error: 'Mất kết nối với Trợ lý giữa chừng. Bạn thử lại nhé.' }));
  } finally {
    tokens.flush();
    if (abort === controller) {
      patch(id, (m) => ({ ...m, streaming: false }));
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
export function previousAnswerId(msgs: readonly Msg[], msgId: number): number | undefined {
  return msgs.filter((x) => x.role === 'assistant' && x.id < msgId).at(-1)?.id;
}

/** Duyệt hoặc bỏ qua đề xuất của một câu trả lời. Một đề xuất chỉ áp một lần, cả lô trong một bước Hoàn tác. */
export function decideProposal(m: Msg, chosen: Set<string>): void {
  // đọc lại thẻ trong kho: thẻ mới có thể vừa thay vài mục sau lần vẽ cuối
  const p = useAssistant.getState().msgs.find((x) => x.id === m.id)?.proposal ?? m.proposal;
  if (!p || p.state !== 'pending') return;
  // mục đã bị thay hoặc rút lại không áp, kể cả khi giao diện cũ còn tích
  const accepted = p.ops.filter((o) => chosen.has(o.id) && !p.superseded?.[o.id]);
  let results: Proposal['results'] = [];
  if (accepted.length) {
    const st = useStore.getState();
    // đề xuất đã áp ở một thẻ khác trong cuộc trò chuyện (Trợ lý đề xuất lại khi người dùng bổ sung) thì không áp lần hai
    const appliedBefore = useAssistant
      .getState()
      .msgs.flatMap((x) => (x.id !== m.id && x.proposal?.state === 'applied' ? (x.proposal.results ?? []).filter((r) => r.ok).map((r) => r.op) : []));
    const { fresh, repeats } = splitAlreadyApplied(accepted, appliedBefore);
    const out = applyOps(st.data, fresh, today(), () => makeId('t'), currentGoogleBusy());
    results = p.ops.flatMap((o) => [...out.results, ...repeats].filter((r) => r.op.id === o.id));
    const ok = results.filter((r) => r.ok).length;
    if (ok) st.change(`Trợ lý đã áp ${ok} đề xuất. Ctrl Z để hoàn tác.`, () => out.data);
    else if (!fresh.length) st.say('Các đề xuất đã chọn đều đã áp ở đề xuất trước.');
    else st.say('Không áp được đề xuất nào vì dữ liệu đã đổi.');
    const userId = useAuth.getState().user?.id;
    if (userId && results.some((r) => r.ok && r.op.type === 'move')) recordAppliedReplan(userId, p.threadId);
  }
  useAssistant.getState().patch(m.id, (x) => ({
    ...x,
    proposal: { ...p, superseded: x.proposal?.superseded ?? p.superseded, state: accepted.length ? 'applied' : 'dismissed', results, decidedAt: Date.now() },
  }));
  const acceptedIds = new Set(accepted.map((o) => o.id));
  void resume(p.threadId, p.ops.map((o) => ({ op_id: o.id, accept: acceptedIds.has(o.id) })));
}

/**
 * Hỏi Trợ lý từ bất cứ đâu trong app: mở khung trượt (trừ khi đang ở trang Trợ lý) rồi gửi câu hỏi.
 * Chưa đồng ý chia sẻ dữ liệu thì khung hiện màn đồng ý trước, câu hỏi được giữ lại và gửi sau khi bật.
 * `fallback` là phương án làm ngay không cần Trợ lý, hiện khi Trợ lý không trả lời được.
 */
export function askAgent(message: string, opts: { fallback?: Fallback; onAssistantPage?: boolean } = {}): void {
  warmAgent();
  const st = useAssistant.getState();
  if (!opts.onAssistantPage) st.setPanel(true);
  if (st.busy) {
    // không lặng lẽ bỏ yêu cầu: nói rõ để người dùng hỏi lại sau
    useStore.getState().say('Trợ lý đang trả lời câu trước, bạn đợi chút rồi hỏi lại nhé.');
    return;
  }
  nextFallback = opts.fallback ?? null;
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

/** Phương án dự phòng cho câu sắp gửi; sendToAgent gắn nó vào đúng câu trả lời. */
let nextFallback: Fallback | null = null;

/** Đóng khung khi chưa bật Trợ lý thì bỏ câu hỏi đang chờ, để nó không bị gửi bất ngờ về sau. */
export function cancelPending(): void {
  pendingAsk = null;
  nextFallback = null;
}

/** Câu hỏi chờ người dùng bật Trợ lý. */
let pendingAsk: string | null = null;

export function consentAndSendPending(): void {
  giveConsent();
  const q = pendingAsk;
  pendingAsk = null;
  if (q) void sendToAgent(q);
}
