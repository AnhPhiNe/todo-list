import { act, renderHook } from '@testing-library/react';
import { isMobileNow, MOBILE_Q, useMedia } from './useMedia';

describe('useMedia', () => {
  const orig = window.matchMedia;

  afterEach(() => {
    window.matchMedia = orig;
  });

  it('trả về false an toàn khi môi trường không có matchMedia', () => {
    // @ts-expect-error kiểm tra môi trường thiếu API
    delete window.matchMedia;
    expect(isMobileNow()).toBe(false);
    const { result } = renderHook(() => useMedia());
    expect(result.current).toBe(false);
  });

  it('MOBILE_Q gồm cả điện thoại lớn xoay ngang (chạm thô, màn thấp)', () => {
    expect(MOBILE_Q).toContain('(max-width: 900px)');
    expect(MOBILE_Q).toContain('(pointer: coarse) and (max-height: 520px)');
  });

  it('dự phòng addListener/removeListener cho Safari đời cũ', () => {
    let fn: ((e: MediaQueryListEvent) => void) | undefined;
    const removeListener = vi.fn();
    const mql = {
      matches: true,
      media: MOBILE_Q,
      onchange: null,
      addListener: vi.fn((cb: (e: MediaQueryListEvent) => void) => {
        fn = cb;
      }),
      removeListener,
    };
    window.matchMedia = vi.fn(() => mql) as unknown as typeof window.matchMedia;
    const { result, unmount } = renderHook(() => useMedia(MOBILE_Q));
    expect(result.current).toBe(true);
    expect(mql.addListener).toHaveBeenCalledTimes(1);
    act(() => {
      mql.matches = false;
      fn?.({ matches: false } as MediaQueryListEvent);
    });
    expect(result.current).toBe(false);
    unmount();
    expect(removeListener).toHaveBeenCalledWith(fn);
  });

  it('theo dõi sự kiện change và gỡ listener khi unmount', () => {
    let matches = true;
    const listeners = new Set<(e: MediaQueryListEvent) => void>();
    const removeSpy = vi.fn((_type: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn));

    const mql = {
      get matches() {
        return matches;
      },
      media: MOBILE_Q,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_type: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
      removeEventListener: removeSpy,
      dispatchEvent: vi.fn(),
    };
    window.matchMedia = vi.fn(() => mql) as unknown as typeof window.matchMedia;

    expect(isMobileNow()).toBe(true);
    const { result, unmount } = renderHook(() => useMedia(MOBILE_Q));
    expect(result.current).toBe(true);

    act(() => {
      matches = false;
      listeners.forEach((fn) => fn({ matches: false } as MediaQueryListEvent));
    });
    expect(result.current).toBe(false);

    unmount();
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });
});
