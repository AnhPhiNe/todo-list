import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nhanVatSan } from '../../lib/nhanVat';
import type { ThanhVien } from '../../lib/phong';
import { boCuc } from './boCuc';
import { useCuDong, vuaXong } from './cuDong';
import { buocVao, dangVao, quaToi, trongCua } from './moCua';

const T = 1_000_000_000;
const nguoi = (id: string, state: 'study' | 'idle' | 'break', het: number | null, me = false) => ({ id, name: id, me, state, het, phien: T - 60_000, nv: nhanVatSan(id), today: 0, week: 0 }) as unknown as ThanhVien;

describe('cử động trong phòng', () => {
  afterEach(() => void vi.useRealTimers());

  it('chỉ mừng người học hết phiên, không mừng người thôi giữa chừng hay chính mình', () => {
    const cu = new Map<string, number | null>([['a', T], ['b', T + 600_000], ['toi', T], ['c', null]]);
    const ds = [nguoi('a', 'study', T), nguoi('b', 'idle', null), nguoi('toi', 'idle', null, true), nguoi('c', 'idle', null)];
    expect(vuaXong(cu, ds, T + 1000)).toEqual(['a']);
  });

  it('vào phòng thì nhiều nhất ba bạn vẫy chào rồi thôi; đóng hộp kết quả thì mình nhảy mừng', () => {
    vi.useFakeTimers();
    const ds = [nguoi('toi', 'idle', null, true), ...['a', 'b', 'c', 'd'].map((x) => nguoi(x, 'study', T + 600_000))];
    const { result, rerender } = renderHook(({ hop }) => useCuDong(ds, T, hop), { initialProps: { hop: false } });
    expect(result.current.vay.size).toBe(0);
    act(() => void vi.advanceTimersByTime(400));
    expect([...result.current.vay]).toEqual(['a', 'b', 'c']);
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current.vay.size).toBe(0);
    rerender({ hop: true });
    expect(result.current.mung).toBeNull();
    rerender({ hop: false });
    expect(result.current.mung).toEqual(['toi']);
  });
});

describe('bước vào phòng', () => {
  it('máy không chạy được hiệu ứng, hoặc ô cửa chưa vẽ xong, thì sang phòng ngay', () => {
    const sang = vi.fn();
    buocVao(null, sang);
    buocVao(document.createElement('div'), sang);
    quaToi(sang);
    expect(sang).toHaveBeenCalledTimes(3);
    expect(dangVao()).toBe(false);
  });

  it('ô cửa luôn kín cảnh, không hở mép', () => {
    for (const [W, H] of [[358, 172], [853, 326], [560, 128]] as const) {
      const c = trongCua(W, H);
      expect(c.x).toBeLessThanOrEqual(0);
      expect(c.x + 1600 * c.s).toBeGreaterThanOrEqual(W);
      expect(c.y).toBeLessThanOrEqual(0);
    }
  });

  it('điện thoại: hai hàng bàn đủ xa để mũ không đè lên tên', () => {
    for (const [W, H] of [[320, 568], [360, 740], [390, 844], [412, 915]] as const) expect(boCuc(W, H).cach).toBeGreaterThanOrEqual(290);
  });
});
