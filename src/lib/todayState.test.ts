import { describe, expect, it } from 'vitest';
import { DAY_END, KHEP_TU, fmtHm, loadOf, stateOf, suggestMove, type DayTask } from './todayState';

const T = (id: string, start: number | undefined, duration: number, done = false): DayTask => ({ id, title: `Việc ${id}`, start, duration, done });
const hm = (h: number, m = 0) => h * 60 + m;

describe('stateOf: một việc 17:30–17:45', () => {
  const tasks = [T('a', hm(17, 30), 15)];
  it('17:44 vẫn đang diễn ra', () => {
    const r = stateOf({ tasks, now: hm(17, 44) });
    expect(r.key).toBe('dang-lam');
    expect(r.chosen?.id).toBe('a');
  });
  it('17:45 đúng phút kết thúc là đã qua giờ: trễ', () => {
    const r = stateOf({ tasks, now: hm(17, 45) });
    expect(r.key).toBe('tre');
    expect(r.chosen?.id).toBe('a');
    expect(r.late).toHaveLength(1);
  });
  it('17:46 vẫn là trễ', () => {
    expect(stateOf({ tasks, now: hm(17, 46) }).key).toBe('tre');
  });
  it('17:29 là sắp tới', () => {
    const r = stateOf({ tasks, now: hm(17, 29) });
    expect(r.key).toBe('sap-toi');
    expect(r.chosen?.id).toBe('a');
  });
});

describe('stateOf: hai việc nối tiếp', () => {
  const tasks = [T('a', hm(17, 30), 15), T('b', hm(17, 45), 45)];
  it('17:45: việc b đang diễn ra (việc a đã qua giờ không chen vào), a tính là trễ', () => {
    const r = stateOf({ tasks, now: hm(17, 45) });
    expect(r.key).toBe('dang-lam');
    expect(r.chosen?.id).toBe('b');
    expect(r.late.map((t) => t.id)).toEqual(['a']);
  });
  it('17:44: chỉ a đang diễn ra, b là việc tiếp theo', () => {
    const r = stateOf({ tasks, now: hm(17, 44) });
    expect(r.chosen?.id).toBe('a');
    expect(r.next?.id).toBe('b');
  });
});

describe('stateOf: trùng giờ', () => {
  const tasks = [T('a', hm(17, 30), 45), T('b', hm(17, 40), 35)];
  it('hai việc cùng đang diễn ra: hỏi chọn việc nào', () => {
    const r = stateOf({ tasks, now: hm(17, 45) });
    expect(r.key).toBe('trung-gio');
    expect(r.live).toHaveLength(2);
    expect(r.chosen).toBeNull();
  });
  it('đã chọn một việc thì việc đó là việc chính', () => {
    const r = stateOf({ tasks, now: hm(17, 45), pinnedId: 'b' });
    expect(r.key).toBe('dang-lam');
    expect(r.chosen?.id).toBe('b');
    expect(r.next?.id).toBe('a');
  });
  it('chọn một việc không còn đang diễn ra thì bỏ qua', () => {
    expect(stateOf({ tasks, now: hm(17, 45), pinnedId: 'zzz' }).key).toBe('trung-gio');
  });
});

describe('stateOf: ngày trống và xong hết', () => {
  it('không có việc: trống', () => {
    const r = stateOf({ tasks: [], now: hm(10) });
    expect(r.key).toBe('trong');
    expect(r.chosen).toBeNull();
  });
  it('mọi việc đã xong: xong hết', () => {
    const r = stateOf({ tasks: [T('a', hm(9), 30, true), T('b', hm(11), 30, true)], now: hm(15) });
    expect(r.key).toBe('xong');
    expect(r.doneCount).toBe(2);
  });
  it('dữ liệu còn trống hẳn và hướng dẫn bật: lần đầu', () => {
    expect(stateOf({ tasks: [], now: hm(10), firstRun: true, totalTasks: 0 }).key).toBe('lan-dau');
  });
  it('việc đầu tiên còn trong Hộp việc: viec-dau', () => {
    expect(stateOf({ tasks: [], now: hm(10), firstRun: false, totalTasks: 1, inboxTitle: 'Viết email' }).key).toBe('viec-dau');
  });
  it('có việc chưa có giờ trong hôm nay: sắp tới, việc chính là việc đó', () => {
    const r = stateOf({ tasks: [T('a', undefined, 30)], now: hm(10) });
    expect(r.key).toBe('sap-toi');
    expect(r.chosen?.id).toBe('a');
  });
});

describe('stateOf: phiên tập trung và khuya', () => {
  it('phiên đang chạy chiếm khối chính trước cả trùng giờ', () => {
    const tasks = [T('a', hm(17, 30), 45), T('b', hm(17, 40), 35)];
    const r = stateOf({ tasks, now: hm(17, 45), session: { title: 'Việc b' } });
    expect(r.key).toBe('phien');
    expect(r.chosen?.id).toBe('b');
  });
  it('phiên tự do không có việc tương ứng', () => {
    const r = stateOf({ tasks: [], now: hm(10), session: { title: 'Phiên tự do' } });
    expect(r.key).toBe('phien');
    expect(r.chosen).toBeNull();
  });
  it('từ 21:00 mời khép ngày khi không còn việc sắp tới; còn việc sắp tới thì đợi tới 22:00', () => {
    const tasks = [T('a', hm(20), 30), T('b', hm(20), 30, true)];
    expect(stateOf({ tasks, now: KHEP_TU - 1 }).key).toBe('tre');
    expect(stateOf({ tasks, now: KHEP_TU }).key).toBe('khuya');
    const sau = [...tasks, T('c', hm(22, 30), 30)];
    expect(stateOf({ tasks: sau, now: DAY_END - 1 }).key).toBe('tre');
    expect(stateOf({ tasks: sau, now: DAY_END }).key).toBe('khuya');
  });
  it('khuya mà không có việc nào: vẫn trống, trừ khi mai đã có việc', () => {
    expect(stateOf({ tasks: [], now: hm(23) }).key).toBe('trong');
    expect(stateOf({ tasks: [], now: hm(23), tomorrowCount: 2 }).key).toBe('khuya');
  });
  it('việc đang diễn ra thắng khuya', () => {
    expect(stateOf({ tasks: [T('a', hm(21, 30), 60)], now: hm(22, 10) }).key).toBe('dang-lam');
  });
});

describe('quá tải', () => {
  const heavy = [T('a', hm(8), 4 * 60), T('b', hm(13), 4 * 60), T('c', hm(17), 31)];
  it('đúng 8 giờ chưa quá tải, hơn 8 giờ thì quá tải', () => {
    expect(loadOf([T('a', hm(8), 4 * 60), T('b', hm(13), 4 * 60)], hm(7)).over).toBe(false);
    expect(loadOf(heavy, hm(7)).over).toBe(true);
  });
  it('85% thời gian còn lại tới 22:00', () => {
    // còn 420 phút (15:00 → 22:00): 357 là đúng 85%, 358 là quá
    expect(loadOf([T('a', hm(15, 30), 357)], hm(15)).over).toBe(false);
    expect(loadOf([T('a', hm(15, 30), 358)], hm(15)).over).toBe(true);
  });
  it('trước việc đầu tiên: khối chính là màn quá tải', () => {
    const r = stateOf({ tasks: heavy, now: hm(7) });
    expect(r.key).toBe('qua-tai');
    expect(r.nudge).toBe(false);
  });
  it('Giữ nguyên thì về sắp tới và vẫn có dòng nhắc', () => {
    const r = stateOf({ tasks: heavy, now: hm(7), keepPlan: true });
    expect(r.key).toBe('sap-toi');
    expect(r.nudge).toBe(true);
  });
  it('đang làm việc đầu tiên: dòng nhắc nhỏ, không chiếm khối chính', () => {
    const r = stateOf({ tasks: heavy, now: hm(9) });
    expect(r.key).toBe('dang-lam');
    expect(r.nudge).toBe(true);
  });
  it('gợi ý dời: từ cuối ngày lên, bỏ việc ngắn và việc đang chạy', () => {
    const pick = suggestMove(heavy, hm(7));
    expect(pick.map((t) => t.id)).toEqual(['c']);
    expect(suggestMove(heavy, hm(9)).map((t) => t.id)).toEqual(['c']);
  });
});

describe('fmtHm', () => {
  it('giờ và phút', () => {
    expect(fmtHm(45)).toBe('45 phút');
    expect(fmtHm(60)).toBe('1 giờ');
    expect(fmtHm(690)).toBe('11 giờ 30 phút');
  });
});

describe('desktop và mobile cùng một hàm: cùng việc ở cùng một phút', () => {
  it('kết quả giống nhau với cùng đầu vào', () => {
    const tasks = [T('a', hm(9), 60), T('b', hm(9, 30), 60), T('c', hm(11), 30)];
    for (const now of [hm(8), hm(9, 15), hm(10), hm(10, 45), hm(11, 30)]) {
      expect(stateOf({ tasks, now }).chosen?.id).toBe(stateOf({ tasks: [...tasks].reverse(), now }).chosen?.id);
    }
  });
});
