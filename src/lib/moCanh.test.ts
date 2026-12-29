import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CANH_MAC_DINH, canhTheoGio } from './canh';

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
    chayBoot();
    expect(goc().dataset.moCanh).toBe(CANH_MAC_DINH); // chưa từng chọn cảnh
    localStorage.setItem('nhip-canh', 'auto');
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
    expect(kieu('/lich')).toBe('ngan');
    expect(kieu('/hop-viec?n=1')).toBe('ngan');
    expect(kieu('/lich#vao')).toBe('thang');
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
      // hình đứng yên của trang khác Hôm nay: vịt ở đúng chỗ nó dừng bơi
      expect(px('--mo-z')).toBeCloseTo(b.z, 0);
      expect(px('--mo-vx')).toBeCloseTo(b.X1 - (27.5 / 64) * b.z, 0);
      expect(px('--mo-vy')).toBeCloseTo(b.NY - (47 / 64) * b.z, 0);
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

it('bay với tấm chụp thì hồ và tấm chụp không cùng ẩn', () => {
  const css = readFileSync('src/components/ho/ho.css', 'utf8');
  expect(css).toMatch(/\.ho\[data-anh\] :is\(([^)]*)\)\{visibility:hidden\}/);
  expect(css.match(/\.ho\[data-anh\] :is\(([^)]*)\)/)![1]).not.toContain('ho-anh');
  // tranh tĩnh chỉ ẩn khi hồ động đã sẵn, mất card hình thì data-san cũng mất và tranh hiện lại
  expect(css).not.toMatch(/\.ho :is\(\.ho-tranh[^{]*\{visibility:hidden/);
});

describe('giấu trang lúc vịt bơi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    goc().className = '';
    document.body.innerHTML = '';
  });
  const mo = async (cham: boolean, kieu: string) => {
    vi.resetModules();
    goc().className = '';
    document.body.innerHTML = '<div id="mo"></div>';
    goc().dataset.mo = kieu;
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: cham && q.includes('coarse') }));
    return import('./moCanh');
  };

  it('điện thoại ở Hôm nay thì giấu, bỏ màn mở app là hiện lại', async () => {
    const { boMan } = await mo(true, 'du');
    expect(goc().classList.contains('mo-giau')).toBe(true);
    boMan();
    expect(goc().classList.contains('mo-giau')).toBe(false);
  });

  it('máy tính và trang khác thì không giấu; màn mở app mất kiểu gì thì trang cũng hiện', async () => {
    await mo(false, 'du');
    expect(goc().classList.contains('mo-giau')).toBe(false);
    await mo(true, 'ngan');
    expect(goc().classList.contains('mo-giau')).toBe(false);
    expect(readFileSync('src/components/ho/ho.css', 'utf8')).toContain('html.mo-giau:has(#mo) #root');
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
  it('vào thẳng (mở từ thông báo): chữ và vịt cùng hiện khi hình vịt đã có, hụt hình thì vẫn hiện chữ', () => {
    const anh: { src: string; onload?: () => void; onerror?: () => void }[] = [];
    vi.stubGlobal('Image', class { src = ''; constructor() { anh.push(this as never); } });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    localStorage.setItem('nhip-canh', 'rain');
    localStorage.setItem('nhip-welcomed', '1');
    for (const tin of ['onload', 'onerror'] as const) {
      goc().classList.remove('mo-du');
      moTrang('/lich#vao');
      chayBoot();
      expect(goc()).not.toHaveClass('mo-du');
      expect(anh.at(-1)!.src).toBe('/mo/vit-rain.webp?v=2');
      anh.at(-1)![tin]!();
      expect(goc()).toHaveClass('mo-du');
    }
    vi.unstubAllGlobals();
    localStorage.clear();
    goc().classList.remove('mo-du');
    expect(html).toContain('[data-mo=thang].mo-du :is(.mo-chu,.mo-vit){opacity:1}');
  });
  it('bản gọn dừng trước mốc bay, không khoét ô cửa', () => {
    document.body.innerHTML = '<div id="mo"></div>';
    moTrang('/lich');
    chayBoot();
    new Function(ve)();
    const m = window.NhipMo as unknown as { XONG: number; BAY: number };
    expect(m.XONG).toBeLessThan(m.BAY);
  });
  it.each(['du', 'ngan'])('kiểu %s mà không có hồ để bay vào: chạy hết cảnh rồi mới tan, chạm lỡ tay lúc đầu không tính', async (kieu) => {
    vi.resetModules();
    document.body.innerHTML = '<div id="mo"></div>';
    goc().dataset.mo = kieu;
    const gon = vi.fn();
    const gia = { LO_TAY: 0.8, trang: 'hien', khi: null as null | ((t: string) => void), phimQua: () => true, san: vi.fn(), gon, dung: vi.fn() };
    window.NhipMo = gia as never;
    const { dangMo, moMan } = await import('./moCanh');
    moMan();
    await vi.waitFor(() => expect(gon).toHaveBeenCalled(), { timeout: 3000 });
    document.getElementById('mo')!.dispatchEvent(new Event('pointerdown'));
    expect(dangMo()).toBe(true);
    gia.khi!('xong');
    await vi.waitFor(() => expect(dangMo()).toBe(false), { timeout: 1500 });
    delete window.NhipMo;
    delete goc().dataset.mo;
  });
  describe('điện thoại: hồ dựng rải theo cảnh mở', () => {
    const dung = async () => {
      vi.resetModules();
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      document.body.innerHTML = '<div id="mo"></div><div class="ho" data-trang="nay"><img class="ho-tranh"><canvas class="ho-gl"></canvas></div>';
      goc().dataset.mo = 'du';
      const gia = { LO_TAY: 0.8, trang: 'hien', khi: null, khiBen: null as null | ((t: 'noi' | 'voi') => void), phimQua: () => true, san: vi.fn(), gon: vi.fn(), dung: vi.fn() };
      window.NhipMo = gia as never;
      const mo = await import('./moCanh');
      const { hoSan } = await import('./moMan');
      mo.moMan();
      await vi.waitFor(() => expect(gia.khiBen).toBeTruthy());
      return { gia, mo, hoSan };
    };
    afterEach(() => {
      delete window.NhipMo;
      delete goc().dataset.mo;
    });
    const cho = (ms: number) => new Promise((r) => setTimeout(r, ms));

    it('vịt đang bơi thì chưa làm phần nặng, tới nơi mới làm; hồ xong vịt mới đi tiếp', async () => {
      const { gia, mo, hoSan } = await dung();
      const nang = vi.fn();
      void mo.doiVitToiNoi().then(nang);
      await mo.nhuongVit();
      await cho(60);
      expect(nang).not.toHaveBeenCalled();
      gia.khiBen!('noi');
      await cho(20);
      expect(nang).toHaveBeenCalled();
      expect(gia.san).not.toHaveBeenCalled();
      hoSan();
      await vi.waitFor(() => expect(gia.san).toHaveBeenCalled(), { timeout: 1200 });
    });

    it('hồ mãi không xong thì vịt vẫn đi tiếp, và hồ ngừng động vào card hình', async () => {
      const { gia, mo } = await dung();
      gia.khiBen!('voi');
      await vi.waitFor(() => expect(gia.san).toHaveBeenCalled(), { timeout: 2500 });
      const nap = vi.fn();
      void mo.nhuongVit().then(nap);
      await cho(60);
      expect(nap).not.toHaveBeenCalled();
      mo.boMan();
      await cho(20);
      expect(nap).toHaveBeenCalled();
    });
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
