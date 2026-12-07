import { dueInfo } from './due';

const today = '2026-11-22';

describe('hạn chót', () => {
  it('không có hạn', () => expect(dueInfo(undefined, undefined, today)).toBeNull());
  it('hôm nay và ngày mai', () => {
    expect(dueInfo('2026-11-22', undefined, today)).toEqual({ text: 'hạn hôm nay', level: 'due0' });
    expect(dueInfo('2026-11-23', 540, today)).toEqual({ text: 'hạn ngày mai lúc 09:00', level: 'due1' });
  });
  it('quá hạn', () => expect(dueInfo('2026-11-20', undefined, today)?.text).toBe('quá hạn 2 ngày'));
  it('trong tuần hiện thứ', () => expect(dueInfo('2026-11-27', undefined, today)).toEqual({ text: 'hạn Thứ Sáu (5 ngày)', level: 'due2' }));
  it('xa hơn một tuần hiện ngày/tháng', () => expect(dueInfo('2026-12-10', undefined, today)?.text).toBe('hạn 10/12 (18 ngày)'));
});
