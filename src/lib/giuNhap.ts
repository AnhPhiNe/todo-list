import { useState } from 'react';
import { useStore } from '../store/store';

/** Phần đang viết dở của các form, giữ trong phiên. `goc` là giá trị ban đầu: bản gốc đã đổi ở nơi khác thì nháp hết giá trị. */
const kho = new Map<string, { goc: string; gt: unknown }>();

/** Bỏ mọi nháp (dùng cho test). */
export const xoaMoiNhap = () => kho.clear();

/**
 * Lỡ chạm ra ngoài hoặc nhấn Esc không làm mất chữ đã gõ trong form.
 * `dau`: giá trị để khởi tạo form (nháp còn giữ, hoặc giá trị gốc). `giu(hienTai)`: gọi khi đóng mà chưa lưu.
 * `bo()`: gọi khi đã lưu hoặc người dùng bấm ✕.
 */
export function useNhap<T>(khoa: string, tinhGoc: () => T): { dau: T; giu: (hienTai: T) => void; bo: () => void } {
  const [{ goc, dau }] = useState(() => {
    const g = tinhGoc();
    const chuoi = JSON.stringify(g);
    const cu = kho.get(khoa);
    return { goc: chuoi, dau: cu && cu.goc === chuoi ? (cu.gt as T) : g };
  });
  return {
    dau,
    giu: (hienTai) => {
      if (JSON.stringify(hienTai) === goc) {
        kho.delete(khoa);
        return;
      }
      kho.set(khoa, { goc, gt: hienTai });
      useStore.getState().say('Đã giữ phần đang viết. Mở lại để viết tiếp.');
    },
    bo: () => void kho.delete(khoa),
  };
}
