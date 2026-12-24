import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canhTheoGio } from './canh';
import { oTranh } from './ho';

const BOOT = readFileSync('public/boot-sky.js', 'utf8');
/** chạy boot-sky.js như trình duyệt lúc mở trang */
const chayBoot = () => new Function(BOOT)();
const goc = () => document.documentElement;

describe('màn mở app', () => {
  beforeEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    document.body.innerHTML = '';
    vi.resetModules();
  });

  it('màu trời lúc mở khớp cảnh theo giờ của app', () => {
    vi.useFakeTimers();
    for (let h = 0; h < 24; h++) {
      vi.setSystemTime(new Date(2026, 11, 24, h, 30));
      chayBoot();
      expect(goc().dataset.moCanh).toBe(canhTheoGio(h * 60 + 30));
    }
  });

  it('theo cảnh người dùng chọn tay, và chỉ lần đầu trong ngày mới là bản đầy đủ', async () => {
    const { nhoCanh } = await import('./moCanh');
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 24, 10, 0));
    nhoCanh('rain');
    chayBoot();
    expect(goc().dataset.moCanh).toBe('rain');
    expect(goc().dataset.mo).toBe('dai');
    nhoCanh(null);
    localStorage.setItem('nhip-ho-mo', '2026-12-24');
    chayBoot();
    expect(goc().dataset.moCanh).toBe('day');
    expect(goc().dataset.mo).toBe('ngan');
  });

  it('đường chân trời lúc mở khớp với tranh hồ trên mọi cỡ màn hình', () => {
    for (const [w, h] of [[390, 844], [320, 640], [360, 640], [1440, 900], [820, 1180]] as const) {
      vi.stubGlobal('innerWidth', w);
      vi.stubGlobal('innerHeight', h);
      chayBoot();
      const o = oTranh(w, h);
      expect(parseFloat(goc().style.getPropertyValue('--mo-y'))).toBeCloseTo(o.y + o.h * 0.6425, -0.5);
    }
    vi.unstubAllGlobals();
  });

  it('trang không có hồ thì màn mở app vẫn tự hết', async () => {
    document.body.innerHTML = '<div id="mo"></div>';
    const { dangMo, moMan } = await import('./moCanh');
    expect(dangMo()).toBe(true);
    moMan();
    await vi.waitFor(() => expect(dangMo()).toBe(false), { timeout: 3000 });
  });
});
