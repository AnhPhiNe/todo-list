import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CO, KINH, LOAI, LONG, MU, AO, VAI, type NhanVat } from '../../lib/nhanVat';
import { catBan, BAT_DEN, anhCua, chuoiDang, lopCua, thieuHinh } from './nhanVatGL';

const khoa = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];

describe('ảnh nhân vật', () => {
  it('món nào trong tủ cũng có hình, và mọi tệp ảnh đều có thật', () => {
    expect(thieuHinh()).toEqual([]);
    const tep = new Set<string>();
    for (const loai of khoa(LOAI))
      for (const doi of khoa(MU))
        for (const co of khoa(CO))
          for (const ao of khoa(AO))
            for (const kinh of khoa(KINH)) {
              const n: NhanVat = { loai, long: khoa(LONG)[0]!, doi, vai: khoa(VAI)[0]!, kinh, co, ao, mau: khoa(VAI)[0]! };
              for (const phan of [0, 1] as const) anhCua(n, phan).forEach((u) => tep.add(u));
            }
    expect([...tep].filter((u) => !existsSync(`public${u}`))).toEqual([]);
  });
  it('mặc theo đúng thứ tự: thân, áo, đồ cổ, kính, mũ', () => {
    expect(lopCua({ loai: 'meo', long: 'xam', doi: 'la', vai: 'do', kinh: 'tron', co: 'khan', ao: 'len', mau: 'reu' })).toEqual(['than2', 'ao.len', 'co.khan', 'kinh.tron', 'mu.la']);
    const vit = { loai: 'vit', long: 'vang', vai: 'do', kinh: 'khong', co: 'khong', ao: 'khong', mau: 'reu' } as const;
    expect([lopCua({ ...vit, doi: 'quyt' })[0], lopCua({ ...vit, doi: 'hoa' })[0]]).toEqual(['than1', 'than0']);
  });
});

describe('cử động', () => {
  it('đang lim dim mà vào học: mở mắt, với tay bật đèn, rồi cúi xuống sách', () => {
    const c = chuoiDang('dung0', 'doc', false);
    expect(c[0]).toBe('dung');
    expect(c.indexOf(BAT_DEN)).toBeGreaterThan(c.indexOf('dung'));
    expect(c.at(-1)).toBe('doc');
  });
  it('đèn sáng sẵn thì không bật lại', () => {
    expect(chuoiDang('nghi', 'doc', true)).not.toContain(BAT_DEN);
  });
  it('dừng giữa chừng thì đi lùi từ đúng dáng đang có', () => {
    expect(chuoiDang('nghi2', 'lim', false)).toEqual(['nghi1', 'dung', 'dung0']);
  });
});

it('mọi dáng đều có chỗ ngồi tính được, kể cả dáng lim dim', () => {
  for (const d of ['dung', 'lim', 'doc', 'nghi', 'vay', 'den'] as const) expect(catBan(d)).toBeGreaterThan(0.7);
});
