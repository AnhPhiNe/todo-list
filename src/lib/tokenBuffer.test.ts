import { createTokenBuffer, nextFrame } from './tokenBuffer';

/** Lịch hẹn giả: giữ các hàm chờ, chạy khi gọi tick(). */
function fakeSchedule() {
  const queue: Array<() => void> = [];
  const schedule = (cb: () => void) => {
    queue.push(cb);
    return () => {
      const i = queue.indexOf(cb);
      if (i >= 0) queue.splice(i, 1);
    };
  };
  const tick = () => queue.splice(0).forEach((cb) => cb());
  return { schedule, tick, queue };
}

describe('createTokenBuffer', () => {
  it('gom nhiều mẩu chữ thành một lần ghi mỗi khung hình, giữ đúng thứ tự', () => {
    const writes: string[] = [];
    const { schedule, tick, queue } = fakeSchedule();
    const buf = createTokenBuffer((t) => writes.push(t), schedule);
    buf.push('Xin ');
    buf.push('chào ');
    buf.push('bạn');
    expect(writes).toEqual([]);
    expect(queue).toHaveLength(1);
    tick();
    expect(writes).toEqual(['Xin chào bạn']);
    buf.push('!');
    tick();
    expect(writes).toEqual(['Xin chào bạn', '!']);
  });

  it('flush ghi ngay phần đang chờ và hủy lần hẹn; không có gì thì không ghi', () => {
    const writes: string[] = [];
    const { schedule, tick, queue } = fakeSchedule();
    const buf = createTokenBuffer((t) => writes.push(t), schedule);
    buf.flush();
    expect(writes).toEqual([]);
    buf.push('a');
    buf.push('b');
    buf.flush();
    expect(writes).toEqual(['ab']);
    expect(queue).toHaveLength(0);
    tick();
    expect(writes).toEqual(['ab']);
  });

  it('nextFrame chạy đúng một lần, kể cả khi requestAnimationFrame không chạy (tab ẩn)', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    try {
      const cb = vi.fn();
      nextFrame(cb, 100);
      vi.advanceTimersByTime(99);
      expect(cb).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(cb).toHaveBeenCalledTimes(1);
      const cb2 = vi.fn();
      nextFrame(cb2, 100)();
      vi.advanceTimersByTime(200);
      expect(cb2).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
