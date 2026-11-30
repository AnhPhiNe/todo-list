import { Fragment, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PwaUpdateBanner, ReminderEngine } from './components/ReminderEngine';
import { initAuthAndSync } from './lib/cloudSync';
import { MOBILE_Q, useMedia } from './lib/useMedia';
import { MobileRoutes } from './mobile/MobileRoutes';
import { AssistantPage } from './pages/AssistantPage';
import { FocusPage } from './pages/FocusPage';
import { GoalsPage } from './pages/GoalsPage';
import { HabitsPage } from './pages/HabitsPage';
import { InboxPage } from './pages/InboxPage';
import { JournalPage } from './pages/JournalPage';
import { LichPage } from './pages/LichPage';
import { PlansPage } from './pages/PlansPage';
import { StatsPage } from './pages/StatsPage';
import { TodayPage } from './pages/TodayPage';
import { useAuth } from './store/auth';
import { useClock } from './lib/useClock';
import { useStore } from './store/store';
import { restoreGoogleCalendar } from './lib/googleCalendar';

function RepeatClock() {
  const { today } = useClock();
  const series = useStore((s) => s.data.taskSeries);
  useEffect(() => {
    if (series?.length) useStore.getState().refreshRepeats(today);
  }, [series, today]);
  return null;
}

export function App() {
  useEffect(() => {
    initAuthAndSync();
  }, []);
  const isMobile = useMedia(MOBILE_Q);
  const ready = useAuth((s) => s.ready);
  const scope = useAuth((s) => s.user?.id ?? 'guest');
  const session = useAuth((s) => s.session);
  useEffect(() => {
    if (ready) restoreGoogleCalendar(session);
  }, [ready, session]);
  if (!ready) return <main className="workspace-loading" role="status">Đang mở Nhịp…</main>;
  return (
    <Fragment key={scope}>
      <RepeatClock />
      <ReminderEngine />
      <PwaUpdateBanner />
      {isMobile ? <MobileRoutes /> : (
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
            <Route path="/tro-ly" element={<AssistantPage />} />
            <Route path="/goi" element={<PlansPage />} />
            <Route path="*" element={<Navigate to="/hom-nay" replace />} />
          </Route>
        </Routes>
      )}
    </Fragment>
  );
}
