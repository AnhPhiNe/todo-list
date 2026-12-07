import { act } from '@testing-library/react';
import { extendRepeatingTasks, followsSeriesTemplate, occurrence, repeatDates, seriesHasOccurrenceBefore, stopSeriesFrom, updateSeriesFrom } from './repeat';
import { emptyData } from './seed';
import { useStore } from './store';
import type { AppData, Task, TaskSeries } from './types';

/* Sửa cả chuỗi từ một ngày (tên, thời lượng, nhãn, ngày kết thúc, nhắc) và dừng chuỗi từ một ngày. */

const teach: TaskSeries = {
  id: 's', title: 'Dạy 10A13', labelId: 'viec', duration: 45, start: 825, firstDate: '2026-11-23', until: '2027-02-14',
  cadence: 'weekly', weekdays: [0, 2], skipped: ['2026-12-09'],
};
const at = (series: TaskSeries, date: string, extra: Partial<Task> = {}): Task => ({ ...occurrence(series, date), ...extra });
const load = (series: TaskSeries[], tasks: Task[] = []): AppData => ({ ...emptyData(), taskSeries: series, tasks });
const sessionsOf = (d: AppData, id: string) => d.tasks.filter((t) => t.repeatSeriesId === id).sort((a, b) => a.repeatOn!.localeCompare(b.repeatOn!));

describe('updateSeriesFrom: sửa ngay trên chuỗi khi chưa có buổi nào trước ngày áp', () => {
  it('đổi thời lượng, tên, nhãn của mọi buổi theo mẫu, giữ id chuỗi và id buổi', () => {
    const before = load([teach], [at(teach, '2026-11-23'), at(teach, '2026-11-25')]);
    const next = updateSeriesFrom(before, 's', '2026-11-23', { duration: 50, title: '  Lớp  10A13 ', labelId: 'hoc' }, 'new');
    expect(next.taskSeries).toEqual([{ ...teach, duration: 50, title: 'Lớp 10A13', labelId: 'hoc' }]);
    const [mon, wed] = sessionsOf(next, 's');
    expect(mon).toMatchObject({ id: 's:2026-11-23', duration: 50, title: 'Lớp 10A13', labelId: 'hoc', start: 825 });
    expect(wed).toMatchObject({ id: 's:2026-11-25', duration: 50 });
    expect(followsSeriesTemplate(mon, next.taskSeries![0])).toBe(true);
  });

  it('ngày áp trước ngày bắt đầu cũng sửa ngay trên chuỗi', () => {
    const next = updateSeriesFrom(load([teach]), 's', '2026-11-01', { duration: 60 }, 'new');
    expect(next.taskSeries).toHaveLength(1);
    expect(next.taskSeries![0]).toMatchObject({ id: 's', duration: 60, firstDate: '2026-11-23' });
  });

  it('không có gì đổi, chuỗi không có, hay ngày áp sau ngày kết thúc: trả nguyên dữ liệu', () => {
    const d = load([teach]);
    expect(updateSeriesFrom(d, 's', '2026-11-23', { duration: 45, title: 'Dạy 10A13' }, 'new')).toBe(d);
    expect(updateSeriesFrom(d, 'x', '2026-11-23', { duration: 50 }, 'new')).toBe(d);
    expect(updateSeriesFrom(d, 's', '2027-03-01', { duration: 50 }, 'new')).toBe(d);
    expect(updateSeriesFrom(d, 's', '2026-12-01', { until: '2026-11-30' }, 'new')).toBe(d);
  });
});

describe('updateSeriesFrom: tách chuỗi khi đã có buổi trước ngày áp', () => {
  const past = at(teach, '2026-11-23', { status: 'done' });
  const edited = at(teach, '2026-12-07', { start: 900, duration: 30 }); // buổi dời riêng sang 15:00
  const plain = at(teach, '2026-12-02');
  const data = () => load([teach], [past, at(teach, '2026-11-30'), plain, edited]);

  it('chuỗi cũ dừng hôm trước, nhánh mới giữ thứ, giờ, buổi bỏ qua, mang giá trị mới', () => {
    const next = updateSeriesFrom(data(), 's', '2026-12-02', { duration: 50 }, 'new');
    const [closed, fresh] = next.taskSeries!;
    expect(closed).toEqual({ ...teach, until: '2026-12-01', skipped: [] });
    expect(fresh).toEqual({ ...teach, id: 'new', firstDate: '2026-12-02', duration: 50, skipped: ['2026-12-09'] });
    // buổi quá khứ giữ nguyên trong chuỗi cũ
    expect(sessionsOf(next, 's').map((t) => [t.repeatOn, t.duration, t.status])).toEqual([
      ['2026-11-23', 45, 'done'], ['2026-11-30', 45, 'scheduled'],
    ]);
    // buổi theo mẫu dựng lại theo nhánh mới; buổi sửa riêng chuyển sang nhánh mới nhưng giữ giá trị của nó
    const moved = sessionsOf(next, 'new');
    expect(moved.find((t) => t.repeatOn === '2026-12-02')).toMatchObject({ id: 'new:2026-12-02', duration: 50, start: 825 });
    expect(moved.find((t) => t.repeatOn === '2026-12-07')).toEqual({ ...edited, repeatSeriesId: 'new' });
    expect(repeatDates(fresh, '2026-12-02', '2026-12-16')).toEqual(['2026-12-02', '2026-12-07', '2026-12-14', '2026-12-16']);
  });

  it('đặt và bỏ ngày kết thúc; đổi nhắc chỉ ghi trên chuỗi, không chép sang buổi', () => {
    const shorter = updateSeriesFrom(data(), 's', '2026-12-02', { until: '2026-12-31', remindBefore: 15 }, 'new');
    const fresh = shorter.taskSeries!.find((s) => s.id === 'new')!;
    expect(fresh).toMatchObject({ until: '2026-12-31', remindBefore: 15 });
    expect(shorter.tasks.some((t) => 'remindBefore' in t)).toBe(false);
    const open = updateSeriesFrom(shorter, 'new', '2026-12-02', { until: null, remindBefore: null }, 'new2');
    expect(open.taskSeries!.find((s) => s.id === 'new')).not.toHaveProperty('until');
    expect(open.taskSeries!.find((s) => s.id === 'new')).not.toHaveProperty('remindBefore');
  });

  it('rút ngày kết thúc thì bỏ các buổi theo mẫu sau ngày đó, giữ buổi đã sửa riêng', () => {
    const next = updateSeriesFrom(data(), 's', '2026-12-02', { until: '2026-12-03' }, 'new');
    const fresh = next.taskSeries!.find((s) => s.id === 'new')!;
    expect(fresh.until).toBe('2026-12-03');
    expect(next.tasks.find((t) => t.repeatOn === '2026-12-07')).toEqual(edited); // ngoài nhánh mới: giữ như cũ
    expect(next.tasks.filter((t) => t.repeatOn! > '2026-12-03' && followsSeriesTemplate(t, fresh))).toEqual([]);
  });

  it('chuỗi cách tuần giữ pha, chuỗi hằng tháng giữ ngày trong tháng', () => {
    const biweekly: TaskSeries = { ...teach, id: 'b', interval: 2, weekdays: [0], skipped: [], until: undefined };
    const next = updateSeriesFrom(load([biweekly]), 'b', '2026-11-30', { duration: 60 }, 'nb');
    const branch = next.taskSeries!.find((s) => s.id === 'nb')!;
    expect(branch).toMatchObject({ interval: 2, firstDate: '2026-12-07', duration: 60 });
    expect(repeatDates(branch, '2026-11-30', '2026-12-31')).toEqual(['2026-12-07', '2026-12-21']);

    const monthly: TaskSeries = { ...teach, id: 'm', firstDate: '2026-10-31', monthDay: 31, weekdays: [5], skipped: [], until: undefined };
    const after = updateSeriesFrom(load([monthly]), 'm', '2026-11-15', { title: 'Họp tháng' }, 'nm');
    const mBranch = after.taskSeries!.find((s) => s.id === 'nm')!;
    expect(mBranch).toMatchObject({ monthDay: 31, firstDate: '2026-11-30', weekdays: [0], title: 'Họp tháng' });
    expect(repeatDates(mBranch, '2026-11-15', '2027-01-31')).toEqual(['2026-11-30', '2026-12-31', '2027-01-31']);
    expect(after.taskSeries!.find((s) => s.id === 'm')!.until).toBe('2026-11-14');
  });

  it('chuỗi thiếu weekdays (lặp theo thứ của ngày đầu): nhánh mới ghi rõ thứ cũ', () => {
    const legacy: TaskSeries = { ...teach, id: 'l', weekdays: undefined, skipped: [], until: undefined }; // thứ 2
    const next = updateSeriesFrom(load([legacy]), 'l', '2026-12-02', { duration: 30 }, 'nl'); // từ thứ 4
    expect(next.taskSeries!.find((s) => s.id === 'nl')).toMatchObject({ firstDate: '2026-12-02', weekdays: [0] });
  });
});

describe('stopSeriesFrom', () => {
  it('chuỗi chưa có buổi nào trước ngày dừng bị xóa hẳn (chuỗi vừa nhập hôm nay không để lại chuỗi rỗng)', () => {
    const d = load([teach], [at(teach, '2026-11-23'), at(teach, '2026-11-25', { status: 'done' })]);
    const next = stopSeriesFrom(d, 's', '2026-11-23');
    expect(next.taskSeries).toEqual([]);
    expect(next.tasks.map((t) => t.id)).toEqual(['s:2026-11-25']); // buổi đã xong giữ làm lịch sử
    expect(seriesHasOccurrenceBefore(teach, '2026-11-23')).toBe(false);
  });

  it('chuỗi đã có buổi trước đó thì kết thúc hôm trước, giữ lịch sử, bỏ các buổi chưa xong từ ngày dừng', () => {
    const d = load([teach], [at(teach, '2026-11-23', { status: 'done' }), at(teach, '2026-11-30'), at(teach, '2026-12-02', { start: 900 })]);
    const next = stopSeriesFrom(d, 's', '2026-11-30');
    expect(next.taskSeries).toEqual([{ ...teach, until: '2026-11-29', skipped: [] }]);
    expect(next.tasks.map((t) => t.id)).toEqual(['s:2026-11-23']);
    // lịch không mở lại buổi nào sau ngày dừng
    expect(extendRepeatingTasks(next, '2026-11-30', '2026-12-31').tasks).toHaveLength(1);
  });

  it('dừng sau ngày kết thúc hay chuỗi không có: trả nguyên dữ liệu', () => {
    const d = load([teach]);
    expect(stopSeriesFrom(d, 's', '2027-03-01')).toBe(d);
    expect(stopSeriesFrom(d, 'x', '2026-12-01')).toBe(d);
  });
});

describe('hoàn tác một bước', () => {
  it('sửa cả chuỗi và dừng chuỗi đều hoàn tác được bằng một lần', () => {
    const d = load([teach], [at(teach, '2026-11-23')]);
    useStore.setState({ data: d, history: [], toast: null });
    act(() => useStore.getState().change('Đã sửa cả chuỗi', (x) => updateSeriesFrom(x, 's', '2026-11-23', { duration: 50 }, 'n')));
    expect(useStore.getState().data.taskSeries![0].duration).toBe(50);
    act(() => useStore.getState().change('Đã dừng lặp', (x) => stopSeriesFrom(x, 's', '2026-11-23')));
    expect(useStore.getState().data.taskSeries).toEqual([]);
    act(() => useStore.getState().undo());
    expect(useStore.getState().data.taskSeries![0].duration).toBe(50);
    act(() => useStore.getState().undo());
    expect(useStore.getState().data).toEqual(d);
  });
});
