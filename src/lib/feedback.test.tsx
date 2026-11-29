import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markSeenToday, seenToday, useFirstViewToday, useFreshKeys, useJustChanged } from './feedback';

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('useFreshKeys', () => {
  it('lần đầu không có gì mới; thêm một mục thì mục đó mới rồi hết sau thời gian đã định', () => {
    const { result, rerender } = renderHook(({ keys }) => useFreshKeys(keys, 1000), { initialProps: { keys: ['a', 'b'] } });
    expect(result.current.size).toBe(0);
    rerender({ keys: ['a', 'b', 'c'] });
    expect([...result.current]).toEqual(['c']);
    act(() => {
      vi.advanceTimersByTime(1001);
    });
    expect(result.current.size).toBe(0);
  });

  it('bỏ qua khi thêm hàng loạt (đồng bộ dữ liệu)', () => {
    const { result, rerender } = renderHook(({ keys }) => useFreshKeys(keys, 1000, 3), { initialProps: { keys: ['a'] } });
    rerender({ keys: ['a', 'b', 'c', 'd', 'e'] });
    expect(result.current.size).toBe(0);
  });

  it('xóa bớt mục không làm mục nào thành mới', () => {
    const { result, rerender } = renderHook(({ keys }) => useFreshKeys(keys), { initialProps: { keys: ['a', 'b'] } });
    rerender({ keys: ['a'] });
    expect(result.current.size).toBe(0);
  });
});

describe('useJustChanged', () => {
  it('chỉ bật sau khi giá trị đổi rồi tắt sau ms', () => {
    const { result, rerender } = renderHook(({ v }) => useJustChanged(v, 400), { initialProps: { v: 1 } });
    expect(result.current).toBe(false);
    rerender({ v: 2 });
    expect(result.current).toBe(true);
    act(() => {
      vi.advanceTimersByTime(401);
    });
    expect(result.current).toBe(false);
  });
});

describe('xem lần đầu trong ngày', () => {
  it('seenToday/markSeenToday nhớ theo ngày', () => {
    expect(seenToday('stats', '2026-11-29')).toBe(false);
    markSeenToday('stats', '2026-11-29');
    expect(seenToday('stats', '2026-11-29')).toBe(true);
    expect(seenToday('stats', '2026-11-30')).toBe(false);
  });

  it('useFirstViewToday: true ở lần mount đầu, false ở lần sau', () => {
    const first = renderHook(() => useFirstViewToday('stats', '2026-11-29'));
    expect(first.result.current).toBe(true);
    first.unmount();
    const second = renderHook(() => useFirstViewToday('stats', '2026-11-29'));
    expect(second.result.current).toBe(false);
  });

  it('sessionStorage bị chặn thì không văng lỗi', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(seenToday('x', 'd')).toBe(false);
    spy.mockRestore();
  });
});
