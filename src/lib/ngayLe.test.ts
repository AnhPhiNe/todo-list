import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leNgay } from './ngayLe';
import { duongLogo } from './logo';

const boot = readFileSync('public/boot-sky.js', 'utf8');

describe('dịp lễ', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('đúng ngày thì đổi, hết ngày thì về như thường', () => {
    expect(['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].map(leNgay)).toEqual([null, 'noel', 'noel', null, null, 'nammoi', 'nammoi', null]);
  });

  it('cảnh mở app và biểu tượng tab lúc khởi động khớp với app, cả năm', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    localStorage.setItem('nhip-welcomed', '1');
    document.head.innerHTML = '<link rel="icon" type="image/svg+xml" href="/favicon.svg">';
    vi.useFakeTimers();
    for (let i = 0; i < 366; i++) {
      const gio = [6, 12, 17, 22][i % 4];
      const d = new Date(2026, 5, 1 + i, gio, 30);
      vi.setSystemTime(d);
      new Function(boot)();
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const le = leNgay(iso);
      expect(window.NhipLe || null, iso).toBe(le);
      const canh = document.documentElement.dataset.moCanh as 'dawn' | 'day' | 'sunset' | 'night';
      expect(document.querySelector('link[rel=icon]')!.getAttribute('href'), iso).toBe(duongLogo(canh, le));
    }
  });
});
