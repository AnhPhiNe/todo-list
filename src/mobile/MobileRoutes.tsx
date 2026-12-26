import { DeSauRedirect } from '../lib/DeSauRedirect';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CloudGate } from '../components/CloudGate';
import { PrivacyPolicyPage, TermsPage } from '../components/LegalPages';
import { useGiuTrang } from '../lib/chuyenTrang';
import { Lazy, lazyPage } from '../lib/lazyRoute';
import { mobilePages, phong } from '../lib/routeChunks';
import { MobileCalendar } from './MobileCalendar';
import { MobileInbox } from './MobileInbox';
import { MobileShell } from './MobileShell';
import { MobileToday } from './MobileToday';

/** Trang mẫu component, chỉ có ở bản chạy thử. */
const UiShowcase = import.meta.env.DEV ? lazyPage(() => import('../pages/dev/UiShowcase').then((m) => ({ default: m.UiShowcase }))) : null;

/** Đường dẫn cũ /thong-ke chuyển sang /nhin-lai, giữ nguyên tham số (?r=7&tab=…) và dấu # để liên kết cũ vẫn tới đúng chỗ. */
function OldStats() {
  const { search, hash } = useLocation();
  return <Navigate to={`/nhin-lai${search}${hash}`} replace />;
}

/** Cây giao diện điện thoại. Hôm nay, Hộp việc, Lịch nằm sẵn; các trang còn lại tải khi cần. */
export function MobileRoutes() {
  const cho = useGiuTrang(true);
  return (
    <Routes location={cho}>
      <Route element={<MobileShell />}>
        <Route index element={<Navigate to="/hom-nay" replace />} />
        <Route path="/hom-nay" element={<CloudGate full><MobileToday /></CloudGate>} />
        <Route path="/hop-viec" element={<CloudGate><MobileInbox /></CloudGate>} />
        <Route path="/lich" element={<CloudGate><MobileCalendar /></CloudGate>} />
        <Route path="/de-sau" element={<DeSauRedirect />} />
        {Object.entries(mobilePages).map(([path, Page]) => (
          <Route key={path} path={path} element={<Lazy page={Page} />} />
        ))}
        <Route path="/phong/:code" element={<Lazy page={phong} />} />
        {UiShowcase && <Route path="/_ui" element={<Lazy page={UiShowcase} />} />}
        <Route path="/chao" element={null} />
        <Route path="/thong-ke" element={<OldStats />} />
        <Route path="/chinh-sach-rieng-tu" element={<PrivacyPolicyPage />} />
        <Route path="/dieu-khoan" element={<TermsPage />} />
        <Route path="*" element={<Navigate to="/hom-nay" replace />} />
      </Route>
    </Routes>
  );
}
