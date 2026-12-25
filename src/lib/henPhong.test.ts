import { describe, expect, it } from 'vitest';
import { chuNgayHen, dichGio, docGioHen, henVuaToi, lanHen, nhacHen, phongTuMoi } from './henPhong';

const hen = { time: '20:00', days: [1, 3, 5], minutes: 25 };
/** thứ Hai 28/12/2026, 20:00 giờ Việt Nam */
const T2 = Date.parse('2026-12-28T20:00:00+07:00');

describe('hẹn giờ học của phòng', () => {
  it('đọc giờ gõ tay', () => {
    for (const [v, r] of [['20', '20:00'], ['20h', '20:00'], ['8:5', '08:05'], ['20.30', '20:30'], ['7h15', '07:15'], ['24', null], ['12:60', null], ['tối', null], ['', null]] as const) expect(docGioHen(v)).toBe(r);
  });
  it('dịch 15 phút qua nửa đêm', () => {
    expect(dichGio('23:50', 15)).toBe('00:05');
    expect(dichGio('00:05', -15)).toBe('23:50');
  });
  it('một tuần có đúng ba lần, theo giờ Việt Nam', () => {
    expect(lanHen(hen, T2, T2 + 7 * 86400_000).map((x) => (x - T2) / 86400_000)).toEqual([0, 2, 4]);
    // hẹn sáng sớm vẫn đúng thứ dù giờ quốc tế còn là hôm trước
    expect(lanHen({ ...hen, time: '05:00', days: [1] }, T2 - 86400_000, T2)).toEqual([Date.parse('2026-12-28T05:00:00+07:00')]);
  });
  it('thẻ mời hiện từ đúng giờ tới 10 phút sau', () => {
    expect(henVuaToi(hen, T2 - 1)).toBeNull();
    expect(henVuaToi(hen, T2)).toBe(T2);
    expect(henVuaToi(hen, T2 + 9 * 60_000)).toBe(T2);
    expect(henVuaToi(hen, T2 + 11 * 60_000)).toBeNull();
    expect(henVuaToi(null, T2)).toBeNull();
  });
  it('lời nhắc và chữ hiện ở nút', () => {
    expect(nhacHen({ id: 'p', name: 'Ôn thi', hen }, T2)).toHaveLength(3);
    expect(nhacHen({ id: 'p', name: 'Ôn thi', hen: null }, T2)).toEqual([]);
    expect(chuNgayHen([0, 5, 1])).toBe('T2 T6 CN');
    expect(chuNgayHen([0, 1, 2, 3, 4, 5, 6])).toBe('mỗi ngày');
  });
});

it('chỉ màn phòng bạn bè tự mời, các màn phòng khác vẫn phải nhắc giờ hẹn', () => {
  expect(['/phong', '/phong/', '/phong/mo', '/phong/chon', '/phong/ab12cd34ef56', '/hom-nay'].map(phongTuMoi)).toEqual([true, true, false, false, false, false]);
});
