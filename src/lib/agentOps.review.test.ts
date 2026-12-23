import { decideProposal, outcomeNote, undoProposal } from './agentActions';
import type { AgentOp } from './agentClient';
import { applyOps, reviewContext } from './agentOps';
import { shouldKeepAgentRequest } from './agentRequest';
import { buildSnapshot, snapshotVersion, taskNameKey } from './agentSnapshot';
import { chosenOf, editSlot, keepClash } from './proposalEdit';
import { cutText, storedValue } from './text';
import { addDays, today, weekday } from './time';
import { rowText } from '../components/agent/proposalParts';
import { emptyData } from '../store/seed';
import type { AppData, Task, TaskSeries } from '../store/types';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';

const day = addDays(today(), 2);
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'canhan', duration: 60, status: 'inbox', createdAt: today(), ...extra });
const placed = (id: string, start: number, duration = 60, extra: Record<string, unknown> = {}): AgentOp =>
  ({ id: `op-${id}`, type: 'schedule', risk: 'low', preview: `Xếp “${id}” vào T2`, args: { task_id: id, title: id, date: day, start, duration, ...extra } });

function show(data: Partial<AppData>, ops: AgentOp[]) {
  const d = { ...emptyData(), ...data };
  useStore.setState({ data: d, history: [], toast: null });
  useAssistant.setState({ busy: false, msgs: [{ id: 1, role: 'assistant', text: '', steps: [], proposal: {
    threadId: '', ops, state: 'pending', version: snapshotVersion(d.tasks, d.memories, d.taskSeries),
    contexts: Object.fromEntries(ops.map((o) => [o.id, reviewContext(d, o)])),
  } }] });
}
const msg = () => useAssistant.getState().msgs[0]!;
const p = () => msg().proposal!;
const op = (id: string) => p().ops.find((o) => o.id === id)!;
const approve = () => { decideProposal(msg(), chosenOf(p())); return p().results!.map((r) => (r.ok ? 'ok' : r.reason)); };

describe('dấu dữ liệu đã xem lúc hiện thẻ', () => {
  it('không đổi khi chỉ khác thứ tự khóa (tải lại trang, đồng bộ về)', () => {
    const a = task('a', { note: 'x', due: day });
    const { note, due, ...rest } = a;
    const data = { ...emptyData(), tasks: [a] };
    expect(reviewContext({ ...data, tasks: [{ due, note, ...rest } as Task] }, placed('a', 540))).toBe(reviewContext(data, placed('a', 540)));
  });

  it('vẫn đổi khi chính việc đó đổi', () => {
    const data = { ...emptyData(), tasks: [task('a')] };
    expect(reviewContext({ ...data, tasks: [task('a', { duration: 30 })] }, placed('a', 540))).not.toBe(reviewContext(data, placed('a', 540)));
  });
});

describe('sửa giờ trên thẻ thì cảnh báo của cả thẻ tính lại', () => {
  const blocks = [task('a', { duration: 240 }), task('b', { duration: 240 }), task('c', { duration: 180 })];

  it('ngày thành bận hơn 10 giờ: mục cùng ngày cũng được báo và vẫn duyệt được', () => {
    show({ tasks: blocks }, [placed('a', 420, 240), placed('b', 720, 240), placed('c', 1020, 180, { set_duration: 60 })]);
    expect(editSlot(1, 'op-c', { date: day, start: 1020, end: 1200 })).toBeNull();
    expect(p().ops.map((o) => o.args.over_capacity)).toEqual([660, 660, 660]);
    expect(approve()).toEqual(['ok', 'ok', 'ok']);
  });

  it('dời bớt sang ngày khác: cảnh báo ngày bận biến mất ở các mục còn lại', () => {
    show({ tasks: blocks }, [placed('a', 420, 240, { over_capacity: 660 }), placed('b', 720, 240, { over_capacity: 660 }), placed('c', 1020, 180, { over_capacity: 660 })]);
    expect(editSlot(1, 'op-c', { date: addDays(day, 1), start: 1020, end: 1200 })).toBeNull();
    expect(p().ops.some((o) => 'over_capacity' in o.args)).toBe(false);
  });

  it('điều nhớ mới trên cùng thẻ: hết trái thì gỡ cờ, trái thì gắn', () => {
    const rule: AgentOp = { id: 'op-r', type: 'remember', risk: 'low', preview: 'Ghi nhớ', args: { text: 'Không sau 20:00', rule: { type: 'no_after', end: 1200 } } };
    show({ tasks: [task('a')] }, [rule, placed('a', 1200, 60, { incompatible_with: ['op-r'] })]);
    editSlot(1, 'op-a', { date: day, start: 600, end: 660 });
    expect(op('op-a').args.incompatible_with).toBeUndefined();
    editSlot(1, 'op-a', { date: day, start: 1230, end: 1290 });
    expect(op('op-a').args.incompatible_with).toEqual(['op-r']);
  });

  it('chuỗi mới có bỏ buổi trùng: đổi giờ thì các buổi bị bỏ tính lại', () => {
    const other = addDays(day, 7);
    const add: AgentOp = { id: 'op-s', type: 'add_series', risk: 'low', preview: 'Tạo chuỗi', args: {
      title: 'Yoga', label_id: 'sk', duration: 60, start: 540, first_date: day, until: addDays(day, 21), weekdays: [weekday(day)], skipped: [day],
    } };
    show({ tasks: [task('x', { status: 'scheduled', date: day, start: 540 }), task('y', { status: 'scheduled', date: other, start: 900 })] }, [add]);
    expect(editSlot(1, 'op-s', { date: day, start: 900, end: 960 })).toBeNull();
    expect(op('op-s').args.skipped).toEqual([other]);
    expect(approve()).toEqual(['ok']);
    const s = useStore.getState().data.taskSeries![0] as TaskSeries;
    expect(s.skipped).toEqual([other]);
  });

  it('bấm Giữ ở mục trùng giờ sau khi sửa mục khác thì vẫn áp được cả hai', () => {
    show({ tasks: [task('a'), task('b')] }, [placed('a', 540), placed('b', 660)]);
    editSlot(1, 'op-b', { date: day, start: 570, end: 630 });
    keepClash(1, 'op-b');
    expect(approve()).toEqual(['ok', 'ok']);
  });
});

it('tích thói quen sau khi duyệt không làm nút hoàn tác báo lỗi', () => {
  show({ tasks: [task('a')], habits: [{ id: 'h', title: 'Đọc', labelId: 'canhan', perWeek: 7, log: {}, createdAt: today() } as never] }, [placed('a', 540)]);
  expect(approve()).toEqual(['ok']);
  useStore.getState().toggleHabit('h', today());
  undoProposal(1);
  expect(p().state).toBe('undone');
  expect(p().undoIssue).toBeUndefined();
  expect(useStore.getState().data.habits[0]!.log[today()]).toBeTruthy();
});

describe('chữ cắt ngắn và tên lạ', () => {
  it('không cắt đôi emoji', () => {
    expect(cutText('ab🎉', 3)).toBe('ab');
    expect(cutText('ab🎉', 4)).toBe('ab🎉');
    expect(cutText('abc', 2)).toBe('ab');
    show({ tasks: [task('a')] }, [{ ...placed('a', 540), preview: `${'x'.repeat(89)}🎉 dài` }]);
    expect(() => encodeURIComponent(outcomeNote(msg()))).not.toThrow(); // nửa emoji thì ném URIError
    const snapshot = JSON.stringify(buildSnapshot({ ...emptyData(), tasks: [task('a', { title: `${'x'.repeat(199)}🎉`, note: `${'y'.repeat(299)}🎉` })] }, today(), 600));
    expect(snapshot).not.toMatch(/\\ud[89ab]/i);
  });

  it('hai tên chỉ có emoji khác nhau không bị coi là cùng tên', () => {
    expect(taskNameKey('🎉')).not.toBe(taskNameKey('🏃'));
    const data = { ...emptyData(), tasks: [task('a', { title: '🎉' })] };
    const add: AgentOp = { id: 'o', type: 'add_task', risk: 'low', preview: 'Thêm', args: { title: '🏃', duration: 30 } };
    expect(applyOps(data, [add], today(), () => 'n').results[0]!.ok).toBe(true);
  });

  it('storedValue bỏ qua thứ tự khóa và trường undefined', () => {
    expect(storedValue({ b: 1, a: undefined, c: [{ y: 1, x: 2 }] })).toBe(storedValue({ c: [{ x: 2, y: 1 }], b: 1 }));
  });
});

it('hết giờ thì gửi lại bằng mã mới; mất kết nối thì giữ mã cũ', () => {
  expect(shouldKeepAgentRequest('turn_timeout')).toBe(false);
  expect(shouldKeepAgentRequest('network_uncertain')).toBe(true);
});

it('chuỗi mới bắt đầu xa hôm nay hoặc bỏ buổi trùng thì thẻ nói ra', () => {
  const args = { title: 'Lab', weekdays: [0], start: 480, duration: 60, until: addDays(today(), 90), first_date: addDays(today(), 20), skipped: [addDays(today(), 27)] };
  const far = rowText({ id: 'o', type: 'add_series', risk: 'low', preview: 'x', args }).sub;
  expect(far).toMatch(/từ \d+\/\d+/);
  expect(far).toContain('bỏ 1 buổi trùng giờ');
  expect(rowText({ id: 'o', type: 'add_series', risk: 'low', preview: 'x', args: { ...args, first_date: addDays(today(), 1), skipped: [] } }).sub).not.toMatch(/từ \d|bỏ/);
});
