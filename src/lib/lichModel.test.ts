import { toEv } from './calendar';
import { freeAt, lightenSlots, pushDownAt, dayLoad, dayWord, fitTasks, freeGaps, hitsAt, isMissed, lightenPlan, missedList, nextFreeIn, placeOptions, pushDownPlan, rescuePlan, CAP } from './lichModel';
import type { Task } from '../store/types';
import { addDays } from './time';

const T = '2026-12-13';
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 60, status: 'scheduled', date: T, start: 600, createdAt: '2026-12-01', ...o });
const evs = (ts: Task[]) => ts.map((t) => toEv(t)!).filter(Boolean);

describe('lichModel', () => {
  it('khung trống: bỏ phần đã qua của hôm nay, giữ khoảng >= 30 phút giữa 8:00 và 22:00', () => {
    const g = freeGaps(evs([task('a', { start: 600, duration: 60 })]), '2026-12-14', T, 840);
    expect(g[0]).toMatchObject({ start: 480, end: 600 });
    expect(g[g.length - 1].end).toBe(1320);
    const today = freeGaps(evs([task('a', { start: 900, duration: 60 })]), T, T, 840);
    expect(today[0].start).toBeGreaterThanOrEqual(841);
    expect(freeGaps([], '2026-12-12', T, 840)).toEqual([]);
  });

  it('sức chứa: quá 8 giờ thì dayLoad vượt CAP và Nhẹ bớt gợi ý dời việc sang ngày nhẹ nhất', () => {
    const ts = [task('a', { duration: 180, start: 540 }), task('b', { duration: 180, start: 780 }), task('c', { duration: 90, start: 1000 }), task('d', { duration: 60, start: 1100 })];
    expect(dayLoad(evs(ts), T, T, 0)).toBeGreaterThan(CAP);
    const p = lightenPlan(T, ts, T, 0, () => false);
    expect(p.pick.length).toBeGreaterThan(0);
    expect(p.to).not.toBe(T);
  });

  it('lỡ: việc chưa xong đã qua giờ; rescue dời vào giờ trống đầu tiên, hôm nay trước', () => {
    const ts = [task('late', { date: '2026-12-12', start: 600 }), task('now', { start: 480, duration: 30 })];
    expect(missedList(ts, T, 840).map((t) => t.id).sort()).toEqual(['late', 'now']);
    expect(isMissed(toEv(ts[0])!, T, 840)).toBe(true);
    const plan = rescuePlan(ts, [], T, 840);
    expect(plan).toHaveLength(2);
    for (const m of plan) expect(m.date === T ? m.start : 9999).toBeGreaterThan(840);
    expect(new Set(plan.map((m) => `${m.date}${m.start}`)).size).toBe(2);
  });

  it('trùng giờ: hitsAt tìm khối bị đè; pushDown đẩy các việc sau xuống liền kề', () => {
    const a = evs([task('a', { start: 600, duration: 60 }), task('b', { start: 640, duration: 30 })]);
    expect(hitsAt(a.filter((e) => e.id === 'b'), { id: 'a', date: T, start: 600, duration: 60 })).toHaveLength(1);
    expect(hitsAt(a.filter((e) => e.id === 'b'), { id: 'a', date: T, start: 700, duration: 30 })).toHaveLength(0);
    const m = pushDownPlan(a, { id: 'a', start: 600, duration: 60 });
    expect(m.get('b')).toBe(660);
  });

  it('khay: việc vừa khung, gợi ý giờ có nhãn dày, giờ trống kế tiếp', () => {
    const tray = [task('x', { status: 'inbox', date: undefined, start: undefined, duration: 30 }), task('y', { status: 'inbox', date: undefined, start: undefined, duration: 120, urgent: true })];
    expect(fitTasks(tray, 45).map((t) => t.id)).toEqual(['x']);
    const opts = placeOptions(tray[0], tray, [], T, 840);
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.length).toBeLessThanOrEqual(5);
    expect(nextFreeIn(evs([task('a', { date: '2026-12-14', start: 480, duration: 120 })]), '2026-12-14', T, 840, 30)).toBe(600);
    expect(dayWord('2026-12-14', T, 'T2')).toBe('mai');
  });

  it('placeOptions: tối đa 3 gợi ý, mỗi ngày một giờ trước, không qua hạn chót', () => {
    const x = task('x', { status: 'inbox', date: undefined, start: undefined, duration: 60 });
    const opts = placeOptions(x, [x], [], T, 840);
    expect(opts.length).toBe(3);
    expect(new Set(opts.map((o) => o.date)).size).toBe(3);
    const due = placeOptions({ ...x, due: addDays(T, 1) }, [x], [], T, 840);
    expect(due.every((o) => o.date <= addDays(T, 1))).toBe(true);
  });

  it('freeAt: chạm giữa khoảng trống lấy từ giờ chạm tới hết khoảng; hôm nay tính từ bây giờ; ngày đã qua không có', () => {
    const b = evs([task('a', { date: '2026-12-14', start: 600, duration: 60 })]);
    expect(freeAt(b, '2026-12-14', T, 840, 480)).toEqual({ start: 480, end: 600 });
    expect(freeAt(b, '2026-12-14', T, 840, 590)).toBeNull();
    expect(freeAt(b, '2026-12-14', T, 840, 660)).toEqual({ start: 660, end: 1440 });
    expect(freeAt([], T, T, 840, 600)).toBeNull();
    expect(freeAt([], T, T, 840, 900)).toEqual({ start: 900, end: 1440 });
    expect(freeAt([], '2026-12-12', T, 840, 600)).toBeNull();
  });

  it('pushDownAt: tính việc phải đẩy theo vị trí MỚI của việc vừa dời, kể cả việc từ khay chưa có giờ', () => {
    const D = '2026-12-14';
    const ts = [task('a', { date: D, start: 480, duration: 60 }), task('b', { date: D, start: 600, duration: 30 }), task('c', { date: D, start: 630, duration: 30 })];
    // a còn ở 8:00 nên không đè gì
    expect(pushDownPlan(evs(ts.filter((t) => t.id !== 'a')), { id: 'a', start: 480, duration: 60 }).size).toBe(0);
    // a dời tới 10:00: b xuống 11:00, c nối đuôi
    const plan = pushDownAt(ts, { id: 'a', date: D, start: 600, duration: 60 });
    expect([...plan.entries()]).toEqual([['b', 660], ['c', 690]]);
    // việc chưa có giờ (khay) xếp vào 10:00, đè b
    const withTray = [ts[1], ts[2], task('t', { status: 'inbox', date: undefined, start: undefined, duration: 45 })];
    expect(pushDownAt(withTray, { id: 't', date: D, start: 600, duration: 45 }).get('b')).toBe(645);
  });

  it('lightenSlots: tính cả lịch bận Google và việc có sẵn ở ngày đích', () => {
    const D = '2026-12-14';
    const ts = [task('a', { date: T, start: 600, duration: 60 }), task('b', { date: T, start: 700, duration: 30 }), task('x', { date: D, start: 480, duration: 60 })];
    // ngày đích: việc x 8:00-9:00, Google bận 9:00-11:00 -> việc đầu vào 11:00, việc sau nối tiếp
    const slots = lightenSlots(['a', 'b'], ts, [{ date: D, start: 540, duration: 120 }], D, T, 0);
    expect(slots.get('a')).toBe(660);
    expect(slots.get('b')).toBe(720);
    // không có lịch bận thì vào ngay 9:00
    expect(lightenSlots(['a'], ts, [], D, T, 0).get('a')).toBe(540);
  });
});
