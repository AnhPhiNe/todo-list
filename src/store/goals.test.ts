import { indexTasks, progress } from '../lib/goals';
import { acceptSuggestion, addGoalTask, addMilestone, createGoal, deleteGoal, rejectSuggestion, sendMilestoneToInbox, suggestSplit, toggleGoalDone, toggleGoalTask, updateGoal } from './goals';
import { useStore } from './store';

const goals = () => useStore.getState().data.goals;
const tasks = () => useStore.getState().data.tasks;

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

describe('kho mục tiêu', () => {
  it('có dữ liệu mẫu bốn mục tiêu', () => expect(goals().length).toBe(4));

  it('tạo mục tiêu, một chặng đầu, hoàn tác', () => {
    const id = createGoal({ title: ' Thi TOEIC ', doneWhen: '750 điểm', hours: 3, labelId: 'hoc', why: '', due: '2027-06-01' });
    const g = goals().find((x) => x.id === id)!;
    expect(g.title).toBe('Thi TOEIC');
    expect(g.milestones).toHaveLength(1);
    expect(g.milestones[0].title).toBe('Về đích: 750 điểm');
    expect(g.why).toBeUndefined();
    useStore.getState().undo();
    expect(goals().find((x) => x.id === id)).toBeUndefined();
  });

  it('sửa mục tiêu kéo lùi hạn chặng cuối nếu vượt hạn mới', () => {
    const g = goals()[0];
    const last = g.milestones[g.milestones.length - 1];
    updateGoal(g.id, { title: g.title, doneWhen: '700 điểm', hours: 5, labelId: 'hoc', why: '', due: '2026-12-31' });
    const after = goals()[0];
    expect(after.milestones[after.milestones.length - 1].due! <= '2026-12-31').toBe(true);
    expect(last.due! > '2026-12-31').toBe(true);
    expect(after.why).toBeUndefined();
  });

  it('xóa mục tiêu và hoàn tác', () => {
    const id = goals()[1].id;
    deleteGoal(id);
    expect(goals().some((g) => g.id === id)).toBe(false);
    useStore.getState().undo();
    expect(goals().some((g) => g.id === id)).toBe(true);
  });

  it('đánh dấu mục tiêu hoàn thành và mở lại', () => {
    const id = goals()[0].id;
    expect(toggleGoalDone(id)).toBe(true);
    expect(goals()[0].done).toBe(true);
    expect(toggleGoalDone(id)).toBe(false);
  });

  it('đánh dấu việc thường làm tăng tiến độ, hoàn tác được', () => {
    const g = goals()[0];
    const before = progress(g, indexTasks(tasks()));
    toggleGoalTask(g.id, 'g1m2', 'g1m2t5');
    expect(progress(goals()[0], indexTasks(tasks()))).toBeGreaterThan(before);
    useStore.getState().undo();
    expect(progress(goals()[0], indexTasks(tasks()))).toBeCloseTo(before);
  });

  it('việc gắn với việc thật: xong ở mục tiêu thì việc thật xong và ngược lại', () => {
    const g = goals()[0];
    toggleGoalTask(g.id, 'g1m2', 'g1m2t4'); // "Đề 4" gắn với t30
    expect(tasks().find((t) => t.id === 't30')?.status).toBe('done');
    toggleGoalTask(g.id, 'g1m2', 'g1m2t4');
    expect(tasks().find((t) => t.id === 't30')?.status).toBe('scheduled'); // có ngày giờ thì quay về đã xếp
  });

  it('thêm việc và chặng, bỏ qua tên rỗng', () => {
    const g = goals()[2];
    const n = g.milestones[2].tasks.length;
    addGoalTask(g.id, g.milestones[2].id, '  ');
    expect(goals()[2].milestones[2].tasks).toHaveLength(n);
    addGoalTask(g.id, g.milestones[2].id, 'Chạy thử 5 km lần hai');
    expect(goals()[2].milestones[2].tasks).toHaveLength(n + 1);
    expect(addMilestone(g.id, '')).toBeNull();
    expect(addMilestone(g.id, 'Chạy 10 km')).not.toBeNull();
    expect(goals()[2].milestones).toHaveLength(g.milestones.length + 1);
  });

  it('đưa việc của chặng vào Hộp việc, gắn lại, không đưa hai lần', () => {
    const g = goals()[0];
    const before = tasks().length;
    const n = sendMilestoneToInbox(g.id, 'g1m2');
    expect(n).toBe(4); // đề 5 đến 8; đề 4 đã có việc thật, đề 1-3 đã xong
    expect(tasks().length).toBe(before + 4);
    expect(tasks().filter((t) => t.status === 'inbox')[0].labelId).toBe('hoc');
    expect(sendMilestoneToInbox(g.id, 'g1m2')).toBe(0);
    useStore.getState().undo();
    expect(tasks().length).toBe(before);
  });

  it('đề xuất chia nhỏ: nhận hoặc bỏ', () => {
    const g = goals()[0];
    const ms = g.milestones[2]; // chặng trống
    expect(suggestSplit(g.id, ms.id)).toBeGreaterThan(0);
    const sug = goals()[0].milestones[2].tasks;
    expect(sug.every((t) => t.suggested)).toBe(true);
    acceptSuggestion(g.id, ms.id, sug[0].id);
    rejectSuggestion(g.id, ms.id, sug[1].id);
    const after = goals()[0].milestones[2].tasks;
    expect(after.find((t) => t.id === sug[0].id)?.suggested).toBeUndefined();
    expect(after.find((t) => t.id === sug[1].id)).toBeUndefined();
    expect(after).toHaveLength(sug.length - 1);
  });
  it('chia nhỏ hai lần liên tiếp không nhân đôi đề xuất', () => {
    const g = goals()[0];
    const ms = g.milestones[g.milestones.length - 1];
    const first = suggestSplit(g.id, ms.id);
    expect(first).toBeGreaterThan(0);
    expect(suggestSplit(g.id, ms.id)).toBe(0);
    const after = goals()[0].milestones.find((m) => m.id === ms.id)!;
    expect(after.tasks.filter((t) => t.suggested)).toHaveLength(first);
  });

  it('bỏ dấu xong việc có ngày nhưng chưa có giờ thì về lại lịch, không về Hộp việc', () => {
    const g = goals()[0];
    const ms = g.milestones[0];
    addGoalTask(g.id, ms.id, 'Đề lẻ');
    sendMilestoneToInbox(g.id, ms.id);
    const gt = goals()[0].milestones[0].tasks.find((t) => t.title === 'Đề lẻ')!;
    useStore.getState().patchTask(gt.taskId!, { status: 'scheduled', date: '2026-11-22' }, 'x');
    toggleGoalTask(g.id, ms.id, gt.id);
    expect(tasks().find((t) => t.id === gt.taskId)!.status).toBe('done');
    toggleGoalTask(g.id, ms.id, gt.id);
    const back = tasks().find((t) => t.id === gt.taskId)!;
    expect(back.status).toBe('scheduled');
    expect(back.date).toBe('2026-11-22');
  });

  it('việc thật đã bị xóa thì việc của mục tiêu được đưa lại vào Hộp việc', () => {
    const g = goals()[0];
    const ms = g.milestones[0];
    addGoalTask(g.id, ms.id, 'Đề mồ côi');
    sendMilestoneToInbox(g.id, ms.id);
    const gt = goals()[0].milestones[0].tasks.find((t) => t.title === 'Đề mồ côi')!;
    useStore.getState().removeTask(gt.taskId!);
    expect(sendMilestoneToInbox(g.id, ms.id)).toBe(1);
  });

  it('sửa mục tiêu kẹp mọi chặng về hạn mới và đổi tên chặng Về đích', () => {
    const id = createGoal({ title: 'X', doneWhen: '750 điểm', hours: 3, labelId: 'hoc', why: '', due: '2027-06-01' });
    addMilestone(id, 'Giữa chặng');
    updateGoal(id, { title: 'X', doneWhen: '800 điểm', hours: 3, labelId: 'hoc', why: '', due: '2027-01-01' });
    const g = goals().find((x) => x.id === id)!;
    expect(g.milestones.every((m) => m.due! <= '2027-01-01')).toBe(true);
    expect(g.milestones[0].title).toBe('Về đích: 800 điểm');
  });
});
