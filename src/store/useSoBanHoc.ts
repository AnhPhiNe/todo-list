import { useEffect, useState } from 'react';
import { banDangHoc } from '../lib/phong';
import { usePhong } from './phong';

/** Lối vào phòng học cần gì: có mở chưa, có phòng chưa, mấy bạn đang học (tự lùi khi hết giờ của họ). */
export function useSoBanHoc(): { mo: boolean; phong: boolean; n: number } {
  const { tai, phong } = usePhong();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!phong) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [phong]);
  return { mo: tai !== 'chuaMo', phong: !!phong, n: phong ? banDangHoc(phong, now) : 0 };
}
