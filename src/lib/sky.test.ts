import { computeSky, nightAt } from './sky';

describe('đêm sâu cho các trang phụ', () => {
  it('0 ban ngày, 1 sau 21h30 đến 5h, mượt ở hai phía', () => {
    expect(nightAt(7 * 60)).toBe(0);
    expect(nightAt(12 * 60)).toBe(0);
    expect(nightAt(18 * 60)).toBe(0);
    expect(nightAt(23 * 60 + 30)).toBe(1);
    expect(nightAt(3 * 60)).toBe(1);
    expect(nightAt(21 * 60)).toBeGreaterThan(0.3);
    expect(nightAt(21 * 60)).toBeLessThan(0.8);
    expect(nightAt(6 * 60)).toBeGreaterThan(0);
    expect(nightAt(6 * 60)).toBeLessThan(1);
  });

  it('ban đêm nền xanh chàm (xanh dương lấn đỏ) và sáng hơn gần đen cũ', () => {
    const day = computeSky(12 * 60);
    expect(day.night).toBe(0);
    const late = computeSky(23 * 60 + 30);
    expect(late.night).toBe(1);
    const [r, g, b] = late.vars['--deep']!.match(/\d+/g)!.map(Number);
    expect(r! + g! + b!).toBeGreaterThan(8 + 14 + 28 + 40);
    expect(b!).toBeGreaterThan(r! + 30);
    expect(late.vars['--night']).toBe('1.00');
  });
});
