import { useAssistant, type Msg } from '../store/assistant';
import { useStore } from '../store/store';
import { emptyData } from '../store/seed';
import type { AgentOp, ConfirmRecord } from './agentClient';
import { CONSENT_KEY, outcomeNote, sendToAgent } from './agentActions';
import { WITHDRAWN, applyOps } from './agentOps';

/**
 * Compatibility while versions overlap (the app is a PWA: an old frontend keeps calling a new backend until the user reloads,
 * and a backend rollback puts a new frontend in front of the previous backend).
 * This file is the NEW frontend facing an OLD backend (commit daa8059) and the limits both backends share.
 * The old frontend against the new backend lives in agent/tests/test_client_compat.py and tests/integration/agentCompat.test.tsx.
 */
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT_KEY, '1');
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const sse = (events: Array<[string, unknown]>) => events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');
const op = (id: string, extra: Partial<AgentOp> = {}): AgentOp => ({
  id, type: 'add_task', args: { title: 'Họp ' + id, duration: 30, date: '2099-01-05', start: 540 }, preview: 'Thêm “Họp ' + id + '”', risk: 'low', ...extra,
});
const answer = () => useAssistant.getState().msgs.at(-1)!;
const stream = (events: Array<[string, unknown]>) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(sse(events), { status: 200 }));

/** What the previous backend streamed: no `confirm`, no `withdrawn`, `withdraw_pending` as the only way to close old cards. */
const oldFinal = (extra: Record<string, unknown> = {}) => ['final', { text: 'Xong.', thread_id: 'th', tokens: 5, ms: 9, pending: false, ...extra }] as [string, unknown];

describe('new frontend, old backend: events', () => {
  it('a proposal followed by a final without confirm/withdrawn still becomes a card', async () => {
    stream([['proposal', { thread_id: 'th', ops: [op('op1')] }], oldFinal({ pending: true, text: 'Chờ bạn duyệt 1 đề xuất' })]);
    await sendToAgent('Thêm họp 9h');
    expect(answer()).toMatchObject({ text: 'Chờ bạn duyệt 1 đề xuất', streaming: false, proposal: { state: 'pending', threadId: 'th' } });
    expect(answer().confirm).toBeUndefined();
    expect(answer().proposal?.ops).toHaveLength(1);
  });

  it('a final without pending never shows a card, even if a proposal event arrived (the old stream could not do this, a stale one must not)', async () => {
    stream([['proposal', { thread_id: 'th', ops: [op('op1')] }], oldFinal({ pending: false })]);
    await sendToAgent('Thêm họp 9h');
    expect(answer().proposal).toBeUndefined();
  });

  it('the boolean withdraw_pending alone closes every older pending card', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const first = useAssistant.getState().push({ role: 'assistant', text: 'cũ', steps: [], proposal: { threadId: 'a', ops: [op('op1'), op('op2')], version: 'v', state: 'pending' } });
    stream([oldFinal({ withdraw_pending: true })]);
    await sendToAgent('Thôi bỏ họp đó');
    const closed = useAssistant.getState().msgs.find(m => m.id === first)!.proposal!;
    expect(closed.superseded).toEqual({ op1: WITHDRAWN, op2: WITHDRAWN });
  });

  it('keyed ids close only the named rows; a legacy prev id falls back to the boolean', async () => {
    const first = useAssistant.getState().push({ role: 'assistant', text: 'cũ', steps: [], proposal: { threadId: 'a', ops: [op('op1'), op('op2')], version: 'v', state: 'pending' } });
    stream([oldFinal({ withdrawn: [`${first}.op1`], withdraw_pending: true })]);
    await sendToAgent('Thôi bỏ họp 1');
    expect(useAssistant.getState().msgs.find(m => m.id === first)!.proposal!.superseded).toEqual({ op1: WITHDRAWN });
    stream([oldFinal({ withdrawn: ['prev1'], withdraw_pending: true })]);
    await sendToAgent('Thôi bỏ hết');
    expect(Object.keys(useAssistant.getState().msgs.find(m => m.id === first)!.proposal!.superseded ?? {}).sort()).toEqual(['op1', 'op2']);
  });
});

describe('new frontend, old backend: requests', () => {
  const sent = (calls: unknown[][]) => calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)));

  it('history turns carry only role, content and (for the newest open question) pending', async () => {
    const record: ConfirmRecord = { kind: 'confirm', intent: { quote: 'Ôn bài chiều nay', action: 'schedule', target_id: 'review', date: '2099-01-05', start: 1020 } };
    const fetchChat = stream([oldFinal({ text: 'Ôn bài chiều nay lúc 17:00, bạn đồng ý không?', confirm: record })]);
    await sendToAgent('Ôn bài chiều nay nhé');
    await sendToAgent('Có');
    const [, second] = sent(fetchChat.mock.calls);
    expect(second.history.map((turn: object) => Object.keys(turn).sort())).toEqual([['content', 'role'], ['content', 'pending', 'role']]);
    expect(second.history[1].pending).toEqual(record);
    // an old backend's pydantic ignores unknown keys (agent/tests/test_client_compat.py), so the extra key is harmless there
    // only the newest answer can carry its record: the earlier open one (turn 1) is not sent again once a newer answer exists
    await sendToAgent('Cảm ơn');
    const third = sent(fetchChat.mock.calls)[2];
    expect(third.history.map((turn: { pending?: unknown }) => Boolean(turn.pending))).toEqual([false, false, false, true]);
    stream([oldFinal()]);
    await sendToAgent('Ok');
    await sendToAgent('Vậy thôi');
    const last = sent(vi.mocked(globalThis.fetch).mock.calls).at(-1);
    expect(last.history.some((turn: { pending?: unknown }) => turn.pending)).toBe(false);
  });

  it('resume sends op_id and accept first-class, and the extras are additive', async () => {
    const { resume } = await import('./agentClient');
    const fetchResume = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    await resume('th', [{ op_id: 'op1', accept: true, applied: true }, { op_id: 'op2', accept: false }], 12, 3000);
    expect(JSON.parse(String(fetchResume.mock.calls[0][1]?.body))).toEqual({
      thread_id: 'th', decisions: [{ op_id: 'op1', accept: true, applied: true }, { op_id: 'op2', accept: false }], apply_ms: 12, proposal_ms: 3000,
    });
  });
});

describe('limits both backends enforce (ChatTurn.content max 4000)', () => {
  const longPreview = 'Xếp “' + 'Việc rất dài '.repeat(12) + '” vào hôm nay 17:00–18:00';
  const many = Array.from({ length: 24 }, (_, i) => op('op' + (i + 1), { preview: longPreview }));
  const msg = (state: 'pending' | 'applied' | 'undone', extra: Partial<NonNullable<Msg['proposal']>> = {}): Msg => ({
    id: 99999, role: 'assistant', text: 'x', steps: [], proposal: { threadId: 'th', ops: many, version: 'v', state, ...extra },
  });

  it('the outcome note of a full 24-row card fits, so a long card can never make the next turn a 422', () => {
    const ok = many.map(o => ({ op: o, ok: true }));
    const refused = many.map(o => ({ op: o, ok: false, reason: 'dữ liệu liên quan đã đổi, cần đề xuất lại mục này vừa đủ dài cho giới hạn' }));
    const notes = [
      outcomeNote(msg('pending')),
      outcomeNote(msg('applied', { results: ok })),
      outcomeNote(msg('applied', { results: refused })),
      outcomeNote(msg('undone', { results: ok, undoIssue: 'Không thể kiểm chứng hoàn tác. Hãy kiểm tra dữ liệu trước khi thử lại.' })),
    ];
    for (const note of notes) expect(note.length).toBeLessThan(4000);
  });

  it('the pending note still starts with the text an old backend looks for, ids come after it', () => {
    const note = outcomeNote(msg('pending'));
    expect(note.startsWith('\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này')).toBe(true);
    expect(note).toContain('99999.op1: ');
  });
});

describe('new frontend applying what an OLD backend proposes', () => {
  const day = '2099-01-05';

  it('plain schedule, move, add_task and complete ops without the newer fields apply', () => {
    const data = { ...emptyData(), tasks: [
      { id: 'a', title: 'Ôn bài', duration: 60, status: 'inbox' as const, labelId: 'canhan', createdAt: day },
      { id: 'b', title: 'Nộp bài', duration: 30, status: 'scheduled' as const, date: day, start: 600, labelId: 'canhan', createdAt: day },
      { id: 'c', title: 'Gửi mail', duration: 15, status: 'inbox' as const, labelId: 'canhan', createdAt: day },
    ] };
    const ops: AgentOp[] = [
      { id: 'op1', type: 'schedule', args: { task_id: 'a', date: day, start: 840, duration: 60 }, preview: 's', risk: 'low' },
      { id: 'op2', type: 'move', args: { task_id: 'b', date: day, start: 660, original_date: day, original_start: 600 }, preview: 'm', risk: 'low' },
      { id: 'op3', type: 'add_task', args: { title: 'Họp nhóm', duration: 30, date: day, start: 1020 }, preview: 'a', risk: 'low' },
      { id: 'op4', type: 'complete', args: { task_id: 'c' }, preview: 'c', risk: 'low' },
    ];
    const { results } = applyOps(data, ops, '2099-01-01', () => 'new', [], 0);
    expect(results.map(r => r.ok)).toEqual([true, true, true, true]);
  });

  it('DEGRADE: a deliberate same-title add_task is refused, because only the new backend sends duplicate_ok in the op', () => {
    const data = { ...emptyData(), tasks: [{ id: 'a', title: 'Gọi mẹ', duration: 15, status: 'inbox' as const, labelId: 'canhan', createdAt: day }] };
    const add = { id: 'op1', type: 'add_task' as const, args: { title: 'Gọi mẹ', duration: 15 }, preview: 'x', risk: 'low' as const };
    expect(applyOps(data, [add], '2099-01-01', () => 'n', []).results[0]).toMatchObject({ ok: false });
    expect(applyOps(data, [{ ...add, args: { ...add.args, duplicate_ok: true } }], '2099-01-01', () => 'n', []).results[0]).toMatchObject({ ok: true });
  });
});
