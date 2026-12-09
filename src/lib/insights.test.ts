import {
  bumpMoves,
  bushLabel,
  bushStage,
  compareRanges,
  fmtCompact,
  habitRateByWeek,
  habitRateSeries,
  hasMoveData,
  isoWeekKey,
  missedTasks,
  missedGroups,
  movedGroups,
  mostMoved,
  planVsActual,
  stampMoves,
  weekCardVisible,
  weekSummary,
} from './insights';
import { taskSchema, type AppData, type FocusSession, type Habit, type Task } from '../store/types';
import { seedData } from '../store/seed';
import { addDays } from './time';

const today = '2026-11-24'; // thứ ba
const f = (id: string, date: string, minutes: number): FocusSession => ({ id, date, start: 540, minutes, title: 't', labelId: 'hoc' });
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 30, status: 'scheduled', createdAt: today, ...o });
const habit = (id: string, days: string[], perWeek = 7): Habit => ({ id, name: id, labelId: 'hoc', perWeek, log: Object.fromEntries(days.map((d) => [d, true as const])) });
const lastDays = (n: number, end = today) => Array.from({ length: n }, (_, i) => addDays(end, -i));

describe('bụi cây lớn dần theo chuỗi ngày', () => {
  it('chia giai đoạn đúng mốc 3, 7, 21', () => {
    expect([0, 1, 2].map(bushStage)).toEqual([0, 0, 0]);
    expect([3, 4, 6].map(bushStage)).toEqual([1, 1, 1]);
    expect([7, 12, 20].map(bushStage)).toEqual([2, 2, 2]);
    expect([21, 22, 100].map(bushStage)).toEqual([3, 3, 3]);
  });

  it('nhãn đọc có chuỗi ngày, bỏ qua khi chưa có chuỗi', () => {
    expect(bushLabel('Thiền', true, 8)).toBe('Đã tưới Thiền, chuỗi 8 ngày');
    expect(bushLabel('Đọc sách', false, 3)).toBe('Tưới Đọc sách, chuỗi 3 ngày');
    expect(bushLabel('Đọc sách', false, 0)).toBe('Tưới Đọc sách');
  });
});

describe('thẻ Tuần qua', () => {
  it('khóa tuần ISO qua ranh giới năm', () => {
    expect(isoWeekKey('2026-11-23')).toBe('2026-W48');
    expect(isoWeekKey('2026-11-29')).toBe('2026-W48');
    expect(isoWeekKey('2026-11-30')).toBe('2026-W49');
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53'); // thứ sáu, thuộc tuần 53 của 2026
    expect(isoWeekKey('2024-12-30')).toBe('2025-W01');
  });

  it('đếm hoa nở, giờ tập trung và chênh lệch 7 ngày so với 7 ngày trước', () => {
    const tasks = [
      task('a', { status: 'done', doneAt: addDays(today, -1) }),
      task('b', { status: 'done', doneAt: today }),
      task('c', { status: 'done', doneAt: addDays(today, -8) }),
      task('d', { status: 'scheduled', date: today, start: 600 }),
    ];
    const focus = [f('1', today, 90), f('2', addDays(today, -6), 30), f('3', addDays(today, -7), 60), f('4', addDays(today, -13), 20), f('5', addDays(today, -14), 500)];
    const s = weekSummary({ tasks, focus, habits: [] }, today);
    expect(s.bloomed).toBe(2);
    expect(s.prevBloomed).toBe(1);
    expect(s.focusMinutes).toBe(120);
    expect(s.prevFocusMinutes).toBe(80);
    expect(s.focusDelta).toBe(40);
    expect(s.hasPrev).toBe(true);
  });

  it('thói quen giữ tốt nhất là x/7 ngày; hòa thì lấy cái đứng trước', () => {
    const habits = [habit('thien', lastDays(4)), habit('doc', lastDays(6)), habit('gym', lastDays(6))];
    expect(weekSummary({ tasks: [], focus: [], habits }, today).bestHabit).toEqual({ name: 'doc', days: 6 });
    expect(weekSummary({ tasks: [], focus: [], habits: [habit('x', [addDays(today, -9)])] }, today).bestHabit).toBeNull();
  });

  it('chưa có dữ liệu tuần trước thì không có chênh lệch và không hiện thẻ', () => {
    const s = weekSummary({ tasks: [task('a', { status: 'done', doneAt: today })], focus: [f('1', today, 60)], habits: [habit('h', lastDays(3))] }, today);
    expect(s.focusDelta).toBeNull();
    expect(s.hasPrev).toBe(false);
    expect(weekCardVisible(today, null, s)).toBe(false);
  });

  it('chỉ hiện thứ hai và thứ ba, ẩn khi đã đóng trong tuần này, hiện lại tuần sau', () => {
    const ok = { hasPrev: true };
    expect(weekCardVisible('2026-11-23', null, ok)).toBe(true); // thứ hai
    expect(weekCardVisible('2026-11-24', null, ok)).toBe(true); // thứ ba
    expect(weekCardVisible('2026-11-25', null, ok)).toBe(false); // thứ tư
    expect(weekCardVisible('2026-11-29', null, ok)).toBe(false);
    expect(weekCardVisible('2026-11-24', '2026-W48', ok)).toBe(false);
    expect(weekCardVisible('2026-12-01', '2026-W48', ok)).toBe(true);
  });
});

describe('so với kỳ trước', () => {
  it('tính chênh lệch việc xong, thói quen và phút tập trung với khoảng liền trước', () => {
    const tasks = [
      task('a', { status: 'done', doneAt: today }),
      task('b', { status: 'done', doneAt: addDays(today, -2) }),
      task('c', { status: 'done', doneAt: addDays(today, -3) }),
      task('d', { status: 'done', doneAt: addDays(today, -9) }),
    ];
    const habits = [habit('h', [...lastDays(7), addDays(today, -7), addDays(today, -9), addDays(today, -13)])];
    const focus = [f('1', today, 140), f('2', addDays(today, -8), 70)];
    const c = compareRanges({ tasks, focus, habits }, today, 7);
    expect(c.done).toBe(2);
    expect(c.focusAvg).toBe(20 - 10);
    // 7/7 ngày kỳ này; kỳ trước chỉ có 3 buổi trong 7 ngày (43%)
    expect(c.habit).toBe(100 - 43);
  });

  it('kỳ trước trống thì không so sánh', () => {
    const c = compareRanges({ tasks: [task('a', { status: 'done', doneAt: today })], focus: [f('1', today, 60)], habits: [habit('h', lastDays(2))] }, today, 7);
    expect(c).toEqual({ focusAvg: null, done: null, habit: null });
  });
});

describe('kế hoạch so với thực tế', () => {
  it('mỗi ngày hai giá trị: phút đã xếp lịch có giờ và phút tập trung thực tế', () => {
    const tasks = [
      task('a', { date: today, start: 540, duration: 60 }),
      task('b', { date: today, start: 700, duration: 45, status: 'done' }),
      task('c', { date: today, duration: 90 }), // chưa có giờ: không tính vào kế hoạch
      task('d', { date: addDays(today, -1), start: 480, duration: 30 }),
      task('e', { date: addDays(today, -1), start: 480, duration: 30, status: 'inbox' }),
      task('x', { date: addDays(today, -7), start: 480, duration: 30 }), // ngoài 7 ngày
    ];
    const days = planVsActual(tasks, [f('1', today, 50), f('2', addDays(today, -1), 20), f('3', addDays(today, -1), 15)], today);
    expect(days).toHaveLength(7);
    expect(days[6]).toMatchObject({ date: today, isToday: true, planned: 105, actual: 50, weekday: 'T3' });
    expect(days[5]).toMatchObject({ planned: 30, actual: 35 });
    expect(days[0]).toMatchObject({ planned: 0, actual: 0 });
    expect(days[5].label).toBe('T2 23/11');
  });

  it('khoảng 30 ngày gộp 4 tuần và khoảng 3 tháng gộp 12 tuần', () => {
    const tasks = [
      task('t1', { date: today, start: 540, duration: 60 }),
      task('t2', { date: addDays(today, -3), start: 600, duration: 45, status: 'done' }),
      task('t3', { date: addDays(today, -8), start: 540, duration: 90 }),
      task('t4', { date: addDays(today, -25), start: 540, duration: 30 }),
    ];
    const focus = [
      f('f1', today, 50),
      f('f2', addDays(today, -8), 70),
      f('f3', addDays(today, -25), 25),
    ];
    const w30 = planVsActual(tasks, focus, today, 30);
    expect(w30).toHaveLength(4);
    expect(w30[3]).toMatchObject({ date: today, isToday: true, weekday: 'Tuần này', planned: 105, actual: 50 });
    expect(w30[2]).toMatchObject({ isToday: false, weekday: 'Tuần 3', planned: 90, actual: 70 });
    expect(w30[0]).toMatchObject({ isToday: false, weekday: 'Tuần 1', planned: 30, actual: 25 });

    const w90 = planVsActual(tasks, focus, today, 90);
    expect(w90).toHaveLength(12);
    expect(w90[11]).toMatchObject({ date: today, isToday: true, weekday: 'Nay', planned: 105, actual: 50 });
  });
});

describe('đếm số lần dời việc', () => {
  const placed = task('a', { date: today, start: 540 });

  it('dời sang ngày hoặc giờ khác thì tăng 1; chồng nhiều lần', () => {
    const once = bumpMoves(placed, { ...placed, start: 600 });
    expect(once.moves).toBe(1);
    const twice = bumpMoves(once, { ...once, date: addDays(today, 1) });
    expect(twice.moves).toBe(2);
  });

  it('không đếm: lần xếp lịch đầu, bỏ lịch, đổi tên, đánh dấu xong, đổi việc đã xong', () => {
    expect(bumpMoves(task('a', { status: 'inbox' }), { ...placed }).moves).toBeUndefined();
    expect(bumpMoves(placed, { ...placed, status: 'inbox', date: undefined, start: undefined }).moves).toBeUndefined();
    expect(bumpMoves(placed, { ...placed, title: 'đổi tên' }).moves).toBeUndefined();
    expect(bumpMoves(placed, { ...placed, status: 'done' }).moves).toBeUndefined();
    const done = task('a', { status: 'done', date: today, start: 540 });
    expect(bumpMoves(done, { ...done, start: 600 }).moves).toBeUndefined();
    expect(bumpMoves(undefined, placed)).toBe(placed);
  });

  it('stampMoves chỉ chạm việc bị dời và giữ nguyên tham chiếu khi không có gì đổi', () => {
    const base = { ...seedData(today) };
    const [first, ...rest] = [task('a', { date: today, start: 540 }), task('b', { date: today, start: 600 })];
    const before: AppData = { ...base, tasks: [first, ...rest] };
    expect(stampMoves(before, before)).toBe(before);
    const same: AppData = { ...before, tasks: before.tasks.map((t) => ({ ...t })) };
    expect(stampMoves(before, same)).toBe(same);
    const after: AppData = { ...before, tasks: before.tasks.map((t) => (t.id === 'a' ? { ...t, start: 660 } : t)) };
    const out = stampMoves(before, after);
    expect(out.tasks.find((t) => t.id === 'a')?.moves).toBe(1);
    expect(out.tasks.find((t) => t.id === 'b')).toBe(before.tasks[1]);
  });

  it('dữ liệu cũ không có moves vẫn đọc được; số âm hoặc lẻ bị từ chối', () => {
    const old = { id: 'a', title: 'a', labelId: 'hoc', duration: 30, status: 'scheduled', createdAt: today };
    expect(taskSchema.safeParse(old).success).toBe(true);
    expect(taskSchema.safeParse({ ...old, moves: 2 }).success).toBe(true);
    expect(taskSchema.safeParse({ ...old, moves: -1 }).success).toBe(false);
    expect(taskSchema.safeParse({ ...old, moves: 1.5 }).success).toBe(false);
  });

  it('việc hay bị dời: tối đa 3, từ 2 lần trở lên, nhiều nhất trước', () => {
    const tasks = [
      task('a', { moves: 1 }),
      task('b', { moves: 4 }),
      task('c', { moves: 2 }),
      task('d', { moves: 3 }),
      task('e', { moves: 2 }),
      task('old', { moves: 9, status: 'done', doneAt: addDays(today, -40) }),
    ];
    expect(mostMoved(tasks, today, 7).map((t) => t.id)).toEqual(['b', 'd', 'c']);
    expect(hasMoveData([task('a')])).toBe(false);
    expect(hasMoveData(tasks)).toBe(true);
  });

  it('gộp theo tên: việc hay bị dời cộng số lần, việc bị lỡ đếm số lần và lấy việc mới nhất', () => {
    const moved = [task('a', { title: 'Học TOEIC', moves: 3 }), task('b', { title: ' học toeic ', moves: 3 }), task('c', { title: 'Khác', moves: 2 })];
    const g = movedGroups(moved, today, 7);
    expect(g.map((x) => [x.title, x.moves])).toEqual([['Học TOEIC', 6], ['Khác', 2]]);
    const missed = [
      task('n1', { title: 'Thức dậy', date: addDays(today, -1), start: 300 }),
      task('n2', { title: 'Thức dậy', date: addDays(today, -3), start: 300 }),
      task('n3', { title: 'Đọc', date: addDays(today, -2), start: 300 }),
    ];
    const m = missedGroups(missed);
    expect(m.map((x) => [x.title, x.count, x.latest.id])).toEqual([['Thức dậy', 2, 'n1'], ['Đọc', 1, 'n3']]);
  });

  it('việc bị lỡ: quá giờ hôm nay hoặc qua ngày mà chưa xong, bỏ khối thói quen, mới nhất trước', () => {
    const tasks = [
      task('late', { date: today, start: 480, duration: 60 }), // 8:00-9:00, giờ là 10:00
      task('soon', { date: today, start: 600, duration: 60 }), // chưa tới giờ
      task('nogiờ', { date: today }), // hôm nay chưa có giờ: chưa lỡ
      task('yesterday', { date: addDays(today, -1), start: 540 }),
      task('twoDays', { date: addDays(today, -2) }),
      task('finished', { date: addDays(today, -1), start: 540, status: 'done' }),
      task('habit', { date: addDays(today, -1), start: 540, habitId: 'h' }),
      task('future', { date: addDays(today, 1), start: 540 }),
      task('old', { date: addDays(today, -10), start: 540 }),
    ];
    expect(missedTasks(tasks, today, 600, 7).map((t) => t.id)).toEqual(['late', 'yesterday', 'twoDays']);
    expect(missedTasks(tasks, today, 600, 30).map((t) => t.id)).toContain('old');
  });
});

describe('tỉ lệ giữ thói quen theo tuần', () => {
  it('8 tuần gần nhất, mỗi điểm là cửa sổ 7 ngày; tuần chưa có thói quen là null', () => {
    // thói quen mỗi ngày, bắt đầu từ 20 ngày trước, làm đủ 7 ngày gần nhất và 4/7 ngày tuần trước
    const log = [...lastDays(7), ...lastDays(4, addDays(today, -7)), addDays(today, -20)];
    const weeks = habitRateByWeek([habit('h', log)], today);
    expect(weeks).toHaveLength(8);
    expect(weeks[7]).toMatchObject({ end: today, pct: 100, isCurrent: true, short: '24/11' });
    expect(weeks[6].pct).toBe(57);
    // 7 ngày đến 10/11: thói quen mới bắt đầu 4/11 nên chỉ tính từ đó, làm 1 trong 7 ngày
    expect(weeks[5].pct).toBe(Math.round((1 / 7) * 100));
    expect(weeks[0].pct).toBeNull();
    expect(weeks[0].label).toBe('7 ngày đến 6/10');
  });

  it('không có thói quen thì toàn null', () => {
    expect(habitRateByWeek([], today).every((w) => w.pct === null)).toBe(true);
  });

  it('theo đúng khoảng đang xem: 7 ngày theo ngày, 30 ngày 4 tuần, 3 tháng 12 tuần', () => {
    // làm 5 ngày gần nhất (trừ hôm qua), bắt đầu từ 10 ngày trước
    const log = [today, ...lastDays(4, addDays(today, -2)), addDays(today, -10)];
    const d7 = habitRateSeries([habit('h', log)], today, 7);
    expect(d7.byDay).toBe(true);
    expect(d7.caption).toBe('7 ngày gần nhất');
    expect(d7.points).toHaveLength(7);
    expect(d7.points[6]).toMatchObject({ end: today, pct: 100, isCurrent: true, short: 'T3', label: 'T3 24/11' });
    expect(d7.points[5].pct).toBe(0);
    const d30 = habitRateSeries([habit('h', log)], today, 30);
    expect(d30).toMatchObject({ byDay: false, caption: '4 tuần gần nhất' });
    expect(d30.points).toHaveLength(4);
    expect(habitRateSeries([], today, 90).points).toHaveLength(12);
  });
});

describe('định dạng gọn', () => {
  it('fmtCompact', () => {
    expect([45, 60, 100, 125, 0].map(fmtCompact)).toEqual(['45p', '1g', '1g40', '2g05', '0p']);
  });
});
