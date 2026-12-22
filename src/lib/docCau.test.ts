import { describe, expect, it } from 'vitest';
import { docMucTieu, docThoiQuen } from './docCau';

describe('đọc câu Thói quen', () => {
  it.each([
    ['Đọc sách 4 buổi một tuần 9h tối', 'Đọc sách', 4, '21:00'],
    ['uống nước mỗi ngày', 'Uống nước', 7, undefined],
    ['Chạy bộ 3 buổi 6h30', 'Chạy bộ', 3, '06:30'],
    ['Đọc sách 21h', 'Đọc sách', undefined, '21:00'],
    ['Thiền lúc 5h, mỗi ngày', 'Thiền', 7, '05:00'],
    ['Học 2h mỗi ngày', 'Học 2h', 7, undefined],
    ['Đánh răng 2 lần mỗi ngày', 'Đánh răng 2 lần', 7, undefined],
    ['Gập bụng 3 lần/tuần', 'Gập bụng', 3, undefined],
    ['Ngủ trưa 1h trưa', 'Ngủ trưa', undefined, '13:00'],
    ['Dậy sớm 99:99', 'Dậy sớm 99:99', undefined, undefined],
    ['Ôn 30 ngày', 'Ôn 30 ngày', undefined, undefined],
  ])('%s', (raw, ten, perWeek, at) => {
    const d = docThoiQuen(raw);
    expect([d.ten, d.perWeek, d.at]).toEqual([ten, perWeek, at]);
  });
});

describe('đọc câu Mục tiêu', () => {
  const td = '2026-12-22';
  it.each([
    ['Đạt TOEIC 900 trong 6 tháng', 'Đạt TOEIC 900', '2027-06-22', 6],
    ['Chạy 5 km sau 8 tuần', 'Chạy 5 km', '2027-02-16', undefined],
    ['Đọc 6 cuốn sách trước 30/6', 'Đọc 6 cuốn sách', '2027-06-30', undefined],
    ['Thi lái xe trước 30/12', 'Thi lái xe', '2026-12-30', undefined],
    ['Tiết kiệm 3 tháng lương', 'Tiết kiệm 3 tháng lương', undefined, undefined],
    ['Học đàn 3 tháng', 'Học đàn', '2027-03-22', 3],
    ['Xong trước 31/2', 'Xong trước 31/2', undefined, undefined],
    ['Đạt TOEIC 900+', 'Đạt TOEIC 900+', undefined, undefined],
  ])('%s', (raw, ten, due, thang) => {
    const d = docMucTieu(raw, td);
    expect([d.ten, d.due, d.thang]).toEqual([ten, due, thang]);
  });
  it('đoạn đã hiểu đúng vị trí trong câu', () => {
    const raw = 'Đạt TOEIC trong 6 tháng';
    const [[a, b]] = docMucTieu(raw, td).doan;
    expect(raw.slice(a, b)).toBe('trong 6 tháng');
  });
});
