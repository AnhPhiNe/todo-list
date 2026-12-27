import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { chosenOf } from '../../src/lib/proposalEdit';
import { closeOlderProposals, decideProposal, outcomeNote, undoProposal } from '../../src/lib/agentActions';
import type { AgentOp } from '../../src/lib/agentClient';
import { SUPERSEDED, reviewContext } from '../../src/lib/agentOps';
import { ALREADY_DONE, liveProposal } from '../../src/lib/proposalLive';
import { buildSnapshot, snapshotVersion } from '../../src/lib/agentSnapshot';
import { storedValue } from '../../src/lib/text';
import { addDays } from '../../src/lib/time';
import { useAssistant } from '../../src/store/assistant';
import { extendRepeatingTasks, moveSeriesFrom, rescheduleSeriesFrom, skipSeriesDates, stopSeriesFrom, updateSeriesFrom } from '../../src/store/repeat';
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

describe('thẻ có mục trùng giờ, duyệt sau khi lịch đã đổi', () => {
  const D = '2026-11-24';
  const at = (id: string, title: string, start: number, extra: Partial<Task> = {}) => task(id, title, { status: 'scheduled', date: D, start, ...extra });
  const d: AppData = { ...emptyData(), tasks: [at('de4', 'Đề 4', 1140), task('x', 'Đá banh'), at('y', 'Ôn thi', 480)] };
  const placeX: Call = ['propose_schedule', { task_id: 'x', date: D, start: '19:00', user_specified: true }];
  const change = (fn: (x: AppData) => AppData) => useStore.setState({ data: fn(data()) });
  const cases: Array<[string, Call]> = [
    ['thêm', ['propose_add_task', { title: 'Chạy bộ', duration: 90, date: D, start: '19:00', user_specified: true }]],
    ['xếp', placeX],
    ['dời', ['propose_schedule', { task_id: 'y', date: D, start: '19:00', user_specified: true }]],
    ['lịch lặp mới', ['propose_add_series', { title: 'Yoga', weekdays: [1], start: '19:00', duration: 60, user_specified: true }]],
  ];

  it.each(cases)('%s: việc gây trùng đã xóa, hay có việc mới ở giờ khác thì vẫn duyệt được', (_name, call) => {
    const [r] = server([{ data: d, calls: [call] }]);
    expect(r!.ops[0]!.args.conflicts).toHaveLength(1);
    for (const edit of [
      (x: AppData) => x,
      (x: AppData) => ({ ...x, tasks: x.tasks.filter((t) => t.id !== 'de4') }),
      (x: AppData) => ({ ...x, tasks: [...x.tasks, at('m', 'Mua sữa', 600, { duration: 30 })] }),
      (x: AppData) => ({ ...x, taskSeries: [series('s', 'Dạy thêm', 600, [1], { duration: 30 })] }),
    ]) {
      show(d, r!.ops);
      change(edit);
      expect(approve()).toEqual([]);
    }
  });

  it.each(cases)('%s: việc mới chen vào đúng giờ đó thì bị chặn và nêu tên, kể cả khi trùng tên việc cũ', (_name, call) => {
    const [r] = server([{ data: d, calls: [call] }]);
    for (const title of ['Họp', 'Đề 4']) {
      show(d, r!.ops);
      change((x) => ({ ...x, tasks: [...x.tasks, at('m', title, 1155, { duration: 30 })] }));
      expect(approve()).toEqual([expect.stringContaining(`trùng giờ với “${title}” vừa có trên lịch`)]);
    }
  });

  it('xóa việc gây trùng ở thẻ mới rồi quay lại duyệt thẻ cũ', () => {
    const [a, b] = server([{ data: d, calls: [placeX] }, { data: d, calls: [['propose_update_task', { task_id: 'de4', discard: 'task' }]] }]);
    show(d, b!.ops);
    const newer = { ...useAssistant.getState().msgs[0]!, id: 3 };
    show(d, a!.ops);
    useAssistant.setState((s) => ({ msgs: [...s.msgs, newer] }));
    closeOlderProposals(3, b!.ops, SUPERSEDED);
    decideProposal(newer, new Set(b!.ops.map((o) => o.id)));
    expect(data().tasks.some((t) => t.id === 'de4')).toBe(false);
    expect(approve()).toEqual([]);
    expect(data().tasks.find((t) => t.id === 'x')).toMatchObject({ date: D, start: 1140 });
  });

  it('ngày bớt bận thì duyệt được, bận thêm thì phải xem lại', () => {
    const busy: AppData = { ...d, tasks: [...d.tasks, at('ca', 'Ca trực', 540, { duration: 540 })] };
    const [r] = server([{ data: busy, calls: [placeX] }]);
    show(busy, r!.ops);
    change((x) => ({ ...x, tasks: x.tasks.filter((t) => t.id !== 'y') }));
    expect(approve()).toEqual([]);
    show(busy, r!.ops);
    change((x) => ({ ...x, tasks: [...x.tasks, at('m', 'Mua sữa', 1320, { duration: 30 })] }));
    expect(approve()).toHaveLength(1);
  });
});

it('buổi còn sót của chuỗi đã dừng: xóa, dời, bỏ giờ, đổi tên như một việc thường', () => {
  const left = (day: string): Task => task(`cu:${day}`, 'Đi ngủ', { status: 'scheduled', date: day, start: 1350, repeatSeriesId: 'cu', repeatOn: day });
  const d: AppData = { ...emptyData(), tasks: [left('2026-11-27'), left('2026-12-04')], taskSeries: [GYM] };
  const id = 'cu:2026-11-27';
  const calls: Call[] = [
    ['propose_update_task', { task_id: id, discard: 'task' }],
    ['propose_update_task', { task_id: id, clear_time: true }],
    ['propose_update_task', { task_id: id, title: 'Ngủ sớm' }],
    ['propose_schedule', { task_id: id, date: '2026-11-28', start: '21:00' }],
    ['propose_complete', { task_id: id }],
  ];
  server(calls.map((call) => ({ data: d, calls: [call] }))).forEach((r, i) => {
    expect(r.ops, JSON.stringify(r.results)).toHaveLength(1);
    show(d, r.ops);
    expect(approve(), JSON.stringify(calls[i])).toEqual([]);
    if (!i) expect(data().tasks.map((t) => t.id)).toEqual(['cu:2026-12-04']);
    undoProposal(1);
    expect(storedValue(data())).toBe(storedValue(d));
  });
  // buổi của chuỗi đang chạy vẫn chỉ bỏ được từng buổi
  const [live] = server([{ data: d, calls: [['propose_update_task', { task_id: 'gym:2026-12-09', discard: 'task' }]] }]);
  expect(live!.ops).toEqual([]);
});

describe('người dùng tự làm tay trước rồi mới quay lại thẻ', () => {
  const D = '2026-11-24';
  const EMAIL = task('m', 'Gửi email', { status: 'scheduled', date: D, start: 540 });
  const d: AppData = { ...emptyData(), tasks: [EMAIL, task('b', 'Mua quà')], taskSeries: [GYM],
    memories: [{ id: 'nho', text: 'Thích học buổi sáng', kind: 'pref', createdAt: DAY }] };
  const patch = (id: string, p: Partial<Task>) => (x: AppData): AppData => ({ ...x, tasks: x.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  const drop = (id: string) => (x: AppData): AppData => ({ ...x, tasks: x.tasks.filter((t) => t.id !== id) });
  const plus = (t: Task) => (x: AppData): AppData => ({ ...x, tasks: [...x.tasks, t] });
  const live = () => liveProposal(data(), proposal());
  const reason = () => live().superseded?.[proposal().ops[0]!.id];
  const EDIT = (args: Record<string, unknown>): Call => ['propose_update_task', { task_id: 'm', ...args }];
  const PLACE = (id: string, date: string): Call => ['propose_schedule', { task_id: id, date, start: '15:00', user_specified: true }];
  const ALL = (args: Record<string, unknown>): Call => ['propose_update_series', { series_id: 'gym', ...args }];

  const done: Array<[string, Call, (x: AppData) => AppData]> = [
    ['xóa việc', EDIT({ discard: 'task' }), drop('m')],
    ['bỏ một buổi lặp', ['propose_update_task', { task_id: 'gym:2026-12-09', discard: 'occurrence' }], (x) => skipSeriesDates(x, 'gym', [['2026-12-09', '2026-12-09']])],
    ['bỏ giờ', EDIT({ clear_time: true }), patch('m', { start: undefined })],
    ['đổi tên, độ dài', EDIT({ title: 'Gửi thư', duration: 30 }), patch('m', { title: 'Gửi thư', duration: 30 })],
    ['đưa về Hộp việc', EDIT({ status: 'inbox' }), patch('m', { status: 'inbox', date: undefined, start: undefined })],
    ['xếp giờ', PLACE('b', D), patch('b', { status: 'scheduled', date: D, start: 900 })],
    ['dời', PLACE('m', '2026-11-25'), patch('m', { date: '2026-11-25', start: 900 })],
    ['đánh dấu xong', ['propose_complete', { task_id: 'm' }], patch('m', { status: 'done', doneAt: DAY })],
    ['thêm việc có giờ', ['propose_add_task', { title: 'Họp nhóm', duration: 45, date: D, start: '15:00', user_specified: true }],
      plus(task('n', 'Họp nhóm', { duration: 45, status: 'scheduled', date: D, start: 900 }))],
    ['thêm vào Hộp việc', ['propose_add_task', { title: 'Mua sữa', duration: 30 }], plus(task('n', 'Mua sữa', { duration: 30 }))],
    ['thêm lịch lặp', ['propose_add_series', { title: 'Yoga', weekdays: [1], start: '19:00', duration: 60 }],
      (x) => ({ ...x, taskSeries: [...x.taskSeries!, series('y', 'Yoga', 1140, [1], { firstDate: D })] })],
    ['dừng lịch lặp', ALL({ stop: true }), (x) => stopSeriesFrom(x, 'gym', '2026-11-23')],
    ['nghỉ vài ngày', ALL({ skip_dates: ['2026-12-07/2026-12-13'] }), (x) => skipSeriesDates(x, 'gym', [['2026-12-07', '2026-12-13']])],
    ['đổi độ dài cả lịch lặp', ALL({ duration: 45 }), (x) => updateSeriesFrom(x, 'gym', '2026-11-23', { duration: 45 }, 'moi')],
    ['đổi thứ và giờ lịch lặp', ['propose_reschedule_series', { series_id: 'gym', weekdays: [1], start: '16:00' }],
      (x) => rescheduleSeriesFrom(x, 'gym', '2026-11-23', [1], 960, 'moi')],
    ['dời các buổi cùng thứ', ['propose_move_series', { task_id: 'gym:2026-12-09', date: '2026-12-10', start: '15:00' }],
      (x) => moveSeriesFrom(extendRepeatingTasks(x, '2026-12-09', '2026-12-09'), 'gym:2026-12-09', '2026-12-10', 900, 'moi')],
    ['ghi nhớ', ['propose_remember', { text: 'Ưu tiên việc học' }],
      (x) => ({ ...x, memories: [...x.memories, { id: 'k', text: 'Ưu tiên việc học', kind: 'pref', createdAt: DAY }] })],
    ['quên', ['propose_forget', { memory_id: 'nho' }], (x) => ({ ...x, memories: [] })],
  ];

  it('mọi loại mục: làm tay rồi thì ghi là đã xong, hoàn tác thì mở lại và vẫn duyệt được', () => {
    const wrong: string[] = [];
    server(done.map(([, call]) => ({ data: d, calls: [call] }))).forEach((r, i) => {
      const [name, , byHand] = done[i]!;
      expect(r.ops, `${name} ${JSON.stringify(r.results)}`).toHaveLength(1);
      show(d, r.ops);
      if (live() !== proposal()) wrong.push(`${name}: vừa hiện đã khác`);
      useStore.setState({ data: byHand(d) });
      if (reason() !== ALREADY_DONE) wrong.push(`${name}: ${reason() ?? 'vẫn chờ duyệt'}`);
      const before = storedValue(data());
      approve();
      if (storedValue(data()) !== before) wrong.push(`${name}: duyệt lại làm đổi dữ liệu`);
      show(d, r.ops);
      if (live() !== proposal()) wrong.push(`${name}: hoàn tác không mở lại`);
      const failed = approve();
      if (failed.length) wrong.push(`${name}: ${failed.join()}`);
      if (liveProposal(data(), { ...proposal(), state: 'pending', superseded: undefined }).superseded?.[r.ops[0]!.id] !== ALREADY_DONE) {
        wrong.push(`${name}: áp xong mà không nhận ra`);
      }
    });
    expect(wrong).toEqual([]);
  });

  it('khác đi thật thì nói rõ khác chỗ nào; việc không liên quan hay sửa ghi chú thì không sao', () => {
    const cases: Array<[Call, (x: AppData) => AppData, RegExp | undefined]> = [
      [PLACE('m', '2026-11-25'), patch('m', { title: 'Gửi thư' }), /đổi tên thành “Gửi thư”/],
      [PLACE('m', '2026-11-25'), patch('m', { start: 600 }), /chuyển sang .*10:00/],
      [PLACE('m', '2026-11-25'), patch('m', { duration: 30 }), /đổi thành 30 phút/],
      [PLACE('m', '2026-11-25'), patch('m', { status: 'done' }), /đã làm xong/],
      [PLACE('m', '2026-11-25'), drop('m'), /không còn trên lịch/],
      [ALL({ duration: 45 }), (x) => ({ ...x, taskSeries: [] }), /không còn nữa/],
      [ALL({ duration: 45 }), (x) => ({ ...x, taskSeries: [{ ...GYM, start: 600 }] }), /“Tập gym” đã đổi/],
      [['propose_update_task', { task_id: 'gym:2026-12-09', discard: 'occurrence' }], (x) => rescheduleSeriesFrom(x, 'gym', '2026-11-23', [2], 960, 'moi'), /lịch|buổi/],
      [['propose_add_task', { title: 'Mua sữa', duration: 30 }], plus(task('n', 'Mua sữa', { duration: 60 })), /vừa có thêm “Mua sữa”/],
      [PLACE('m', '2026-11-25'), patch('m', { note: 'gửi kèm tệp', pinned: true }), undefined],
      [PLACE('m', '2026-11-25'), drop('b'), undefined],
      [ALL({ duration: 45 }), (x) => skipSeriesDates(x, 'gym', [['2026-12-09', '2026-12-09']]), undefined],
    ];
    server(cases.map(([call]) => ({ data: d, calls: [call] }))).forEach((r, i) => {
      const [call, edit, text] = cases[i]!;
      show(d, r.ops);
      useStore.setState({ data: edit(d) });
      const at = JSON.stringify([i, call]);
      if (text) expect(reason() ?? '', at).toMatch(text);
      else {
        expect(reason(), at).toBeUndefined();
        expect(approve(), at).toEqual([]);
      }
    });
  });

  it('thẻ nhiều mục: chỉ mục đã làm tay đóng lại, các buổi khác của lịch lặp vẫn duyệt được', () => {
    const off = (day: string): Call => ['propose_update_task', { task_id: `gym:${day}`, discard: 'occurrence' }];
    const [r] = server([{ data: d, calls: [EDIT({ discard: 'task' }), off('2026-12-07'), off('2026-12-09'), off('2026-12-11')] }]);
    show(d, r!.ops);
    // mở Lịch tuần đó rồi xóa tay một buổi
    const seen = extendRepeatingTasks(d, '2026-12-07', '2026-12-13');
    useStore.setState({ data: { ...seen, tasks: seen.tasks.filter((t) => t.id !== 'gym:2026-12-09'), taskSeries: [{ ...GYM, skipped: ['2026-12-09'] }] } });
    const byHand = r!.ops.find((o) => o.args.task_id === 'gym:2026-12-09')!.id;
    expect(live().superseded).toEqual({ [byHand]: ALREADY_DONE });
    expect(outcomeNote(useAssistant.getState().msgs[0]!)).not.toContain(`1.${byHand}:`);
    expect(approve()).toEqual([]);
    expect(data().taskSeries![0]!.skipped.sort()).toEqual(['2026-12-07', '2026-12-09', '2026-12-11']);
    expect(data().tasks.some((t) => t.id === 'm')).toBe(false);
  });

  it('hai việc cùng tên: xóa tay một thì việc kia vẫn duyệt được', () => {
    const two: AppData = { ...d, tasks: [...d.tasks, { ...EMAIL, id: 'm2', start: 600 }] };
    const [r] = server([{ data: two, calls: [EDIT({ discard: 'task' }), ['propose_update_task', { task_id: 'm2', discard: 'task' }]] }]);
    show(two, r!.ops);
    useStore.setState({ data: drop('m')(two) });
    expect(approve()).toEqual([]);
    expect(data().tasks.map((t) => t.id)).toEqual(['b']);
  });

  it('việc gây trùng giờ đã xóa thì thẻ bỏ luôn cảnh báo', () => {
    const [r] = server([{ data: d, calls: [['propose_schedule', { task_id: 'b', date: D, start: '09:00', user_specified: true }]] }]);
    show(d, r!.ops);
    expect(live().ops[0]!.args.conflicts).toHaveLength(1);
    useStore.setState({ data: drop('m')(d) });
    expect(live().ops[0]!.args.conflicts).toBeUndefined();
    expect(approve(false)).toEqual([]);
    expect(data().tasks.find((t) => t.id === 'b')?.start).toBe(540);
  });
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
      () => ['propose_add_series', { title: pick([...NAMES, 'Chuỗi mới']), weekdays: [R(7)], start: clock(), duration: 45, user_specified: true, ...(R(2) ? { every_weeks: 2 } : {}), ...(R(2) ? { skip_conflicts: true } : {}) }],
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
