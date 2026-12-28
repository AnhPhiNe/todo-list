import { readdirSync, readFileSync } from 'node:fs';
import { batBanPhim, caoPhim, CHO_KB, useBanPhim } from './banPhim';

describe('banPhim: bàn phím phủ lên trang, không co trang', () => {
  it('nhận độ cao từ app Android, biết ô đang gõ nằm trên trang hay trong bảng, tắt thì dọn sạch', () => {
    document.body.innerHTML = '<textarea id="a"></textarea><div class="m-sheet-surface"><input id="b"></div>';
    const tat = batBanPhim();
    const tat2 = batBanPhim();
    const root = document.documentElement;
    document.getElementById('a')!.focus();
    window.__nhipPhim!(330);
    expect(caoPhim()).toBe(330);
    expect(document.head.innerHTML).toContain('{--kb:330px}');
    expect(root.style.getPropertyValue('--kb')).toBe(''); // đặt ở gốc là cả trang phải tính lại kiểu dáng
    expect(root.dataset.phim).toBe('trang');
    document.getElementById('b')!.focus();
    expect(useBanPhim.getState().phim).toBe('bang');
    window.__nhipPhim!(0);
    expect(root.dataset.phim).toBeUndefined();
    tat();
    expect(window.__nhipPhim).toBeDefined();
    tat2();
    tat2();
    expect(caoPhim()).toBe(0);
    expect(document.head.innerHTML).not.toContain('--kb');
    expect(window.__nhipPhim).toBeUndefined();
  });

  it('chỗ nào trong CSS đọc --kb cũng nằm trong danh sách được đặt', () => {
    const tep = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.css'));
    const lop = ['.m-sheet-surface', '.m-feedback-scrim', '.chao', "html[data-phim='trang'] .m-layer", "html[data-phim='trang'] .s3 .det.open"];
    expect(CHO_KB.split(',')).toEqual(lop);
    let dem = 0;
    for (const f of tep)
      for (const m of readFileSync(`src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*var\(--kb/g)) {
        dem++;
        for (const s of m[1]!.split(/,(?![^(]*\))/)) expect(lop.some((l) => s.includes(l)), `${f}: ${s.trim()}`).toBe(true);
      }
    expect(dem).toBeGreaterThan(8);
  });
});
