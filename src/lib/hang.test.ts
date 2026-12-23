import { beforeEach, describe, expect, it } from 'vitest';
import { seedData } from '../store/seed';
import type { AppData, HangSettings } from '../store/types';
import { mergeCloudData } from './cloudMerge';
import { DANH_NGON, cauKeTiep } from './danhNgon';
import { conBaoNhieu, docGio, hangCua, phienThem, phutHang, viTri } from './hang';

const phien = (id: string, date: string, minutes: number) => ({ id, date, start: 0, minutes, title: '', labelId: 'canhan' });

describe('tính hạng', () => {
  it('bỏ phiên mẫu, phiên dưới 10 phút, mỗi ngày tối đa 10 giờ', () => {
    expect(phutHang([phien('f1', '2026-12-01', 50), phien('fh3-1', '2026-12-01', 50), phien('fmabc12', '2026-12-01', 9)])).toBe(0);
    expect(phutHang([phien('fa', '2026-12-01', 10), phien('fb', '2026-12-02', 25)])).toBe(35);
    expect(phutHang([phien('fa', '2026-12-01', 500), phien('fb', '2026-12-01', 500), phien('fc', '2026-12-02', 30)])).toBe(630);
  });

  it('đúng mốc hạng và sao', () => {
    expect(viTri(0)).toMatchObject({ b: 0, sao: 1, toiSao: 200, toiHang: 600 });
    expect(viTri(199).sao).toBe(1);
    expect(viTri(200).sao).toBe(2);
    expect(viTri(400).sao).toBe(3);
    expect(viTri(599).b).toBe(0);
    expect(viTri(600)).toMatchObject({ b: 1, sao: 1 });
    expect(viTri(1000 * 60)).toMatchObject({ b: 7, sao: 1, toiHang: 0 });
    expect(viTri(5000 * 60)).toMatchObject({ b: 7, sao: 3, f: 1, toiSao: 0, toiHang: 0 });
  });

  it('không tụt dưới hạng từng đạt, và vẫn đếm đúng phần còn thiếu', () => {
    expect(viTri(100, 2)).toMatchObject({ b: 2, sao: 1, f: 0, toiHang: 80 * 60 - 100 });
  });

  it('báo hạng mới khi chưa xem cảnh, xem rồi thì thôi', () => {
    const focus = Array.from({ length: 11 }, (_, i) => phien('fz' + i, `2026-12-${10 + i}`, 60));
    const d = (hang?: HangSettings) => ({ focus, settings: { focusGoalMinutes: 60, hang } }) as unknown as AppData;
    expect(hangCua(d())).toMatchObject({ b: 1, moi: true });
    expect(hangCua(d({ cao: 1 }))).toMatchObject({ b: 1, moi: false });
  });

  it('nhận ra phiên đem lại sao mới, và ngày đã chạm trần', () => {
    const d = (m: number) => ({ focus: [phien('fa', '2026-12-01', 180), phien('fb', '2026-12-02', m)], settings: {} }) as unknown as AppData;
    expect(phienThem(d(25), 'fb')).toEqual({ themSao: true, chamTran: false });
    expect(phienThem(d(15), 'fb').themSao).toBe(false);
    expect(phienThem(d(600), 'fb')).toEqual({ themSao: false, chamTran: true }); // lên hạng, không phải thêm sao
  });

  it('đọc giờ gọn', () => {
    expect([docGio(45), docGio(60), docGio(200), docGio(601), docGio(60000)]).toEqual(['45 phút', '1 giờ', '3 giờ 20 phút', '11 giờ', '1.000 giờ']);
    expect(conBaoNhieu(viTri(550))).toBe('còn 50 phút lên Đồng');
  });
});

describe('đồng bộ hạng', () => {
  const co = (hang?: HangSettings): AppData => {
    const d = seedData('2026-12-20');
    return { ...d, settings: { ...d.settings, hang } };
  };
  it('lấy hạng cao hơn, không hỏi người dùng', () => {
    const m = mergeCloudData(co({ cao: 1 }), co({ cao: 2 }), co({ cao: 3 }));
    expect(m?.conflicts).toEqual([]);
    expect(m?.data.settings.hang?.cao).toBe(3);
  });
  it('công tắc ẩn theo bên vừa đổi', () => {
    expect(mergeCloudData(co({ cao: 1 }), co({ cao: 1, tat: true }), co({ cao: 2 }))?.data.settings.hang).toMatchObject({ cao: 2, tat: true });
    expect(mergeCloudData(co({ cao: 1, tat: true }), co({ cao: 1, tat: true }), co({ cao: 1, tat: false }))?.data.settings.hang?.tat).toBe(false);
  });
  it('hai bên chưa có hạng thì không thêm gì', () => {
    expect(mergeCloudData(co(), co(), co())?.data.settings).not.toHaveProperty('hang');
  });
});

describe('danh ngôn', () => {
  beforeEach(() => localStorage.clear());
  it('đi hết 57 câu rồi mới lặp', () => {
    const da = new Set(DANH_NGON.map(() => cauKeTiep()));
    expect(da.size).toBe(DANH_NGON.length);
  });
});
