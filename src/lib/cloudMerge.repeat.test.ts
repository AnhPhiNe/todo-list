import { mergeCloudData } from './cloudMerge';
import { emptyData } from '../store/seed';
import { extendRepeatingTasks, moveSeriesFrom, stopSeriesFrom } from '../store/repeat';
import type { AppData, Task, TaskSeries } from '../store/types';

/** Hai máy cùng đồng bộ: máy xem Lịch tự tạo bản ghi buổi lặp, máy kia đổi chuỗi. Ghép xong không được sót buổi không thuộc chuỗi nào. */
const S: TaskSeries = { id: 's', title: 'Đi ngủ', labelId: 'canhan', duration: 15, start: 1350, firstDate: '2026-12-04', cadence: 'weekly', weekdays: [4], skipped: [] };
const LATER = '2027-01-01';
const base: AppData = { ...emptyData(), taskSeries: [S] };
const viewed = extendRepeatingTasks(base, LATER, LATER);
const edit = (patch: Partial<Task>): AppData => ({ ...viewed, tasks: viewed.tasks.map((t) => ({ ...t, ...patch })) });
/** Ghép theo cả hai chiều; kết quả phải như nhau. */
function merge(b: AppData, x: AppData, y: AppData): Task[] {
  const [one, two] = [mergeCloudData(b, x, y)!, mergeCloudData(b, y, x)!];
  expect([one.conflicts, two.conflicts]).toEqual([[], []]);
  expect(two.data.tasks).toEqual(one.data.tasks);
  return one.data.tasks;
}

it('máy kia dừng, rút ngắn, bỏ buổi hay dời chuỗi: bản ghi vừa tạo của buổi cũ bị bỏ', () => {
  expect(viewed.tasks).toHaveLength(1);
  const moved = moveSeriesFrom(extendRepeatingTasks(base, '2026-12-18', '2026-12-18'), 's:2026-12-18', '2026-12-19', 600, 'moi');
  for (const other of [
    { ...base, taskSeries: [] },
    stopSeriesFrom(base, 's', '2026-12-18'),
    { ...base, taskSeries: [{ ...S, skipped: [LATER] }] },
    moved,
  ]) expect(merge(base, viewed, other).filter((t) => t.repeatSeriesId === 's' && t.repeatOn === LATER)).toEqual([]);
});

it('chuỗi không đổi, buổi đã sửa riêng, đã xong hay cả hai máy đều có thì giữ', () => {
  const stopped = { ...base, taskSeries: [] };
  expect(merge(base, viewed, base)).toHaveLength(1);
  expect(merge(base, edit({ start: 1200 }), stopped)).toHaveLength(1);
  expect(merge(base, edit({ status: 'done', doneAt: LATER }), stopped)).toHaveLength(1);
  expect(merge(viewed, viewed, { ...viewed, taskSeries: [] })).toHaveLength(1);
});
