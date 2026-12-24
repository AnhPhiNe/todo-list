import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('màn chờ lúc mở app', () => {
  let m: typeof import('./moMan');
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    document.body.innerHTML = '<div class="ho"><canvas class="ho-gl"></canvas></div>';
    m = await import('./moMan');
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('ở lại tới khi hồ vẽ xong, rồi chỉ mở một lần', () => {
    const mo = vi.fn();
    m.khiHoSan(mo);
    vi.advanceTimersByTime(1000);
    expect(mo).not.toHaveBeenCalled();
    m.hoSan();
    vi.advanceTimersByTime(5000);
    expect(mo).toHaveBeenCalledTimes(1);
  });

  it('hồ mãi không xong thì vẫn mở', () => {
    const mo = vi.fn();
    m.khiHoSan(mo);
    vi.advanceTimersByTime(4000);
    expect(mo).toHaveBeenCalledTimes(1);
  });

  it('trang không có hồ thì mở ngay', () => {
    document.body.innerHTML = '';
    const mo = vi.fn();
    m.khiHoSan(mo);
    vi.advanceTimersByTime(400);
    expect(mo).toHaveBeenCalledTimes(1);
  });
});
