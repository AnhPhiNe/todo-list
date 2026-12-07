import { Fragment, Suspense, lazy, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BootSplash } from './components/BootSplash';
import { GuestImportPrompt } from './components/GuestImportPrompt';
import { AppBadge } from './components/AppBadge';
import { PwaUpdateBanner, ReminderEngine } from './components/ReminderEngine';
import { initAuthAndSync } from './lib/cloudSync';
import { warmAgent } from './lib/agentClient';
import { hasConsent } from './lib/agentConsent';
import { ChunkBoundary, whenIdle } from './lib/lazyRoute';
import { prefetchWhenIdle } from './lib/routeChunks';
import { warmFonts } from './lib/fontWarmup';
import { MOBILE_Q, useMedia } from './lib/useMedia';
import { useAuth } from './store/auth';
import { useClock } from './lib/useClock';
import { useStore } from './store/store';
import { restoreGoogleCalendar } from './lib/googleCalendar';

// Mỗi thiết bị chỉ tải nhánh giao diện của mình
const DesktopRoutes = lazy(() => import('./DesktopRoutes').then((m) => ({ default: m.DesktopRoutes })));
const MobileRoutes = lazy(() => import('./mobile/MobileRoutes').then((m) => ({ default: m.MobileRoutes })));
const LinkedTaskEditor = lazy(() => import('./components/LinkedTaskEditor'));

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
  const [params] = useSearchParams();
  const ready = useAuth((s) => s.ready);
  const scope = useAuth((s) => s.user?.id ?? 'guest');
  const session = useAuth((s) => s.session);
  const signedIn = useAuth((s) => Boolean(s.user));
  useEffect(() => {
    if (ready) restoreGoogleCalendar(session);
  }, [ready, session]);
  // tải trước các trang còn lại khi rảnh, để chuyển trang không khựng
  useEffect(() => {
    if (!ready) return;
    return prefetchWhenIdle(isMobile);
  }, [ready, isMobile]);
  // tải sẵn phông khi rảnh: trang mở lần đầu không phải dàn lại chữ khi phông về muộn
  useEffect(() => {
    if (!ready) return;
    return warmFonts();
  }, [ready]);
  // đánh thức máy chủ Trợ lý khi rảnh nếu người dùng đã đăng nhập hoặc đã bật Trợ lý (warmAgent tự chặn gọi lặp)
  useEffect(() => {
    if (!ready || !(signedIn || hasConsent())) return;
    return whenIdle(warmAgent);
  }, [ready, signedIn]);
  if (!ready) return <BootSplash />;
  return (
    <Fragment key={scope}>
      <RepeatClock />
      <ReminderEngine />
      <AppBadge />
      <PwaUpdateBanner />
      <GuestImportPrompt />
      <ChunkBoundary>
        <Suspense fallback={<BootSplash />}>{isMobile ? <MobileRoutes /> : <DesktopRoutes />}</Suspense>
        {params.has('editTask') && <Suspense fallback={null}><LinkedTaskEditor mobile={isMobile} /></Suspense>}
      </ChunkBoundary>
    </Fragment>
  );
}
