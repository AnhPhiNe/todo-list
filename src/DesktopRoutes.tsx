import { Navigate, Route, Routes } from 'react-router-dom';
import { CloudGate } from './components/CloudGate';
import { Layout } from './components/Layout';
import { PrivacyPolicyPage, TermsPage } from './components/LegalPages';
import { Lazy } from './lib/lazyRoute';
import { desktopPages } from './lib/routeChunks';
import { InboxPage } from './pages/InboxPage';
import { LichPage } from './pages/LichPage';
import { TodayPage } from './pages/TodayPage';

/** Cây giao diện máy tính. Hôm nay, Hộp việc, Lịch nằm sẵn; các trang còn lại tải khi cần. */
export function DesktopRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/hom-nay" replace />} />
        <Route path="/hom-nay" element={<CloudGate full><TodayPage /></CloudGate>} />
        <Route path="/hop-viec" element={<CloudGate><InboxPage /></CloudGate>} />
        <Route path="/lich" element={<CloudGate><LichPage /></CloudGate>} />
        {Object.entries(desktopPages).map(([path, Page]) => (
          <Route key={path} path={path} element={<Lazy page={Page} />} />
        ))}
        <Route path="/chinh-sach-rieng-tu" element={<PrivacyPolicyPage />} />
        <Route path="/dieu-khoan" element={<TermsPage />} />
        <Route path="*" element={<Navigate to="/hom-nay" replace />} />
      </Route>
    </Routes>
  );
}
