import { seedData } from '../store/seed';
import type { AgentOp } from './agentClient';
import { applyOps, peersChanged } from './agentOps';
import { taskNameKey } from './agentSnapshot';
import type { Task } from '../store/types';

const TODAY = '2026-11-22';
let n = 0;
const id = () => `new${++n}`;
const op = (o: Partial<AgentOp> & Pick<AgentOp, 'type' | 'args'>): AgentOp => ({ id: `op${++n}`, preview: 'x', risk: 'low', ...o });
const mom = (taskId: string, duration: number): Task => ({ id: taskId, title: 'Gọi mẹ', duration, status: 'inbox', labelId: 'canhan', createdAt: TODAY });

describe('việc cùng tên lúc duyệt (peer_ids)', () => {
  it('từ chối khi tập việc cùng tên đã đổi từ lúc Trợ lý đọc', () => {
    const base = seedData(TODAY);
    const data = { ...base, tasks: [...base.tasks, mom('gm1', 15), mom('gm2', 30)] };
    const schedule = op({ type: 'schedule', args: { task_id: 'gm2', title: 'Gọi mẹ', date: '2026-11-23', start: 600, duration: 30, peer_ids: ['gm1'] } });
    expect(applyOps(data, [schedule], TODAY, id).results[0].ok).toBe(true);
    // thêm một bản cùng tên sau khi Trợ lý đọc: lựa chọn không còn chắc đúng
    const added = { ...data, tasks: [...data.tasks, mom('gm3', 45)] };
    const late = applyOps(added, [schedule], TODAY, id).results[0];
    expect(late.ok).toBe(false);
    expect(late.reason).toContain('cùng tên');
    // bản kia đã xong: chỉ còn một việc tên này, càng không thể nhầm
    const done = { ...data, tasks: data.tasks.map(t => t.id === 'gm1' ? { ...t, status: 'done' as const } : t) };
    expect(peersChanged(done, schedule.args)).toBe(false);
    // buổi lặp ảo (chưa có bản ghi) không có trong dữ liệu app: không so
    const series = { ...data, taskSeries: [{ id: 'eng', title: 'Gọi mẹ', duration: 30, start: 600, firstDate: '2026-11-02', cadence: 'weekly' as const, weekdays: [1], skipped: [], labelId: 'canhan' }] };
    expect(peersChanged(series, { ...schedule.args, peer_ids: ['gm1', 'eng:2026-11-24'] })).toBe(false);
    // đề xuất cũ không có peer_ids: giữ hành vi cũ
    expect(peersChanged(added, { task_id: 'gm2' })).toBe(false);
  });

  it('một buổi của việc lặp: buổi đã lưu thật nằm trong peer_ids, buổi ảo bỏ qua, áp được', () => {
    const base = seedData(TODAY);
    const run = (day: string): Task => ({ id: `run:${day}`, title: 'Chạy bộ', duration: 40, status: 'scheduled', date: day, start: 360, labelId: 'canhan', createdAt: TODAY, repeatSeriesId: 'run', repeatOn: day });
    const data = {
      ...base,
      tasks: [...base.tasks, run('2026-11-24'), run('2026-11-28')],
      taskSeries: [{ id: 'run', title: 'Chạy bộ', duration: 40, start: 360, firstDate: '2026-11-02', cadence: 'weekly' as const, weekdays: [2, 6], skipped: [], labelId: 'canhan' }],
    };
    const move = op({ type: 'move', args: { task_id: 'run:2026-11-24', title: 'Chạy bộ', date: '2026-11-25', start: 420, duration: 40, original_date: '2026-11-24', original_start: 360, peer_ids: ['run:2026-11-28', 'run:2026-12-01'] } });
    expect(peersChanged(data, move.args)).toBe(false);
    expect(applyOps(data, [move], TODAY, id).results[0].ok).toBe(true);
  });

  it('đánh dấu xong từ chối khi ngày giờ gốc đã đổi', () => {
    const data = seedData(TODAY);
    const task = data.tasks.find(t => t.id === 't20')!;
    const complete = op({ type: 'complete', args: { task_id: 't20', original_date: task.date, original_start: task.start } });
    expect(applyOps(data, [complete], TODAY, id).results[0].ok).toBe(true);
    const moved = { ...data, tasks: data.tasks.map(t => t.id === 't20' ? { ...t, start: t.start! + 30 } : t) };
    expect(applyOps(moved, [complete], TODAY, id).results[0].ok).toBe(false);
  });

  it('khóa tên việc không gộp từ đồng nghĩa (khớp máy chủ)', () => {
    expect(taskNameKey('Soạn Deck')).toBe('soan deck');
    expect(taskNameKey('Gửi mail')).not.toBe(taskNameKey('Gửi email'));
    expect(taskNameKey('Đặt  lịch, khám!')).toBe('dat lich kham');
  });
});
