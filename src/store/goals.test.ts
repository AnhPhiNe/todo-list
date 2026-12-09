import { indexTasks, progress } from '../lib/goals';
import {
  acceptSuggestion,
  addFirstGoalTask,
  addGoalTask,
  addMilestone,
  createGoal,
  deleteGoal,
  deleteGoalTask,
  deleteMilestone,
  moveMilestone,
  rejectSuggestion,
  scheduleGoalTask,
  sendGoalTaskToInbox,
  sendMilestoneToInbox,
  suggestSplit,
  toggleGoalDone,
  toggleGoalTask,
  unscheduleGoalTask,
  updateGoal,
  updateGoalTask,
  updateMilestone,
} from './goals';
import { useStore } from './store';

const goals = () => useStore.getState().data.goals;
const tasks = () => useStore.getState().data.tasks;

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

describe('kho mục tiêu', () => {
  it('có dữ liệu mẫu bốn mục tiêu', () => expect(goals().length).toBe(4));

  it('tạo mục tiêu không tự sinh chặng Về đích giả, hỗ trợ tạo sẵn chặng và hoàn tác', () => {
    const id = createGoal({ title: ' Thi TOEIC ', doneWhen: '750 điểm', hours: 3, labelId: 'hoc', why: '', due: '2027-06-01' });
    const g = goals().find((x) => x.id === id)!;
    expect(g.title).toBe('Thi TOEIC');
    expect(g.doneWhen).toBe('750 điểm');
    expect(g.milestones).toHaveLength(0);
    expect(g.why).toBeUndefined();
    useStore.getState().undo();
    expect(goals().find((x) => x.id === id)).toBeUndefined();

    const id2 = createGoal({
      title: 'TOEIC 900+',
      doneWhen: '',
      hours: 3,
      labelId: 'hoc',
      why: '',
      due: '2027-06-01',
      stages: [{ title: 'Ôn nền' }, { title: 'Luyện 10 đề ETS', due: '2027-05-01' }],
    });
    const g2 = goals().find((x) => x.id === id2)!;
    expect(g2.doneWhen).toBeUndefined();
    expect(g2.milestones.map((m) => m.title)).toEqual(['Ôn nền', 'Luyện 10 đề ETS']);
    expect(g2.milestones[1].due).toBe('2027-05-01');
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

  it('sửa mục tiêu kẹp mọi chặng có hạn vượt quá hạn mới', () => {
    const id = createGoal({ title: 'X', doneWhen: '750 điểm', hours: 3, labelId: 'hoc', why: '', due: '2027-06-01' });
    addMilestone(id, 'Chặng 1', '2027-04-01');
    addMilestone(id, 'Chặng 2', '2027-05-15');
    updateGoal(id, { title: 'X', doneWhen: '', hours: 3, labelId: 'hoc', why: '', due: '2027-01-01' });
    const g = goals().find((x) => x.id === id)!;
    expect(g.doneWhen).toBeUndefined();
    expect(g.milestones.every((m) => !m.due || m.due <= '2027-01-01')).toBe(true);
    expect(g.milestones.map((m) => m.title)).toEqual(['Chặng 1', 'Chặng 2']);
  });

  it('sửa tên/hạn chặng, đổi thứ tự chặng, xóa chặng và hoàn tác', () => {
    const id = createGoal({ title: 'TOEIC 900+', hours: 3, labelId: 'hoc', why: '', due: '2027-06-01' });
    const m1 = addMilestone(id, 'Ôn nền', '2027-02-01')!;
    const m2 = addMilestone(id, 'Luyện đề', '2027-05-01')!;
    expect(updateMilestone(id, m1, { title: 'Ôn ngữ pháp cốt lõi', due: '2027-03-01' })).toBe(true);
    expect(goals().find((x) => x.id === id)!.milestones[0]).toMatchObject({ title: 'Ôn ngữ pháp cốt lõi', due: '2027-03-01' });

    expect(moveMilestone(id, m2, -1)).toBe(true);
    expect(goals().find((x) => x.id === id)!.milestones.map((m) => m.id)).toEqual([m2, m1]);

    expect(deleteMilestone(id, m1)).toBe(true);
    expect(goals().find((x) => x.id === id)!.milestones.map((m) => m.id)).toEqual([m2]);
    useStore.getState().undo();
    expect(goals().find((x) => x.id === id)!.milestones.map((m) => m.id)).toEqual([m2, m1]);
  });

  it('thêm việc đầu tiên khi chưa có chặng, sửa tên việc đồng bộ với việc thật và xóa việc', () => {
    const id = createGoal({ title: 'Học Rust', hours: 3, labelId: 'hoc', why: '', due: '2027-06-01' });
    const msId = addFirstGoalTask(id, 'Đọc chương 1')!;
    const g1 = goals().find((x) => x.id === id)!;
    expect(g1.milestones).toHaveLength(1);
    const gt = g1.milestones[0].tasks[0];
    sendMilestoneToInbox(id, msId);
    const linkedId = goals().find((x) => x.id === id)!.milestones[0].tasks[0].taskId!;

    expect(updateGoalTask(id, msId, gt.id, 'Đọc chương 1–2')).toBe(true);
    expect(goals().find((x) => x.id === id)!.milestones[0].tasks[0].title).toBe('Đọc chương 1–2');
    expect(tasks().find((t) => t.id === linkedId)?.title).toBe('Đọc chương 1–2');

    expect(deleteGoalTask(id, msId, gt.id)).toBe(true);
    expect(goals().find((x) => x.id === id)!.milestones[0].tasks).toHaveLength(0);
    useStore.getState().undo();
    expect(goals().find((x) => x.id === id)!.milestones[0].tasks).toHaveLength(1);
  });

  it('đưa riêng một việc của chặng vào Hộp việc, không lặp lại và hoàn tác được', () => {
    const g = goals()[0];
    const before = tasks().length;
    expect(sendGoalTaskToInbox(g.id, 'g1m2', 'g1m2t5')).toBe(true);
    expect(tasks().length).toBe(before + 1);
    const linked = goals()[0].milestones[1].tasks.find((t) => t.id === 'g1m2t5')!;
    expect(linked.taskId).toBeTruthy();
    expect(tasks().find((t) => t.id === linked.taskId)?.status).toBe('inbox');
    // gọi lại lần hai không tạo bản trùng
    expect(sendGoalTaskToInbox(g.id, 'g1m2', 'g1m2t5')).toBe(false);
    expect(tasks().length).toBe(before + 1);
    useStore.getState().undo();
    expect(tasks().length).toBe(before);
  });

  it('xếp trực tiếp việc của mục tiêu lên Lịch / Hôm nay, đổi ngày và gỡ khỏi Lịch đều hoàn tác được', () => {
    const g = goals()[0];
    const before = tasks().length;
    expect(scheduleGoalTask(g.id, 'g1m2', 'g1m2t5', '2026-12-09', 1140)).toBe(true);
    expect(tasks().length).toBe(before + 1);
    const linkedId = goals()[0].milestones[1].tasks.find((t) => t.id === 'g1m2t5')!.taskId!;
    expect(tasks().find((t) => t.id === linkedId)).toMatchObject({ status: 'scheduled', date: '2026-12-09', start: 1140, labelId: g.labelId });

    // đổi sang ngày khác không nhân đôi việc thật
    expect(scheduleGoalTask(g.id, 'g1m2', 'g1m2t5', '2026-12-10')).toBe(true);
    expect(tasks().length).toBe(before + 1);
    expect(tasks().find((t) => t.id === linkedId)).toMatchObject({ status: 'scheduled', date: '2026-12-10' });
    expect(tasks().find((t) => t.id === linkedId)?.start).toBeUndefined();

    // gỡ khỏi Lịch giữ nguyên việc trong mục tiêu, bỏ task thật và hoàn tác được
    expect(unscheduleGoalTask(g.id, 'g1m2', 'g1m2t5')).toBe(true);
    expect(tasks().length).toBe(before);
    expect(goals()[0].milestones[1].tasks.find((t) => t.id === 'g1m2t5')?.taskId).toBeUndefined();
    useStore.getState().undo();
    expect(tasks().length).toBe(before + 1);
  });
});
