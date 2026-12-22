import { describe, expect, it } from 'vitest';
import type { Task } from '../../store/types';
import { hetCho, type LichNho } from './Side';

const t = { id: 'a', title: 'Sửa lỗi', duration: 60 } as Task;
const lich = (o: Partial<LichNho>): LichNho => ({ ngay: 'nay', date: '2026-12-22', evs: [], tu: 0, slots: [], trong: 0, ...o });

describe('hetCho', () => {
  it('dời khối cuối ngày: nói còn bao lâu và chỉ sang Ngày mai', () =>
    expect(hetCho(lich({ tu: 1395 }), { t, kieu: 'doi', nam: 0 })).toBe('Hôm nay chỉ còn 45 phút, việc này cần 1 giờ. Đưa lên “Ngày mai” để xếp.'));
  it('hết hẳn giờ', () => expect(hetCho(lich({ tu: 1440 }), { t, kieu: 'xep', nam: 0 })).toMatch(/đã hết giờ/));
  it('còn chỗ hoặc chỉ đổi độ dài thì không báo', () => {
    expect(hetCho(lich({ tu: 600 }), { t, kieu: 'doi', nam: 0 })).toBeNull();
    expect(hetCho(lich({ tu: 1440 }), { t, kieu: 'dai', nam: 0 })).toBeNull();
  });
});
