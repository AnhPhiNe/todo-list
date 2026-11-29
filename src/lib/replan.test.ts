import { describe, expect, it } from 'vitest';
import { DAY_CODES, type Memory, type Task } from '../store/types';
import { planDayChanges } from './replan';

const date = '2026-11-23'; // Monday
function task(id: string, start: number, duration: number, fields: Partial<Task> = {}): Task {
  return { id, title: id, date, labelId: 'canhan', status: 'scheduled', start, duration, createdAt: date, ...fields };
}

describe('xếp lại trong ngày', () => {
  it('chỉ đề xuất việc đã lỡ hoặc trùng Google và giữ chỗ của cả việc người dùng có thể bỏ chọn', () => {
    const tasks = [task('missed', 480, 45), task('ongoing', 615, 30), task('conflict', 660, 60),
      task('fixed', 780, 30), task('done', 480, 30, { status: 'done' })];
    const moves = planDayChanges({ tasks, memories: [] }, [{ date, start: 690, duration: 45 }], date, 630);
    expect(moves.map(({ id, to, reason }) => ({ id, to, reason }))).toEqual([
      { id: 'missed', to: 735, reason: 'missed' },
      { id: 'conflict', to: 810, reason: 'google' },
    ]);
    expect(tasks[0].start).toBe(480);
  });

  it('tôn trọng luật giờ bận lặp lại, ngày nghỉ, hạn chót và giờ đóng ngày', () => {
    const tasks = [task('m', 480, 45)];
    const rule: Memory = { id: 'r', kind: 'rule', text: 'Nghỉ trưa', createdAt: date,
      rule: { type: 'busy', days: [DAY_CODES[0]], start: 600, end: 725 } };
    expect(planDayChanges({ tasks, memories: [rule] }, [], date, 610)[0].to).toBe(735);
    expect(planDayChanges({ tasks, memories: [{ ...rule, rule: { type: 'day_off', days: ['t2'] } }] }, [], date, 610)[0].to).toBeNull();
    expect(planDayChanges({ tasks: [task('late', 480, 30, { due: '2026-11-20' })], memories: [] }, [], date, 610)[0].to).toBeNull();
    expect(planDayChanges({ tasks: [task('deadline', 480, 30, { due: date, dueTime: 640 })], memories: [] }, [], date, 610)[0].to).toBeNull();
    expect(planDayChanges({ tasks: [task('deadline', 480, 30, { due: date, dueTime: 645 })], memories: [] }, [], date, 610)[0].to).toBe(615);
    expect(planDayChanges({ tasks, memories: [] }, [], date, 1310)[0].to).toBeNull();
  });
});
