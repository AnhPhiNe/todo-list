import {
  addDays, diffDays, fmtClock, fmtDuration, parseClock, startOfWeek, weekday, clockOverride,
  fmtDate, fmtDateFull, fmtDateLong, fmtDateShort, fmtDateWords, fmtDurationShort, fmtMonthYear, fmtStamp, parseClockLoose,
} from './time';

describe('time', () => {
  it('cộng ngày qua ranh giới tháng', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('thứ trong tuần bắt đầu từ thứ hai', () => {
    expect(weekday('2026-11-22')).toBe(6); // Chủ nhật
    expect(weekday('2026-11-23')).toBe(0); // Thứ hai
    expect(startOfWeek('2026-11-22')).toBe('2026-11-16');
  });
  it('diffDays', () => expect(diffDays('2026-11-22', '2026-11-15')).toBe(7));
  it('định dạng thời lượng', () => {
    expect(fmtDuration(45)).toBe('45 phút');
    expect(fmtDuration(120)).toBe('2 giờ');
    expect(fmtDuration(330)).toBe('5 giờ 30');
    expect(fmtDuration(65)).toBe('1 giờ 05');
  });
  it('định dạng và đọc giờ', () => {
    expect(fmtClock(870)).toBe('14:30');
    expect(parseClock('9:05')).toBe(545);
    expect(parseClock('25:00')).toBeNull();
  });
  it('ghim ngày giờ bằng query', () => {
    expect(clockOverride('?d=2026-11-22&t=870')).toEqual({ date: '2026-11-22', minute: 870 });
    expect(clockOverride('')).toEqual({ date: null, minute: null });
  });

  it('bộ định dạng ngày dùng chung: không số 0 đầu, năm chỉ khi khác năm', () => {
    const ref = '2026-12-07';
    expect(fmtDateLong('2026-12-07', ref)).toBe('Thứ Hai, 7 tháng 12');
    expect(fmtDateLong('2026-12-13', ref)).toBe('Chủ nhật, 13 tháng 12');
    expect(fmtDateLong('2027-03-07', ref)).toBe('Chủ nhật, 7 tháng 3, 2027');
    expect(fmtDateShort('2026-12-07', ref)).toBe('T2 7/12');
    expect(fmtDateShort('2027-01-04', ref)).toBe('T2 4/1/2027');
    expect(fmtDate('2026-04-14', '2026-01-01')).toBe('14/4');
    expect(fmtDate('2027-03-07', ref)).toBe('7/3/2027');
    expect(fmtDateFull('2026-12-07')).toBe('7/12/2026');
    expect(fmtDateWords('2027-03-07', ref)).toBe('7 tháng 3, 2027');
    expect(fmtMonthYear('2026-12-07')).toBe('Tháng 12, 2026');
    expect(fmtStamp(new Date(2026, 11, 7, 9, 5))).toMatch(/^7\/12(\/2026)? 09:05$/);
  });
  it('thời lượng dạng gọn cho chỗ chật', () => {
    expect([15, 45, 60, 75, 90, 120, 775].map(fmtDurationShort)).toEqual(['15p', '45p', '1g', '1g15', '1g30', '2g', '12g55']);
    expect(fmtDuration(75)).toBe('1 giờ 15');
  });
  it('đọc giờ gõ tay kiểu 24 giờ', () => {
    expect(['9', '09', '930', '0930', '9:30', '9h30', '9h', '21.30', '1430', '23:59'].map(parseClockLoose)).toEqual([540, 540, 570, 570, 570, 570, 540, 1290, 870, 1439]);
    expect(['', '24:00', '9:3', '9:75', 'abc', '12345'].map(parseClockLoose)).toEqual([null, null, null, null, null, null]);
  });
});
