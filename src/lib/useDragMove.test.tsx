import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoScrollDelta, moveByKey, passedThreshold, snapMinutes, useDragMove } from './useDragMove';

describe('hàm thuần', () => {
  it('ngưỡng 4px', () => {
    expect(passedThreshold(3, 0)).toBe(false);
    expect(passedThreshold(3, 3)).toBe(true);
    expect(passedThreshold(4, 0)).toBe(true);
  });

  it('làm tròn 15 phút', () => {
    expect(snapMinutes(7)).toBe(0);
    expect(snapMinutes(8)).toBe(15);
    expect(snapMinutes(52)).toBe(45);
    expect(snapMinutes(53)).toBe(60);
    expect(snapMinutes(600)).toBe(600);
  });

  it('tự cuộn sát mép: không cuộn giữa vùng, cuộn nhanh dần ở mép, tối đa 18', () => {
    expect(autoScrollDelta(300, 0, 600)).toBe(0);
    expect(autoScrollDelta(0, 0, 600)).toBe(-18);
    expect(autoScrollDelta(600, 0, 600)).toBe(18);
    expect(Math.abs(autoScrollDelta(24, 0, 600))).toBeLessThan(18);
    expect(autoScrollDelta(10, 0, 50)).toBe(0);
  });

  it('phím mũi tên: 15 phút, Shift đổi thời lượng, trái/phải đổi ngày, biên không đổi', () => {
    const cur = { minute: 540, duration: 30, day: 2 };
    expect(moveByKey({ key: 'ArrowDown' }, cur)).toEqual({ ...cur, minute: 555 });
    expect(moveByKey({ key: 'ArrowUp' }, cur)).toEqual({ ...cur, minute: 525 });
    expect(moveByKey({ key: 'ArrowDown', shiftKey: true }, cur)).toEqual({ ...cur, duration: 45 });
    expect(moveByKey({ key: 'ArrowUp', shiftKey: true }, { ...cur, duration: 15 })).toBeNull();
    expect(moveByKey({ key: 'ArrowRight' }, cur)).toEqual({ ...cur, day: 3 });
    expect(moveByKey({ key: 'ArrowLeft' }, { ...cur, day: 0 })).toBeNull();
    expect(moveByKey({ key: 'ArrowUp' }, { ...cur, minute: 0 })).toBeNull();
    expect(moveByKey({ key: 'ArrowDown' }, { minute: 1410, duration: 30, day: 0 })).toBeNull();
    expect(moveByKey({ key: 'a' }, cur)).toBeNull();
  });
});

function fire(type: string, x: number, y: number, id = 1) {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & Record<string, unknown>;
  Object.assign(ev, { pointerId: id, clientX: x, clientY: y });
  act(() => {
    window.dispatchEvent(ev);
  });
}

describe('useDragMove', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('chuột: dưới 4px không kéo, vượt ngưỡng mới bắt đầu, thả thì gọi onDrop', () => {
    const calls: string[] = [];
    const { result } = renderHook(() => useDragMove<string>({ onStart: () => calls.push('start'), onMove: () => calls.push('move'), onDrop: () => calls.push('drop') }));
    act(() => result.current.begin({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 }, 'a'));
    fire('pointermove', 102, 101);
    expect(calls).toEqual([]);
    fire('pointermove', 106, 100);
    expect(calls).toEqual(['start', 'move']);
    expect(result.current.drag?.item).toBe('a');
    fire('pointerup', 106, 100);
    expect(calls).toEqual(['start', 'move', 'drop']);
    expect(result.current.drag).toBeNull();
  });

  it('bấm rồi nhả không vượt ngưỡng thì không có kéo, không onDrop', () => {
    const onDrop = vi.fn();
    const { result } = renderHook(() => useDragMove<string>({ onDrop }));
    act(() => result.current.begin({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0 }, 'a'));
    fire('pointerup', 1, 1);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('cảm ứng: giữ 300ms mới kéo; vuốt trước đó là cuộn nên hủy', () => {
    const onStart = vi.fn();
    const { result } = renderHook(() => useDragMove<string>({ onStart }));
    act(() => result.current.begin({ pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0 }, 'a'));
    fire('pointermove', 0, 40);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onStart).not.toHaveBeenCalled();

    act(() => result.current.begin({ pointerId: 2, pointerType: 'touch', clientX: 0, clientY: 0 }, 'b'));
    act(() => {
      vi.advanceTimersByTime(310);
    });
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('cảm ứng: chạm một nhịp rồi nhích là kéo luôn, chưa cần khối nhấc lên; mục đặt `san` riêng thì vẫn phải giữ', () => {
    const onStart = vi.fn();
    const { result } = renderHook(() => useDragMove<string>({ onStart, san: (x) => (x === 'trong' ? 300 : undefined) }));
    const cham = (item: string) => {
      act(() => result.current.begin({ pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0 }, item));
      act(() => {
        vi.advanceTimersByTime(180);
      });
      fire('pointermove', 0, 12);
    };
    cham('viec');
    expect(onStart).toHaveBeenCalledTimes(1);
    fire('pointerup', 0, 12);
    cham('trong');
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('Esc khi đang kéo thì hủy, gọi onCancel', () => {
    const onCancel = vi.fn();
    const onDrop = vi.fn();
    const { result } = renderHook(() => useDragMove<string>({ onCancel, onDrop }));
    act(() => result.current.begin({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0 }, 'a'));
    fire('pointermove', 20, 0);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onCancel).toHaveBeenCalled();
    fire('pointerup', 20, 0);
    expect(onDrop).not.toHaveBeenCalled();
  });
});
