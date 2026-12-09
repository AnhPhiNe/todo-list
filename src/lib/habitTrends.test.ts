import { journeyGrid, milestones, monthlyRates, nextMilestoneFor, weekdayPattern } from './habitTrends';
import { addDays } from './time';

const TODAY = '2026-12-07'; // thứ hai

function logOf(dates: string[]): Record<string, true> {
  return Object.fromEntries(dates.map((d) => [d, true as const]));
}
const run = (n: number, end = TODAY) => Array.from({ length: n }, (_, i) => addDays(end, -i));

describe('journeyGrid', () => {
  it('26 cột x 7 hàng, cột cuối chứa hôm nay, ngày sau hôm nay là chưa tới', () => {
    const g = journeyGrid([{ perWeek: 7, log: logOf(run(3)) }], TODAY);
    expect(g).toHaveLength(26);
    expect(g[25][0]).toMatchObject({ date: TODAY, isToday: true, done: 1, active: 1, level: 3 });
    expect(g[25][1]).toMatchObject({ future: true, level: -1 });
  });

  it('độ đậm theo số đã làm so với buổi mong đợi; trước lần làm đầu tiên là trống', () => {
    const a = { perWeek: 7, log: logOf([addDays(TODAY, -1), addDays(TODAY, -2)]) };
    const b = { perWeek: 7, log: logOf([addDays(TODAY, -2), addDays(TODAY, -5)]) };
    const flat = journeyGrid([a, b], TODAY).flat();
    const at = (d: string) => flat.find((c) => c.date === d)!;
    expect(at(addDays(TODAY, -2))).toMatchObject({ done: 2, active: 2, level: 3 });
    expect(at(addDays(TODAY, -1))).toMatchObject({ done: 1, active: 2, level: 2 });
    expect(at(addDays(TODAY, -3))).toMatchObject({ done: 0, active: 1, level: 0 });
    expect(at(addDays(TODAY, -9))).toMatchObject({ active: 0, level: -1 });
  });
});

describe('milestones', () => {
  it('lấy mốc gần nhất trước, có tiến độ, bỏ thói quen chưa có chuỗi', () => {
    const r = milestones(
      [
        { id: 'a', name: 'Đọc sách', labelId: 'x', perWeek: 7, log: logOf(run(12)) },
        { id: 'b', name: 'Chạy', labelId: 'x', perWeek: 7, log: logOf(run(5)) },
        { id: 'c', name: 'Ngủ sớm', labelId: 'x', perWeek: 7, log: {} },
      ],
      TODAY,
    );
    expect(r.next.map((m) => [m.id, m.target, m.left])).toEqual([
      ['b', 7, 2],
      ['a', 15, 3],
    ]);
    expect(r.next[1].progress).toBeCloseTo(5 / 8);
    expect(r.reached).toEqual([]);
  });

  it('báo mốc vừa chạm', () => {
    const r = milestones([{ id: 'a', name: 'Thiền', labelId: 'x', perWeek: 7, log: logOf(run(15)) }], TODAY);
    expect(r.reached).toEqual([{ id: 'a', name: 'Thiền', days: 15 }]);
    expect(r.next[0]).toMatchObject({ target: 30, left: 15 });
  });
});

describe('nextMilestoneFor', () => {
  it('tính mốc kế tiếp, vừa chạm mốc và vượt mốc cao nhất cho một thói quen', () => {
    expect(nextMilestoneFor(0)).toMatchObject({ target: 7, left: 7, progress: 0, reached: false });
    expect(nextMilestoneFor(5)).toMatchObject({ target: 7, left: 2, reached: false });
    expect(nextMilestoneFor(5).progress).toBeCloseTo(5 / 7);
    expect(nextMilestoneFor(7)).toMatchObject({ target: 7, left: 0, progress: 1, reached: true });
    expect(nextMilestoneFor(12)).toMatchObject({ target: 15, left: 3, reached: false });
    expect(nextMilestoneFor(12).progress).toBeCloseTo(5 / 8);
    expect(nextMilestoneFor(400)).toMatchObject({ target: 400, left: 0, progress: 1, reached: true });
  });
});

describe('weekdayPattern', () => {
  it('tìm thứ mạnh nhất và thứ hay lỡ, không tính hôm nay', () => {
    // làm mọi ngày trừ thứ sáu, trong 4 tuần
    const days = run(29).filter((d) => new Date(d + 'T00:00').getDay() !== 5);
    const p = weekdayPattern([{ perWeek: 7, log: logOf(days) }], TODAY, 28);
    expect(p.days[4]).toMatchObject({ pct: 0 });
    expect(p.days[0]).toMatchObject({ pct: 100, slots: 4 });
    expect(p.weakest).toBe(4);
    expect(p.best).not.toBe(4);
  });

  it('chưa có dữ liệu thì không kết luận', () => {
    expect(weekdayPattern([{ perWeek: 7, log: {} }], TODAY, 28)).toMatchObject({ best: null, weakest: null });
  });
});

describe('monthlyRates', () => {
  it('6 tháng, tháng này cuối cùng; tháng chưa có thói quen là null', () => {
    const r = monthlyRates([{ perWeek: 7, log: logOf(run(38)) }], TODAY);
    expect(r.map((m) => m.key)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(r[5]).toMatchObject({ pct: 100, current: true });
    expect(r[4].pct).toBe(100);
    expect(r[3].pct).toBe(100); // bắt đầu 31/10: chỉ tính từ ngày làm đầu tiên
    expect(r[0].pct).toBeNull();
  });
});
