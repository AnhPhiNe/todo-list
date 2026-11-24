import { chat, resume, type ChatTurn } from './agentClient';
import { applyOps } from './agentOps';
import { buildSnapshot } from './agentSnapshot';
import { nowMinutes, today } from './time';
import { useAssistant, type Fallback, type Msg, type Proposal } from '../store/assistant';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';

/** Hành động của Trợ lý dùng chung cho trang Trợ lý, khung trượt, Ctrl K và các nút trong app (không phụ thuộc React). */

export const CONSENT_KEY = 'nhip-agent-consent';

export function hasConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

export function giveConsent(): void {
  try {
    localStorage.setItem(CONSENT_KEY, '1');
  } catch {
    /* bỏ qua */
  }
}

/** Ghi chú kết quả duyệt gửi kèm lượt trước, để Trợ lý biết đề xuất cũ đã được áp hay bị bỏ qua. */
export function outcomeNote(m: Msg): string {
  const p = m.proposal;
  if (!p) return '';
  if (p.state === 'pending') return '\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]';
  if (p.state === 'dismissed') return '\n\n[Kết quả: người dùng đã bỏ qua các đề xuất của lượt này]';
  const ok = p.results?.filter((r) => r.ok).length ?? 0;
  return `\n\n[Kết quả: người dùng đã duyệt ${ok}/${p.ops.length} đề xuất]`;
}

let abort: AbortController | null = null;

export function stopAgent(): void {
  abort?.abort();
}

/** Gửi một câu cho Trợ lý và cập nhật cuộc trò chuyện theo luồng sự kiện. */
export async function sendToAgent(raw: string): Promise<void> {
  const message = raw.trim();
  const st = useAssistant.getState();
  if (!message || st.busy) return;
  const history: ChatTurn[] = st.msgs
    .filter((m) => m.text && !m.error)
    .map((m) => {
      const note = outcomeNote(m);
      return { role: m.role, content: m.text.slice(0, Math.max(0, 4000 - note.length)) + note };
    });
  st.push({ role: 'user', text: message, steps: [] });
  const id = st.push({ role: 'assistant', text: '', steps: [], streaming: true });
  const { patch, setBusy, setFallback } = useAssistant.getState();
  // phương án dự phòng chỉ thuộc về câu này; câu gõ tay thì không có
  setFallback(nextFallback ? { ...nextFallback, msgId: id } : null);
  nextFallback = null;
  const snapshot = buildSnapshot(useStore.getState().data, today(), nowMinutes());
  setBusy(true);
  abort = new AbortController();
  try {
    for await (const ev of chat(message, history.slice(-10), snapshot, abort.signal)) {
      if (ev.type === 'token') patch(id, (m) => ({ ...m, text: m.text + ev.text }));
      else if (ev.type === 'step') {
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
        patch(id, (m) => ({ ...m, proposal: { threadId: ev.thread_id, ops: ev.ops, version: snapshot.version, state: 'pending' } }));
      } else if (ev.type === 'final') {
        patch(id, (m) => ({ ...m, text: ev.text || m.text, streaming: false, meta: { tokens: ev.tokens, ms: ev.ms } }));
      } else if (ev.type === 'error') {
        patch(id, (m) => ({ ...m, error: ev.message, streaming: false }));
      }
    }
  } catch (e) {
    // luồng bị đứt giữa chừng: bấm Dừng thì im lặng, còn lại báo rõ để người dùng biết thử lại
    if ((e as Error).name === 'AbortError') patch(id, (m) => ({ ...m, text: m.text || 'Đã dừng.' }));
    else patch(id, (m) => ({ ...m, error: 'Mất kết nối với Trợ lý giữa chừng. Bạn thử lại nhé.' }));
  } finally {
    patch(id, (m) => ({ ...m, streaming: false }));
    setBusy(false);
    abort = null;
  }
}

/** Duyệt hoặc bỏ qua đề xuất của một câu trả lời. Một đề xuất chỉ áp một lần, cả lô trong một bước Hoàn tác. */
export function decideProposal(m: Msg, chosen: Set<string>): void {
  const p = m.proposal;
  if (!p || p.state !== 'pending') return;
  const accepted = p.ops.filter((o) => chosen.has(o.id));
  let results: Proposal['results'] = [];
  if (accepted.length) {
    const st = useStore.getState();
    const out = applyOps(st.data, accepted, today(), () => makeId('t'));
    results = out.results;
    const ok = results.filter((r) => r.ok).length;
    if (ok) st.change(`Trợ lý đã áp ${ok} đề xuất. Ctrl Z để hoàn tác.`, () => out.data);
    else st.say('Không áp được đề xuất nào vì dữ liệu đã đổi.');
  }
  useAssistant.getState().patch(m.id, (x) => ({ ...x, proposal: { ...p, state: accepted.length ? 'applied' : 'dismissed', results } }));
  void resume(p.threadId, p.ops.map((o) => ({ op_id: o.id, accept: chosen.has(o.id) })));
}

/**
 * Hỏi Trợ lý từ bất cứ đâu trong app: mở khung trượt (trừ khi đang ở trang Trợ lý) rồi gửi câu hỏi.
 * Chưa đồng ý chia sẻ dữ liệu thì khung hiện màn đồng ý trước, câu hỏi được giữ lại và gửi sau khi bật.
 * `fallback` là phương án làm ngay không cần Trợ lý, hiện khi Trợ lý không trả lời được.
 */
export function askAgent(message: string, opts: { fallback?: Fallback; onAssistantPage?: boolean } = {}): void {
  const st = useAssistant.getState();
  if (!opts.onAssistantPage) st.setPanel(true);
  if (st.busy) {
    // không lặng lẽ bỏ yêu cầu: nói rõ để người dùng hỏi lại sau
    useStore.getState().say('Trợ lý đang trả lời câu trước, bạn đợi chút rồi hỏi lại nhé.');
    return;
  }
  nextFallback = opts.fallback ?? null;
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
