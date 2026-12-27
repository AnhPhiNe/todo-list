import { describe, expect, it } from 'vitest';
import { GHE_TOI, giuGhe } from './ghe';

const ds = (...ids: string[]) => ids.map((id) => ({ id, me: id === 'toi' }));

describe('xếp ghế thư viện', () => {
  it('mình luôn một chỗ, mỗi người một ghế', () => {
    const g = giuGhe(new Map(), ds('a', 'toi', 'b', 'c', 'd', 'e', 'f', 'h'));
    expect(g.get('toi')).toBe(GHE_TOI);
    expect(new Set(g.values()).size).toBe(8);
  });
  it('có người ra thì người còn lại không bị đổi chỗ, người mới vào ghế vừa trống', () => {
    const cu = giuGhe(new Map(), ds('toi', 'a', 'b', 'c'));
    const sau = giuGhe(cu, ds('toi', 'b', 'c', 'x'));
    expect(sau.get('b')).toBe(cu.get('b'));
    expect(sau.get('c')).toBe(cu.get('c'));
    expect(sau.get('x')).toBe(cu.get('a'));
  });
  it('người thứ chín không có ghế', () => {
    expect(giuGhe(new Map(), ds('toi', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h')).size).toBe(8);
  });
});
