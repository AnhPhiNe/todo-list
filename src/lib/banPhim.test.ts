import { batBanPhim, useBanPhim } from './banPhim';

describe('banPhim: bàn phím phủ lên trang, không co trang', () => {
  it('nhận độ cao từ app Android, biết ô đang gõ nằm trên trang hay trong bảng, tắt thì dọn sạch', () => {
    document.body.innerHTML = '<textarea id="a"></textarea><div class="m-sheet-surface"><input id="b"></div>';
    const tat = batBanPhim();
    const tat2 = batBanPhim();
    const root = document.documentElement;
    document.getElementById('a')!.focus();
    window.__nhipPhim!(330);
    expect(root.style.getPropertyValue('--kb')).toBe('330px');
    expect(root.dataset.phim).toBe('trang');
    document.getElementById('b')!.focus();
    expect(useBanPhim.getState().phim).toBe('bang');
    window.__nhipPhim!(0);
    expect(root.dataset.phim).toBeUndefined();
    tat();
    expect(window.__nhipPhim).toBeDefined();
    tat2();
    tat2();
    expect(root.style.getPropertyValue('--kb')).toBe('');
    expect(window.__nhipPhim).toBeUndefined();
  });
});
