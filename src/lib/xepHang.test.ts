import { describe, expect, it } from 'vitest';
import type { FocusSession } from '../store/types';
import { conNgay, conVuot, docBang, gioPhut, loiTen, phienCanGui, tenNgau, type HangBang } from './xepHang';

const h = (n: number, name: string, score: number, minutes = score, me = false): HangBang => ({ id: name, n, name, rank: 2, score, minutes, me, reported: false });
const f = (id: string, date: string, minutes: number, start = 480): FocusSession => ({ id, date, start, minutes, title: 'Bí mật', labelId: 'hoc' });

describe('bảng xếp hạng', () => {
  it('nói còn bao nhiêu để vượt người trên, không nói số nhỏ hơn 10 phút', () => {
    expect(conVuot('focus', [h(1, 'An', 500), h(2, 'Tôi', 420, 420, true)])).toBe('Còn 1 giờ 21 phút nữa là vượt An');
    expect(conVuot('focus', [h(1, 'An', 423), h(2, 'Tôi', 420, 420, true)])).toBe('Còn 10 phút nữa là vượt An');
    expect(conVuot('steady', [h(1, 'An', 19, 900), h(2, 'Tôi', 18, 400, true)])).toBe('Học thêm 2 ngày nữa là vượt An');
    expect(conVuot('steady', [h(1, 'An', 18, 460), h(2, 'Tôi', 18, 400, true)])).toBe('Còn 1 giờ 1 phút nữa là vượt An');
    expect(conVuot('focus', [h(1, 'Tôi', 420, 420, true)])).toBe('Bạn đang dẫn đầu');
  });

  it('giờ, ngày còn lại', () => {
    expect([gioPhut(0), gioPhut(45), gioPhut(120), gioPhut(2415)]).toEqual(['0 phút', '45 phút', '2 giờ', '40 giờ 15 phút']);
    expect([conNgay('2026-12-21'), conNgay('2026-12-26'), conNgay('2026-12-27')]).toEqual(['còn 7 ngày', 'còn 2 ngày', 'hết hôm nay là xong']);
  });

  it('kiểm tên giống máy chủ', () => {
    for (const t of ['Mèo Ngủ', 'Sao Khuya', 'Đèn Nhỏ 12', 'AN', 'Nguyễn Hữu Đức', '  Mây   Hồng ']) expect(loiTen(t), t).toBe('');
    const sai: Array<[string, string]> = [['a', 'short'], ['zalo 09', 'link'], ['nhip.vn', 'link'], ['Gọi 09123', 'digits'], ['Nhịp App', 'bad'], ['NHỊP', 'bad'], ['Admin', 'bad'], ['Đồ ngu', 'bad'], ['ĐỊT', 'bad'], ['Аdmin', 'chars'], ['🙂🙂', 'chars'], ['12345678901234567', 'long']];
    for (const [t, l] of sai) expect(loiTen(t), t).toBe(l);
    for (let i = 0; i < 60; i++) expect(loiTen(tenNgau())).toBe('');
  });

  it('chỉ gửi giờ và số phút của phiên thật còn thiếu', () => {
    const focus = [f('fh1-0', '2026-12-22', 50), f('fmau1abc', '2026-12-22', 25), f('fngan1ab', '2026-12-22', 9), f('fcu11111', '2026-11-20', 25), f('fcu22222', '2026-12-19', 25), f('fgui1111', '2026-12-21', 25), f('fbot1111', '2026-12-10', 9, 600)];
    const { gui, bo } = phienCanGui(focus, { fgui1111: 25, fbot1111: 30, fhoantac: 25 }, '2026-12-23');
    expect(gui.map((p) => [p.id, p.minutes])).toEqual([['fmau1abc', 25], ['fbot1111', 9]]);
    expect(JSON.stringify(gui)).not.toContain('Bí mật');
    expect(Date.parse(gui[0].to) - Date.parse(gui[0].from)).toBe(25 * 60000);
    expect(bo).toEqual(['fhoantac']);
    // dữ liệu trên máy chưa tải: không xóa nhầm cả bảng
    expect(phienCanGui([], { a: 1, b: 1, c: 1, d: 1 }, '2026-12-23').bo).toEqual([]);
  });

  it('đọc bảng hỏng thì trả null', () => {
    expect(docBang(null)).toBeNull();
    expect(docBang({ rows: 'x' })).toBeNull();
    expect(docBang({ rows: [{ id: 'a', n: 1, name: 'An', score: 5 }], today: '2026-12-23', up: 2 }, 7)?.rows[0]).toMatchObject({ rank: null, me: false, score: 5 });
  });
});
