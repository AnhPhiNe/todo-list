import { emptyData } from '../store/seed';
import { defaultSeriesUntil, SERIES_DEFAULT_WEEKS } from '../store/repeat';
import type { Task, TaskSeries } from '../store/types';
import type { AgentOp } from './agentClient';
import { ALREADY_APPLIED, applyOps, opKey, splitAlreadyApplied } from './agentOps';

const TODAY = '2026-11-22'; // Chủ nhật
let n = 0;
const id = () => `new${++n}`;
const op = (o: Partial<AgentOp> & Pick<AgentOp, 'type' | 'args'>): AgentOp => ({ id: `op${++n}`, preview: 'x', risk: 'low', ...o });

/** Lớp dạy thứ 3, 5, 7 lúc 18:00–19:30. */
const teach: TaskSeries = {
  id: 'day', title: 'Dạy lớp 10A', labelId: 'viec', duration: 90, start: 1080,
  firstDate: '2026-11-10', until: '2027-01-31', cadence: 'weekly', weekdays: [1, 3, 5], skipped: ['2026-11-12', '2026-12-03'],
};
const session = (date: string, extra: Partial<Task> = {}): Task => ({
  id: `day:${date}`, title: teach.title, labelId: 'viec', duration: 90, status: 'scheduled', date, start: 1080,
  createdAt: date, repeatSeriesId: 'day', repeatOn: date, ...extra,
});
const reschedule = (args: Record<string, unknown> = {}) => op({
  type: 'reschedule_series',
  args: {
    series_id: 'day', from_date: TODAY, first_date: TODAY, weekdays: [0, 2, 4], start: 1080, until: teach.until,
    source_weekdays: [1, 3, 5], source_start: 1080, source_first_date: teach.firstDate, source_until: teach.until,
    source_cadence: 'weekly', source_duration: 90, ...args,
  },
});

describe('đổi lịch cả chuỗi (reschedule_series)', () => {
  const data = () => ({
    ...emptyData(),
    taskSeries: [teach],
    tasks: [
      session('2026-11-17', { status: 'done' }), // buổi quá khứ đã dạy
      session('2026-11-24'), // buổi tới còn đúng mẫu
      session('2026-11-26', { start: 1200 }), // buổi đã dời riêng sang 20:00
    ],
  });

  it('đổi thứ 3, 5, 7 sang thứ 2, 4, 6 trong một đề xuất, giữ buổi quá khứ và buổi sửa riêng', () => {
    const { data: next, results } = applyOps(data(), [reschedule()], TODAY, id);
    expect(results).toEqual([expect.objectContaining({ ok: true })]);
    const [closed, fresh] = next.taskSeries!;
    expect(closed).toMatchObject({ id: 'day', until: '2026-11-21', weekdays: [1, 3, 5], skipped: ['2026-11-12'] });
    expect(fresh).toMatchObject({ firstDate: TODAY, weekdays: [0, 2, 4], start: 1080, until: '2027-01-31', title: 'Dạy lớp 10A', labelId: 'viec', duration: 90 });
    const dates = next.tasks.filter((t) => t.status === 'scheduled' || t.status === 'done').map((t) => `${t.date}@${t.start}`).sort();
    expect(dates).toEqual(['2026-11-17@1080', '2026-11-23@1080', '2026-11-25@1080', '2026-11-26@1200', '2026-11-27@1080']);
  });

  it('từ chối khi chuỗi đã đổi từ lúc Trợ lý đọc', () => {
    const changed = { ...data(), taskSeries: [{ ...teach, weekdays: [1, 3] }] };
    const { data: next, results } = applyOps(changed, [reschedule()], TODAY, id);
    expect(results[0]).toMatchObject({ ok: false, reason: 'chuỗi đã thay đổi từ lúc Trợ lý đọc' });
    expect(next.taskSeries).toEqual(changed.taskSeries);
  });

  it('kiểm trùng giờ với lịch mới như khi tạo chuỗi', () => {
    const busy = { ...data(), tasks: [...data().tasks, { id: 'h', title: 'Họp', labelId: 'viec', duration: 60, status: 'scheduled' as const, date: '2026-11-30', start: 1110, createdAt: TODAY }] };
    const { results } = applyOps(busy, [reschedule()], TODAY, id);
    expect(results[0]).toMatchObject({ ok: false, reason: expect.stringContaining('Họp') });
  });
});

describe('chuỗi không nói ngày kết thúc', () => {
  it('dùng mặc định 12 tuần như Trợ lý', () => {
    expect(defaultSeriesUntil('2026-11-23')).toBe('2027-02-14');
    expect(SERIES_DEFAULT_WEEKS).toBe(12);
    const add = op({ type: 'add_series', args: { title: 'Dạy', first_date: '2026-11-23', weekdays: [0, 2, 4], start: 600, duration: 420 } });
    const { data, results } = applyOps(emptyData(), [add], TODAY, id);
    expect(results[0].ok).toBe(true);
    expect(data.taskSeries?.[0]).toMatchObject({ until: '2027-02-14', weekdays: [0, 2, 4] });
    expect(add.args.until).toBeUndefined(); // không sửa đề xuất gốc
  });
});

describe('đề xuất lại mục đã áp ở thẻ trước', () => {
  it('trùng hệt (bỏ qua thứ tự khóa, khoảng trắng, cờ hiển thị) thì không áp lần hai', () => {
    const old = op({ type: 'add_task', args: { title: 'Đá banh', date: '2026-11-23', start: 540, duration: 60 } });
    const again = op({ type: 'add_task', args: { duration: 60, start: 540, date: '2026-11-23', title: ' Đá  banh ', after_due: undefined } });
    const other = op({ type: 'add_task', args: { title: 'Học TOEIC', date: '2026-11-23', start: 1140, duration: 60 } });
    expect(opKey(again)).toBe(opKey(old));
    const { fresh, repeats } = splitAlreadyApplied([again, other], [old]);
    expect(fresh).toEqual([other]);
    expect(repeats).toEqual([{ op: again, ok: false, reason: ALREADY_APPLIED }]);
    expect(opKey(op({ type: 'add_task', args: { ...old.args, start: 600 } }))).not.toBe(opKey(old));
  });
});
