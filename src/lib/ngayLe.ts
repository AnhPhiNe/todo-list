/** Dịp lễ mà chữ Nhịp và cảnh mở app thay đồ. Thêm dịp mới thì sửa cả public/boot-sky.js (test so hai nơi khớp nhau). */
export type Le = 'noel' | 'nammoi';

/** Dịp lễ của một ngày `YYYY-MM-DD`: Noel 20 đến 26/12, Năm mới 31/12 và 1/1. */
export function leNgay(ngay: string): Le | null {
  const d = ngay.slice(5);
  if (d >= '12-20' && d <= '12-26') return 'noel';
  if (d === '12-31' || d === '01-01') return 'nammoi';
  return null;
}
