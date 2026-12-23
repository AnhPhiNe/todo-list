import { Fragment, Suspense, lazy, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BootSplash } from './components/BootSplash';
import { GuestImportPrompt } from './components/GuestImportPrompt';
import { AppBadge } from './components/AppBadge';
import { PhongDongBo } from './components/PhongDongBo';
import { TheoDoi } from './components/TheoDoi';
import { XepHangDongBo } from './components/XepHangDongBo';
import { PwaUpdateBanner, ReminderEngine } from './components/ReminderEngine';
import { SaveFailBanner } from './components/SaveFailBanner';
import { initAuthAndSync } from './lib/cloudSync';
import { warmAgent } from './lib/agentClient';
import { hasConsent } from './lib/agentConsent';
import { laApp } from './lib/laApp';
import { ChunkBoundary, whenIdle } from './lib/lazyRoute';
import { prefetchWhenIdle } from './lib/routeChunks';
import { MOBILE_Q, useMedia } from './lib/useMedia';
import { useAuth } from './store/auth';
import { useClock } from './lib/useClock';
import { useStore } from './store/store';

// Mỗi thiết bị chỉ tải nhánh giao diện của mình
const DesktopRoutes = lazy(() => import('./DesktopRoutes').then((m) => ({ default: m.DesktopRoutes })));
const MobileRoutes = lazy(() => import('./mobile/MobileRoutes').then((m) => ({ default: m.MobileRoutes })));
const AppMay = lazy(() => import('./components/AppMay')); // chỉ tải trong app Android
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
  const signedIn = useAuth((s) => Boolean(s.user));
  // tải trước các trang còn lại khi rảnh, để chuyển trang không khựng
  useEffect(() => {
    if (!ready) return;
    return prefetchWhenIdle(isMobile);
  }, [ready, isMobile]);
  // đánh thức máy chủ Trợ lý khi rảnh nếu người dùng đã đăng nhập hoặc đã bật Trợ lý (warmAgent tự chặn gọi lặp)
  useEffect(() => {
    if (!ready || !(signedIn || hasConsent())) return;
    return whenIdle(warmAgent);
  }, [ready, signedIn]);
  if (!ready) return <BootSplash />;
  return (
    <ChunkBoundary>
      <Fragment key={scope}>
        <RepeatClock />
        <ReminderEngine />
        {laApp() && <Suspense fallback={null}><AppMay /></Suspense>}
        <AppBadge />
        <PhongDongBo />
        <XepHangDongBo />
        <TheoDoi />
        <PwaUpdateBanner />
        <SaveFailBanner />
        <GuestImportPrompt />
        <ChunkBoundary>
          <Suspense fallback={<BootSplash />}>{isMobile ? <MobileRoutes /> : <DesktopRoutes />}</Suspense>
          {params.has('editTask') && <Suspense fallback={null}><LinkedTaskEditor mobile={isMobile} /></Suspense>}
        </ChunkBoundary>
      </Fragment>
    </ChunkBoundary>
  );
}
