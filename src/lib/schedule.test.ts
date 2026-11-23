import { bestSlot, ceil15, earliestStart, freeSlots } from './schedule';

describe('khoảng trống trong ngày', () => {
  const blocks = [
    { start: 840, duration: 45 }, // 14:00-14:45
    { start: 915, duration: 30 }, // 15:15-15:45
    { start: 1020, duration: 45 }, // 17:00-17:45
  ];

  it('tìm các khoảng trống từ giờ hiện tại', () => {
    expect(freeSlots(blocks, 870, 1320)).toEqual([
      { start: 885, end: 915 },
      { start: 945, end: 1020 },
      { start: 1065, end: 1320 },
    ]);
  });

  it('bỏ khoảng trống quá ngắn', () => {
    expect(freeSlots([{ start: 900, duration: 30 }], 880, 1000, 30)).toEqual([{ start: 930, end: 1000 }]);
  });

  it('chọn khoảng vừa khít nhất', () => {
    const slots = freeSlots(blocks, 870, 1320);
    expect(bestSlot(slots, 60)).toEqual({ start: 945, end: 1020 });
    expect(bestSlot(slots, 20)).toEqual({ start: 885, end: 915 });
    expect(bestSlot(slots, 600)).toBeNull();
  });

  it('làm tròn lên 15 phút', () => {
    expect(ceil15(871)).toBe(885);
    expect(ceil15(870)).toBe(870);
  });

  it('giờ sớm nhất đủ chỗ', () => {
    expect(earliestStart(blocks, 870, 30)).toBe(885);
    expect(earliestStart(blocks, 870, 60)).toBe(945);
    expect(earliestStart(blocks, 870, 900)).toBeNull();
  });
});
