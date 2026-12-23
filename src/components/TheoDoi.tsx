import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { ghiTrang, guiTheoDoi } from '../store/theoDoi';
import { useCloudLoading } from './CloudGate';

/** Ghi việc dùng app theo ngày để đánh giá sản phẩm. Gửi lúc mở app, lúc rời app và mỗi 5 phút khi đang mở. */
export function TheoDoi() {
  const user = useAuth((s) => s.user?.id);
  const dangTai = useCloudLoading();
  const { pathname } = useLocation();
  useEffect(() => ghiTrang(pathname), [pathname]);
  useEffect(() => {
    if (!user || dangTai) return;
    const gui = () => void guiTheoDoi();
    const dau = window.setTimeout(gui, 4000);
    const deu = window.setInterval(() => document.visibilityState === 'visible' && gui(), 5 * 60_000);
    document.addEventListener('visibilitychange', gui);
    return () => {
      window.clearTimeout(dau);
      window.clearInterval(deu);
      document.removeEventListener('visibilitychange', gui);
    };
  }, [user, dangTai]);
  return null;
}
