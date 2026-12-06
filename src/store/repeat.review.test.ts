import { computeReminders } from '../lib/reminders';
import { draftFromTask, evaluateDraft, saveTaskEdit } from '../lib/taskEdit';
import {
  createSeries, extendRepeatingTasks, followsSeriesTemplate, movedMonthDay, moveSeriesFrom, occurrence, pruneStrayOccurrences,
  repeatDates, setSeriesRemind,
} from './repeat';
import { emptyData } from './seed';
import { useStore } from './store';
import type { AppData, Task, TaskSeries } from './types';

const base: TaskSeries = {
  id: 's', title: 'Đóng tiền', labelId: 'viec', duration: 60, start: 480, firstDate: '2027-01-31',
  cadence: 'weekly', weekdays: [6], skipped: [],
};
const series = (over: Partial<TaskSeries> = {}): TaskSeries => ({ ...base, ...over });
const on = { enabled: true, leadMinutes: 10 as const, habits: true };

describe('dời chuỗi hằng tháng: giữ ngày trong tháng khi ngày không đổi', () => {
  // (ngày D, buổi gốc, ngày dời tới, ngày D mới). Cùng bảng ở agent/tests/test_v18.py (moved_month_day).
  const cases: Array<[number, string, string, number]> = [
    [31, '2027-04-30', '2027-04-30', 31],
    [31, '2027-04-30', '2027-06-30', 31],
    [31, '2027-02-28', '2027-02-28', 31],
    [31, '2027-04-30', '2027-05-30', 30],
    [31, '2027-02-28', '2027-03-28', 28],
    [31, '2027-03-31', '2027-04-30', 30],
    [15, '2027-04-15', '2027-04-15', 15],
    [15, '2027-04-15', '2027-05-15', 15],
    [15, '2027-04-15', '2027-04-20', 20],
    [30, '2027-02-28', '2027-03-31', 31],
  ];
  it.each(cases)('ngày %i, %s → %s: ngày %i', (md, from, to, expected) => {
    expect(movedMonthDay(md, from, to)).toBe(expected);
  });

  it('chỉ đổi giờ buổi 30/4 của chuỗi ngày 31: nhánh mới vẫn ngày 31', () => {
    const s = series({ monthDay: 31 });
    const data = extendRepeatingTasks(createSeries(emptyData(), s), '2027-04-01', '2027-04-30');
    const moved = moveSeriesFrom(data, 's:2027-04-30', '2027-04-30', 510, 'b');
    const fresh = moved.taskSeries!.find((x) => x.id === 'b')!;
    expect(fresh).toMatchObject({ monthDay: 31, firstDate: '2027-04-30', start: 510 });
    expect(repeatDates(fresh, '2027-04-01', '2027-07-31')).toEqual(['2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31']);
    expect(moved.tasks.find((t) => t.repeatSeriesId === 'b' && t.repeatOn === '2027-04-30')).toMatchObject({ date: '2027-04-30', start: 510 });
  });

  it('dời buổi 28/2 sang 28/3: buổi được chọn nằm đúng 28/3, nhánh mới ngày 28', () => {
    const s = series({ monthDay: 31 });
    const data = extendRepeatingTasks(createSeries(emptyData(), s), '2027-02-01', '2027-02-28');
    const moved = moveSeriesFrom(data, 's:2027-02-28', '2027-03-28', 480, 'b');
    expect(moved.taskSeries!.find((x) => x.id === 'b')).toMatchObject({ monthDay: 28 });
    expect(moved.tasks.find((t) => t.repeatSeriesId === 'b' && t.repeatOn === '2027-03-28')).toMatchObject({ date: '2027-03-28' });
  });
});

/** followsSeriesTemplate của bản app trước khi có nhắc riêng: so mọi trường với bản ghi theo mẫu. */
function oldFollows(task: Task, s: TaskSeries): boolean {
  const template: Record<string, unknown> = {
    id: `${s.id}:${task.repeatOn}`, title: s.title, labelId: s.labelId, duration: s.duration, status: 'scheduled',
    date: task.repeatOn, ...(s.start !== undefined ? { start: s.start } : {}), createdAt: task.repeatOn, repeatSeriesId: s.id, repeatOn: task.repeatOn,
  };
  const current: Record<string, unknown> = task;
  const fields = new Set([...Object.keys(current), ...Object.keys(template)]);
  return [...fields].every((f) => f === 'id' || f === 'createdAt' || f === 'moves' || (f === 'urgent' && !current.urgent) || current[f] === template[f]);
}

describe('buổi lặp không mang nhắc của chuỗi', () => {
  const weekly = (over: Partial<TaskSeries> = {}) =>
    series({ id: 'hop', firstDate: '2026-12-07', weekdays: [0], start: 14 * 60, monthDay: undefined, remindBefore: 30, ...over });

  it('buổi theo mẫu giống hệt mẫu với bản app cũ, nhắc vẫn theo chuỗi', () => {
    const data = extendRepeatingTasks(createSeries(emptyData(), weekly()), '2026-12-07', '2026-12-21');
    expect(data.tasks).toHaveLength(3);
    expect(data.tasks.every((t) => !('remindBefore' in t) && oldFollows(t, weekly()))).toBe(true);
    const [r] = computeReminders(data, new Date(2026, 11, 7, 9, 0), on);
    expect(new Date(r.fire_at).getTime()).toBe(new Date(2026, 11, 7, 13, 30).getTime());
  });

  it('nhắc bản trước đã chép sang buổi được bỏ khi mở lịch; nhắc riêng khác của buổi giữ nguyên', () => {
    const s = weekly();
    const stamped = { ...occurrence(s, '2026-12-07'), remindBefore: 30 };
    const own = { ...occurrence(s, '2026-12-14'), remindBefore: 5 };
    const data = extendRepeatingTasks({ ...emptyData(), taskSeries: [s], tasks: [stamped, own] }, '2026-12-07', '2026-12-14');
    expect(data.tasks.find((t) => t.id === 'hop:2026-12-07')).not.toHaveProperty('remindBefore');
    expect(data.tasks.find((t) => t.id === 'hop:2026-12-14')!.remindBefore).toBe(5);
  });

  it('đổi nhắc của chuỗi chỉ ghi vào chuỗi', () => {
    const s = weekly();
    const data: AppData = { ...emptyData(), taskSeries: [s], tasks: [{ ...occurrence(s, '2026-12-07'), remindBefore: 30 }, occurrence(s, '2026-12-14')] };
    const next = setSeriesRemind(data, 'hop', 60);
    expect(next.taskSeries![0].remindBefore).toBe(60);
    expect(next.tasks.every((t) => !('remindBefore' in t) && oldFollows(t, next.taskSeries![0]))).toBe(true);
    const fires = computeReminders(next, new Date(2026, 11, 7, 9, 0), on).map((r) => new Date(r.fire_at).getTime());
    expect(fires).toContain(new Date(2026, 11, 7, 13, 0).getTime());
  });

  it('ô sửa việc hiện nhắc của chuỗi; lưu nhắc cho cả chuỗi không chép lên buổi', () => {
    const s = weekly();
    const data = extendRepeatingTasks(createSeries(emptyData(), s), '2026-12-07', '2026-12-14');
    const occ = data.tasks.find((t) => t.id === 'hop:2026-12-07')!;
    const draft = draftFromTask(occ, 30);
    expect(draft.remind).toBe('30');
    expect(evaluateDraft(occ, draft, true, 30).dirty).toBe(false);
    const result = evaluateDraft(occ, { ...draft, remind: '60', time: '15:00' }, true, 30);
    expect(result.patch).toMatchObject({ remindBefore: 60, start: 900 });

    useStore.setState({ data });
    saveTaskEdit(occ.id, result.patch!, result.message!, 'hop');
    const saved = useStore.getState().data;
    expect(saved.taskSeries![0].remindBefore).toBe(60);
    const edited = saved.tasks.find((t) => t.id === occ.id)!;
    expect(edited).not.toHaveProperty('remindBefore');
    expect(edited.start).toBe(900);
    expect(saved.tasks.filter((t) => t.id !== occ.id).every((t) => !('remindBefore' in t) && oldFollows(t, saved.taskSeries![0]))).toBe(true);
    expect(followsSeriesTemplate(saved.tasks.find((t) => t.id === 'hop:2026-12-14')!, saved.taskSeries![0])).toBe(true);
  });
});

describe('dùng lẫn bản app cũ với chuỗi hằng tháng / cách tuần', () => {
  it('không dọn buổi đúng ngày bắt đầu của chuỗi (bản cũ dời chuỗi sang ngày lệch mẫu)', () => {
    // bản cũ dời buổi 30/12 của chuỗi ngày 30 sang T3 5/1: chuỗi mới bắt đầu 5/1 nhưng vẫn mang monthDay 30
    const moved = series({ id: 'b', firstDate: '2027-01-05', weekdays: [1], monthDay: 30 });
    const tasks = [occurrence(moved, '2027-01-05'), occurrence(moved, '2027-01-12')];
    const pruned = pruneStrayOccurrences({ ...emptyData(), taskSeries: [moved], tasks });
    expect(pruned.tasks.map((t) => t.id)).toEqual(['b:2027-01-05']);

    const everyOther = series({ id: 'c', firstDate: '2027-01-06', weekdays: [2], interval: 2, monthDay: undefined });
    const keep = { ...occurrence(everyOther, '2027-01-06') };
    expect(pruneStrayOccurrences({ ...emptyData(), taskSeries: [everyOther], tasks: [keep, occurrence(everyOther, '2027-01-13')] }).tasks)
      .toEqual([keep]);
  });
});

describe('nhắc trước dài đẩy kịp trong cửa sổ', () => {
  const NOW = new Date(2026, 11, 7, 9, 0); // ngày cuối cửa sổ: 13/12
  const task = (over: Partial<Task>): Task => ({
    id: 't', title: 'Nộp hồ sơ', labelId: 'viec', duration: 30, status: 'scheduled', date: '2026-12-14', start: 14 * 60, createdAt: '2026-12-01', ...over,
  });

  it('việc ngày thứ 8 nhắc trước 1 ngày được báo ở ngày thứ 7; báo ngoài cửa sổ thì chưa gửi', () => {
    const s = series({ id: 'hop', firstDate: '2026-12-14', weekdays: [0], start: 600, monthDay: undefined, remindBefore: 1440 });
    const data: AppData = {
      ...emptyData(),
      taskSeries: [s],
      tasks: [task({ remindBefore: 1440 }), task({ id: 'late', date: '2026-12-15', remindBefore: 1440 }), task({ id: 'plain' })],
    };
    const keys = computeReminders(data, NOW, on).map((r) => r.key);
    expect(keys).toContain('task:t:2026-12-14:840');
    expect(keys).toContain('task:hop:2026-12-14:2026-12-14:600');
    expect(keys.some((k) => k.startsWith('task:late:'))).toBe(false);
    expect(keys.some((k) => k.startsWith('task:plain:'))).toBe(false);
  });
});
