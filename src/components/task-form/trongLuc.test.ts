import { trongLuc } from './ChonLuc';

describe('trongLuc: giờ trống gợi ý', () => {
  const D = '2026-12-29';
  const T = '2026-12-28';
  it('ngày trống: bốn giờ rải đều từ sáng tới tối, giờ đầu là giờ sớm nhất', () => {
    const ds = trongLuc([], D, T, 600, 60);
    expect(ds).toHaveLength(4);
    expect(ds[0]).toBe(480);
    expect(ds[3]).toBeGreaterThanOrEqual(19 * 60);
    expect(trongLuc([], D, T, 600, 60, 1)).toEqual([480]);
  });
  it('ngày đã qua thì không gợi ý', () => {
    expect(trongLuc([], '2026-12-27', T, 600, 60)).toEqual([]);
  });
});
