import {
  checkHabit,
  dayIso,
  dayNum,
  longestStreak,
  matrix12,
  mondayOf,
  nextWeekday,
  periodOf,
  rate30,
  restLeft,
  restPerWeek,
  streak,
  weekCount,
  weekdayOf,
  weekProgress,
  weekStates,
  worstDay,
  type HabitLike,
} from './habits';
import { addDays, weekday } from './time';

// 22/11/2026 là chủ nhật. Tuần này: thứ hai 16/11 đến chủ nhật 22/11. Tuần trước: 9/11 đến 15/11.
const SUN = '2026-11-22';
const h = (perWeek: number, ...dates: string[]): HabitLike => ({ perWeek, log: Object.fromEntries(dates.map((d) => [d, true as const])) });
const range = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};
const d = (day: number, month = 11, year = 2026) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

describe('ngày và tuần', () => {
  it('đổi qua lại ngày chữ và số ngày, kể cả quanh ngày đổi giờ mùa hè', () => {
    for (const s of ['1970-01-01', '2026-03-29', '2026-10-25', '2027-01-01', '2028-02-29']) expect(dayIso(dayNum(s))).toBe(s);
    expect(dayNum('2026-03-30') - dayNum('2026-03-29')).toBe(1);
    expect(dayNum('2026-10-26') - dayNum('2026-10-25')).toBe(1);
  });

  it('thứ trong tuần khớp với lib/time (0 = thứ hai)', () => {
    for (let i = 0; i < 400; i++) {
      const day = addDays('2025-12-01', i);
      expect(weekdayOf(day)).toBe(weekday(day));
    }
    expect(weekdayOf(SUN)).toBe(6);
  });

  it('thứ hai của tuần', () => {
    expect(mondayOf('2026-11-22')).toBe('2026-11-16');
    expect(mondayOf('2026-11-16')).toBe('2026-11-16');
    expect(mondayOf('2026-12-01')).toBe('2026-11-30'); // qua ranh giới tháng
    expect(mondayOf('2027-01-01')).toBe('2026-12-28'); // qua ranh giới năm
  });

  it('số ngày nghỉ mỗi tuần', () => {
    expect(restPerWeek(7)).toBe(0);
    expect(restPerWeek(4)).toBe(3);
    expect(restPerWeek(1)).toBe(6);
    expect(restPerWeek(99)).toBe(0); // giá trị vô lý bị kẹp lại
  });
});

describe('chuỗi ngày', () => {
  it('chưa từng làm thì chuỗi bằng 0', () => {
    expect(streak(h(7), SUN)).toBe(0);
    expect(streak(h(3), SUN)).toBe(0);
    expect(longestStreak(h(5), SUN)).toBe(0);
  });

  it('mỗi ngày, không có ngày nghỉ: đếm các ngày liên tiếp', () => {
    expect(streak(h(7, d(19), d(20), d(21), d(22)), SUN)).toBe(4);
  });

  it('hôm nay chưa tick thì không làm đứt chuỗi', () => {
    expect(streak(h(7, d(18), d(19), d(20), d(21)), SUN)).toBe(4);
  });

  it('bỏ lỡ hôm qua mà thói quen mỗi ngày thì chuỗi đứt', () => {
    expect(streak(h(7, d(20)), SUN)).toBe(0);
    expect(streak(h(7, d(20), d(22)), SUN)).toBe(1); // tick hôm nay là bắt đầu chuỗi mới
    expect(streak(h(7, d(22)), SUN)).toBe(1);
  });

  it('ngày nghỉ hợp lệ giữa hai ngày đã làm được tính vào chuỗi', () => {
    // 5 buổi mỗi tuần: làm thứ hai đến thứ sáu, nghỉ thứ bảy, chủ nhật làm lại
    const log = [...range(d(16), d(20)), d(22)];
    expect(streak(h(5, ...log), SUN)).toBe(7);
  });

  it('ngày nghỉ sau ngày làm gần nhất không được tính vào chuỗi', () => {
    expect(streak(h(5, d(16), d(17), d(18), d(19)), SUN)).toBe(4); // nghỉ 20, 21, hôm nay chưa tick
  });

  it('nghỉ quá số ngày cho phép trong tuần thì chuỗi đứt', () => {
    expect(streak(h(5, d(16), d(17), d(18)), SUN)).toBe(0); // 19, 20, 21 đều lỡ: ba ngày nghỉ, chỉ được hai
    expect(streak(h(5, d(16), d(17), d(18), d(22)), SUN)).toBe(1); // tick hôm nay, 19-21 lỡ ba ngày
  });

  it('chỉ nghỉ đúng số ngày cho phép thì chuỗi còn', () => {
    expect(streak(h(5, d(16), d(17), d(18), d(19), d(22)), SUN)).toBe(7); // nghỉ 20, 21 (đúng hai ngày): 5 ngày làm + 2 ngày nghỉ làm cầu nối
  });

  it('qua ranh giới tuần: ngày nghỉ ở hai tuần được tính riêng', () => {
    // 6 buổi mỗi tuần (nghỉ 1 ngày/tuần), nghỉ thứ tư của cả hai tuần
    const lastWeek = range(d(9), d(15)).filter((x) => x !== d(11));
    const thisWeek = range(d(16), d(22)).filter((x) => x !== d(18));
    expect(streak(h(6, ...lastWeek, ...thisWeek), SUN)).toBe(14);
  });

  it('qua ranh giới tuần: hai ngày nghỉ trong cùng một tuần thì đứt', () => {
    const thisWeek = range(d(16), d(22)).filter((x) => x !== d(17) && x !== d(18));
    const lastWeek = range(d(9), d(15));
    expect(streak(h(6, ...lastWeek, ...thisWeek), SUN)).toBe(4); // 19, 20, 21, 22
  });

  it('thứ hai đầu tuần chưa tick vẫn giữ chuỗi từ chủ nhật', () => {
    const monday = '2026-11-23';
    expect(streak(h(7, d(20), d(21), d(22)), monday)).toBe(3);
    expect(streak(h(7, d(20), d(21), d(22), monday), monday)).toBe(4);
  });

  it('qua ranh giới tháng và năm', () => {
    expect(streak(h(7, '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'), '2026-12-02')).toBe(4);
    expect(streak(h(7, '2026-11-27', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'), '2026-12-02')).toBe(4); // 28/11 lỡ
    expect(streak(h(7, '2026-12-31', '2027-01-01', '2027-01-02'), '2027-01-02')).toBe(3);
  });

  it('thói quen ít buổi: một buổi mỗi tuần giữ chuỗi qua nhiều ngày nghỉ', () => {
    expect(streak(h(1, d(16)), SUN)).toBe(1);
    // thứ ba tuần trước rồi thứ hai tuần này: nghỉ 5 ngày cuối tuần trước + ... vẫn nối được
    expect(streak(h(1, d(10), d(16)), SUN)).toBe(7);
  });

  it('bỏ qua ngày sau hôm nay và khóa sai định dạng', () => {
    const habit = { perWeek: 7, log: { [d(22)]: true as const, '2030-01-01': true as const, 'khong-phai-ngay': true as const } };
    expect(streak(habit, SUN)).toBe(1);
    expect(longestStreak(habit, SUN)).toBe(1);
  });

  it('ghi rõ việc đã tick rồi bỏ tick (log rỗng) thì về 0', () => {
    expect(streak({ perWeek: 7, log: {} }, SUN)).toBe(0);
  });

  it('chuỗi dài nhất lấy từ cả lịch sử, không nhỏ hơn chuỗi hiện tại', () => {
    const old = range(d(1), d(10)); // 10 ngày liền
    const habit = h(7, ...old, d(20), d(21), d(22));
    expect(streak(habit, SUN)).toBe(3);
    expect(longestStreak(habit, SUN)).toBe(10);
    expect(longestStreak(h(7, d(21), d(22)), SUN)).toBe(2);
  });

  it('chuỗi dài nhất tính cả ngày nghỉ làm cầu nối', () => {
    // 5 buổi mỗi tuần: thứ hai đến thứ sáu, nghỉ cuối tuần, thứ hai đến thứ tư tuần sau
    const habit = h(5, ...range(d(9), d(13)), ...range(d(16), d(18)));
    expect(longestStreak(habit, SUN)).toBe(10); // 8 ngày làm + 2 ngày nghỉ ở giữa
    expect(streak(habit, SUN)).toBe(0); // thứ năm, sáu, bảy, chủ nhật lỡ: quá số ngày nghỉ
  });
});

describe('tuần này', () => {
  it('trạng thái bảy ô: đã làm, nghỉ hợp lệ, chưa làm, chưa tới', () => {
    const states = weekStates(h(5, d(16), d(17), d(19), d(21)), '2026-11-16', SUN).map((c) => c.state);
    expect(states).toEqual(['done', 'done', 'rest', 'done', 'rest', 'done', 'miss']); // nghỉ 18 và 20, hôm nay chưa làm
  });

  it('hết ngày nghỉ thì các ngày lỡ sau đó là "chưa làm"', () => {
    const states = weekStates(h(5, d(16), d(19)), '2026-11-16', SUN).map((c) => c.state);
    expect(states).toEqual(['done', 'rest', 'rest', 'done', 'miss', 'miss', 'miss']);
  });

  it('ngày chưa tới và đánh dấu hôm nay', () => {
    const cells = weekStates(h(7, d(16), d(18)), '2026-11-16', d(18));
    expect(cells.map((c) => c.state)).toEqual(['done', 'miss', 'done', 'future', 'future', 'future', 'future']);
    expect(cells.map((c) => c.isToday)).toEqual([false, false, true, false, false, false, false]);
  });

  it('thói quen mới: các ngày trước lần làm đầu tiên không tiêu ngày nghỉ', () => {
    // bắt đầu làm từ thứ năm 19/11
    const states = weekStates(h(5, d(19), d(20)), '2026-11-16', SUN).map((c) => c.state);
    expect(states).toEqual(['miss', 'miss', 'miss', 'done', 'done', 'rest', 'miss']); // thứ bảy là ngày nghỉ đầu tiên, hôm nay chưa làm
    expect(restLeft(h(5, d(19), d(20)), SUN)).toBe(1); // chỉ thứ bảy tính
    expect(restLeft(h(5), SUN)).toBe(2); // chưa làm lần nào: còn nguyên
    expect(weekStates(h(5), '2026-11-16', SUN).filter((c) => c.state === 'rest')).toHaveLength(0);
  });

  it('thói quen mỗi ngày không có ô nghỉ', () => {
    expect(weekStates(h(7), '2026-11-16', SUN).filter((c) => c.state === 'rest')).toHaveLength(0);
  });

  it('đếm số ngày đã làm trong tuần này, không tính tuần trước và ngày sau hôm nay', () => {
    const habit = h(5, d(15), d(16), d(18), d(19));
    expect(weekCount(habit, d(18))).toBe(2);
    expect(weekCount(habit, SUN)).toBe(3);
  });

  it('số ngày nghỉ còn lại trong tuần', () => {
    expect(restLeft(h(5, d(16), d(17), d(18), d(19)), SUN)).toBe(0); // lỡ 20, 21
    expect(restLeft(h(5, ...range(d(16), d(20))), SUN)).toBe(1); // lỡ 21
    expect(restLeft(h(5), '2026-11-23')).toBe(2); // thứ hai đầu tuần: còn nguyên
    expect(restLeft(h(7), SUN)).toBe(0);
    expect(restLeft(h(2, d(16)), SUN)).toBe(0); // lỡ 5 ngày, được nghỉ 5: còn 0
    expect(restLeft(h(1), '2026-11-23')).toBe(6);
  });

  it('tiến độ tuần không vượt mục tiêu của từng thói quen', () => {
    const a = h(3, d(16), d(17)); // 2/3
    const b = h(2, d(16), d(17), d(18)); // làm 3 nhưng chỉ tính 2/2
    const p = weekProgress([a, b], SUN);
    expect(p).toEqual({ got: 4, total: 5, pct: 80, daysLeft: 0 });
    expect(weekProgress([a, b], '2026-11-23').daysLeft).toBe(6);
  });

  it('chưa có thói quen thì tiến độ 0, không chia cho 0', () => {
    expect(weekProgress([], SUN)).toEqual({ got: 0, total: 0, pct: 0, daysLeft: 0 });
  });
});

describe('tỉ lệ 30 ngày', () => {
  it('chưa làm lần nào là 0', () => expect(rate30(h(5), SUN)).toBe(0));

  it('làm đủ mục tiêu là 100 và không vượt 100', () => {
    expect(rate30(h(7, ...range(addDays(SUN, -29), SUN)), SUN)).toBe(100);
    expect(rate30(h(1, ...range(addDays(SUN, -29), SUN)), SUN)).toBe(100);
  });

  it('làm một nửa số ngày với mục tiêu mỗi ngày', () => {
    const days = range(addDays(SUN, -29), SUN).filter((_, i) => i % 2 === 0);
    expect(rate30(h(7, ...days), SUN)).toBe(50);
  });

  it('thói quen mới chỉ tính từ ngày làm đầu tiên', () => {
    expect(rate30(h(7, d(20), d(21), d(22)), SUN)).toBe(100);
  });
});

describe('bảng 12 tuần', () => {
  it('7 hàng x 12 cột, cột cuối là tuần này, hàng đầu là thứ hai', () => {
    const m = matrix12(h(7, SUN), SUN);
    expect(m).toHaveLength(7);
    m.forEach((row) => expect(row).toHaveLength(12));
    expect(m[0][11].date).toBe('2026-11-16');
    expect(m[6][11].date).toBe(SUN);
    expect(m[6][11].isToday).toBe(true);
    expect(m[6][11].state).toBe('done');
    expect(m[0][0].date).toBe(dayIso(dayNum('2026-11-16') - 77));
    expect(weekdayOf(m[0][0].date)).toBe(0);
  });

  it('các ô sau hôm nay là "chưa tới", ô chưa làm là "none"', () => {
    const m = matrix12(h(7, d(16)), d(18)); // thứ tư
    expect(m[0][11].state).toBe('done'); // thứ hai
    expect(m[1][11].state).toBe('none'); // thứ ba
    expect(m[2][11].state).toBe('none'); // thứ tư, hôm nay
    expect(m[2][11].isToday).toBe(true);
    expect(m[3][11].state).toBe('future'); // thứ năm
    expect(m[6][11].state).toBe('future');
    expect(m.flat().filter((c) => c.isToday)).toHaveLength(1);
  });

  it('đủ 84 ô khác nhau, liên tiếp từng ngày', () => {
    const cells = matrix12(h(7), SUN).flat();
    expect(new Set(cells.map((c) => c.date)).size).toBe(84);
  });

  it('ngày làm trong 12 tuần hiện đúng ô', () => {
    const m = matrix12(h(7, '2026-09-01', d(5)), SUN); // 1/9 là ô đầu tiên có thể thấy được trong 12 tuần
    const found = m.flat().filter((c) => c.state === 'done').map((c) => c.date);
    expect(found).toContain(d(5));
    expect(found).toContain('2026-09-01');
  });
});

describe('ngày hay lỡ', () => {
  const build = (perWeek: number, skip: (wd: number) => boolean): HabitLike => {
    const log: string[] = [];
    for (let k = 1; k <= 70; k++) {
      const day = addDays(SUN, -k);
      if (!skip(weekdayOf(day))) log.push(day);
    }
    return h(perWeek, ...log);
  };

  it('thói quen mỗi ngày hay lỡ thứ năm', () => {
    const w = worstDay(build(7, (wd) => wd === 3), SUN);
    expect(w?.weekday).toBe(3);
    expect(w?.misses).toBeGreaterThanOrEqual(3);
  });

  it('ngày nghỉ bình thường không bị báo oan', () => {
    // 4 buổi mỗi tuần, nghỉ thứ ba, thứ năm, chủ nhật đều đặn: đúng kế hoạch
    expect(worstDay(build(4, (wd) => wd === 1 || wd === 3 || wd === 6), SUN)).toBeNull();
  });

  it('lỡ ít hơn 3 lần thì không báo', () => {
    const log: string[] = [];
    for (let k = 1; k <= 56; k++) if (![7, 14].includes(k)) log.push(addDays(SUN, -k));
    expect(worstDay(h(7, ...log), SUN)).toBeNull();
  });

  it('chưa từng làm thì không có gợi ý', () => {
    expect(worstDay(h(7), SUN)).toBeNull();
  });

  it('không tính các ngày trước lần làm đầu tiên', () => {
    expect(worstDay(h(7, d(21)), SUN)).toBeNull();
  });
});

describe('ngày gần nhất theo thứ', () => {
  it('lấy ngày sau hôm nay; trùng thứ thì lấy tuần sau', () => {
    expect(nextWeekday(SUN, 3)).toBe('2026-11-26'); // thứ năm
    expect(nextWeekday(SUN, 0)).toBe('2026-11-23');
    expect(nextWeekday(SUN, 6)).toBe('2026-11-29');
  });

  it('qua ranh giới tháng và năm', () => {
    expect(nextWeekday('2026-11-30', 0)).toBe('2026-12-07');
    expect(nextWeekday('2026-12-30', 4)).toBe('2027-01-01');
  });
});

describe('nhóm theo buổi', () => {
  it('trước 12 giờ là sáng, từ 12 giờ là chiều tối', () => {
    expect(periodOf('06:30')).toBe('sang');
    expect(periodOf('11:59')).toBe('sang');
    expect(periodOf('12:00')).toBe('chieu');
    expect(periodOf('23:00')).toBe('chieu');
  });

  it('không có giờ hoặc giờ sai là nhóm riêng', () => {
    expect(periodOf(undefined)).toBe('khong');
    expect(periodOf('')).toBe('khong');
    expect(periodOf('abc')).toBe('khong');
  });
});

describe('kiểm tra dữ liệu nhập', () => {
  it('tên rỗng hoặc toàn khoảng trắng bị từ chối', () => {
    expect(checkHabit({ name: '', perWeek: 5, at: '' })).toMatchObject({ ok: false, field: 'name' });
    expect(checkHabit({ name: '   ', perWeek: 5, at: '' })).toMatchObject({ ok: false, field: 'name' });
  });

  it('gọn khoảng trắng thừa trong tên', () => {
    const r = checkHabit({ name: '  Uống   đủ  nước ', perWeek: 7, at: '' });
    expect(r).toEqual({ ok: true, value: { name: 'Uống đủ nước', perWeek: 7 } });
  });

  it('tên quá dài bị từ chối', () => {
    expect(checkHabit({ name: 'a'.repeat(61), perWeek: 5, at: '' })).toMatchObject({ ok: false, field: 'name' });
    expect(checkHabit({ name: 'a'.repeat(60), perWeek: 5, at: '' }).ok).toBe(true);
  });

  it('số buổi mỗi tuần phải từ 1 đến 7', () => {
    for (const bad of [0, 8, -1, Number.NaN, Infinity]) expect(checkHabit({ name: 'x', perWeek: bad, at: '' })).toMatchObject({ ok: false, field: 'perWeek' });
    for (const good of [1, 4, 7]) expect(checkHabit({ name: 'x', perWeek: good, at: '' }).ok).toBe(true);
  });

  it('giờ nhắc: để trống, đúng định dạng, hoặc sai', () => {
    expect(checkHabit({ name: 'x', perWeek: 3, at: '' })).toEqual({ ok: true, value: { name: 'x', perWeek: 3 } });
    expect(checkHabit({ name: 'x', perWeek: 3, at: '7:05' })).toEqual({ ok: true, value: { name: 'x', perWeek: 3, at: '07:05' } });
    expect(checkHabit({ name: 'x', perWeek: 3, at: '25:00' })).toMatchObject({ ok: false, field: 'at' });
    expect(checkHabit({ name: 'x', perWeek: 3, at: 'sáng' })).toMatchObject({ ok: false, field: 'at' });
  });
});
