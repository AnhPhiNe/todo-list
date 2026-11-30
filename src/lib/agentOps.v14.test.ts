import { emptyData } from '../store/seed';
import type { AppData, Task, TaskSeries } from '../store/types';
import type { AgentOp } from './agentClient';
import { APPLIED_MEANWHILE, MAX_DURATION, SUPERSEDED, applyOps, entityKeys, sharedEntity } from './agentOps';

/** v14: cờ thay chặn khi người dùng chủ động chọn, điều kiện tiên quyết khi dời và sửa, thẻ mới thay mục cũ. */

const TODAY = '2026-11-22';
const MON = '2026-11-23';
let n = 0;
const id = () => `new${++n}`;
const op = (o: Partial<AgentOp> & Pick<AgentOp, 'type' | 'args'>): AgentOp => ({ id: `op${++n}`, preview: 'x', risk: 'low', ...o });
const task = (extra: Partial<Task>): Task => ({ id: 't', title: 'Việc', labelId: 'canhan', duration: 60, status: 'inbox', createdAt: TODAY, ...extra });
const meeting = task({ id: 'm', title: 'Họp nhóm', status: 'scheduled', date: MON, start: 600 });
const data = (tasks: Task[] = [], taskSeries: TaskSeries[] = []): AppData => ({ ...emptyData(), tasks, taskSeries });

describe('trùng giờ người dùng chủ động chọn', () => {
  it('đề xuất có cờ đúng chỗ trùng thì áp; không cờ hoặc chỗ trùng mới thì từ chối', () => {
    const flagged = op({
      type: 'add_task',
      args: { title: 'Gọi khách', duration: 30, date: MON, start: 630, user_specified: true, conflicts: [{ title: 'Họp nhóm', time: '10:00–11:00' }] },
    });
    expect(applyOps(data([meeting]), [flagged], TODAY, id).results[0].ok).toBe(true);
    const plain = op({ type: 'add_task', args: { title: 'Gọi khách', duration: 30, date: MON, start: 630 } });
    expect(applyOps(data([meeting]), [plain], TODAY, id).results[0]).toMatchObject({ ok: false, reason: 'trùng giờ với “Họp nhóm”' });
    const other = task({ id: 'o', title: 'Ăn trưa', status: 'scheduled', date: MON, start: 630, duration: 30 });
    expect(applyOps(data([meeting, other]), [flagged], TODAY, id).results[0]).toMatchObject({ ok: false, reason: 'trùng giờ với “Ăn trưa”' });
  });

  it('giờ bận Google đã gắn cờ cũng được chấp nhận, vi phạm thật vẫn từ chối', () => {
    const busy = [{ date: MON, start: 600, duration: 60 }];
    const flagged = op({ type: 'add_task', args: { title: 'X', duration: 30, date: MON, start: 600, conflicts: [{ title: 'Bận (Google Calendar)', time: '10:00–11:00' }] } });
    expect(applyOps(data(), [flagged], TODAY, id, busy).results[0].ok).toBe(true);
    const past = op({ type: 'add_task', args: { title: 'X', duration: 30, date: '2026-11-21', start: 600, conflicts: [{ title: 'Y' }] } });
    expect(applyOps(data(), [past], TODAY, id).results[0]).toMatchObject({ ok: false, reason: 'ngày đã qua' });
  });

  it('việc dài tới hết lưới Lịch (đi làm 8:00–17:00) áp được, dài hơn thì không', () => {
    const work = op({ type: 'add_task', args: { title: 'Đi làm', duration: 540, date: MON, start: 480, long_duration: 540 } });
    expect(applyOps(data(), [work], TODAY, id).results[0].ok).toBe(true);
    const tooLong = op({ type: 'add_task', args: { title: 'X', duration: MAX_DURATION + 15, date: MON, start: 360 } });
    expect(applyOps(data(), [tooLong], TODAY, id).results[0].ok).toBe(false);
  });

  it('chuỗi trùng vài buổi: áp khi các buổi trùng đã gắn cờ, bỏ qua buổi trùng khi người dùng muốn', () => {
    const yoga: TaskSeries = { id: 'y', title: 'Yoga', labelId: 'sk', duration: 60, start: 1080, cadence: 'weekly', weekdays: [0], firstDate: MON, skipped: [] };
    const args = { title: 'Học', first_date: MON, until: '2026-12-07', weekdays: [0, 2], start: 1080, duration: 60 };
    const blocked = applyOps(data([], [yoga]), [op({ type: 'add_series', args })], TODAY, id);
    expect(blocked.results[0]).toMatchObject({ ok: false });
    const clash = ['2026-11-23', '2026-11-30', '2026-12-07'].map((date) => ({ date, title: 'Yoga', time: '18:00–19:00' }));
    expect(applyOps(data([], [yoga]), [op({ type: 'add_series', args: { ...args, conflicts: clash } })], TODAY, id).results[0].ok).toBe(true);
    const skipped = applyOps(data([], [yoga]), [op({ type: 'add_series', args: { ...args, skipped: clash.map((c) => c.date) } })], TODAY, id);
    expect(skipped.results[0].ok).toBe(true);
    expect(skipped.data.taskSeries!.find((s) => s.title === 'Học')!.skipped).toEqual(['2026-11-23', '2026-11-30', '2026-12-07']);
    const nine = op({ type: 'add_series', args: { title: 'Đi làm', first_date: MON, until: '2026-12-31', weekdays: [0, 1, 2, 3, 4], start: 480, duration: 540 } });
    expect(applyOps(data(), [nine], TODAY, id).results[0].ok).toBe(true);
  });
});

describe('điều kiện tiên quyết', () => {
  it('thẻ cũ duyệt muộn không lặng lẽ dời việc đã được dời về giờ cũ', () => {
    const move = op({ type: 'move', args: { task_id: 'm', date: MON, start: 840, duration: 60, original_date: MON, original_start: 600 } });
    expect(applyOps(data([meeting]), [move], TODAY, id).results[0].ok).toBe(true);
    const movedSince = { ...meeting, start: 720 };
    expect(applyOps(data([movedSince]), [move], TODAY, id).results[0]).toMatchObject({ ok: false, reason: 'việc đã được dời từ lúc Trợ lý đọc' });
    // bản máy chủ cũ không gửi điều kiện thì vẫn áp như trước
    const legacy = op({ type: 'move', args: { task_id: 'm', date: MON, start: 840, duration: 60 } });
    expect(applyOps(data([movedSince]), [legacy], TODAY, id).results[0].ok).toBe(true);
  });

  it('sửa việc kiểm giá trị gốc', () => {
    const original = { status: 'scheduled', date: MON, start: 600, duration: 60, due: null, title: 'Họp nhóm', label_id: 'canhan', urgent: null };
    const upd = op({ type: 'update_task', args: { task_id: 'm', status: 'later', original } });
    expect(applyOps(data([meeting]), [upd], TODAY, id).results[0].ok).toBe(true);
    const renamed = { ...meeting, title: 'Họp nhóm dự án' };
    expect(applyOps(data([renamed]), [upd], TODAY, id).results[0]).toMatchObject({ ok: false, reason: 'việc đã thay đổi từ lúc Trợ lý đọc' });
  });
});

describe('thẻ mới thay mục cùng thực thể ở thẻ cũ', () => {
  it('cùng việc, cùng chuỗi, cùng tên việc mới (bỏ dấu, hoa thường) là cùng thực thể', () => {
    const oldOps = [
      op({ id: 'a', type: 'add_task', args: { title: 'Gọi mẹ', date: MON, start: 540, duration: 15 } }),
      op({ id: 'b', type: 'add_task', args: { title: 'Đi chợ', date: MON, start: 1020, duration: 30 } }),
      op({ id: 'c', type: 'schedule', args: { task_id: 't4', date: MON, start: 600, duration: 60 } }),
    ];
    const newOps = [
      op({ type: 'add_task', args: { title: 'goi  me', date: MON, start: 600, duration: 15 } }),
      op({ type: 'move', args: { task_id: 't4', date: MON, start: 660, duration: 60 } }),
    ];
    expect(sharedEntity(oldOps, newOps)).toEqual(['a', 'c']);
    expect(entityKeys(op({ type: 'reschedule_series', args: { series_id: 's1' } }))).toEqual(['series:s1']);
    expect(entityKeys(op({ type: 'move_series', args: { task_id: 's1:2026-11-24', source_series_id: 's1' } }))).toEqual(['task:s1:2026-11-24', 'series:s1']);
    expect(SUPERSEDED).toBeTruthy();
    expect(APPLIED_MEANWHILE).toBeTruthy();
  });
});
