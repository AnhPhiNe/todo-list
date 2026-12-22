import { decideProposal, reopenProposal, undoProposal } from './agentActions';
import type { AgentOp } from './agentClient';
import { reviewContext } from './agentOps';
import { snapshotVersion } from './agentSnapshot';
import { chosenOf, dropClash, editSlot, keepClash, nextFree, pickOps, quickProposal } from './proposalEdit';
import { addDays, today } from './time';
import { emptyData } from '../store/seed';
import type { Task } from '../store/types';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';

const day = addDays(today(), 2);
const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'canhan', duration: 60, status: 'inbox', createdAt: today(), ...extra });
const sched = (id: string, start: number, extra: Record<string, unknown> = {}): AgentOp => ({
  id: `op-${id}`, type: 'schedule', risk: 'low', preview: `Xếp “${id}” vào T2`, args: { task_id: id, title: id, date: day, start, duration: 60, ...extra },
});

function show(tasks: Task[], ops: AgentOp[]) {
  const data = { ...emptyData(), tasks };
  useStore.setState({ data, history: [], toast: null });
  useAssistant.setState({
    busy: false,
    msgs: [{ id: 1, role: 'assistant', text: '', steps: [], proposal: {
      threadId: '', ops, state: 'pending', version: snapshotVersion(data.tasks, data.memories, data.taskSeries),
      contexts: Object.fromEntries(ops.map((o) => [o.id, reviewContext(data, o)])),
    } }],
  });
}
const msg = () => useAssistant.getState().msgs[0]!;
const p = () => msg().proposal!;
const saved = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id)!;
const approve = () => decideProposal(msg(), chosenOf(p()));

describe('sửa giờ trên thẻ đề xuất', () => {
  it('đổi ngày, giờ và giờ kết thúc rồi duyệt: việc lưu đúng giờ mới', () => {
    show([task('a')], [sched('a', 540)]);
    expect(editSlot(1, 'op-a', { date: addDays(day, 1), start: 600, end: 690 })).toBeNull();
    approve();
    expect(p().results).toEqual([expect.objectContaining({ ok: true })]);
    expect(saved('a')).toMatchObject({ status: 'scheduled', date: addDays(day, 1), start: 600, duration: 90 });
  });

  it('giờ kết thúc trước giờ bắt đầu hay ngày đã qua thì báo, không đổi đề xuất', () => {
    show([task('a')], [sched('a', 540)]);
    expect(editSlot(1, 'op-a', { date: day, start: 600, end: 540 })).toMatch(/sau giờ bắt đầu/);
    expect(editSlot(1, 'op-a', { date: addDays(today(), -1), start: 600, end: 660 })).toBeTruthy();
    expect(p().ops[0]!.args.start).toBe(540);
  });

  it('đổi sang giờ đã có việc: thành mục trùng giờ, không còn được chọn sẵn', () => {
    show([task('a'), task('ban', { status: 'scheduled', date: day, start: 840 })], [sched('a', 540)]);
    expect(editSlot(1, 'op-a', { date: day, start: 840, end: 900 })).toBeNull();
    expect(p().ops[0]!.args.conflicts).toEqual([{ title: 'ban' }]);
    expect([...chosenOf(p())]).toEqual([]);
  });

  it('việc bị sửa ở nơi khác sau khi Trợ lý đọc thì đổi giờ trên thẻ không che mất thay đổi đó', () => {
    show([task('a')], [sched('a', 540)]);
    useStore.setState((s) => ({ data: { ...s.data, tasks: [task('a', { status: 'scheduled', date: day, start: 1000 })] } }));
    editSlot(1, 'op-a', { date: day, start: 600, end: 660 });
    approve();
    expect(p().results?.[0]?.ok).toBe(false);
    expect(saved('a').start).toBe(1000);
  });
});

describe('mục trùng giờ', () => {
  const clash = () => show([task('a'), task('ban', { status: 'scheduled', date: day, start: 540 })], [sched('a', 540, { conflicts: [{ title: 'ban' }], user_specified: true })]);

  it('Dời sang giờ trống gần nhất', () => {
    clash();
    const free = nextFree(useStore.getState().data, p().ops[0]!, []);
    expect(free).toBe(600);
    editSlot(1, 'op-a', { date: day, start: free!, end: free! + 60 });
    expect([...chosenOf(p())]).toEqual(['op-a']);
    approve();
    expect(saved('a')).toMatchObject({ date: day, start: 600 });
  });

  it('Giữ thì vẫn áp ở giờ trùng; Bỏ thì không áp', () => {
    clash();
    keepClash(1, 'op-a');
    approve();
    expect(saved('a')).toMatchObject({ date: day, start: 540 });
    clash();
    dropClash(1, 'op-a');
    expect(p().settled).toEqual(['op-a']);
    expect(chosenOf(p()).size).toBe(0);
  });
});

describe('sau khi quyết', () => {
  it('hoàn tác đúng lần duyệt rồi xem lại được thẻ', () => {
    show([task('a')], [sched('a', 540)]);
    approve();
    expect(saved('a').status).toBe('scheduled');
    undoProposal(1);
    expect(saved('a').status).toBe('inbox');
    expect(p().state).toBe('undone');
    reopenProposal(1);
    expect(p()).toMatchObject({ state: 'pending' });
  });

  it('có thay đổi khác sau đó thì nút hoàn tác của thẻ không đụng tới', () => {
    show([task('a')], [sched('a', 540)]);
    approve();
    useStore.getState().change('x', (d) => ({ ...d, tasks: [...d.tasks, task('b')] }));
    undoProposal(1);
    expect(saved('b')).toBeTruthy();
    expect(saved('a').status).toBe('scheduled');
  });

  it('bỏ tích rồi tích lại được giữ trong thẻ', () => {
    show([task('a')], [sched('a', 540)]);
    pickOps(1, ['op-a'], false);
    expect(chosenOf(p()).size).toBe(0);
    pickOps(1, ['op-a'], true);
    expect(chosenOf(p()).size).toBe(1);
  });
});

it('xếp nhanh không cần AI: ra thẻ đề xuất, duyệt mới đổi lịch', () => {
  show([task('a'), task('b')], []);
  useAssistant.setState({ msgs: [] });
  quickProposal();
  expect(p().ops.length).toBeGreaterThan(0);
  expect(useStore.getState().data.tasks.every((t) => t.status === 'inbox')).toBe(true);
  const n = chosenOf(p()).size;
  approve();
  expect(p().results?.filter((r) => r.ok)).toHaveLength(n);
});
