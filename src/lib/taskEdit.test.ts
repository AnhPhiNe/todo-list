import { describe, expect, it } from 'vitest';
import { occurrence } from '../store/repeat';
import type { Task, TaskSeries } from '../store/types';
import { applyTaskPatch, clashesFor, draftFromTask, evaluateDraft, nextStatus } from './taskEdit';

const base = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  title: 'Soạn slide',
  labelId: 'hoc',
  duration: 45,
  status: 'scheduled',
  date: '2026-12-02',
  start: 600,
  createdAt: '2026-11-30',
  ...over,
});

describe('taskEdit: kiểm tra hợp lệ', () => {
  const evalWith = (t: Task, over: Partial<ReturnType<typeof draftFromTask>>, inActiveSeries = false) =>
    evaluateDraft(t, { ...draftFromTask(t), ...over }, inActiveSeries);

  it('tên rỗng hoặc quá 300 ký tự bị chặn, tên được cắt khoảng trắng', () => {
    expect(evalWith(base(), { title: '   ' }).errors.title).toBeTruthy();
    expect(evalWith(base(), { title: 'a'.repeat(301) }).errors.title).toBeTruthy();
    expect(evalWith(base(), { title: '  Tên mới  ' }).patch?.title).toBe('Tên mới');
  });

  it('cho phép khung giờ đủ 24 giờ (00:00–24:00) và chặn vượt quá 24:00', () => {
    expect(evalWith(base(), { time: '00:00' }).errors.time).toBeUndefined();
    expect(evalWith(base(), { time: '05:30' }).errors.time).toBeUndefined();
    expect(evalWith(base(), { time: '23:30', duration: '60' }).errors.time).toBe('Việc phải kết thúc chậm nhất lúc 24:00.');
    expect(evalWith(base(), { time: '23:00', duration: '60' }).errors.time).toBeUndefined();
  });

  it('thời lượng từ 5 đến 1440 phút', () => {
    expect(evalWith(base(), { duration: '4' }).errors.duration).toBeTruthy();
    expect(evalWith(base(), { duration: '1441' }).errors.duration).toBeTruthy();
    expect(evalWith(base(), { duration: 'abc' }).errors.duration).toBeTruthy();
    expect(evalWith(base(), { duration: '1440', time: '00:00' }).errors.duration).toBeUndefined();
  });

  it('lưu được ghi chú, đường dẫn đính kèm và các bước nhỏ (subtasks)', () => {
    const r = evalWith(base(), {
      note: '  Mang theo tài liệu  ',
      links: [{ title: 'Google Meet', url: 'https://meet.google.com/abc' }],
      subtasks: [{ id: 's1', title: 'Chuẩn bị slide', done: true }],
    });
    expect(r.errors).toEqual({});
    expect(r.dirty).toBe(true);
    expect(r.patch).toMatchObject({
      note: 'Mang theo tài liệu',
      links: [{ title: 'Google Meet', url: 'https://meet.google.com/abc' }],
      subtasks: [{ id: 's1', title: 'Chuẩn bị slide', done: true }],
    });
  });

  it('có giờ thì phải có ngày; ngày sai bị chặn', () => {
    expect(evalWith(base({ date: undefined, start: undefined, status: 'inbox' }), { time: '09:00' }).errors.time).toMatch(/ngày/);
    expect(evalWith(base(), { date: '2026-02-31' }).errors.date).toBeTruthy();
    expect(evalWith(base(), { due: '', dueTime: '09:00' }).errors.dueTime).toBeTruthy();
  });

  it('giờ làm tròn theo 5 phút', () => {
    const r = evalWith(base(), { time: '10:07' });
    expect(r.patch?.start).toBe(605);
    expect(evalWith(base(), { due: '2026-12-05', dueTime: '17:42' }).patch?.dueTime).toBe(1060);
  });

  it('việc cũ nằm ngoài khung vẫn sửa được tên khi giờ và thời lượng không đổi', () => {
    const legacy = base({ start: 300, duration: 3 });
    const r = evalWith(legacy, { title: 'Đổi tên' });
    expect(r.errors).toEqual({});
    expect(r.patch).toEqual({ title: 'Đổi tên' });
    expect(applyTaskPatch(legacy, r.patch!)).toMatchObject({ start: 300, duration: 3 });
  });

  it('không đổi gì thì không bẩn (kể cả khi task.urgent === false)', () => {
    expect(evaluateDraft(base(), draftFromTask(base())).dirty).toBe(false);
    const withFalseUrgent = base({ urgent: false });
    expect(evaluateDraft(withFalseUrgent, draftFromTask(withFalseUrgent)).dirty).toBe(false);
  });

  it('clashesFor phát hiện trùng giờ với cả buổi lặp chưa materialize trong taskSeries và không tự trùng chính nó', () => {
    const series: TaskSeries = {
      id: 'rp1',
      title: 'Học tiếng Anh',
      labelId: 'hoc',
      duration: 60,
      start: 540,
      firstDate: '2026-12-01',
      cadence: 'daily',
      skipped: [],
    };
    const t = base({ id: 't1', date: '2026-12-02', start: 600 });
    const futureClash = clashesFor(t.id, { date: '2026-12-10', start: 570, duration: 45 }, [t], [], [series]);
    expect(futureClash.map((c) => c.title)).toEqual(['Học tiếng Anh']);

    // chỉnh chính buổi thuộc chuỗi đó vào đúng ngày repeatOn không tự trùng chính nó
    const occ = occurrence(series, '2026-12-02');
    const selfCheck = clashesFor(occ.id, { date: '2026-12-02', start: 540, duration: 60 }, [occ], [], [series]);
    expect(selfCheck).toEqual([]);
  });
});

describe('taskEdit: trạng thái', () => {
  it('có ngày thì lên lịch, bỏ ngày thì về Hộp việc, giữ hoặc đổi Để sau', () => {
    expect(nextStatus(base({ status: 'inbox', date: undefined }), { date: '2026-12-03', done: false })).toBe('scheduled');
    expect(nextStatus(base(), { date: '', done: false })).toBe('inbox');
    expect(nextStatus(base({ status: 'later', date: undefined }), { date: '', done: false })).toBe('later');
    expect(nextStatus(base({ status: 'later', date: undefined }), { date: '', done: false, later: false })).toBe('inbox');
    expect(nextStatus(base({ status: 'inbox', date: undefined }), { date: '', done: false, later: true })).toBe('later');
    expect(nextStatus(base({ status: 'later', date: undefined }), { date: '2026-12-03', done: false })).toBe('scheduled');
  });

  it('tích xong thì xong; bỏ tích thì về lịch hoặc Hộp việc', () => {
    expect(nextStatus(base(), { date: '2026-12-02', done: true })).toBe('done');
    expect(nextStatus(base({ status: 'done' }), { date: '2026-12-02', done: false })).toBe('scheduled');
    expect(nextStatus(base({ status: 'done', date: undefined, start: undefined }), { date: '', done: false })).toBe('inbox');
  });

  it('xóa ngày thì xóa luôn giờ và khóa tùy chọn không còn undefined', () => {
    const t = base();
    const r = evaluateDraft(t, { ...draftFromTask(t), date: '', time: '', later: false });
    const next = applyTaskPatch(t, r.patch!);
    expect(next.status).toBe('inbox');
    expect('date' in next).toBe(false);
    expect('start' in next).toBe(false);
  });
});
