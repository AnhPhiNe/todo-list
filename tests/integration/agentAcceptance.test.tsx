import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AgentChat } from '../../src/components/agent/AgentChat';
import { CONSENT_KEY } from '../../src/lib/agentActions';
import { eventsOf } from '../../src/lib/calendar';
import type { Task } from '../../src/store/types';
import { useAssistant } from '../../src/store/assistant';
import { emptyData } from '../../src/store/seed';
import { useStore } from '../../src/store/store';

/**
 * Production-configuration acceptance. The server is agent/tests/acceptance_server.py: the graph is built by main.build_agent_graph
 * (require_final_plan on, as a real deployment), and the model is a HAND-WRITTEN script per scenario: its own reads, drafts and
 * final plan, so the graph, guard and card are exercised for real instead of being auto-generated.
 * Everything else is real: /agent/chat and /agent/resume SSE, the React chat, approval cards and the store.
 */
const python = process.env.NHIP_TEST_PYTHON ?? resolve('agent/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const day = '2026-12-10';
const tomorrow = '2026-12-11';

type Decision = { op_id: string; accept: boolean; applied?: boolean };
type ChatBody = { message: string; history: { role: string; content: string }[] };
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
    render(<MemoryRouter><AgentChat /></MemoryRouter>);
    const ask = async (message: string) => {
      fireEvent.change(screen.getByLabelText('Nhắn Trợ lý'), { target: { value: message } });
      fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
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
  expect(screen.queryByRole('button', { name: /^(Duyệt|Chưa chọn)/ })).toBeNull();
};
const rows = () => screen.getAllByRole('checkbox');
/** Approve the newest card (older cards can still be open above it). */
const approve = async (run: Run) => {
  const before = run.decisions.length;
  fireEvent.click(screen.getAllByRole('button', { name: /^Duyệt/ }).at(-1)!);
  await vi.waitFor(() => expect(run.decisions).toHaveLength(before + 1));
};
const tasks = () => useStore.getState().data.tasks;

describe.skipIf(!existsSync(python))('Production acceptance: hand-written model scripts through the real API and store', { timeout: 60000 }, () => {
  describe('1. same-title tasks', () => {
    const moms = (data: ReturnType<typeof emptyData>) => { data.tasks = [task('gm1', 'Gọi mẹ', 15), task('gm2', 'Gọi mẹ', 30)]; };

    it('a pick among same-title tasks reaches the card unticked and nothing is saved until ticked', () => withScenario('sameTitleGuess', moms, async run => {
      await run.ask('Xếp gọi mẹ lúc 9h sáng mai');
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'gm1', peer_ids: ['gm2'] } }]);
      expect(rows()[0]).not.toBeChecked();
      expect(screen.getByRole('button', { name: 'Tích mục muốn duyệt' })).toBeDisabled();
      expect(tasks().map(t => t.status)).toEqual(['inbox', 'inbox']);
      expect(useStore.getState().history).toHaveLength(0);
    }));

    it('the user ticks the twin the assistant picked: that task is scheduled, the other is untouched', () => withScenario('sameTitleNumbers', moms, async run => {
      await run.ask('Xếp gọi mẹ 15 phút lúc 9h sáng mai');
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'gm1', date: tomorrow, start: 540, duration: 15, peer_ids: ['gm2'] } }]);
      const pick = rows()[0];
      expect(pick).not.toBeChecked();
      fireEvent.click(pick);
      await approve(run);
      expect(run.decisions[0]).toMatchObject([{ accept: true, applied: true }]);
      expect(eventsOf(tasks(), tomorrow)).toMatchObject([{ id: 'gm1', start: 540, duration: 15 }]);
      expect(tasks().find(t => t.id === 'gm2')).toMatchObject({ status: 'inbox', duration: 30 });
    }));

    it('the assistant picks the twin by its date: once ticked it moves, the other keeps its slot', () => withScenario('sameTitleDate', data => {
      data.tasks = [
        task('b1', 'Nộp báo cáo', 30, { status: 'scheduled', date: tomorrow, start: 1080 }),
        task('b2', 'Nộp báo cáo', 30, { status: 'scheduled', date: '2026-12-12', start: 1080 }),
      ];
    }, async run => {
      await run.ask('Dời Nộp báo cáo ngày 12 sang 9h sáng ngày 14');
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'move', args: { task_id: 'b2', original_date: '2026-12-12', date: '2026-12-14', start: 540, peer_ids: ['b1'] } }]);
      const pick = rows()[0];
      expect(pick).not.toBeChecked();
      fireEvent.click(pick);
      await approve(run);
      expect(tasks().find(t => t.id === 'b2')).toMatchObject({ date: '2026-12-14', start: 540 });
      expect(tasks().find(t => t.id === 'b1')).toMatchObject({ date: tomorrow, start: 1080 });
    }));
  });

  describe('2. remembered rules', () => {
    it('rule text and rule hour disagree: no card, no rule stored', () => withScenario('ruleWrongHour', () => {}, async run => {
      await run.ask('Từ giờ đừng xếp việc sau 21h nhé');
      noCard();
      expect(failedSteps().map(step => step.tool)).toEqual(['propose_remember']);
      expect(run.reply().text).toContain('21h');
      expect(useStore.getState().data.memories).toHaveLength(0);
    }));

    it('the right rule is an unticked opt-in row that spells the blocked span and is stored once ticked', () => withScenario('ruleCorrect', () => {}, async run => {
      await run.ask('Từ giờ đừng xếp việc sau 21h nhé');
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'remember', risk: 'medium', args: { rule: { type: 'no_after', end: 1260 } } }]);
      const [row] = rows();
      expect(row).not.toBeChecked();
      expect(row.closest('li')?.textContent).toContain('chặn 21:00–24:00 mọi ngày');
      expect(screen.getByRole('button', { name: 'Tích mục muốn duyệt' })).toBeDisabled();
      expect(useStore.getState().data.memories).toHaveLength(0);
      fireEvent.click(row);
      await approve(run);
      expect(useStore.getState().data.memories).toMatchObject([{ kind: 'rule', rule: { type: 'no_after', end: 1260 } }]);
    }));
  });

  describe('3. a relative time the user said', () => {
    it('keeps the user-choice mark the model set; the code does not read the wording', () => withScenario('relativeTime', data => {
      data.tasks = [task('review', 'Ôn bài', 60)];
    }, async run => {
      await run.ask('Xếp ôn bài một tiếng nữa nhé');
      const [op] = run.reply().proposal!.ops;
      expect(op).toMatchObject({ type: 'schedule', args: { task_id: 'review', start: 1080, user_specified: true } });
    }));
  });

  describe('4. several requests and withdrawn drafts', () => {
    it('the part without a draft is answered in the reply and never saved', () => withScenario('twoRequests', () => {}, async run => {
      await run.ask('Thêm đọc sách 17h hôm nay và gọi bác An');
      expect(run.reply().text).toContain('Gọi bác An');
      expect(run.reply().proposal?.ops).toHaveLength(1);
      await approve(run);
      expect(tasks()).toMatchObject([{ title: 'Đọc sách', date: day, start: 1020, duration: 30 }]);
    }));

    it('a draft the model withdrew never reaches the card', () => withScenario('withdrawnDraft', () => {}, async run => {
      await run.ask('Thêm đọc sách 17h hôm nay và gọi bác An');
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops.map(op => op.args.title)).toEqual(['Đọc sách']);
      await approve(run);
      expect(tasks()).toMatchObject([{ title: 'Đọc sách', date: day, start: 1020 }]);
    }));

    it('the same failing call a third time is refused, the good draft stays', () => withScenario('repeatedFailure', data => {
      data.tasks = [task('lib', 'Gia hạn thẻ thư viện'), task('mail', 'Gửi email cho thầy')];
    }, async run => {
      await run.ask('Mai xếp gia hạn thẻ thư viện 9h và gửi email cho thầy 10h');
      expect(failedSteps()).toHaveLength(3);
      expect(run.reply().text).toContain('Gửi email cho thầy');
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'lib', date: tomorrow, start: 540 } }]);
      await approve(run);
      expect(eventsOf(tasks(), tomorrow)).toMatchObject([{ id: 'lib', start: 540 }]);
      expect(tasks().find(t => t.id === 'mail')?.status).toBe('inbox');
    }));
  });

  describe('5. a short reply to the previous question', () => {
    it('"Có" after a question drafts from the history, and approving stores it', () => withScenario('yesAfterQuestion', data => {
      data.tasks = [task('review', 'Ôn bài', 60)];
    }, async run => {
      await run.ask('Ôn bài chiều nay nhé');
      noCard();
      await run.ask('Có');
      expect(run.bodies.at(-1)!.history.at(-1)).not.toHaveProperty('pending');
      expect(failedSteps()).toHaveLength(0);
      expect(run.reply().proposal?.ops).toMatchObject([{ type: 'schedule', args: { task_id: 'review', date: day, start: 1020, duration: 60 } }]);
      await approve(run);
      expect(eventsOf(tasks(), day)).toMatchObject([{ id: 'review', start: 1020, duration: 60 }]);
    }));
  });
});
