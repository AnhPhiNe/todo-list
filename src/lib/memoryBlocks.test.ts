import { memoryBlocksOn } from './memoryBlocks';
import type { Memory } from '../store/types';

const mk = (id: string, rule: Memory['rule'], kind: Memory['kind'] = 'rule'): Memory => ({ id, text: id, kind, rule, createdAt: '2026-11-22' });
// 2026-11-23 là thứ hai, 2026-11-28 là thứ bảy
const MON = '2026-11-23';
const SAT = '2026-11-28';

describe('memoryBlocksOn', () => {
  it('busy: khối đúng giờ, mọi ngày khi không có days', () => {
    const b = memoryBlocksOn([mk('a', { type: 'busy', start: 600, end: 1020 })], SAT);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ kind: 'busy', start: 600, end: 1020, memoryId: 'a' });
    expect(b[0].label).toContain('Giờ bận cố định Nhịp nhớ');
    expect(b[0].label).toContain('10:00');
  });
  it('busy: chỉ vào đúng thứ', () => {
    const m = [mk('a', { type: 'busy', days: ['t2', 't4'], start: 600, end: 700 })];
    expect(memoryBlocksOn(m, MON)).toHaveLength(1);
    expect(memoryBlocksOn(m, SAT)).toHaveLength(0);
  });
  it('day_off phủ cả lưới 24 giờ, đúng thứ', () => {
    const m = [mk('d', { type: 'day_off', days: ['t7'] })];
    expect(memoryBlocksOn(m, SAT)[0]).toMatchObject({ kind: 'day_off', start: 0, end: 1440 });
    expect(memoryBlocksOn(m, MON)).toHaveLength(0);
  });
  it('no_before từ đầu lưới tới start, no_after từ end tới cuối lưới', () => {
    expect(memoryBlocksOn([mk('x', { type: 'no_before', start: 540 })], MON)[0]).toMatchObject({ kind: 'no_before', start: 0, end: 540 });
    expect(memoryBlocksOn([mk('y', { type: 'no_after', end: 1260 })], MON)[0]).toMatchObject({ kind: 'no_after', start: 1260, end: 1440 });
  });
  it('bỏ qua pref, luật thiếu start/end hoặc nằm ngoài lưới', () => {
    const m = [
      mk('p', undefined, 'pref'),
      mk('b1', { type: 'busy', start: 600 }),
      mk('b2', { type: 'busy', end: 700 }),
      mk('n1', { type: 'no_before' }),
      mk('n2', { type: 'no_after' }),
      mk('b3', { type: 'busy', start: 1500, end: 1600 }),
      mk('n3', { type: 'no_before', start: 0 }),
    ];
    expect(memoryBlocksOn(m, MON)).toEqual([]);
  });
});
