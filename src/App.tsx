import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { InboxPage } from './pages/InboxPage';
import { FocusPage } from './pages/FocusPage';
import { GoalsPage } from './pages/GoalsPage';
import { HabitsPage } from './pages/HabitsPage';
import { LichPage } from './pages/LichPage';
import { JournalPage } from './pages/JournalPage';
import { StatsPage } from './pages/StatsPage';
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
        <Route path="/muc-tieu" element={<GoalsPage />} />
        <Route path="/thoi-quen" element={<HabitsPage />} />
        <Route path="/tap-trung" element={<FocusPage />} />
        <Route path="/thong-ke" element={<StatsPage />} />
        <Route path="/nhat-ky" element={<JournalPage />} />
        <Route path="/tro-ly" element={<Placeholder title="Trợ lý Nhịp" mockup="19-tro-ly.html" />} />
        <Route path="*" element={<Navigate to="/hom-nay" replace />} />
      </Route>
    </Routes>
  );
}
