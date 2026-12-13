import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { buildSnapshot } from '../../src/lib/agentSnapshot';
import { applyOps } from '../../src/lib/agentOps';
import type { AgentOp } from '../../src/lib/agentClient';
import { emptyData } from '../../src/store/seed';
import type { AppData, Task } from '../../src/store/types';
import { applyOps as applyOpsLegacy } from '../fixtures/legacy-client/agentOps';

/**
 * Old frontend (commit daa8059, the apply logic an installed PWA may still run) against what the CURRENT backend proposes.
 * The ops come from the real /agent/chat stream (tests/acceptance_server.py scenarios, production graph flags). Each is applied
 * twice, by the old and by the new apply logic, on the same data. The old client must never throw or invent a change; where it
 * ignores a field the new server sends, the result is spelled out below as DEGRADE or KNOWN GAP.
 */
const python = process.env.NHIP_TEST_PYTHON ?? resolve('agent/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const day = '2026-12-10';
const NOW = 16 * 60 + 32;

const task = (id: string, title: string, duration = 30, extra: Partial<Task> = {}): Task =>
  ({ id, title, duration, status: 'inbox', labelId: 'canhan', createdAt: day, ...extra }) as Task;

async function proposed(scenario: string, data: AppData, message: string, legacy = false): Promise<{ ops: AgentOp[]; final: Record<string, unknown> }> {
  const server = spawn(python, ['-X', 'utf8', '-u', '-m', 'tests.acceptance_server', scenario], {
    cwd: 'agent', stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, LANGSMITH_TRACING: 'false', LANGCHAIN_TRACING_V2: 'false' },
  });
  try {
    const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
    const built = buildSnapshot(data, day, NOW);
    // app cũ (daa8059) không gửi cờ supportsMemoryScope
    const snapshot = legacy ? (({ supportsMemoryScope: _flag, ...rest }) => rest)(built) : built;
    server.stdin.write(JSON.stringify(['/agent/chat', { message, history: [], snapshot }]) + '\n');
    const line = await lines.next();
    const [status, raw] = JSON.parse(line.value as string) as [number, string];
    expect(status).toBe(200);
    const events = [...raw.matchAll(/event: (\w+)\r?\ndata: (.*)/g)].map(m => [m[1], JSON.parse(m[2])] as const);
    return {
      ops: events.find(([name]) => name === 'proposal')?.[1].ops ?? [],
      final: events.find(([name]) => name === 'final')![1],
    };
  } finally {
    server.stdin.end();
  }
}

const withTasks = (...tasks: Task[]): AppData => ({ ...emptyData(), tasks });
const newClient = (data: AppData, ops: AgentOp[]) => applyOps(data, ops, day, () => 'n', [], NOW, true);
const oldClient = (data: AppData, ops: AgentOp[]) => applyOpsLegacy(data, ops, day, () => 'n', []);

describe.skipIf(!existsSync(python))('Old frontend applying what the current backend proposes', { timeout: 60000 }, () => {
  const moms = () => withTasks(task('gm1', 'Gọi mẹ', 15), task('gm2', 'Gọi mẹ', 30));

  it.each([
    ['same-title twin picked by evidence', 'sameTitleEvidence', 'Xếp gọi mẹ 15 phút lúc 9h sáng mai', moms],
    ['dated twin moved by source date', 'sameTitleDate', 'Dời Nộp báo cáo ngày 12 sang 9h sáng ngày 14', () => withTasks(
      task('b1', 'Nộp báo cáo', 30, { status: 'scheduled', date: '2026-12-11', start: 1080 }),
      task('b2', 'Nộp báo cáo', 30, { status: 'scheduled', date: '2026-12-12', start: 1080 }))],
    ['completing one twin', 'completeTwin', 'Xong việc gọi mẹ 15 phút rồi', moms],
    ['alias-bound schedule', 'aliasRight', 'Xếp Mây Tím lúc 17h hôm nay', () => ({
      ...withTasks(task('slide', 'Soạn slide nhóm', 120), task('client', 'Soạn slide khách hàng', 60)),
      memories: [{ id: 'm1', text: 'Mây Tím → Soạn slide nhóm', kind: 'pref' as const, alias: 'Mây Tím', taskId: 'slide', createdAt: day }],
    })],
    ['a rule that spells its blocked span', 'ruleCorrect', 'Từ giờ đừng xếp việc sau 21h nhé', () => emptyData()],
    ['one request saved, one deferred', 'ledgerOmitted', 'Thêm đọc sách 17h hôm nay và gọi bác An', () => emptyData()],
  ])('SAME: %s ends in the same stored data as with the new client', async (_name, scenario, message, make) => {
    const data = make();
    const { ops } = await proposed(scenario, data, message);
    expect(ops.length).toBeGreaterThan(0);
    const before = JSON.stringify(data);
    const old = oldClient(data, ops);
    const current = newClient(data, ops);
    expect(JSON.stringify(data)).toBe(before); // neither client mutates its input
    expect(old.results.map(r => r.ok)).toEqual(ops.map(() => true));
    expect(current.results.map(r => r.ok)).toEqual(ops.map(() => true));
    expect(old.data.tasks).toEqual(current.data.tasks);
    expect(old.data.memories).toEqual(current.data.memories);
  });

  it('DEGRADE: complete on a twin that moved after the proposal; the old client skips the original_date check but hits the same task id the user approved', async () => {
    const data = moms();
    const { ops } = await proposed('completeTwin', data, 'Xong việc gọi mẹ 15 phút rồi');
    expect(ops[0].args).toMatchObject({ task_id: 'gm1', original_date: null, peer_ids: ['gm2'] });
    const moved: AppData = { ...data, tasks: data.tasks.map(t => t.id === 'gm1' ? { ...t, status: 'scheduled', date: '2026-12-11', start: 540 } : t) };
    expect(newClient(moved, ops).results[0]).toMatchObject({ ok: false, reason: 'việc đã được dời từ lúc Trợ lý đọc' });
    const old = oldClient(moved, ops);
    expect(old.results[0].ok).toBe(true);
    expect(old.data.tasks.filter(t => t.status === 'done').map(t => t.id)).toEqual(['gm1']); // the approved task, nothing else
  });

  it('DEGRADE: a new twin appears after the proposal; the old client does not re-check peer_ids and still schedules the task selected with evidence', async () => {
    const data = moms();
    const { ops } = await proposed('sameTitleEvidence', data, 'Xếp gọi mẹ 15 phút lúc 9h sáng mai');
    const more: AppData = { ...data, tasks: [...data.tasks, task('gm3', 'Gọi mẹ', 45)] };
    expect(newClient(more, ops).results[0]).toMatchObject({ ok: false });
    const old = oldClient(more, ops);
    expect(old.results[0].ok).toBe(true);
    expect(old.data.tasks.filter(t => t.status === 'scheduled').map(t => t.id)).toEqual(['gm1']);
  });

  // Trước đây (KNOWN GAP): app cũ bỏ valid_from/valid_until/label_id khi lưu, luật "đến hết 13/12, chỉ nhãn Cá nhân" thành
  // luật lâu dài mọi nhãn; biệt danh thành ghi chú thường. Nay máy chủ chỉ đề xuất các trường này khi app gửi supportsMemoryScope.
  it('FIXED: a temporary, label-scoped rule is offered only to a client that stores its scope', async () => {
    const data = emptyData();
    const message = 'Từ nay đến 13/12 việc cá nhân đừng xếp sau 20h';
    const { ops } = await proposed('rememberTemporary', data, message);
    expect(ops[0].args).toMatchObject({ valid_from: day, valid_until: '2026-12-13', label_id: 'canhan', rule: { type: 'no_after', end: 1200 } });
    expect(ops[0].preview).toContain('đến hết');
    expect(newClient(data, ops).data.memories).toMatchObject([{ kind: 'rule', validUntil: '2026-12-13', labelId: 'canhan' }]);
    const legacy = await proposed('rememberTemporary', data, message, true);
    expect(legacy.ops).toEqual([]);
    expect(oldClient(data, legacy.ops).data.memories).toEqual([]);
  });

  it('FIXED: an alias is offered only to a client that binds it to the task', async () => {
    const data = withTasks(task('slide', 'Soạn slide nhóm', 120));
    const message = 'Gọi Soạn slide nhóm là Mây Tím nhé';
    const { ops } = await proposed('rememberAlias', data, message);
    expect(newClient(data, ops).data.memories).toMatchObject([{ alias: 'Mây Tím', taskId: 'slide' }]);
    const legacy = await proposed('rememberAlias', data, message, true);
    expect(legacy.ops).toEqual([]);
  });
});
