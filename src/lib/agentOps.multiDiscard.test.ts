import { decideProposal, undoProposal } from './agentActions';
import type { AgentOp } from './agentClient';
import { reviewContext } from './agentOps';
import { buildSnapshot, snapshotVersion } from './agentSnapshot';
import { goalTaskDone, indexTasks } from './goals';
import { addDays, today } from './time';
import { groupPickable, initialChoice } from '../components/agent/proposalParts';
import { emptyData } from '../store/seed';
import type { AppData, Task } from '../store/types';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';

/** "Xóa việc A và việc B": mỗi việc một đề xuất, duyệt một lần, một lần Hoàn tác trả lại đủ. */
const day = addDays(today(), 2);
const task = (id: string, title: string, extra: Partial<Task> = {}): Task => ({ id, title, labelId: 'canhan', duration: 60, status: 'inbox', createdAt: today(), ...extra });
const drop = (t: Task, args: Record<string, unknown> = {}): AgentOp => ({ id: `xoa-${t.id}`, type: 'update_task', risk: 'medium', preview: `Xóa “${t.title}”`,
  args: { task_id: t.id, discard: 'task', original: { date: t.date ?? null, start: t.start ?? null, title: t.title }, ...args } });

const a = task('a', 'Họp nhóm', { status: 'scheduled', date: day, start: 540 });
const b = task('b', 'Mua quà');
const c = task('c', 'Học đàn');
const data = (tasks: Task[] = [a, b, c]): AppData => ({
  ...emptyData(), tasks,
  goals: [{ id: 'g', title: 'Học nhạc', labelId: 'canhan', milestones: [{ id: 'm', title: 'Chặng 1', tasks: [
    { id: 'g1', title: 'Mua quà', done: false, taskId: 'b' }, { id: 'g2', title: 'Học đàn', done: false, taskId: 'c' },
  ] }] }],
});
const msg = () => useAssistant.getState().msgs[0]!;
function show(d: AppData, ops: AgentOp[]) {
  useStore.setState({ data: d, history: [], toast: null });
  useAssistant.setState({ busy: false, msgs: [{ id: 1, role: 'assistant', text: '', steps: [], proposal: {
    threadId: '', ops, state: 'pending', version: snapshotVersion(d.tasks, d.memories, d.taskSeries), contexts: Object.fromEntries(ops.map((o) => [o.id, reviewContext(d, o)])),
  } }] });
}
const tasks = () => useStore.getState().data.tasks;

beforeEach(() => { vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}')); });
afterEach(() => { vi.restoreAllMocks(); });

describe('xóa nhiều việc trong một lượt', () => {
  it('app báo cho Trợ lý biết là áp được', () => {
    expect(buildSnapshot(data(), today(), 600).supportsMultiDiscard).toBe(true);
  });

  it('không tích sẵn việc nào; một chạm chọn cả nhóm', () => {
    show(data(), [drop(a), drop(b)]);
    expect(initialChoice(msg().proposal!)).toEqual(new Set());
    expect(groupPickable(msg().proposal!, msg().proposal!.ops)).toHaveLength(2);
  });

  it('bỏ bớt một việc trước khi duyệt thì chỉ xóa phần được chọn', () => {
    show(data(), [drop(a), drop(b), drop(c)]);
    decideProposal(msg(), new Set(['xoa-a', 'xoa-c']));
    expect(tasks().map((t) => t.id)).toEqual(['b']);
  });

  it('duyệt một lần rồi Hoàn tác một lần: đủ việc, đủ liên kết Mục tiêu', () => {
    const d = data();
    const move: AgentOp = { id: 'doi', type: 'schedule', risk: 'low', preview: 'Xếp “Học đàn”', args: { task_id: 'c', title: 'Học đàn', date: day, start: 540, duration: 60 } };
    show(d, [drop(a), drop(b), move]);
    decideProposal(msg(), new Set(['xoa-a', 'xoa-b', 'doi']));
    expect(msg().proposal!.results!.map((r) => r.ok)).toEqual([true, true, true]);
    // giờ của việc vừa xóa đã trống cho việc xếp cùng lượt
    expect(tasks()).toEqual([{ ...c, status: 'scheduled', date: day, start: 540 }]);
    // bước Mục tiêu vẫn còn, thôi theo việc đã xóa; bước gắn việc khác không đổi
    const after = useStore.getState().data;
    expect(after.goals).toEqual(d.goals);
    expect(goalTaskDone(after.goals[0]!.milestones[0]!.tasks[0]!, indexTasks(after.tasks))).toBe(false);
    undoProposal(1);
    expect(msg().proposal!.state).toBe('undone');
    expect(tasks()).toEqual(d.tasks);
    expect(useStore.getState().data.goals).toEqual(d.goals);
  });

  it('một việc đã đổi từ lúc đề xuất thì giữ lại, việc kia vẫn xóa', () => {
    show(data(), [drop(a), drop(b)]);
    useStore.setState({ data: data([{ ...a, start: 600 }, b, c]) });
    decideProposal(msg(), new Set(['xoa-a', 'xoa-b']));
    expect(msg().proposal!.results!.map((r) => r.ok)).toEqual([false, true]);
    expect(tasks().map((t) => t.id)).toEqual(['a', 'c']);
  });

  it('hai việc cùng tên: xóa cả hai được', () => {
    const x = task('x', 'Gọi mẹ', { due: day });
    const y = task('y', 'Gọi mẹ');
    show(data([x, y]), [drop(x, { peer_ids: ['y'] }), drop(y, { peer_ids: ['x'] })]);
    decideProposal(msg(), new Set(['xoa-x', 'xoa-y']));
    expect(tasks()).toEqual([]);
  });

  it('hai buổi của một chuỗi lặp: cả hai ngày được bỏ, chuỗi còn nguyên', () => {
    const later = addDays(day, 1);
    const d: AppData = { ...data([]), taskSeries: [{ id: 's', title: 'Yoga', labelId: 'canhan', duration: 60, start: 1080, firstDate: today(), cadence: 'daily', skipped: [] }] as unknown as AppData['taskSeries'] };
    const skip = (date: string): AgentOp => ({ id: date, type: 'update_task', risk: 'medium', preview: 'Bỏ qua buổi “Yoga”',
      args: { task_id: `s:${date}`, discard: 'occurrence', source_series_id: 's', source_date: date, original: { date, start: 1080 } } });
    show(d, [skip(day), skip(later)]);
    decideProposal(msg(), new Set([day, later]));
    expect(msg().proposal!.results!.map((r) => [r.ok, r.reason])).toEqual([[true, undefined], [true, undefined]]);
    expect(useStore.getState().data.taskSeries![0]!.skipped).toEqual([day, later]);
    undoProposal(1);
    expect(useStore.getState().data.taskSeries![0]!.skipped).toEqual([]);
  });
});
