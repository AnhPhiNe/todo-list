import { addDays, today } from '../lib/time';
import { emptyData } from './seed';
import { createSeries, extendRepeatingTasks, moveSeriesFrom, moveSeriesIssue, recurrenceConflict, rescheduleSeriesFrom } from './repeat';
import { useStore } from './store';
import { appDataSchema } from './types';

beforeEach(() => useStore.setState({ data: emptyData(), history: [] }));

it('tạo kỳ lặp có mã ổn định và giữ mã kể cả khi dời một kỳ', () => {
  const day = today();
  const id = useStore.getState().addTask({ title: 'Học tiếng Anh', date: day, start: 540, status: 'scheduled' }, 'daily');
  const first = useStore.getState().data;
  expect(first.tasks).toHaveLength(8);
  expect(new Set(first.tasks.map((task) => task.id)).size).toBe(8);
  expect(extendRepeatingTasks(appDataSchema.parse(first), day).tasks.map((task) => task.id)).toEqual(first.tasks.map((task) => task.id));
  useStore.getState().patchTask(id, { date: addDays(day, 2), start: 600 }, 'Dời một kỳ');
  useStore.getState().refreshRepeats(day);
  expect(useStore.getState().data.tasks.filter((task) => task.repeatOn === day)).toMatchObject([{ id, date: addDays(day, 2), start: 600 }]);
});

const classSeries = {
  id: 'toeic', title: 'Ôn TOEIC', labelId: 'hoc', start: 1140, duration: 60, firstDate: '2026-11-30',
  weekdays: [1, 3], until: '2026-12-18', cadence: 'weekly' as const, skipped: [],
};

it('sinh các buổi đúng thứ từ ngày bắt đầu tới hết học kỳ, kể cả khi mở tháng tương lai', () => {
  const data = createSeries(emptyData(), classSeries);
  const next = extendRepeatingTasks(data, '2026-11-30', '2026-12-31');
  expect(next.tasks.map((t) => t.date)).toEqual([
    '2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-15', '2026-12-17',
  ]);
  expect(extendRepeatingTasks(next, '2026-12-01', '2026-12-31')).toBe(next);
  expect(appDataSchema.parse(next).taskSeries).toEqual([classSeries]);
});

it('kiểm tra trùng với buổi tương lai chưa hiển thị, ngoại lệ đã dời và giờ bận Google', () => {
  const data = createSeries(emptyData(), classSeries);
  expect(recurrenceConflict(data, '2026-12-17', 1140, 60)).toBe('Ôn TOEIC');
  const thursday = data.tasks.find((t) => t.date === '2026-12-03')!;
  thursday.date = '2026-12-04';
  expect(recurrenceConflict(data, '2026-12-03', 1140, 60)).toBeUndefined();
  expect(recurrenceConflict(data, '2026-12-04', 1140, 60)).toBe('Ôn TOEIC');
  expect(recurrenceConflict(data, '2026-12-04', 1200, 60, [{ date: '2026-12-04', start: 1230, duration: 60 }])).toBe('Google Calendar');
});

it('dời các buổi thứ Năm từ một mốc, giữ thứ Ba và ngoại lệ bỏ qua', () => {
  const data = extendRepeatingTasks(createSeries(emptyData(), {
    ...classSeries, skipped: ['2026-12-17'],
  }), '2026-12-01', '2026-12-31');
  const moved = moveSeriesFrom(data, 'toeic:2026-12-10', '2026-12-11', 1020, 'new-branch');
  const restored = extendRepeatingTasks(appDataSchema.parse(moved), '2026-12-01', '2026-12-31');
  expect(restored.tasks.map((t) => t.date).sort()).toEqual([
    '2026-12-01', '2026-12-03', '2026-12-08', '2026-12-11', '2026-12-15',
  ]);
  expect(restored.tasks.find((t) => t.id === 'toeic:2026-12-10')).toMatchObject({ date: '2026-12-11', start: 1020 });
  expect(restored.tasks.find((t) => t.date === '2026-12-15')).toMatchObject({ start: 1140 });
});

it('bỏ qua một kỳ và dừng chuỗi mà vẫn giữ lịch sử đã hoàn thành', () => {
  const day = today();
  const id = useStore.getState().addTask({ title: 'Đi chợ', date: day, start: 540, status: 'scheduled' }, 'weekly');
  const pending = useStore.getState().data.tasks.find((task) => task.id !== id)!;
  useStore.getState().patchTask(id, { status: 'done' }, 'Xong');
  useStore.getState().removeTask(pending.id);
  useStore.getState().refreshRepeats(day);
  expect(useStore.getState().data.tasks.map((task) => task.id)).toEqual([id]);
  useStore.getState().refreshRepeats(addDays(day, 7));
  expect(useStore.getState().data.tasks.map((task) => task.repeatOn)).toEqual([day, addDays(day, 14)]);
  useStore.getState().stopRepeat(pending.repeatSeriesId!);
  expect(useStore.getState().data.tasks).toMatchObject([{ id, status: 'done' }]);
  expect(useStore.getState().data.taskSeries).toEqual([]);
});

describe('dời chuỗi không sinh buổi trùng', () => {
  const week = () => extendRepeatingTasks(createSeries(emptyData(), classSeries), '2026-12-01', '2026-12-31');

  it('dời thứ Năm sang thứ Ba cùng giờ thì gộp vào thứ Ba, không còn buổi thứ Năm', () => {
    const data = week();
    const merged = moveSeriesFrom(data, 'toeic:2026-12-10', '2026-12-08', 1140, 'moi');
    expect(merged).not.toBe(data);
    expect(merged.taskSeries?.some((s) => s.id === 'moi')).toBe(false);
    const restored = extendRepeatingTasks(appDataSchema.parse(merged), '2026-12-01', '2026-12-31');
    // mọi buổi sau mốc đều là thứ Ba, mỗi ngày đúng một buổi
    const dates = restored.tasks.filter((t) => t.date! >= '2026-12-10').map((t) => t.date);
    expect(dates).toEqual(['2026-12-15']);
    expect(restored.tasks.filter((t) => t.date === '2026-12-08')).toHaveLength(1);
    expect(restored.tasks.filter((t) => t.date === '2026-12-03')).toHaveLength(1); // thứ Năm trước mốc giữ nguyên
    expect(restored.tasks.some((t) => t.date === '2026-12-17')).toBe(false);
  });

  it('dời sang thứ đã có nhưng khác giờ thì báo lỗi và không đổi dữ liệu', () => {
    const data = week();
    expect(moveSeriesIssue(data, 'toeic:2026-12-10', '2026-12-08', 1020)).toContain('Thứ ba');
    expect(moveSeriesFrom(data, 'toeic:2026-12-10', '2026-12-08', 1020, 'moi')).toBe(data);
  });

  it('gộp thứ Năm vào thứ Ba vẫn giữ buổi thứ Năm đã đổi tên riêng', () => {
    const data = week();
    data.tasks = data.tasks.map((t) => t.repeatOn === '2026-12-17' ? { ...t, title: 'Ôn riêng bài khó' } : t);
    const merged = moveSeriesFrom(data, 'toeic:2026-12-10', '2026-12-15', 1140, 'moi');
    const restored = extendRepeatingTasks(appDataSchema.parse(merged), '2026-12-01', '2026-12-31');
    expect(restored.tasks.filter((t) => t.date === '2026-12-17')).toMatchObject([
      { title: 'Ôn riêng bài khó', start: 1140 },
    ]);
    expect(restored.tasks.filter((t) => t.date === '2026-12-15')).toHaveLength(1);
  });

  it('đổi cả chuỗi giữ buổi tùy chỉnh, một kỳ đã bỏ qua và không tạo trùng kỳ', () => {
    const source = { ...classSeries, skipped: ['2026-12-15'] };
    const data = extendRepeatingTasks(createSeries(emptyData(), source), '2026-12-01', '2026-12-31');
    data.tasks = data.tasks.map((t) => t.repeatOn === '2026-12-17' ? { ...t, duration: 90, urgent: true, note: 'Ghi chú riêng' } : t);
    const changed = rescheduleSeriesFrom(data, source.id, '2026-12-10', [1, 3], 1020, 'moi');
    const restored = extendRepeatingTasks(appDataSchema.parse(changed), '2026-12-01', '2026-12-31');
    expect(restored.tasks.filter((t) => t.date === '2026-12-17')).toMatchObject([
      { duration: 90, urgent: true, note: 'Ghi chú riêng', start: 1140 },
    ]);
    expect(restored.tasks.find((t) => t.date === '2026-12-10')?.start).toBe(1020);
    expect(restored.tasks.some((t) => t.date === '2026-12-15')).toBe(false);
  });

  it('chuỗi hằng ngày không dời lùi về trước buổi được chọn', () => {
    const daily = extendRepeatingTasks(createSeries(emptyData(), {
      id: 'ngay', title: 'Đọc sách', labelId: 'hoc', start: 1260, duration: 30, firstDate: '2026-12-01', cadence: 'daily', skipped: [],
    }), '2026-12-01', '2026-12-10');
    expect(moveSeriesIssue(daily, 'ngay:2026-12-05', '2026-12-03', 1260)).toContain('hằng ngày');
    expect(moveSeriesFrom(daily, 'ngay:2026-12-05', '2026-12-03', 1260, 'moi')).toBe(daily);
    // dời tiến vẫn được
    expect(moveSeriesIssue(daily, 'ngay:2026-12-05', '2026-12-06', 1260)).toBeUndefined();
    expect(moveSeriesFrom(daily, 'ngay:2026-12-05', '2026-12-06', 1260, 'moi')).not.toBe(daily);
  });

  it('dời thứ Năm sang một thứ chưa có vẫn tách chuỗi như trước', () => {
    const data = week();
    const moved = moveSeriesFrom(data, 'toeic:2026-12-10', '2026-12-11', 1140, 'moi');
    expect(moved.taskSeries?.some((s) => s.id === 'moi')).toBe(true);
    expect(moveSeriesIssue(data, 'toeic:2026-12-10', '2026-12-11', 1140)).toBeUndefined();
  });
});
