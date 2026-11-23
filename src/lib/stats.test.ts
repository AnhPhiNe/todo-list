import { buildSeries, byLabel, goldenHours, habitRate, monotonePath, summarize, tasksDone, totalMinutes, windowDays } from './stats';
import type { FocusSession, Habit, Task } from '../store/types';

const today = '2026-11-22';
const f = (id: string, date: string, start: number, minutes: number, labelId = 'hoc'): FocusSession => ({ id, date, start, minutes, title: 't', labelId });

describe('thống kê', () => {
  const focus = [f('1', '2026-11-22', 540, 60), f('2', '2026-11-21', 600, 120), f('3', '2026-11-20', 540, 30, 'viec'), f('4', '2026-11-10', 900, 45)];

  it('chuỗi 7 ngày theo thứ tự, có ngày hôm nay', () => {
    const s = buildSeries(7, today, focus);
    expect(s).toHaveLength(7);
    expect(s[6]).toMatchObject({ date: '2026-11-22', minutes: 60, isToday: true });
    expect(s[5].minutes).toBe(120);
    expect(s[0].minutes).toBe(0);
    expect(s[4].label).toBe('T6 20/11');
  });

  it('chuỗi 3 tháng là 12 tuần, mỗi điểm là trung bình mỗi ngày', () => {
    const s = buildSeries(90, today, focus);
    expect(s).toHaveLength(12);
    expect(s[11].minutes).toBe(Math.round((60 + 120 + 30) / 7));
    expect(s[11].isToday).toBe(true);
    expect(s[10].minutes).toBe(Math.round(45 / 7)); // tuần chứa 10/11
  });

  it('tổng và trung bình, so với khoảng trước', () => {
    expect(totalMinutes(focus, today, 7)).toBe(210);
    expect(windowDays(90)).toBe(84);
    const s = summarize(focus, today, 7);
    expect(s.avgMinutes).toBe(30);
    expect(s.deltaMinutes).toBe(30 - Math.round(45 / 7)); // khoảng trước (9/11-15/11) có 45 phút
    expect(summarize([f('x', today, 540, 30)], today, 7).deltaMinutes).toBeNull();
  });

  it('việc đã xong trong khoảng', () => {
    const t = (id: string, date: string, status: Task['status']): Task => ({ id, title: id, labelId: 'hoc', duration: 30, status, createdAt: today, date });
    const tasks = [t('a', '2026-11-22', 'done'), t('b', '2026-11-21', 'done'), t('c', '2026-11-21', 'scheduled'), t('d', '2026-11-01', 'done')];
    expect(tasksDone(tasks, today, 7)).toBe(2);
    expect(tasksDone(tasks, today, 30)).toBe(3);
    // việc không có ngày xếp nhưng có ngày xong thì vẫn được đếm
    expect(tasksDone([{ ...t('e', '2026-11-21', 'done'), date: undefined, doneAt: '2026-11-20' }], today, 7)).toBe(1);
  });

  it('tỉ lệ thói quen theo số buổi mong đợi và không vượt 100', () => {
    const h = (perWeek: number, days: string[]): Habit => ({ id: 'h', name: 'x', labelId: 'hoc', perWeek, log: Object.fromEntries(days.map((d) => [d, true as const])) });
    expect(habitRate([], today, 7)).toBe(0);
    expect(habitRate([h(7, ['2026-11-22', '2026-11-20', '2026-11-19'])], today, 7)).toBe(75); // chỉ tính từ ngày làm đầu tiên
    expect(habitRate([h(1, ['2026-11-22', '2026-11-21', '2026-11-20', '2026-11-19'])], today, 7)).toBe(100);
    expect(habitRate([h(7, [])], today, 7)).toBe(0); // chưa làm lần nào thì chưa tính
  });

  it('giờ theo nhãn giảm dần', () => {
    const r = byLabel(focus, today, 7);
    expect(r).toEqual([
      { labelId: 'hoc', minutes: 180 },
      { labelId: 'viec', minutes: 30 },
    ]);
  });

  it('giờ vàng: ít dữ liệu thì chưa kết luận', () => {
    expect(goldenHours([f('1', today, 540, 25)], today, 7).enough).toBe(false);
  });

  it('giờ vàng: tìm khung quanh đỉnh, phân bổ phiên qua ranh giới giờ', () => {
    const many = Array.from({ length: 6 }, (_, i) => f(`m${i}`, `2026-11-${16 + i}`, 8 * 60 + 40, 80)); // 8:40-10:00 mỗi ngày
    const g = goldenHours(many, today, 7);
    expect(g.enough).toBe(true);
    expect(g.from).toBe(9); // giờ 8 chỉ có 20 phút, dưới 75% của đỉnh
    expect(g.to).toBe(10);
    expect(g.values[8 - 5]).toBeGreaterThan(0); // 8g
    expect(g.values[9 - 5]).toBeGreaterThan(0); // 9g
  });

  it('đường monotone không vọt lố và đi qua các điểm', () => {
    const d = monotonePath([[0, 10], [10, 0], [20, 0], [30, 10]]);
    expect(d.startsWith('M0.0 10.0')).toBe(true);
    expect(d.endsWith('30.0 10.0')).toBe(true);
    expect(monotonePath([[0, 0]])).toBe('');
  });
});
