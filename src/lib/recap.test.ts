import { barChart, doneByGoal, earliestData, habitStats, minOffset, missedIn, monthSegments, periodOf, planToNextWeek, sayOf, totalsOf } from './recap';
import type { AppData, Task } from '../store/types';

const TODAY = '2026-12-13'; // Chủ nhật
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 30, status: 'scheduled', createdAt: '2026-12-01', ...o });
const habit = (log: string[], perWeek = 3) => ({ id: 'h', name: 'H', labelId: 'canhan', perWeek, log: Object.fromEntries(log.map((d) => [d, true as const])) });

describe('periodOf', () => {
  it('tuần thứ hai–chủ nhật, tháng dương lịch, ngày', () => {
    const w = periodOf('tuan', TODAY, 0);
    expect([w.start, w.end, w.sub]).toEqual(['2026-12-07', '2026-12-13', 'Tuần 07/12–13/12']);
    expect(periodOf('tuan', TODAY, -1).start).toBe('2026-11-30');
    const m = periodOf('thang', TODAY, 0);
    expect([m.start, m.end, m.through, m.days, m.daysThrough, m.sub]).toEqual(['2026-12-01', '2026-12-31', '2026-12-13', 31, 13, 'Tháng 12/2026']);
    expect(periodOf('thang', TODAY, -1).sub).toBe('Tháng 11/2026');
    expect(periodOf('ngay', TODAY, -1).sub).toBe('T7 12/12 · Hôm qua');
    expect(periodOf('ngay', TODAY, 0).sub).toBe('CN 13/12 · Hôm nay');
  });
  it('minOffset lùi tới kỳ chứa dữ liệu sớm nhất; chưa có gì thì 0', () => {
    expect(minOffset('tuan', TODAY, '2026-11-20')).toBe(-3);
    expect(minOffset('thang', TODAY, '2026-10-03')).toBe(-2);
    expect(minOffset('ngay', TODAY, null)).toBe(0);
  });
});

describe('số liệu kỳ', () => {
  const data = {
    tasks: [task('a', { status: 'done', doneAt: '2026-12-08' }), task('b', { status: 'done', date: '2026-12-02' }), task('c', { status: 'done', doneAt: '2026-11-20' })],
    focus: [
      { id: 'f1', date: '2026-12-08', start: 540, minutes: 70, title: 'x', labelId: 'hoc' },
      { id: 'f2', date: '2026-11-30', start: 540, minutes: 20, title: 'y', labelId: 'hoc' },
    ],
    habits: [habit(['2026-12-07', '2026-12-08', '2026-12-09'])],
  } as unknown as AppData;
  it('đếm việc xong, giờ tập trung theo kỳ và kỳ trước', () => {
    const w = periodOf('tuan', TODAY, 0);
    expect(totalsOf(data, w, TODAY)).toMatchObject({ done: 1, minutes: 70, habitMet: 1, habitTotal: 1, any: true });
    expect(totalsOf(data, periodOf('tuan', TODAY, -1), TODAY)).toMatchObject({ done: 1, minutes: 20, any: true });
    expect(totalsOf(data, periodOf('thang', TODAY, 0), TODAY).done).toBe(2);
    expect(earliestData(data)).toBe('2026-11-20');
  });
  it('thói quen: tuần đủ buổi thì đạt, ngày tương lai là null, tháng theo phần trăm', () => {
    const h = [habit(['2026-12-07', '2026-12-08'])] as unknown as AppData['habits'];
    const w = habitStats(h, periodOf('tuan', TODAY, 0), TODAY)[0];
    expect([w.n, w.need, w.met]).toEqual([2, 3, false]);
    const earlier = habitStats(h, periodOf('tuan', '2026-12-09', 0), '2026-12-09')[0];
    expect(earlier.days.slice(3)).toEqual([null, null, null, null]);
    const m = habitStats(h, periodOf('thang', TODAY, 0), TODAY)[0];
    expect(m.pct).toBeGreaterThan(0);
    expect(habitStats([habit(['2027-01-05'])] as unknown as AppData['habits'], periodOf('tuan', TODAY, 0), TODAY)).toHaveLength(0);
  });
});

describe('biểu đồ', () => {
  it('tuần: 7 cột, hôm nay đánh dấu, ngày chưa tới là ghost; tháng: các đoạn thứ hai–chủ nhật', () => {
    const f = [{ id: 'f', date: '2026-12-10', start: 0, minutes: 50, title: '', labelId: 'hoc' }];
    const c = barChart(f, periodOf('tuan', '2026-12-10', 0), '2026-12-10', 90)!;
    expect(c.bars.map((b) => b.ghost)).toEqual([false, false, false, false, true, true, true]);
    expect(c.bars[3]).toMatchObject({ now: true, value: 50 });
    expect(c.target).toBe(90);
    expect(c.max).toBeGreaterThanOrEqual(c.target);
    expect(monthSegments(periodOf('thang', TODAY, 0)).map((s) => [s.from.slice(8), s.to.slice(8)])).toEqual([['01', '06'], ['07', '13'], ['14', '20'], ['21', '27'], ['28', '31']]);
    expect(barChart([], periodOf('ngay', TODAY, 0), TODAY, 90)).toBeNull();
  });
});

describe('việc lỡ và xếp sang tuần tới', () => {
  const tasks = [
    task('m1', { date: '2026-12-08', start: 540 }),
    task('m2', { date: '2026-12-08', start: 540, title: 'm1' }),
    task('ok', { date: '2026-12-14', start: 540 }),
    task('slot', { date: '2026-12-15', start: 540, duration: 60, status: 'done' }),
  ];
  it('gộp việc lỡ cùng tên; việc ngày mai không bị tính lỡ', () => {
    const rows = missedIn(tasks, periodOf('tuan', TODAY, 0), TODAY, 1065);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: 'm1', count: 2 });
  });
  it('xếp sang tuần tới: cùng thứ, tránh giờ đã có việc', () => {
    const p = planToNextWeek(tasks, ['m1'], TODAY);
    expect(p.get('m1')).toMatchObject({ date: '2026-12-15' });
    expect((p.get('m1') as { start: number }).start).toBeGreaterThanOrEqual(600);
  });
});

describe('câu tóm tắt và mục tiêu', () => {
  it('có dữ liệu thì có giọng điệu và nhãn nhiều nhất; không thì nói chưa có gì', () => {
    const w = periodOf('tuan', TODAY, 0);
    expect(sayOf(w, { done: 3, minutes: 300, habitMet: 1, habitTotal: 1, any: true }, 'Đồ án', 6)).toBe('Một tuần đều tay, nhiều nhất cho Đồ án.');
    expect(sayOf(w, { done: 0, minutes: 0, habitMet: 0, habitTotal: 0, any: false }, null, 0)).toBe('Tuần này chưa có gì được ghi lại.');
  });
  it('doneByGoal: việc thuộc mục tiêu gom theo mục tiêu, còn lại vào Việc khác', () => {
    const d = {
      tasks: [task('a', { status: 'done', doneAt: '2026-12-08' }), task('b', { status: 'done', doneAt: '2026-12-09' })],
      goals: [{ id: 'g', title: 'Đồ án', labelId: 'viec', milestones: [{ id: 'm', title: 'M', tasks: [{ id: 't', title: 'a', done: true, taskId: 'a' }] }] }],
    } as unknown as AppData;
    expect(doneByGoal(d, periodOf('tuan', TODAY, 0)).map((g) => [g.title, g.count])).toEqual([['Đồ án', 1], ['Việc khác', 1]]);
  });
});
