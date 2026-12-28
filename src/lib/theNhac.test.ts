import { describe, expect, it } from 'vitest';
import type { Reminder } from './reminders';
import { conBaoLau, dongThe } from './theNhac';

const nhac = (them: Partial<Reminder>): Reminder => ({ key: 'k', fire_at: '', title: 'Ôn thi', body: 'chữ gốc', url: '/hom-nay', kind: 'task', ...them });
const D = '2026-12-28';

describe('thẻ nhắc trong app', () => {
  it('nói đúng còn bao lâu, đến giờ, đã qua', () => {
    expect([1440, 90, 10, 0, -4, -10].map(conBaoLau)).toEqual(['Còn 1 ngày', 'Còn 1 giờ 30', 'Còn 10 phút', 'Đến giờ rồi', 'Đến giờ rồi', 'Đã qua 10 phút']);
  });

  it('việc: ô ghi thời lượng, dòng dưới ghi giờ; việc qua nửa đêm vẫn đúng', () => {
    expect(dongThe(nhac({ date: D, start: 805, duration: 30 }), undefined, D, 805)).toEqual({ so: '30', donVi: 'phút', dau: '13:25', phu: ' đến 13:55 · Đến giờ rồi' });
    expect(dongThe(nhac({ date: '2026-12-29', start: 5, duration: 120 }), undefined, D, 1435)).toEqual({ so: '2', donVi: 'giờ', dau: '00:05', phu: ' đến 02:05 · Còn 10 phút' });
  });

  it('mẫu xem thử không báo "đã qua" dù bấm lúc chiều', () => {
    const r = nhac({ key: 'task:preview:1', date: D, start: 540, duration: 45, fire_at: new Date(`${D}T08:50:00`).toISOString() });
    expect(dongThe(r, undefined, D, 900).phu).toBe(' đến 09:45 · Còn 10 phút');
  });

  it('thói quen: đang có chuỗi thì ghi số ngày, chưa có thì không bịa số', () => {
    const log: Record<string, true> = { '2026-12-25': true, '2026-12-26': true, '2026-12-27': true };
    expect(dongThe(nhac({ kind: 'habit' }), { log, perWeek: 7 }, D, 600)).toMatchObject({ so: '3', cuoi: '3 ngày' });
    expect(dongThe(nhac({ kind: 'habit' }), { log: {}, perWeek: 7 }, D, 600)).toEqual({ phu: 'Đến giờ làm rồi' });
  });

  it('bản tin và phòng giữ nguyên nội dung', () => {
    expect(dongThe(nhac({ kind: 'digest' }), undefined, D, 600)).toEqual({ phu: 'chữ gốc' });
    expect(dongThe(nhac({ kind: 'phong' }), undefined, D, 600)).toEqual({ phu: 'chữ gốc' });
  });
});
