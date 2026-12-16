import { addMonthsKeepDay, currentMilestone, indexTasks, milestoneDone, nextTask, pace, progress, splitSuggestions, validateGoalForm, goalTaskWhen } from './goals';
import type { Goal, Task } from '../store/types';

const today = '2026-11-22';
const gt = (id: string, title: string, done = false, extra: object = {}) => ({ id, title, done, ...extra });

const goal: Goal = {
  id: 'g1',
  title: 'Đạt TOEIC 750',
  labelId: 'hoc',
  start: '2026-09-23',
  due: '2027-03-30',
  milestones: [
    { id: 'm1', title: 'Ngữ pháp', due: '2026-11-02', tasks: [gt('a', 'A', true), gt('b', 'B', true)] },
    { id: 'm2', title: 'Luyện đề', due: '2026-12-12', tasks: [gt('c', 'C', true), gt('d', 'D'), gt('e', 'E')] },
    { id: 'm3', title: 'Thi thử', due: '2027-01-31', tasks: [] },
  ],
};

const task = (id: string, status: Task['status'], extra: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 30, status, createdAt: today, ...extra });

describe('mục tiêu', () => {
  const idx = indexTasks([]);

  it('chặng xong và chặng hiện tại', () => {
    expect(milestoneDone(goal.milestones[0], idx)).toBe(true);
    expect(milestoneDone(goal.milestones[1], idx)).toBe(false);
    expect(milestoneDone(goal.milestones[2], idx)).toBe(false); // chặng chưa có việc không tính là xong
    expect(currentMilestone(goal, idx)).toBe(1);
  });

  it('tiến độ: tính trung thực trên việc thật, chặng trống không làm tụt %', () => {
    // 2 + 1 đã xong trên tổng 2 + 3 việc thật (chặng m3 rỗng không làm lệch %)
    expect(progress(goal, idx)).toBeCloseTo(3 / 5);
  });

  it('việc Nhịp đề xuất chưa nhận không tính vào tiến độ', () => {
    const g: Goal = { ...goal, milestones: [{ id: 'm', title: 'M', tasks: [gt('x', 'X', true), gt('y', 'Y', false, { suggested: true })] }] };
    expect(progress(g, idx)).toBe(1);
  });

  it('việc tiếp theo bỏ qua việc đã xong và đề xuất', () => {
    expect(nextTask(goal, idx)?.task.id).toBe('d');
    expect(nextTask({ ...goal, done: true }, idx)).toBeNull();
  });

  it('việc gắn với việc thật thì xong theo việc thật', () => {
    const g: Goal = { ...goal, milestones: [{ id: 'm', title: 'M', tasks: [gt('p', 'P', false, { taskId: 'real' })] }] };
    expect(progress(g, indexTasks([task('real', 'done')]))).toBe(1);
    expect(progress(g, indexTasks([task('real', 'scheduled', { date: today })]))).toBe(0);
  });

  it('nhãn khi nào', () => {
    const t = gt('p', 'P', false, { taskId: 'real' });
    expect(goalTaskWhen(t, indexTasks([task('real', 'inbox')]), today)).toBe('Hộp việc');
    expect(goalTaskWhen(t, indexTasks([task('real', 'scheduled', { date: today, start: 1140 })]), today)).toBe('Hôm nay 19:00');
    expect(goalTaskWhen(t, indexTasks([task('real', 'scheduled', { date: '2026-11-23' })]), today)).toBe('Ngày mai');
    expect(goalTaskWhen(t, indexTasks([task('real', 'scheduled', { date: '2026-11-24', start: 1140 })]), today)).toBe('T3 19:00');
    expect(goalTaskWhen(t, indexTasks([task('real', 'done')]), today)).toBe('');
    expect(goalTaskWhen(gt('q', 'Q'), idx, today)).toBe('');
  });

  it('nhãn khi nào: việc đã qua ngày và việc xa hơn một tuần', () => {
    const t = gt('p', 'P', false, { taskId: 'real' });
    expect(goalTaskWhen(t, indexTasks([task('real', 'scheduled', { date: '2026-11-17', start: 1140 })]), today)).toBe('Quá hạn · 17/11');
    expect(goalTaskWhen(t, indexTasks([task('real', 'scheduled', { date: '2026-12-10', start: 1140 })]), today)).toBe('10/12 19:00');
  });

  it('form: năm 5 chữ số hoặc hạn quá xa không hợp lệ', () => {
    expect(validateGoalForm({ title: 'A', doneWhen: '5', due: '20277-02-22', hours: 3 }, today).valid).toBe(false);
    expect(validateGoalForm({ title: 'A', doneWhen: '5', due: '2099-02-22', hours: 3 }, today).valid).toBe(false);
  });

  it('nhịp độ so với thời gian và mục tiêu chưa có việc', () => {
    const p = pace(goal, idx, today);
    expect(['ok', 'lag']).toContain(p.tone);
    expect(pace({ ...goal, done: true }, idx, today).text).toBe('Đã hoàn thành');
    expect(pace({ ...goal, milestones: [] }, idx, today)).toEqual({ tone: 'idle', text: 'Chưa có việc' });
    const behind: Goal = { ...goal, start: '2026-06-01', due: '2026-12-01' };
    expect(pace(behind, idx, today).tone).toBe('lag');
  });

  it('cộng tháng giữ ngày, cắt về cuối tháng', () => {
    expect(addMonthsKeepDay('2026-11-22', 3)).toBe('2027-02-22');
    expect(addMonthsKeepDay('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonthsKeepDay('2026-01-31', 1)).toBe('2026-02-28');
  });

  it('kiểm tra form mục tiêu: Đích cụ thể không bắt buộc', () => {
    const ok = validateGoalForm({ title: 'Thi TOEIC', doneWhen: '750 điểm', due: '2027-02-22', hours: 3 }, today);
    expect(ok.valid).toBe(true);
    expect(ok.time.tone).toBe('ok');
    // bỏ trống Đích cụ thể vẫn tạo được ngay
    expect(validateGoalForm({ title: 'TOEIC 900+', doneWhen: '', due: '2027-02-22', hours: 3 }, today).valid).toBe(true);
    // tên đã có số thì không nhắc lại
    expect(validateGoalForm({ title: 'TOEIC 900+', doneWhen: 'đậu kỳ thi', due: '2027-02-22', hours: 3 }, today).doneWhen).toBeNull();
    // cả tên lẫn đích đều chưa có số mới nhắc nhẹ
    expect(validateGoalForm({ title: 'Học tiếng Anh', doneWhen: 'giỏi hơn', due: '2027-02-22', hours: 3 }, today).doneWhen).toContain('con số');
    expect(validateGoalForm({ title: 'A', doneWhen: '5', due: '2026-11-22', hours: 3 }, today).valid).toBe(false);
    expect(validateGoalForm({ title: 'A', doneWhen: '5', due: '2026-11-30', hours: 3 }, today).time.tone).toBe('warn');
    expect(validateGoalForm({ title: 'A', doneWhen: '5', due: '2027-02-22', hours: 61 }, today).valid).toBe(false);
    expect(validateGoalForm({ title: ' ', doneWhen: '5', due: '2027-02-22', hours: 3 }, today).valid).toBe(false);
  });

  it('gợi ý chia nhỏ', () => {
    expect(splitSuggestions('Bảo vệ thử').length).toBe(3);
    expect(splitSuggestions('Chặng lạ')[0]).toContain('Chặng lạ');
  });
});

describe('splitTaskDuration', () => {
  it('tách thời lượng gõ kèm ở cuối tên', async () => {
    const { splitTaskDuration } = await import('./goals');
    expect(splitTaskDuration('Đề 7 2 giờ')).toEqual({ title: 'Đề 7', minutes: 120 });
    expect(splitTaskDuration('Đề 7 45 phút')).toEqual({ title: 'Đề 7', minutes: 45 });
    expect(splitTaskDuration('Đề 7 1g30')).toEqual({ title: 'Đề 7', minutes: 90 });
    expect(splitTaskDuration('Đề 7 30p')).toEqual({ title: 'Đề 7', minutes: 30 });
    expect(splitTaskDuration('Luyện 8 đề')).toEqual({ title: 'Luyện 8 đề' });
    expect(splitTaskDuration('Đề 7')).toEqual({ title: 'Đề 7' });
  });
});
