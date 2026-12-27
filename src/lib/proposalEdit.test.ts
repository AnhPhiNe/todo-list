import { decideProposal, reopenProposal, undoProposal } from './agentActions';
import type { AgentOp } from './agentClient';
import { reviewContext } from './agentOps';
import { liveProposal } from './proposalLive';
import { snapshotVersion } from './agentSnapshot';
import { chosenOf, editSlot, keepClash, nextFree, pickOps } from './proposalEdit';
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

function show(tasks: Task[], ops: AgentOp[], extra: Partial<ReturnType<typeof emptyData>> = {}) {
  const data = { ...emptyData(), tasks, ...extra };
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
    expect(liveProposal(useStore.getState().data, p()).superseded?.['op-a']).toMatch(/đã chuyển sang .*16:40/);
    approve();
    expect(p().results?.some((r) => r.ok)).toBeFalsy();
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

  it('Vẫn để thì áp ở giờ trùng', () => {
    clash();
    keepClash(1, 'op-a');
    approve();
    expect(saved('a')).toMatchObject({ date: day, start: 540 });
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

describe('lịch lặp mới trên thẻ', () => {
  const every = [0, 1, 2, 3, 4, 5, 6];
  const last = addDays(day, 27);
  const gym = (start: number, extra: Record<string, unknown> = {}): AgentOp => ({
    id: 'chuoi', type: 'add_series', risk: 'low', preview: 'Tạo chuỗi', args: { title: 'Đọc sách', first_date: day, until: last, weekdays: every, start, duration: 30, ...extra },
  });
  const sleep = { id: 'ngu', title: 'Đi ngủ', labelId: 'canhan', firstDate: today(), cadence: 'daily' as const, skipped: [], start: 1350, duration: 15 };
  const put = (op: AgentOp, extra: Partial<ReturnType<typeof emptyData>> = {}, tasks: Task[] = []) => {
    show(tasks, [op], { taskSeries: [sleep], ...extra });
  };
  const data = () => useStore.getState().data;

  it('gợi ý giờ mọi buổi đều trống, bấm dời là áp được', () => {
    const op = gym(1345, { conflicts: [{ date: day, title: 'Đi ngủ', time: '22:30–22:45' }], conflicts_all: true });
    // một buổi giữa chuỗi vướng 21:00–22:00 nên không được gợi ý 21:30
    put(op, {}, [task('hop', { status: 'scheduled', date: addDays(day, 9), start: 1260 })]);
    const free = nextFree(data(), op, []);
    expect(free).toBe(1230);
    expect(editSlot(1, 'chuoi', { start: free!, end: free! + 30 })).toBeNull();
    expect(p().ops[0]!.args.conflicts).toBeUndefined();
    approve();
    expect(p().results?.[0]?.ok).toBe(true);
    expect(data().taskSeries?.find((s) => s.title === 'Đọc sách')?.start).toBe(1230);
  });

  it('đổi giờ sang chỗ trái điều đã nhớ thì vẫn báo; không gợi ý giờ trái luật', () => {
    const memories = [{ id: 'm', text: 'Không xếp việc sau 21:00', kind: 'rule' as const, rule: { type: 'no_after' as const, end: 1260 }, createdAt: '' }];
    put(gym(1345), { memories });
    expect(nextFree(data(), p().ops[0]!, [])).toBe(1230);
    expect(editSlot(1, 'chuoi', { start: 1290, end: 1320 })).toBeNull();
    expect(p().ops[0]!.args.breaks_rule).toBe('Không xếp việc sau 21:00');
    editSlot(1, 'chuoi', { start: 1200, end: 1230 });
    expect(p().ops[0]!.args.breaks_rule).toBeUndefined();
  });

  it('đổi giờ trên thẻ vẫn giữ ngày nghỉ lễ người dùng dặn, không tự bỏ thêm buổi trùng', () => {
    const off = [addDays(day, 3), addDays(day, 4)];
    const op = gym(1345, { skip_dates: [`${off[0]}/${off[1]}`], skipped: off });
    // ngày nghỉ kín lịch cũng không cản gợi ý giờ
    put(op, {}, [task('kin', { status: 'scheduled', date: off[0], start: 480, duration: 840 }), task('hop', { status: 'scheduled', date: addDays(day, 9), start: 600 })]);
    expect(nextFree(data(), op, [])).not.toBeNull();
    expect(editSlot(1, 'chuoi', { start: 1200, end: 1230 })).toBeNull();
    expect(p().ops[0]!.args.skipped).toEqual(off);
    approve();
    expect(data().taskSeries?.find((s) => s.title === 'Đọc sách')?.skipped).toEqual(off);
  });

  it('dặn cả nghỉ lễ lẫn bỏ buổi trùng: đổi giờ thì chỉ phần trùng tính lại', () => {
    const op = gym(1345, { skip_dates: [addDays(day, 3)], skip_conflicts: true, skipped: [addDays(day, 1), addDays(day, 3)] });
    put(op, {}, [task('hop', { status: 'scheduled', date: addDays(day, 9), start: 600 })]);
    expect(editSlot(1, 'chuoi', { start: 600, end: 630 })).toBeNull();
    expect(p().ops[0]!.args.skipped).toEqual([addDays(day, 3), addDays(day, 9)]);
  });

  it('không giờ nào trống ở mọi buổi thì không gợi ý', () => {
    put(gym(1345), {}, [task('kin', { status: 'scheduled', date: addDays(day, 3), start: 480, duration: 840 })]);
    expect(nextFree(data(), p().ops[0]!, [])).toBeNull();
  });
});

it('việc một lần: phía sau hết chỗ thì gợi ý giờ trống phía trước', () => {
  show([task('ngu', { status: 'scheduled', date: day, start: 1290, duration: 90 })], [sched('a', 1300)]);
  expect(nextFree(useStore.getState().data, p().ops[0]!, [])).toBe(1230);
});

describe('đổi việc hay chuỗi đang có mà trùng giờ: có giờ để dời', () => {
  const sleep = { id: 'ngu', title: 'Đi ngủ', labelId: 'canhan', firstDate: today(), cadence: 'daily' as const, skipped: [], start: 1350, duration: 15 };
  const yoga = { id: 'yoga', title: 'Yoga', labelId: 'canhan', firstDate: addDays(today(), -30), until: addDays(day, 60), cadence: 'weekly' as const, weekdays: [0, 2], skipped: [], start: 1080, duration: 60 };
  const data = () => useStore.getState().data;
  const at = (id: string) => p().ops.find((o) => o.id === id)!;

  it('kéo dài một việc: dời kèm độ dài mới', () => {
    const op: AgentOp = {
      id: 'dai', type: 'update_task', risk: 'medium', preview: 'Sửa “hop”: thời lượng 120 phút',
      args: { task_id: 'hop', duration: 120, conflicts: [{ title: 'trua' }], original: { duration: 60 } },
    };
    show([task('hop', { status: 'scheduled', date: day, start: 600 }), task('trua', { status: 'scheduled', date: day, start: 690, duration: 45 })], [op]);
    const free = nextFree(data(), op, []);
    expect(free).toBe(735);
    expect(editSlot(1, 'dai', { date: day, start: free!, end: free! + 120 })).toBeNull();
    expect(at('dai').type).toBe('move');
    approve();
    expect(p().results?.[0]?.ok).toBe(true);
    expect(data().tasks.find((t) => t.id === 'hop')).toMatchObject({ date: day, start: 735, duration: 120 });
  });

  it('kéo dài kèm sửa thứ khác thì không gợi ý, để không làm mất phần sửa', () => {
    const op: AgentOp = { id: 'dai', type: 'update_task', risk: 'medium', preview: 'x', args: { task_id: 'hop', duration: 120, title: 'Họp dài', conflicts: [{ title: 'trua' }] } };
    show([task('hop', { status: 'scheduled', date: day, start: 600 })], [op]);
    expect(nextFree(data(), op, [])).toBeNull();
  });

  it('đổi giờ cả chuỗi: gợi ý giờ mọi buổi áp được, bấm dời là hết cảnh báo', () => {
    const op: AgentOp = {
      id: 'doi', type: 'reschedule_series', risk: 'medium', preview: 'Đổi lịch chuỗi',
      args: {
        series_id: 'yoga', title: 'Yoga', from_date: day, first_date: day, until: yoga.until, weekdays: [0, 2], start: 1335, duration: 60,
        source_cadence: 'weekly', source_duration: 60, source_first_date: yoga.firstDate, source_until: yoga.until, source_start: 1080, source_weekdays: [0, 2],
        conflicts: [{ date: day, title: 'Đi ngủ', time: '22:30–22:45' }], conflicts_all: true,
      },
    };
    show([], [op], { taskSeries: [sleep, yoga] });
    const free = nextFree(data(), op, []);
    expect(free).toBe(1260);
    expect(editSlot(1, 'doi', { start: free!, end: free! + 60 })).toBeNull();
    expect(at('doi').args.conflicts).toBeUndefined();
    approve();
    expect(p().results?.[0]?.ok).toBe(true);
    expect(data().taskSeries?.some((s) => s.title === 'Yoga' && s.start === 1260)).toBe(true);
  });
});
