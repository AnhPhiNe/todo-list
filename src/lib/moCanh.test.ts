import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canhTheoGio } from './canh';

const BOOT = readFileSync('public/boot-sky.js', 'utf8');
/** chạy boot-sky.js như trình duyệt lúc mở trang */
const chayBoot = () => new Function(BOOT)();
const goc = () => document.documentElement;
const moTrang = (duong: string) => history.replaceState(null, '', duong);
const dungYen = (giam = false) => vi.stubGlobal('matchMedia', () => ({ matches: giam }));

describe('màn mở app', () => {
  beforeEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    localStorage.setItem('nhip-welcomed', '1');
    document.body.innerHTML = '';
    vi.resetModules();
    moTrang('/hom-nay');
    dungYen();
    delete window.NhipMo;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('màu trời lúc mở khớp cảnh theo giờ của app', () => {
    vi.useFakeTimers();
    for (let h = 0; h < 24; h++) {
      vi.setSystemTime(new Date(2026, 11, 24, h, 30));
      chayBoot();
      expect(goc().dataset.moCanh).toBe(canhTheoGio(h * 60 + 30));
    }
  });

  it('người mới được chào bằng cảnh ban ngày, dù mở lúc nào', () => {
    localStorage.removeItem('nhip-welcomed');
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 24, 22, 0));
    chayBoot();
    expect(goc().dataset.moCanh).toBe('day');
  });

  it('theo cảnh người dùng chọn tay', async () => {
    const { nhoCanh } = await import('./moCanh');
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 24, 10, 0));
    nhoCanh('rain');
    chayBoot();
    expect(goc().dataset.moCanh).toBe('rain');
    nhoCanh(null);
    chayBoot();
    expect(goc().dataset.moCanh).toBe('day');
  });

  it('chỉ mở thẳng vào Hôm nay mới chạy cảnh; link khác, thông báo và máy giảm chuyển động thì vào thẳng', () => {
    const kieu = (duong: string) => {
      moTrang(duong);
      chayBoot();
      return goc().dataset.mo;
    };
    expect(kieu('/')).toBe('du');
    expect(kieu('/hom-nay')).toBe('du');
    expect(kieu('/lich')).toBe('thang');
    expect(kieu('/hop-viec?n=1')).toBe('thang');
    expect(kieu('/hom-nay#vao')).toBe('thang');
    expect(location.hash).toBe('');
    dungYen(true);
    expect(kieu('/hom-nay')).toBe('thang');
  });

  it('khung đầu tiên đặt chân trời và logo đúng chỗ bộ vẽ sẽ vẽ, trên mọi cỡ màn hình', () => {
    document.body.innerHTML = '<div id="mo"></div>';
    for (const [w, h] of [[390, 844], [320, 568], [360, 640], [844, 390], [1440, 900], [820, 1180]] as const) {
      vi.stubGlobal('innerWidth', w);
      vi.stubGlobal('innerHeight', h);
      moTrang('/lich'); // không dựng luồng vẽ, chỉ lấy công thức
      chayBoot();
      new Function(readFileSync('public/mo-canh.js', 'utf8'))();
      const b = window.NhipMo!.boCuc(w, h) as { HZ: number; LX: number; LY: number; F: number; NY: number; X1: number; z: number };
      const px = (t: string) => parseFloat(goc().style.getPropertyValue(t));
      expect(px('--mo-hz')).toBeCloseTo(b.HZ, 0);
      expect(px('--mo-ly')).toBeCloseTo(b.LY - 47 * b.F, 0);
      expect(px('--mo-lx')).toBeCloseTo(b.LX - 8 * b.F, 0);
      // logo và vịt nằm trọn trong màn hình
      expect(b.LX).toBeGreaterThan(4);
      expect(b.LX + 227 * b.F).toBeLessThan(w);
      expect(b.LY - 47 * b.F).toBeGreaterThan(0);
      expect(b.NY).toBeLessThan(h);
    }
  });

  it('chỉ chạm, Enter, phím cách và Esc là bỏ qua; Ctrl còn giữ sau Ctrl+R thì không', () => {
    document.body.innerHTML = '<div id="mo"></div>';
    moTrang('/lich');
    chayBoot();
    new Function(readFileSync('public/mo-canh.js', 'utf8'))();
    const qua = (key: string, o: KeyboardEventInit = {}) => window.NhipMo!.phimQua(new KeyboardEvent('keydown', { key, ...o }));
    expect([qua('Enter'), qua(' '), qua('Escape')]).toEqual([true, true, true]);
    expect([qua('Control', { ctrlKey: true }), qua('r', { ctrlKey: true }), qua('F5'), qua('Enter', { repeat: true }), qua('Tab')]).toEqual([false, false, false, false, false]);
  });

  it('bay xong thì hồ phủ kín màn hình, không hở mép', () => {
    document.body.innerHTML = '<div id="mo"></div>';
    moTrang('/lich');
    chayBoot();
    new Function(readFileSync('public/mo-canh.js', 'utf8'))();
    const m = window.NhipMo!;
    for (const [w, h] of [[390, 844], [1440, 900]] as const) {
      const c = m.oCua(m.boCuc(w, h), m.QUA);
      expect(c.X).toBeCloseTo(w / 2, 3);
      expect(c.Y).toBeCloseTo(h / 2, 3);
      expect(c.s).toBeCloseTo(1.05, 2);
    }
  });

  it('trang không có hồ thì màn mở app vẫn tự hết', async () => {
    document.body.innerHTML = '<div id="mo"></div>';
    const { dangMo, moMan } = await import('./moCanh');
    expect(dangMo()).toBe(true);
    moMan();
    await vi.waitFor(() => expect(dangMo()).toBe(false), { timeout: 3000 });
  });
});

describe('cảnh mở không bị cụt', () => {
  const html = readFileSync('index.html', 'utf8');
  const ve = readFileSync('public/mo-canh.js', 'utf8');
  it('nền chờ chỉ gỡ lúc bay, và nằm dưới hai khung vẽ', () => {
    expect(html).toContain('#mo.bay{background:none}');
    expect(html).not.toContain('#mo.ve');
    expect(html.indexOf('class="mo-chu"')).toBeLessThan(html.indexOf('<canvas></canvas><canvas></canvas>'));
    expect(ve).toMatch(/m\.k === 'bay'\) \{[^}]*classList\.add\('bay'\)/);
  });
  it('trang và service worker gọi cùng một bản mã cảnh mở', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    for (const t of ['mo-canh', 'boot-sky']) {
      const v = html.match(new RegExp(`/${t}\\.js\\?v=\\w+`))?.[0];
      expect(v).toBeTruthy();
      expect(sw).toContain(`'${v}'`);
    }
  });
});
