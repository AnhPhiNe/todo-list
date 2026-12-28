// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { gan } from '../../vite.config';

describe('đường dẫn tranh có dấu phiên bản', () => {
  const v = { ho: 'a1', canh: 'b2', phong: 'c3' };
  it('gắn vào đường dẫn cố định, có biến và trong css', () => {
    expect(gan("'/ho/thuyen.webp'", v)).toBe("'/ho/thuyen.webp?v=a1'");
    expect(gan('`/ho/${canh}-900.webp 900w, /ho/${canh}.webp 1600w`', v)).toBe('`/ho/${canh}-900.webp?v=a1 900w, /ho/${canh}.webp?v=a1 1600w`');
    expect(gan('url(/canh/day-900.webp)', v)).toBe('url(/canh/day-900.webp?v=b2)');
    expect(gan('`/phong/tv/${ten}.tv`', v)).toBe('`/phong/tv/${ten}.tv?v=c3`');
  });
  it('không đụng địa chỉ trang, thư mục khác, và không gắn hai lần', () => {
    for (const s of ["'/phong/mo'", "'../ho/feed'", "'/logo/ngay.svg'", "'/ho/day.webp?v=x'"]) expect(gan(s, v)).toBe(s);
  });
});
