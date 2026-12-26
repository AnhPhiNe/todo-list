import { DeSauRedirect } from './lib/DeSauRedirect';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CloudGate } from './components/CloudGate';
import { Layout } from './components/Layout';
import { PrivacyPolicyPage, TermsPage } from './components/LegalPages';
import { useGiuTrang } from './lib/chuyenTrang';
import { Lazy, lazyPage } from './lib/lazyRoute';
import { desktopPages, phong } from './lib/routeChunks';
import { InboxPage } from './pages/InboxPage';
import { LichPage } from './pages/LichPage';
import { TodayPage } from './pages/TodayPage';

/** Trang mẫu component, chỉ có ở bản chạy thử. */
const UiShowcase = import.meta.env.DEV ? lazyPage(() => import('./pages/dev/UiShowcase').then((m) => ({ default: m.UiShowcase }))) : null;

/** Đường dẫn cũ /thong-ke chuyển sang /nhin-lai, giữ nguyên tham số (?r=7&tab=…) và dấu # để liên kết cũ vẫn tới đúng chỗ. */
function OldStats() {
  const { search, hash } = useLocation();
  return <Navigate to={`/nhin-lai${search}${hash}`} replace />;
}

/** Cây giao diện máy tính. Hôm nay, Hộp việc, Lịch nằm sẵn; các trang còn lại tải khi cần. */
export function DesktopRoutes() {
  const cho = useGiuTrang(false);
  return (
    <Routes location={cho}>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/hom-nay" replace />} />
        <Route path="/hom-nay" element={<CloudGate full><TodayPage /></CloudGate>} />
        <Route path="/hop-viec" element={<CloudGate><InboxPage /></CloudGate>} />
        <Route path="/lich" element={<CloudGate><LichPage /></CloudGate>} />
        <Route path="/de-sau" element={<DeSauRedirect />} />
        {Object.entries(desktopPages).map(([path, Page]) => (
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
