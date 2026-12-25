import { useState } from 'react';
import { TEN_TOI_MAX } from '../../lib/phong';
import { useAuth } from '../../store/auth';
import { useStore } from '../../store/store';

export const LOI_MANG = 'Chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.';

/** Tên gợi sẵn: tên gọi trong app, cắt vừa ô. */
export function useTenToi(): [string, (v: string) => void] {
  const dat = useStore((s) => s.data.settings.displayName);
  const hoSo = useAuth((s) => s.profile?.displayName);
  return useState(() => (dat?.trim() || hoSo?.trim() || '').slice(0, TEN_TOI_MAX).trim());
}

export function useGui(gui: () => Promise<string>, xong?: () => void) {
  const [dang, setDang] = useState(false);
  const [loi, setLoi] = useState('');
  const chay = async () => {
    if (dang) return;
    setDang(true);
    setLoi('');
    const r = await gui();
    setDang(false);
    if (r === 'ok') xong?.();
    else setLoi(r === 'loi' || r === 'chuaMo' ? LOI_MANG : r);
  };
  return { dang, loi, chay };
}

export const OTen = ({ ten, onTen, focus }: { ten: string; onTen: (v: string) => void; focus?: boolean }) => (
  <label>
    Tên hiện trong phòng
    <input value={ten} onChange={(e) => onTen(e.target.value)} maxLength={TEN_TOI_MAX} required autoComplete="off" autoFocus={focus} />
  </label>
);
