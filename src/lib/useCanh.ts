import { useEffect } from 'react';
import { useStore } from '../store/store';
import { canhDaChon, canhGhiDe, canhTheoGio, isCanh, type Canh } from './canh';
import { useClock } from './useClock';

/** Cảnh đang dùng, chỉ xem, không đặt gì lên trang. */
export function useCanhXem(): Canh {
  const { now } = useClock();
  const chon = useStore((s) => canhDaChon(s.data.settings));
  return canhGhiDe() ?? (isCanh(chon) ? chon : canhTheoGio(now));
}

/**
 * Cảnh đang dùng, tự đổi khi qua mốc giờ. Đặt `data-canh` lên <html> (token màu theo cảnh nằm ở styles/canh.css).
 * `data-night` vẫn được giữ cho CSS cũ: bật khi cảnh là đêm. Riêng trang Hôm nay, `data-night` do engine cũ tự đặt nên `giuNight` = false.
 */
export function useCanh({ giuNight = true }: { giuNight?: boolean } = {}): Canh {
  const canh = useCanhXem();
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.canh = canh;
    if (!giuNight) return;
    if (canh === 'night') root.dataset.night = '1';
    else delete root.dataset.night;
  }, [canh, giuNight]);
  return canh;
}
