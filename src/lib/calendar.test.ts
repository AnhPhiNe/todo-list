import { addMonths, busyMinutes, clampStart, clashes, eventsOf, freeStartOptions, layoutLanes, monthGrid, nextFreeStart, smartSlotOptions, snap15, untimedOf, type Ev } from './calendar';
import { seedData } from '../store/seed';

const ev = (id: string, start: number, duration: number, date = '2026-11-22'): Ev => ({ id, title: id, labelId: 'viec', date, start, duration, done: false });

describe('lịch', () => {
  it('lấy việc của một ngày, sắp theo giờ, ẩn theo nhãn', () => {
    const data = seedData('2026-11-22');
    const all = eventsOf(data.tasks, '2026-11-22');
    expect(all.map((e) => e.start)).toEqual([...all.map((e) => e.start)].sort((a, b) => a - b));
    expect(all.length).toBe(6);
    expect(eventsOf(data.tasks, '2026-11-22', new Set(['viec'])).every((e) => e.labelId !== 'viec')).toBe(true);
  });

  it('làm tròn 15 phút và giữ trong khung 24 giờ', () => {
    expect(snap15(871)).toBe(870);
    expect(snap15(878)).toBe(885);
    expect(clampStart(-30, 30)).toBe(0);
    expect(clampStart(100, 30)).toBe(100);
    expect(clampStart(1430, 30)).toBe(1410);
  });

  it('phát hiện trùng giờ', () => {
    const a = ev('a', 840, 60);
    const b = ev('b', 870, 30);
    const c = ev('c', 900, 30);
    expect(clashes(a, [a, b, c]).map((e) => e.id)).toEqual(['b']);
    expect(clashes(c, [a, b, c])).toEqual([]);
  });

  it('xếp làn cho các khối trùng giờ', () => {
    const laid = layoutLanes([ev('a', 840, 60), ev('b', 850, 30), ev('c', 960, 30)]);
    const by = Object.fromEntries(laid.map((l) => [l.id, l]));
    expect(by.a.lanes).toBe(2);
    expect(by.a.lane).toBe(0);
    expect(by.b.lane).toBe(1);
    expect(by.c.lanes).toBe(1);
  });

  it('tổng thời gian đã xếp', () => expect(busyMinutes([ev('a', 0, 30), ev('b', 100, 45)])).toBe(75));

  it('tìm giờ trống gần nhất', () => {
    const events = [ev('a', 840, 60), ev('b', 900, 30)];
    expect(nextFreeStart(events, 840, 30)).toBe(930);
    expect(nextFreeStart(events, 840, 30, 'a')).toBe(840);
  });

  it('lưới tháng 42 ngày bắt đầu từ thứ hai', () => {
    const g = monthGrid('2026-11-22');
    expect(g.days.length).toBe(42);
    // tháng chỉ cần 5 hàng thì không thêm hàng thứ 6
    const dec = monthGrid('2026-12-07');
    expect(dec.weeks).toBe(5);
    expect(dec.days.length).toBe(35);
    expect(dec.days[0]).toBe('2026-11-30');
    expect(g.days[0]).toBe('2026-10-26'); // 1/11/2026 là chủ nhật nên lưới bắt đầu thứ hai 26/10
    expect(g.month).toBe(11);
    expect(addMonths('2026-11-22', 1)).toBe('2026-12-01');
  });

  it('gợi ý vài giờ trống khác nhau, không trùng việc nào', () => {
    // bận 9:00–10:00 và 13:00–17:00; việc 60 phút, tìm từ 8:00
    const events = [ev('a', 540, 60), ev('b', 780, 240)];
    const opts = freeStartOptions(events, 480, 60);
    expect(opts).toEqual([480, 600, 1020]); // đầu ba khoảng trống: 8:00, 10:00, 17:00
    expect(freeStartOptions([ev('a', 540, 60)], 600, 60)).toEqual([600, 720, 840]); // một khoảng dài: cách nhau 2 giờ
    for (const s of opts) expect(events.some((e) => s < e.start + e.duration && e.start < s + 60)).toBe(false);
    expect(freeStartOptions(events, 480, 60, 3, 'b')).toEqual([480, 600, 720]); // bỏ qua chính việc đang xếp
    expect(freeStartOptions([ev('c', 360, 960)], 360, 30)).toEqual([]); // kín cả ngày
  });

  it('smartSlotOptions tự chuyển gợi ý sang ngày mai khi hôm nay hết giờ trống và untimedOf lọc đúng việc chưa có giờ', () => {
    const td = '2026-12-09';
    const tasks = [
      { id: 'u1', title: 'Chưa có giờ', labelId: 'viec', duration: 30, status: 'scheduled' as const, date: td, createdAt: td },
      { id: 's1', title: 'Đã có giờ', labelId: 'viec', duration: 60, status: 'scheduled' as const, date: td, start: 540, createdAt: td },
    ];
    expect(untimedOf(tasks, td).map((t) => t.id)).toEqual(['u1']);
    // 23:30 tối hôm nay: hết giờ sinh hoạt (<= 22:00) -> tự gợi ý ngày mai từ 08:00
    const res = smartSlotOptions(tasks, [], td, td, 23 * 60 + 30, 60);
    expect(res.date).toBe('2026-12-10');
    expect(res.fallback).toBe(true);
    expect(res.starts[0]).toBe(480);
  });
});
