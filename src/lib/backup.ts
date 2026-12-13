import type { AppData } from '../store/types';
import { today } from './time';

/** Tải dữ liệu xuống máy thành tệp JSON, cùng định dạng mà Cài đặt › Nhập từ tệp đọc được. */
export function downloadBackup(snapshot: AppData, suffix = '') {
  const blob = new Blob([JSON.stringify({ app: 'nhip', version: 1, data: snapshot }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nhip-sao-luu${suffix}-${today()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
