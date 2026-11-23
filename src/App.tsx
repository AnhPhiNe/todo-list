import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { InboxPage } from './pages/InboxPage';
import { LichPage } from './pages/LichPage';
import { TodayPage } from './pages/TodayPage';
import { Placeholder } from './pages/Placeholder';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/hom-nay" replace />} />
        <Route path="/hom-nay" element={<TodayPage />} />
        <Route path="/hop-viec" element={<InboxPage />} />
        <Route path="/lich" element={<LichPage />} />
        <Route path="/muc-tieu" element={<Placeholder title="Mục tiêu" mockup="16-muc-tieu.html" />} />
        <Route path="/thoi-quen" element={<Placeholder title="Thói quen" mockup="14-thoi-quen.html" />} />
        <Route path="/tap-trung" element={<Placeholder title="Tập trung" mockup="15-tap-trung.html" />} />
        <Route path="/thong-ke" element={<Placeholder title="Thống kê" mockup="17-thong-ke.html" />} />
        <Route path="/nhat-ky" element={<Placeholder title="Nhật ký" mockup="18-nhat-ky.html" />} />
        <Route path="/tro-ly" element={<Placeholder title="Trợ lý Nhịp" mockup="19-tro-ly.html" />} />
        <Route path="*" element={<Navigate to="/hom-nay" replace />} />
      </Route>
    </Routes>
  );
}
