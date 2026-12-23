import { useEffect } from 'react';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { guiPhien, quenBang, taiToi, useXepHang } from '../store/xepHang';

const GOP_MS = 1500;

/** Đã tham gia bảng xếp hạng thì gửi giờ học mỗi khi có phiên mới, ở mọi trang. Chưa tham gia thì chỉ hỏi một lần rồi thôi. */
export function XepHangDongBo() {
  const user = useAuth((s) => s.user?.id);
  const gia = useXepHang((s) => s.gia);
  const thamGia = useXepHang((s) => !!s.toi?.joined && !s.toi.banned);
  const focus = useStore((s) => s.data.focus);
  const hang = useStore((s) => s.data.settings.hang);
  const dung = !!user || gia;

  // bản chạy thử: ?xephang=co (hoặc chua, top, it, vang, doi, cam, admin) bật bảng giả, ?xephang=0 tắt; bản dựng thật không có đoạn này
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const moi = new URLSearchParams(window.location.search).get('xephang');
    if (moi !== null) sessionStorage.setItem('xephang', moi);
    const kieu = sessionStorage.getItem('xephang') ?? '0';
    if (kieu !== '0') void import('../lib/xepHangGia').then((m) => m.batBangGia(kieu));
  }, []);

  useEffect(() => {
    if (!dung) return;
    void taiToi();
    return quenBang;
  }, [dung, user]);

  useEffect(() => {
    if (!thamGia) return;
    const id = window.setTimeout(() => void guiPhien(), GOP_MS);
    const lai = () => document.visibilityState === 'visible' && void guiPhien();
    window.addEventListener('online', lai);
    document.addEventListener('visibilitychange', lai);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('online', lai);
      document.removeEventListener('visibilitychange', lai);
    };
  }, [thamGia, focus, hang]);
  return null;
}
