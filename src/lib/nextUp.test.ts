import { modKeyLabel } from './keys';
import { isLiveAt, isPastAt, nextUp } from './nextUp';
import type { AppData, Task, TaskSeries } from '../store/types';

const task = (id: string, start: number, extra: Partial<Task> = {}): Task => ({
  id, title: id, labelId: 'canhan', duration: 45, status: 'scheduled', date: '2026-12-07', start, createdAt: '2026-12-01', ...extra,
});
const data = (tasks: Task[], taskSeries: TaskSeries[] = []) => ({ tasks, taskSeries } as unknown as AppData);

describe('nextUp', () => {
  it('việc đang diễn ra đứng trước việc sắp tới; việc đã hết giờ, đã xong, ngày khác hay chưa có giờ thì bỏ', () => {
    const d = data([
      task('qua', 480),
      task('xong', 700, { status: 'done' }),
      task('mai', 610, { date: '2026-12-08' }),
      task('khong-gio', 0, { start: undefined }),
      task('sau', 780),
      task('dang', 590),
    ]);
    expect(nextUp(d, '2026-12-07', 600)).toEqual({ task: expect.objectContaining({ id: 'dang' }), live: true });
    expect(nextUp(d, '2026-12-07', 700)).toEqual({ task: expect.objectContaining({ id: 'sau' }), live: false });
    expect(nextUp(d, '2026-12-07', 900)).toBeNull();
  });

  it('tính cả buổi lặp hôm nay', () => {
    const series = { id: 's', title: '10A13', labelId: 'canhan', duration: 45, start: 825, firstDate: '2026-12-07', cadence: 'weekly', weekdays: [0], skipped: [] } as TaskSeries;
    expect(nextUp(data([], [series]), '2026-12-07', 600)?.task.title).toBe('10A13');
  });
});

describe('modKeyLabel', () => {
  it('máy Apple dùng ⌘, máy khác dùng Ctrl', () => {
    expect(modKeyLabel('K', { platform: 'MacIntel', userAgent: '' })).toBe('⌘K');
    expect(modKeyLabel('K', { platform: 'Win32', userAgent: 'Windows' })).toBe('Ctrl K');
    expect(modKeyLabel('K', { platform: '', userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' })).toBe('⌘K');
  });
});

describe('ranh giới phút chuyển tiếp', () => {
  // Đi chợ 17:00–17:45, Tổng kết tuần 17:45–18:15
  const di = [1020, 45] as const;
  const tk = [1065, 30] as const;
  it('17:44 vẫn là Đi chợ, 17:45 đã sang Tổng kết tuần, 17:46 vẫn Tổng kết tuần', () => {
    expect(isLiveAt(...di, 1064)).toBe(true);
    expect(isLiveAt(...di, 1065)).toBe(false);
    expect(isPastAt(...di, 1065)).toBe(true);
    expect(isPastAt(...di, 1064)).toBe(false);
    expect(isLiveAt(...tk, 1065)).toBe(true);
    expect(isLiveAt(...tk, 1066)).toBe(true);
  });
  it('nextUp chọn cùng việc ở đúng phút kết thúc', () => {
    const d = data([task('di-cho', 1020), task('tong-ket', 1065, { duration: 30 })]);
    expect(nextUp(d, '2026-12-07', 1065)).toEqual({ task: expect.objectContaining({ id: 'tong-ket' }), live: true });
  });
});
