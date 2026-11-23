import { addDays, diffDays, fmtClock, fmtDuration, parseClock, startOfWeek, weekday, clockOverride } from './time';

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
});
