import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fireEvent, render, screen } from '@testing-library/react';
import { AgentChat } from '../../src/components/agent/AgentChat';
import { CONSENT_KEY } from '../../src/lib/agentActions';
import { eventsOf } from '../../src/lib/calendar';
import type { Task } from '../../src/store/types';
import { useAssistant } from '../../src/store/assistant';
import { emptyData } from '../../src/store/seed';
import { useStore } from '../../src/store/store';

/**
 * Production-configuration acceptance. The server is agent/tests/acceptance_server.py: the graph is built by main.build_agent_graph
 * (require_final_plan, require_intent on, as a real deployment), and the model is a HAND-WRITTEN script per scenario with its own
 * declare_requests quotes, intent_ids and drafts, so the request ledger is exercised for real instead of being auto-generated.
 * Everything else is real: /agent/chat and /agent/resume SSE, the React chat, approval cards and the store.
 */
const python = process.env.NHIP_TEST_PYTHON ?? resolve('agent/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const day = '2026-12-10';
const tomorrow = '2026-12-11';

type Decision = { op_id: string; accept: boolean; applied?: boolean };
type ChatBody = { message: string; history: { role: string; content: string; pending?: { kind: string; intent: Record<string, unknown> } }[] };
interface Run {
  ask: (message: string) => Promise<void>;
  /** the reply that was just shown */
  reply: () => ReturnType<typeof lastReply>;
  decisions: Decision[][];
  bodies: ChatBody[];
}

const lastReply = () => useAssistant.getState().msgs.at(-1)!;

const task = (id: string, title: string, duration = 30, extra: Partial<Task> = {}): Task =>
  ({ id, title, duration, status: 'inbox', labelId: 'canhan', createdAt: day, ...extra }) as Task;

const alias = (taskId: string) => ({ id: 'm1', text: 'Mây Tím → Soạn slide nhóm', kind: 'pref' as const, alias: 'Mây Tím', taskId, createdAt: day });

async function withScenario(scenario: string, seed: (data: ReturnType<typeof emptyData>) => void, body: (run: Run) => Promise<void>) {
  vi.setSystemTime(new Date(2026, 11, 10, 16, 32));
  const server = spawn(python, ['-X', 'utf8', '-u', '-m', 'tests.acceptance_server', scenario], {
    cwd: 'agent', stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, LANGSMITH_TRACING: 'false', LANGCHAIN_TRACING_V2: 'false' },
  });
  const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
  const decisions: Decision[][] = [];
  const bodies: ChatBody[] = [];
  try {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = new URL(String(url), 'http://localhost').pathname;
      if (path !== '/agent/chat' && path !== '/agent/resume') return Response.json({});
      const request = JSON.parse(String(init?.body));
      if (path === '/agent/chat') bodies.push(request);
      server.stdin.write(JSON.stringify([path, request]) + '\n');
      const line = await lines.next();
      if (line.done) throw new Error('Acceptance server stopped');
      const [status, raw] = JSON.parse(line.value) as [number, string];
      if (path === '/agent/resume') decisions.push(request.decisions);
      return new Response(raw, { status });
    });
    localStorage.clear();
    localStorage.setItem(CONSENT_KEY, '1');
    const data = emptyData();
    seed(data);
    useStore.setState({ data, history: [] });
    useAssistant.getState().clear();
    render(<AgentChat />);
    const ask = async (message: string) => {
      fireEvent.change(screen.getByLabelText('Câu hỏi cho Trợ lý'), { target: { value: message } });
      fireEvent.click(screen.getByLabelText('Gửi'));
      await vi.waitFor(() => expect(useAssistant.getState().busy).toBe(false), { timeout: 20000 });
    };
    await body({ ask, reply: lastReply, decisions, bodies });
  } finally {
    server.stdin.end();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  }
}

const failedSteps = () => lastReply().steps.filter(step => step.ok === false);
const noCard = () => {
  expect(lastReply().proposal).toBeUndefined();
  expect(screen.queryByRole('button', { name: /^Duyệt/ })).toBeNull();
};
const rows = () => screen.getAllByRole('checkbox').filter(el => !el.hasAttribute('aria-label'));
/** Approve the newest card (older cards can still be open above it); one ticked row of one reads "Duyệt tất cả". */
const approve = async (run: Run) => {
  const before = run.decisions.length;
  fireEvent.click(screen.getAllByRole('button', { name: 'Duyệt tất cả' }).at(-1)!);
  await vi.waitFor(() => expect(run.decisions).toHaveLength(before + 1));
};
const tasks = () => useStore.getState().data.tasks;

describe.skipIf(!existsSync(python))('Production acceptance: hand-written model scripts through the real API and store', { timeout: 60000 }, () => {
  describe('1. same-title tasks', () => {
    const moms = (data: ReturnType<typeof emptyData>) => { data.tasks = [task('gm1', 'Gọi mẹ', 15), task('gm2', 'Gọi mẹ', 30)]; };

    it('no evidence: nothing approvable, the assistant asks', () => withScenario('sameTitleAsk', moms, async run => {
      await run.ask('Xếp gọi mẹ lúc 9h sáng mai');
      noCard();
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_schedule']);
      expect(run.reply().text).toContain('15 phút hay 30 phút');
      expect(run.reply().text).toContain('Chưa chốt:');
      expect(tasks().map(t => t.status)).toEqual(['inbox', 'inbox']);
      expect(useStore.getState().history).toHaveLength(0);
    }));

    it('duration in the user words: the named task is scheduled, the twin is untouched', () => withScenario('sameTitleEvidence', moms, async run => {
      await run.ask('Xếp gọi mẹ 15 phút lúc 9h sáng mai');
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'gm1', date: tomorrow, start: 540, duration: 15, peer_ids: ['gm2'] } }]);
      const pick = rows()[0];
      expect(pick).toBeChecked();
      await approve(run);
      expect(run.decisions[0]).toMatchObject([{ accept: true, applied: true }]);
      expect(eventsOf(tasks(), tomorrow)).toMatchObject([{ id: 'gm1', start: 540, duration: 15 }]);
      expect(tasks().find(t => t.id === 'gm2')).toMatchObject({ status: 'inbox', duration: 30 });
    }));

    it('source date in the user words: the dated task moves, the other keeps its slot', () => withScenario('sameTitleDate', data => {
      data.tasks = [
        task('b1', 'Nộp báo cáo', 30, { status: 'scheduled', date: tomorrow, start: 1080 }),
        task('b2', 'Nộp báo cáo', 30, { status: 'scheduled', date: '2026-12-12', start: 1080 }),
      ];
    }, async run => {
      await run.ask('Dời Nộp báo cáo ngày 12 sang 9h sáng ngày 14');
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_move']); // the first try had no evidence
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'move', args: { task_id: 'b2', original_date: '2026-12-12', date: '2026-12-14', start: 540 } }]);
      const pick = rows()[0];
      expect(pick).toBeChecked();
      await approve(run);
      expect(tasks().find(t => t.id === 'b2')).toMatchObject({ date: '2026-12-14', start: 540 });
      expect(tasks().find(t => t.id === 'b1')).toMatchObject({ date: tomorrow, start: 1080 });
    }));
  });

  describe('2. remembered rules', () => {
    it('an hour other than the user digits: no card, no rule stored', () => withScenario('ruleWrongHour', () => {}, async run => {
      await run.ask('Từ giờ đừng xếp việc sau 21h nhé');
      noCard();
      expect(failedSteps().map(step => step.tool)).toEqual(['declare_requests', 'propose_remember']);
      expect(run.reply().text).toContain('21h');
      expect(useStore.getState().data.memories).toHaveLength(0);
    }));

    it('the right rule is an unticked opt-in row that spells the blocked span and is stored once ticked', () => withScenario('ruleCorrect', () => {}, async run => {
      await run.ask('Từ giờ đừng xếp việc sau 21h nhé');
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'remember', risk: 'medium', args: { rule: { type: 'no_after', end: 1260 } } }]);
      const [row] = rows();
      expect(row).not.toBeChecked();
      expect(row.closest('label')?.textContent).toContain('chặn 21:00–24:00 mọi ngày');
      expect(screen.getByRole('button', { name: 'Duyệt' })).toBeDisabled();
      expect(useStore.getState().data.memories).toHaveLength(0);
      fireEvent.click(row);
      await approve(run);
      expect(useStore.getState().data.memories).toMatchObject([{ kind: 'rule', rule: { type: 'no_after', end: 1260 } }]);
    }));
  });

  describe('3. aliases', () => {
    const slides = (taskId: string) => (data: ReturnType<typeof emptyData>) => {
      data.tasks = [task('slide', 'Soạn slide nhóm', 120), task('client', 'Soạn slide khách hàng', 60)];
      data.memories = [alias(taskId)];
    };

    it('alias bound to task A: writing task A is approved and stored', () => withScenario('aliasRight', slides('slide'), async run => {
      await run.ask('Xếp Mây Tím lúc 17h hôm nay');
      expect(failedSteps()).toHaveLength(0);
      await approve(run);
      expect(eventsOf(tasks(), day)).toMatchObject([{ id: 'slide', start: 1020, duration: 120 }]);
    }));

    it('alias bound to task A: a write aimed at B gets no card', () => withScenario('aliasWrongTarget', slides('slide'), async run => {
      await run.ask('Xếp Mây Tím lúc 17h hôm nay');
      noCard();
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_schedule']);
      expect(run.reply().text).toContain('Soạn slide nhóm');
      expect(tasks().every(t => t.status === 'inbox')).toBe(true);
    }));

    it('alias bound to a deleted task: asks, and neither another task nor a new one is guessed', () => withScenario('aliasDeleted', slides('gone'), async run => {
      await run.ask('Xếp Mây Tím lúc 17h hôm nay');
      noCard();
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_schedule', 'propose_add_task']);
      expect(run.reply().text).toContain('không còn');
      expect(tasks()).toHaveLength(2);
      expect(tasks().every(t => t.status === 'inbox')).toBe(true);
    }));
  });

  describe('4. the request ledger', () => {
    it('a second request the model forgot to declare is named in the final text and never saved', () => withScenario('ledgerOmitted', () => {}, async run => {
      await run.ask('Thêm đọc sách 17h hôm nay và gọi bác An');
      expect(failedSteps().map(step => step.tool)).toEqual(['declare_requests', 'finalize_plan']);
      expect(run.reply().text).toContain('Chưa chốt:');
      expect(run.reply().text).toContain('Gọi bác An');
      expect(run.reply().proposal?.ops).toHaveLength(1);
      await approve(run);
      expect(tasks()).toMatchObject([{ title: 'Đọc sách', date: day, start: 1020, duration: 30 }]);
    }));

    it('a draft the model never finalized reaches no card and says the turn is not settled', () => withScenario('ledgerUnfinalized', () => {}, async run => {
      await run.ask('Thêm đọc sách 17h hôm nay và gọi bác An');
      noCard();
      expect(run.reply().text).toContain('chưa chốt');
      expect(tasks()).toHaveLength(0);
    }));

    it('the same failing call three times stops the turn, keeps the good draft and names the failed request', () => withScenario('repeatedFailure', data => {
      data.tasks = [task('lib', 'Gia hạn thẻ thư viện'), task('mail', 'Gửi email cho thầy')];
    }, async run => {
      await run.ask('Mai xếp gia hạn thẻ thư viện 9h và gửi email cho thầy 10h');
      expect(failedSteps()).toHaveLength(3);
      expect(run.reply().text).toContain('Chưa chốt:');
      expect(run.reply().text).toContain('gửi email cho thầy 10h');
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'lib', date: tomorrow, start: 540 } }]);
      await approve(run);
      expect(eventsOf(tasks(), tomorrow)).toMatchObject([{ id: 'lib', start: 540 }]);
      expect(tasks().find(t => t.id === 'mail')?.status).toBe('inbox');
    }));
  });

  describe('5. confirmation records', () => {
    const review = (data: ReturnType<typeof emptyData>) => { data.tasks = [task('review', 'Ôn bài', 60)]; };
    const asked = async (run: Run) => {
      await run.ask('Ôn bài chiều nay nhé');
      expect(run.reply().confirm?.intent).toMatchObject({ action: 'schedule', target_id: 'review', date: day, start: 1020 });
      expect(run.reply().text).toContain('Bạn có muốn mình xếp “Ôn bài” vào hôm nay 10/12 lúc 17:00 không?');
      noCard();
    };

    it('"Có" binds to the record: the card equals it, and approving stores exactly that', () => withScenario('confirmYes', review, async run => {
      await asked(run);
      await run.ask('Có');
      expect(run.bodies.at(-1)!.history.at(-1)).toMatchObject({ role: 'assistant', pending: { kind: 'confirm', intent: { target_id: 'review', start: 1020 } } });
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'review', date: day, start: 1020, duration: 60 } }]);
      await approve(run);
      expect(eventsOf(tasks(), day)).toMatchObject([{ id: 'review', start: 1020, duration: 60 }]);
    }));

    it('"Có" with a draft at another time than the record is rejected', () => withScenario('confirmOtherTime', review, async run => {
      await asked(run);
      await run.ask('Có');
      noCard();
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_schedule']);
      expect(run.reply().text).toContain('Chưa chốt:');
      expect(tasks()[0].status).toBe('inbox');
    }));

    it('"Không" leaves no card, even when the model tries the recorded action again', () => withScenario('confirmNo', review, async run => {
      await asked(run);
      await run.ask('Không');
      noCard();
      expect(run.reply().text).toBe('Vâng, mình chưa xếp.');
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_schedule', 'declare_requests']);
      expect(tasks()[0].status).toBe('inbox');
    }));

    const readingAndReview = 'Thêm đọc sách 17h hôm nay, còn ôn bài chiều nay nhé';

    it('the record is closed once its card is approved: a later "Có" binds to nothing', () => withScenario('confirmClosed', review, async run => {
      await run.ask(readingAndReview);
      expect(run.reply().confirm?.intent).toMatchObject({ target_id: 'review', start: 1080 });
      expect(run.reply().proposal?.ops).toHaveLength(1);
      await approve(run);
      await run.ask('Có');
      const sent = run.bodies.at(-1)!.history.at(-1)!;
      expect(sent.role).toBe('assistant');
      expect(sent.pending).toBeUndefined();
      expect(sent.content).toContain('[Kết quả:');
      noCard();
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_schedule', 'declare_requests']);
      expect(tasks().find(t => t.id === 'review')?.status).toBe('inbox');
      expect(tasks().filter(t => t.status === 'scheduled')).toMatchObject([{ title: 'Đọc sách' }]);
    }));

    it('while its card is still open the same "Có" does bind', () => withScenario('confirmWithOpenCard', review, async run => {
      await run.ask(readingAndReview);
      await run.ask('Có');
      expect(run.bodies.at(-1)!.history.at(-1)).toMatchObject({ pending: { kind: 'confirm', intent: { target_id: 'review', start: 1080 } } });
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'review', start: 1080 } }]);
      await approve(run);
      expect(eventsOf(tasks(), day)).toMatchObject([{ id: 'review', start: 1080 }]);
    }));
  });
});
