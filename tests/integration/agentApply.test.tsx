import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { chosenOf } from '../../src/lib/proposalEdit';
import { decideProposal, undoProposal } from '../../src/lib/agentActions';
import type { AgentOp } from '../../src/lib/agentClient';
import { reviewContext } from '../../src/lib/agentOps';
import { buildSnapshot, snapshotVersion } from '../../src/lib/agentSnapshot';
import { storedValue } from '../../src/lib/text';
import { addDays } from '../../src/lib/time';
import { useAssistant } from '../../src/store/assistant';
import { extendRepeatingTasks } from '../../src/store/repeat';
import { emptyData, seedData } from '../../src/store/seed';
import { useStore } from '../../src/store/store';
import type { AppData, Task, TaskSeries } from '../../src/store/types';

/**
 * Hợp đồng Trợ lý → app: mục nào máy chủ đã nhận và giữ lại trên thẻ thì app phải áp được khi người dùng tích hết, và một lần Hoàn tác
 * trả lại nguyên dữ liệu. Quy tắc lịch được viết ở cả Python lẫn TypeScript nên hai bên lệch nhau là lỗi người dùng gặp ngay.
 */
const python = process.env.NHIP_TEST_PYTHON ?? resolve('agent/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const DAY = '2026-11-22';
const NOW = 14 * 60 + 30;
type Call = [string, Record<string, unknown>];
interface Reply { results: Record<string, unknown>[]; ops: AgentOp[]; notes: string[] }

function server(cases: Array<{ data: AppData; calls: Call[] }>): Reply[] {
  const input = JSON.stringify(cases.map((c) => ({ snapshot: buildSnapshot(c.data, DAY, NOW), calls: c.calls })));
  const r = spawnSync(python, ['-X', 'utf8', '-m', 'tests.propose_server'], {
    cwd: 'agent', input, encoding: 'utf8', maxBuffer: 1e9,
    env: { ...process.env, LANGSMITH_TRACING: 'false', LANGCHAIN_TRACING_V2: 'false' },
  });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout) as Reply[];
}

const proposal = () => useAssistant.getState().msgs[0]!.proposal!;
const data = () => useStore.getState().data;

function show(d: AppData, ops: AgentOp[]) {
  useStore.setState({ data: d, history: [], toast: null });
  useAssistant.setState({ busy: false, msgs: [{ id: 1, role: 'assistant', text: '', steps: [], proposal: {
    threadId: '', ops, state: 'pending', version: snapshotVersion(d.tasks, d.memories, d.taskSeries),
    contexts: Object.fromEntries(ops.map((o) => [o.id, reviewContext(d, o)])),
  } }] });
}
const approve = (all = true) => {
  decideProposal(useAssistant.getState().msgs[0]!, all ? new Set(proposal().ops.map((o) => o.id)) : chosenOf(proposal()));
  return (proposal().results ?? []).filter((r) => !r.ok).map((r) => `${r.op.preview}: ${r.reason}`);
};

const series = (id: string, title: string, start: number, weekdays: number[], extra: Partial<TaskSeries> = {}): TaskSeries =>
  ({ id, title, labelId: 'sk', duration: 60, start, firstDate: '2026-11-02', cadence: 'weekly', weekdays, skipped: [], ...extra });
const task = (id: string, title: string, extra: Partial<Task> = {}): Task =>
  ({ id, title, labelId: 'canhan', duration: 60, status: 'inbox', createdAt: DAY, ...extra });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 22, 14, 30));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const GYM = series('gym', 'Tập gym', 1080, [0, 2, 4]);
const session: Call[] = [
  ['propose_schedule', { task_id: 'gym:2026-12-09', date: '2026-12-10', start: '15:00' }],
  ['propose_complete', { task_id: 'gym:2026-12-09' }],
  ['propose_update_task', { task_id: 'gym:2026-12-09', discard: 'occurrence' }],
  ['propose_update_task', { task_id: 'gym:2026-12-09', duration: 30 }],
  ['propose_update_series', { series_id: 'gym', stop: true }],
  ['propose_update_series', { series_id: 'gym', duration: 45 }],
  ['propose_reschedule_series', { series_id: 'gym', weekdays: [1], start: '16:00' }],
  ['propose_move_series', { task_id: 'gym:2026-12-09', date: '2026-12-10', start: '15:00' }],
];

it('mở Lịch (app tự tạo bản ghi cho buổi lặp) không làm hỏng thẻ đang chờ duyệt', () => {
  const d: AppData = { ...emptyData(), taskSeries: [GYM] };
  server(session.map((call) => ({ data: d, calls: [call] }))).forEach((r, i) => {
    expect(r.ops, session[i]![0]).toHaveLength(1);
    show(d, r.ops);
    useStore.setState({ data: extendRepeatingTasks(d, addDays(DAY, 14), addDays(DAY, 21)) });
    expect(approve(), session[i]!.join(' ')).toEqual([]);
  });
});

it('sửa tên một buổi lặp khi đang có việc khác cùng tên', () => {
  const d: AppData = { ...emptyData(), tasks: [task('x', 'Tập gym')], taskSeries: [GYM] };
  const [r] = server([{ data: d, calls: [['propose_update_task', { task_id: 'gym:2026-12-09', title: 'Tập chân' }]] }]);
  show(d, r!.ops);
  expect(approve()).toEqual([]);
  expect(data().tasks.find((t) => t.repeatOn === '2026-12-09')?.title).toBe('Tập chân');
});

it('xóa việc cũ rồi thêm việc mới cùng tên trong một lượt', () => {
  const d: AppData = { ...emptyData(), tasks: [task('old', 'Họp nhóm', { status: 'scheduled', date: '2026-11-24', start: 540 })] };
  const [r] = server([{ data: d, calls: [
    ['propose_update_task', { task_id: 'old', discard: 'task' }],
    ['propose_add_task', { title: 'Họp nhóm', date: '2026-11-25', start: '15:00', user_specified: true }],
  ] }]);
  show(d, r!.ops);
  expect(approve()).toEqual([]);
  expect(data().tasks.map((t) => [t.title, t.date, t.start])).toEqual([['Họp nhóm', '2026-11-25', 900]]);
});

/* ---------------------------------------------------------------- ngẫu nhiên có hạt giống */

const NAMES = ['Họp nhóm', 'Tập gym', 'Đọc sách', 'Gọi mẹ', 'hop nhom', 'Ôn thi'];

function randomCases(count: number, seed: number) {
  let x = seed;
  const R = (n: number) => (x = (x * 48271) % 2147483647) % n;
  const pick = <T,>(list: readonly T[]): T => list[R(list.length)]!;
  const clock = () => { const m = 480 + R(150) * 5; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const world = (i: number): AppData => {
    const taskSeries = Array.from({ length: 1 + R(3) }, (_, k) => series(`s${k}`, pick(NAMES), 420 + R(150) * 5, [...new Set([R(7), R(7)])], {
      firstDate: addDays(DAY, R(80) - 60), duration: pick([30, 60, 90]), ...(R(3) ? {} : { interval: 2 }), ...(R(3) ? {} : { until: addDays(DAY, 5 + R(60)) }),
      ...(R(2) ? { skipped: [addDays(DAY, R(14))] } : {}), ...(R(3) ? {} : { remindBefore: 10 }),
    }));
    const tasks = Array.from({ length: 6 + R(6) }, (_, k) => {
      const status = pick(['inbox', 'later', 'scheduled', 'scheduled', 'done'] as const);
      return task(`t${k}`, pick([...NAMES, `Việc ${k}`, `Việc ${k}`]), {
        status, duration: pick([15, 30, 60, 120]),
        ...(status === 'scheduled' || status === 'done' ? { date: addDays(DAY, R(16) - 4), ...(R(6) ? { start: 420 + R(160) * 5 } : {}) } : {}),
        ...(R(3) ? {} : { due: addDays(DAY, R(10)) }), ...(R(4) ? {} : { urgent: true }), ...(R(4) ? {} : { remindBefore: 15 }),
      });
    });
    const base: AppData = { ...seedData(DAY), tasks, taskSeries, memories: R(3) ? [] : [{ id: 'm1', text: 'Không xếp sau 20:00', kind: 'rule', createdAt: DAY, rule: { type: 'no_after', end: 1200 } }] };
    // một nửa như app thật: bản ghi của các buổi gần đã được tạo, vài buổi đã đổi giờ hoặc đã xong
    if (i % 2) return base;
    const live = extendRepeatingTasks(base, addDays(DAY, -3), addDays(DAY, 7));
    return { ...live, tasks: live.tasks.map((t) => (!t.repeatSeriesId || R(3) ? t : R(2) ? { ...t, start: 420 + R(100) * 5 } : { ...t, status: 'done' as const, doneAt: DAY })) };
  };
  return Array.from({ length: count }, (_, i) => {
    const d = world(i);
    const s = pick(d.taskSeries!);
    const dates = Array.from({ length: 40 }, (_, k) => addDays(DAY, k + 1)).filter((y) => extendRepeatingTasks({ ...d, tasks: [], taskSeries: [s] }, y, y).tasks.length);
    const one = dates.length ? `${s.id}:${pick(dates)}` : 't0';
    const id = () => (R(3) ? pick(d.tasks).id : one);
    const date = () => addDays(DAY, 1 + R(12));
    const said = () => (R(2) ? { user_specified: true } : {});
    const call = (): Call => pick<() => Call>([
      () => ['propose_schedule', { task_id: id(), date: date(), start: clock(), ...said(), ...(R(3) ? {} : { duration: 60 }) }],
      () => ['propose_schedule', { task_id: id(), date: date(), start: clock(), ...said() }],
      () => ['propose_add_task', { title: pick([...NAMES, 'Việc mới']), duration: 30, ...(R(3) ? { date: date(), start: clock() } : {}), ...said() }],
      () => ['propose_complete', { task_id: id() }],
      () => ['propose_update_task', { task_id: id(), discard: pick(['task', 'occurrence']) }],
      () => ['propose_update_task', { task_id: id(), clear_time: true }],
      () => ['propose_update_task', { task_id: id(), duration: pick([15, 90]), due: pick(['', addDays(DAY, 9)]), remind_before: pick([-1, 0, 30]) }],
      () => ['propose_update_task', { task_id: id(), title: 'Tên mới', status: pick(['later', 'inbox']) }],
      () => ['propose_add_series', { title: pick([...NAMES, 'Chuỗi mới']), weekdays: [R(7)], start: clock(), duration: 45, ...(R(2) ? { every_weeks: 2 } : {}), ...(R(2) ? { skip_conflicts: true } : {}) }],
      () => ['propose_move_series', { task_id: one, date: date(), start: clock() }],
      () => ['propose_reschedule_series', { series_id: s.id, weekdays: [R(7)], start: clock() }],
      () => ['propose_update_series', { series_id: s.id, ...pick([{ stop: true }, { until: addDays(DAY, 20) }, { duration: 90 }, { title: 'Tên chuỗi', remind_before: 5 }]) }],
    ])();
    return { data: d, calls: Array.from({ length: 1 + R(3) }, call) };
  });
}

it('đề xuất ngẫu nhiên: máy chủ nhận mục nào thì app áp được mục đó, rồi hoàn tác nguyên vẹn', () => {
  const cases = randomCases(400, 20261223);
  const seen = new Set<string>();
  const wrong: string[] = [];
  server(cases).forEach((r, i) => {
    if (!r.ops.length) return;
    const c = cases[i]!;
    r.ops.forEach((o) => seen.add(o.type));
    show(c.data, r.ops);
    const before = storedValue(c.data);
    const failed = approve();
    if (failed.length) wrong.push(`#${i} ${failed.join(' | ')} ← ${JSON.stringify(c.calls)}`);
    undoProposal(1);
    if (storedValue(data()) !== before) wrong.push(`#${i} hoàn tác không trả lại dữ liệu cũ ← ${JSON.stringify(c.calls)}`);
  });
  expect(wrong).toEqual([]);
  expect([...seen].sort()).toEqual(['add_series', 'add_task', 'complete', 'move', 'move_series', 'reschedule_series', 'schedule', 'update_series', 'update_task']);
}, 60_000);
