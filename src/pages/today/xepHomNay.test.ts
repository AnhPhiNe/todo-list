import { describe, expect, it } from 'vitest';
import type { Task } from '../../store/types';
import { planIntoToday, slotToday } from './xepHomNay';

const T = (id: string, p: Partial<Task>): Task => ({ id, title: id, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: '2026-12-16', ...p });

describe('xếp vào hôm nay', () => {
  it('xếp vào chỗ trống sớm nhất, không đè việc có sẵn', () => {
    const all = [T('a', { status: 'scheduled', date: '2026-12-16', start: 600, duration: 60 }), T('x', { duration: 30 }), T('y', { duration: 45 })];
    const r = planIntoToday([all[1], all[2]], all, '2026-12-16', 550);
    expect(r.placed).toBe(2);
    const xs = [...r.patches.values()].map((p) => p.start as number);
    for (const s of xs) expect(s % 15).toBe(0);
    const [x, y] = [r.patches.get('x')!.start as number, r.patches.get('y')!.start as number];
    expect(x + 30 <= y || y + 45 <= x).toBe(true);
    for (const [s, d] of [[x, 30], [y, 45]]) expect(s + d <= 585 || s >= 675).toBe(true);
  });
  it('hết chỗ thì để nguyên', () => {
    expect(slotToday([], '2026-12-16', 1300, 30)).toBeNull();
    const r = planIntoToday([T('x', {})], [T('x', {})], '2026-12-16', 1300);
    expect(r.placed).toBe(0);
    expect(r.left).toBe(1);
  });
});
