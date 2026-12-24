import { describe, expect, it } from 'vitest';
import { AO, CO, KINH, LOAI, MU, docNhanVat, ghiNhanVat, nhanVatSan, ngauNhien } from './nhanVat';

describe('nhân vật phòng học', () => {
  it('ghi rồi đọc ra đúng bộ cũ; món lạ về mặc định; chuỗi hỏng thì bỏ', () => {
    const n = docNhanVat('meo,xam,la,do,ram,khan,mua,reu')!;
    expect(ghiNhanVat(n)).toBe('meo,xam,la,do,ram,khan,mua,reu');
    expect(docNhanVat('rong,xam,toString,do,ram,khan,mua,reu')).toMatchObject({ loai: 'vit', long: 'xam', doi: 'khong' });
    for (const v of [null, 5, '', 'meo,xam']) expect(docNhanVat(v)).toBeNull();
  });
  it('chưa chọn thì cùng một người luôn ra một con', () => {
    expect(nhanVatSan('abc')).toEqual(nhanVatSan('abc'));
    expect(new Set(Array.from({ length: 60 }, (_, i) => nhanVatSan(`u${i * 7919}`).loai)).size).toBe(4);
  });
  it('ngẫu nhiên: giữ con vật, mũ khác lần trước, áo không trùng màu khăn, món nào cũng có thật', () => {
    let n = nhanVatSan('x');
    const loai = n.loai;
    for (let i = 0; i < 300; i++) {
      const m = ngauNhien(n);
      expect(m.loai).toBe(loai);
      expect(m.doi).not.toBe(n.doi);
      expect(m.mau).not.toBe(m.vai);
      expect([m.loai in LOAI, m.doi in MU, m.kinh in KINH, m.co in CO, m.ao in AO]).toEqual([true, true, true, true, true]);
      n = m;
    }
  });
});
