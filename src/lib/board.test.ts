import { columnOf, dropPatch } from './board';
import type { Task } from '../store/types';

const today = '2026-11-22';
const base: Task = { id: 'a', title: 'A', labelId: 'viec', duration: 30, status: 'inbox', createdAt: today };

describe('bảng việc', () => {
  it('xác định cột', () => {
    expect(columnOf(base, today)).toBe('inbox');
    expect(columnOf({ ...base, status: 'later' }, today)).toBe('later');
    expect(columnOf({ ...base, status: 'scheduled', date: today, start: 600 }, today)).toBe('today');
    expect(columnOf({ ...base, status: 'scheduled', date: '2026-11-25' }, today)).toBe('week');
    expect(columnOf({ ...base, status: 'done', date: '2026-11-20' }, today)).toBeNull();
    expect(columnOf({ ...base, status: 'done', date: today }, today)).toBe('today');
  });

  it('kéo sang Hôm nay giữ giờ nếu đã ở hôm nay', () => {
    expect(dropPatch({ ...base, status: 'scheduled', date: today, start: 600 }, 'today', today)).toEqual({ status: 'scheduled' });
    expect(dropPatch(base, 'today', today)).toEqual({ status: 'scheduled', date: today, start: undefined });
  });

  it('kéo sang Tuần này mặc định là ngày mai, giữ ngày đã chọn', () => {
    expect(dropPatch(base, 'week', today).date).toBe('2026-11-23');
    expect(dropPatch({ ...base, status: 'scheduled', date: '2026-11-26', start: 540 }, 'week', today)).toEqual({ status: 'scheduled', date: '2026-11-26', start: 540 });
  });

  it('kéo về Hộp việc hoặc Để sau thì bỏ ngày giờ', () => {
    expect(dropPatch({ ...base, status: 'scheduled', date: today, start: 600 }, 'inbox', today)).toEqual({ status: 'inbox', date: undefined, start: undefined });
    expect(dropPatch(base, 'later', today).status).toBe('later');
  });
});
