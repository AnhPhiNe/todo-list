import { describe, expect, it } from 'vitest';
import { settingsSchema } from '../store/types';
import { CANH_MAC_DINH, canhDaChon, canhGhiDe, canhHienTai, canhTheoGio, duongTranh, ghiCanh, hieuUngCuaSettings } from './canh';

const h = (hh: number, mm = 0) => hh * 60 + mm;

describe('canhTheoGio', () => {
  it.each([
    [h(4, 59), 'night'],
    [h(5), 'dawn'],
    [h(7, 59), 'dawn'],
    [h(8), 'day'],
    [h(15, 59), 'day'],
    [h(16), 'sunset'],
    [h(18, 59), 'sunset'],
    [h(19), 'night'],
    [h(0), 'night'],
    [h(23, 59), 'night'],
  ])('%i phút là %s', (phut, canh) => {
    expect(canhTheoGio(phut)).toBe(canh);
  });

  it('không bao giờ tự chọn cảnh mưa', () => {
    for (let m = 0; m < 1440; m++) expect(canhTheoGio(m)).not.toBe('rain');
  });
});

describe('canhHienTai', () => {
  it("'auto' thì theo giờ, chưa từng chọn thì Mùa đông", () => {
    expect(canhHienTai({ canh: 'auto' }, h(9))).toBe('day');
    expect(canhHienTai({ canh: 'auto' }, h(20))).toBe('night');
    expect(canhHienTai({}, h(20))).toBe(CANH_MAC_DINH);
    expect(canhHienTai(undefined, h(6))).toBe('snow');
  });

  it('chọn tay thì giữ nguyên, kể cả khi qua mốc giờ', () => {
    expect(canhHienTai({ canh: 'sunset' }, h(3))).toBe('sunset');
    expect(canhHienTai({ canh: 'night' }, h(12))).toBe('night');
  });

  it('cảnh mưa chỉ có khi chọn tay', () => {
    expect(canhHienTai({ canh: 'rain' }, h(10))).toBe('rain');
    expect(canhHienTai({ canh: 'rain' }, h(22))).toBe('rain');
  });
});

describe('dữ liệu cũ không có canh và hieuUng', () => {
  it('mở bình thường, mặc định là Mùa đông và full', () => {
    const cu = settingsSchema.parse({ glass: 'canbang', focusGoalMinutes: 120 });
    expect(cu.canh).toBeUndefined();
    expect(cu.hieuUng).toBeUndefined();
    expect(canhHienTai(cu, h(13))).toBe('snow');
    expect(hieuUngCuaSettings(cu)).toBe('full');
  });

  it('nhận giá trị mới và bỏ qua giá trị lạ về mặc định', () => {
    const moi = settingsSchema.parse({ glass: 'x', focusGoalMinutes: 60, canh: 'rain', hieuUng: 'off' });
    expect(moi.canh).toBe('rain');
    expect(hieuUngCuaSettings(moi)).toBe('off');
    expect(hieuUngCuaSettings({ hieuUng: 'full' })).toBe('full');
    expect(canhHienTai({ canh: 'bat-ky' as never }, h(9))).toBe('day');
    expect(hieuUngCuaSettings({ hieuUng: 'bat-ky' as never })).toBe('full');
  });
});

describe('canhGhiDe và đường tranh', () => {
  it('?canh= ghi đè ở bản chạy thử, giá trị lạ bị bỏ qua', () => {
    expect(canhGhiDe('?canh=rain')).toBe('rain');
    expect(canhGhiDe('?canh=xyz')).toBeNull();
    expect(canhGhiDe('')).toBeNull();
  });

  it('đường tranh theo cảnh và độ rộng', () => {
    expect(duongTranh('night', 900)).toBe('/canh/night-900.webp');
    expect(duongTranh('dawn', 1600)).toBe('/canh/dawn-1600.webp');
  });
});

describe('Mùa đông', () => {
  it('lưu bằng giá trị mà bản app cũ đọc được, bản mới đọc lại đúng Mùa đông', () => {
    const luu = settingsSchema.parse({ glass: 'x', focusGoalMinutes: 60, ...ghiCanh('snow') });
    expect(['auto', 'dawn', 'day', 'sunset', 'rain', 'night']).toContain(luu.canh);
    expect(canhDaChon(luu)).toBe('snow');
    expect(canhHienTai(luu, h(22))).toBe('snow');
  });

  it('đổi sang cảnh khác thì không còn dấu Mùa đông', () => {
    const cu = { ...ghiCanh('snow'), ...ghiCanh('rain') };
    expect(canhDaChon(cu)).toBe('rain');
    expect(canhDaChon({ ...ghiCanh('snow'), ...ghiCanh('auto') })).toBe('auto');
  });

  it('máy cũ đổi cảnh mà để sót dấu thì theo cảnh máy cũ chọn', () => {
    expect(canhDaChon({ canh: 'night', canhDong: true })).toBe('night');
  });

  it('không bao giờ tự hiện theo giờ', () => {
    for (let m = 0; m < 1440; m += 10) expect(canhTheoGio(m)).not.toBe('snow');
  });
});
