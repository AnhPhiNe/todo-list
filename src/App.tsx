import { Fragment, Suspense, lazy, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BootSplash, MoMan } from './components/BootSplash';
import { BieuTuongTab } from './lib/logo';
import { dangMo } from './lib/moCanh';
import { GuestImportPrompt } from './components/GuestImportPrompt';
import { AppBadge } from './components/AppBadge';
import { HopAmThanh, LoaTrongPhong } from './components/am-thanh/AmThanh';
import { PhongDongBo } from './components/PhongDongBo';
import { TheoDoi } from './components/TheoDoi';
import { XepHangDongBo } from './components/XepHangDongBo';
import { PwaUpdateBanner, ReminderEngine } from './components/ReminderEngine';
import { SaveFailBanner } from './components/SaveFailBanner';
import { initAuthAndSync } from './lib/cloudSync';
import { warmAgent } from './lib/agentClient';
import { hasConsent } from './lib/agentConsent';
import { laApp } from './lib/laApp';
import { ngheTiep } from './lib/nhac';
import { namChu } from './lib/namChu';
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

/** Tải trước các trang khác chỉ bắt đầu khi màn mở app đã xong hẳn, để không chen vào lúc hồ đang hiện ra. */
const SAU_KHI_MO = 4500;
/** Tệp của các trang khác thì nhẹ, tải sớm để lần đầu chuyển trang là có ngay. */
const TAI_TRANG_SAU = 1200;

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
  useEffect(() => ngheTiep(), []);
  const isMobile = useMedia(MOBILE_Q);
  const [params] = useSearchParams();
  const ready = useAuth((s) => s.ready);
  const scope = useAuth((s) => s.user?.id ?? 'guest');
  const signedIn = useAuth((s) => Boolean(s.user));
  // tải trước các trang còn lại khi rảnh, để chuyển trang không khựng
  useEffect(() => {
    if (!ready) return;
    const thoi: (() => void)[] = [];
    const hen: number[] = [];
    const doi = (sau: number, lam: () => () => void) => {
      const i = hen.length;
      const chay = () => {
        // mạng chậm, cảnh mở app còn đang đợi tranh hồ: nhường đường truyền
        if (dangMo()) hen[i] = window.setTimeout(chay, 300);
        else thoi.push(lam());
      };
      hen[i] = window.setTimeout(chay, sau);
    };
    doi(TAI_TRANG_SAU, () => prefetchWhenIdle(isMobile));
    doi(SAU_KHI_MO, namChu);
    return () => {
      hen.forEach((h) => window.clearTimeout(h));
      thoi.forEach((f) => f());
    };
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
        <BieuTuongTab />
        <PhongDongBo />
        <XepHangDongBo />
        <TheoDoi />
        <PwaUpdateBanner />
        <SaveFailBanner />
        <GuestImportPrompt />
        <HopAmThanh />
        <LoaTrongPhong />
        <ChunkBoundary>
          <Suspense fallback={<BootSplash />}>{isMobile ? <MobileRoutes /> : <DesktopRoutes />}<MoMan /></Suspense>
          {params.has('editTask') && <Suspense fallback={null}><LinkedTaskEditor mobile={isMobile} /></Suspense>}
        </ChunkBoundary>
      </Fragment>
    </ChunkBoundary>
  );
}
