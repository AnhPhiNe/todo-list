import { addDays, type IsoDate } from '../lib/time';
import type { FocusSession } from './types';

/** số giả ngẫu nhiên cố định để dữ liệu mẫu giống nhau mỗi lần */
function rnd(n: number): number {
  const x = Math.sin(n * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Phút tập trung trung bình theo thứ (T2..CN) và giờ bắt đầu ưa thích (giờ vàng buổi sáng). */
const BASE_MIN = [145, 165, 135, 155, 120, 95, 70];
const HOUR_WEIGHTS: Array<[number, number]> = [
  [8, 3], [9, 5], [10, 5], [11, 3], [14, 2], [15, 3], [16, 2], [20, 2], [21, 1],
];
const TITLES: Array<[string, string]> = [
  ['Học tiếng Anh', 'hoc'],
  ['Đọc tài liệu', 'hoc'],
  ['Viết báo cáo', 'viec'],
  ['Sửa lỗi ứng dụng', 'viec'],
  ['Chạy bộ', 'sk'],
  ['Đọc sách', 'canhan'],
];

function pickHour(seed: number): number {
  const total = HOUR_WEIGHTS.reduce((a, [, w]) => a + w, 0);
  let r = rnd(seed) * total;
  for (const [h, w] of HOUR_WEIGHTS) {
    r -= w;
    if (r <= 0) return h;
  }
  return 9;
}

/**
 * Các phiên tập trung của 90 ngày trước hôm nay (không gồm hôm nay), cho dữ liệu mẫu.
 * Phiên 25 phút xếp nối tiếp từ một giờ ưa thích; giờ vàng rơi vào khoảng 9 đến 11 giờ.
 */
export function focusHistory(today: IsoDate, wd: (d: IsoDate) => number): FocusSession[] {
  const out: FocusSession[] = [];
  for (let k = 1; k <= 90; k++) {
    const day = addDays(today, -k);
    const total = Math.round((BASE_MIN[wd(day)] * (0.62 + 0.65 * rnd(k * 1.7))) / 5) * 5;
    const sessions = Math.max(1, Math.round(total / 25));
    let start = pickHour(k * 3) * 60 + Math.floor(rnd(k * 5) * 3) * 10;
    const [title, labelId] = TITLES[Math.floor(rnd(k * 7) * TITLES.length)];
    for (let j = 0; j < sessions; j++) {
      if (start + 25 > 23 * 60) break;
      // sau 2 phiên liền thì nghỉ ngắn, sau 4 thì có thể nhảy sang buổi khác
      out.push({ id: `fh${k}-${j}`, date: day, start, minutes: 25, title, labelId });
      start += 25 + (j % 2 === 1 ? 20 : 5);
      if (j === 3) start = pickHour(k * 11 + 1) * 60;
    }
  }
  return out;
}
