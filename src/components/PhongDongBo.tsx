import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useClock } from '../lib/useClock';
import { useAuth } from '../store/auth';
import { guiTrangThai, layLinkCho, quenPhong, taiPhong, usePhong } from '../store/phong';
import { useStore } from '../store/store';
import { theoDoiPhien } from '../store/useFocusRun';

/** Gộp nhiều thay đổi liền nhau (lưu phiên, ghi phút) thành một lần gửi. */
const GOP_MS = 400;
const HOI_LAI_MS = 5 * 60_000;

/**
 * Giữ phòng học đúng với máy này ở mọi trang: vào app thì hỏi phòng, phiên đổi thì báo cho phòng,
 * có mạng hoặc mở lại tab thì hỏi lại. Không ở phòng nào thì không gửi gì.
 */
export function PhongDongBo() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user?.id);
  const gia = usePhong((s) => s.gia);
  const phongId = usePhong((s) => s.phong?.id);
  const focus = useStore((s) => s.data.focus);
  const hang = useStore((s) => s.data.settings.hang);
  const { today } = useClock();
  const dung = !!user || gia;

  // bản chạy thử: ?phongthu=1..8 bật phòng giả, ?phongthu=0 tắt; bản dựng thật không có đoạn này
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const moi = new URLSearchParams(window.location.search).get('phongthu');
    if (moi !== null) sessionStorage.setItem('phongthu', moi);
    // ?phongmo=0..7 người lạ ở phòng mở, ?phongmo=tat là máy chủ chưa bật
    const mo = new URLSearchParams(window.location.search).get('phongmo');
    if (mo !== null) sessionStorage.setItem('phongmo', mo);
    const soMo = mo === 'tat' || sessionStorage.getItem('phongmo') === 'tat' ? null : Number(sessionStorage.getItem('phongmo') ?? 4);
    const n = Number(sessionStorage.getItem('phongthu') ?? 0);
    if (n > 0) void import('../lib/phongGia').then((m) => m.batPhongGia(n, soMo));
  }, []);

  useEffect(() => {
    if (!dung) return;
    // vừa đăng nhập từ link mời: về đúng phòng đó
    const cho = layLinkCho();
    if (cho) navigate(`/phong/${cho}`, { replace: true });
    void taiPhong();
    return quenPhong;
  }, [dung, user, navigate]);

  useEffect(() => {
    if (!phongId) return;
    let hen = 0;
    const gui = (ep = false) => {
      window.clearTimeout(hen);
      hen = window.setTimeout(() => void guiTrangThai(ep), GOP_MS);
    };
    gui();
    const doi = () => gui();
    const lai = () => {
      if (document.visibilityState !== 'visible') return;
      void taiPhong().then(() => gui(true));
    };
    const bo = theoDoiPhien(doi);
    window.addEventListener('online', lai);
    document.addEventListener('visibilitychange', lai);
    const id = window.setInterval(() => document.visibilityState === 'visible' && void taiPhong(), HOI_LAI_MS);
    return () => {
      window.clearTimeout(hen);
      bo();
      window.removeEventListener('online', lai);
      document.removeEventListener('visibilitychange', lai);
      window.clearInterval(id);
    };
  }, [phongId, focus, hang, today]);
  return null;
}
