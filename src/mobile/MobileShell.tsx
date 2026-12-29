import { canhDaChon } from '../lib/canh';
import { batBanPhim } from '../lib/banPhim';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from '../components/AuthModal';
import { FeedbackModal } from '../components/FeedbackModal';
import { SceneArt } from '../components/SceneArt';
import { LakeScene, hoTrang } from '../components/ho/LakeScene';
import { SceneFx } from '../components/SceneFx';
import { LakeRipple } from '../components/LakeRipple';
import { useTodayUi } from '../store/todayUi';
import { NutCanh, ScenePanel } from '../components/ScenePanel';
import { Avatar } from '../ui/Avatar';
import { useCanh } from '../lib/useCanh';
import { haptic } from '../lib/useDragMove';
import { SettingsContent, SettingsStatus } from '../components/SettingsModal';
import { NutTat, useVuotTat } from '../ui/tatNhanh';
import { ChaoPage, isWelcomed } from '../pages/ChaoPage';
import { BatDauHost, useGuideStatus } from '../components/BatDauStrip';
import { openGuide } from '../lib/onboarding';
import { BangCai, MoiCai, useCaiApp } from '../components/MoiCai';
import { NhipChu, NhipMark } from '../components/NhipMark';
import { useFocusWatcher } from '../components/useFocusWatcher';
import { askAgent, cancelPending } from '../lib/agentActions';
import { today, fmtDateShort, fmtClock } from '../lib/time';
import { useAssistant } from '../store/assistant';
import { useNhanTroLy } from '../store/baoTroLy';
import { BaoTroLy } from '../components/agent/BaoTroLy';
import { useAuth } from '../store/auth';
import { useManPhong } from '../store/phong';
import { useFeedbackBoot } from '../lib/useFeedbackBoot';
import { unscheduledTasks } from '../lib/agentViews';
import { Duck } from '../components/duck/Duck';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { Icon } from '../components/Icon';
import { NutLoa } from '../components/am-thanh/AmThanh';
import { MIcon, type MIconName } from './MobileIcons';
import { hamChu } from '../lib/hamChu';
import { lazyPage } from '../lib/lazyRoute';
import { sauCanhMo } from '../lib/moCanh';
import { prefetchRoute } from '../lib/routeChunks';
import { foldVi } from '../lib/fold';
import { taskLink } from '../lib/taskLink';
import { pageShowsUnscheduledCount } from '../lib/labels';

const AgentChat = lazyPage(() => import('../components/agent/AgentChat').then((m) => ({ default: m.AgentChat })));
import { MemoryDialog } from '../components/MemoryDialog';
import { useAddSheetOpen } from './MobileAddSheet';
import { TaskForm } from '../components/task-form/TaskForm';
import { useGiuLai } from '../ui/truot';
import { isBarToast, DauLoi, isLoiToast, isWinToast, ToastDem } from '../components/Toast';
import { useAnyDialogOpen } from '../components/useDialogFocus';
import './mobile.css';
import { TrangTroi } from '../components/TrangTroi';
import { GachSong } from '../components/GachSong';
import { useDuongChon } from '../lib/chuyenTrang';
import './mobile-moi.css';
import './man-ngang.css';

const SCENE_PAGES = new Set(['/hop-viec', '/lich']);

const MORE_PATHS = new Set(['/khac', '/tap-trung', '/phong', '/xep-hang', '/thoi-quen', '/muc-tieu', '/nhin-lai', '/nhat-ky', '/gop-y']);
const AI_KEY = 'nhip-da-mo-tro-ly';
const daMoTroLy = () => {
  try {
    return localStorage.getItem(AI_KEY) === '1';
  } catch {
    return false;
  }
};
/** giữ nút Thêm bao lâu thì mở 3 việc nhanh */
const LONG_PRESS_MS = 450;

export interface MobileOutletCtx {
  /** mở tab Tất cả (thay cho Menu cũ, A+ 21/12) */
  openMenu: () => void;
  /** mở bảng Cài đặt */
  openSettings: () => void;
  /** dòng phụ cho tab Tất cả: Cài Nhịp lên điện thoại, Bắt đầu x/4 (chỉ hiện khi cần) */
  khacExtra?: React.ReactNode;
}

export function MobileShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useFocusWatcher();
  useFeedbackBoot();

  const data = useStore((s) => s.data);
  const { v: toast, ra: toastRa } = useGiuLai(useStore((s) => s.toast));
  const vuot = useVuotTat(useStore((s) => s.dismissToast));
  const dialogOpen = useAnyDialogOpen();
  const dismissToast = useStore((s) => s.dismissToast);
  const undo = useStore((s) => s.undo);
  const profile = useAuth((s) => s.profile);

  const panelOpen = useAssistant((s) => s.panelOpen);
  const setPanel = useAssistant((s) => s.setPanel);
  const user = useAuth((s) => s.user);
  // làm xong cả 4 bước thì thôi hiện "Bắt đầu" trong Menu cho gọn
  const guide = useGuideStatus();
  // Menu luôn có lối cài Nhịp khi chưa cài (thẻ mời ở Hôm nay có thể đã bị ẩn hoặc Chrome chưa cho hộp cài)
  const { kieu: installKind, cai } = useCaiApp();

  const [welcomed, setWelcomed] = useState(() => Boolean(useAuth.getState().user) || isWelcomed());
  const moreOpen = false;
  /** giữ nút Thêm: 3 việc hay làm */
  const [quick, setQuick] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const longFired = useRef(false);
  const scrimDown = useRef(false);
  /** bảng Thêm việc dùng chung (mở bằng nút Thêm ở dock hoặc sự kiện nhip:add); `text` là chữ điền sẵn */
  const [add, setAdd] = useState<{ text?: string; today?: boolean } | null>(null);
  const addSheetOpen = useAddSheetOpen((s) => s.open > 0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const moreBtnRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => batBanPhim(), []);

  // Tab ẩn thì tạm dừng mọi chuyển động nền cho đỡ tốn pin
  // chữ của các form dựng sẵn sau khi cảnh mở đã xong, để lần mở đầu không khựng
  useEffect(() => {
    let dung = () => {};
    const huy = sauCanhMo(900, () => (dung = hamChu()));
    return () => {
      huy();
      dung();
    };
  }, []);

  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  useEffect(() => {
    setQuick(false);
  }, [pathname]);

  useEffect(() => {
    if (!toast || toastRa) return;
    const id = setTimeout(dismissToast, 5000);
    return () => clearTimeout(id);
  }, [toast, toastRa, dismissToast]);

  const duongChon = useDuongChon();
  const isToday = pathname.startsWith('/hom-nay');
  const isAiPage = pathname.startsWith('/tro-ly');
  // người mới còn thấy chữ Trợ lý; đã mở một lần thì nhớ mặt biểu tượng, đầu trang gọn lại
  const [quenAi, setQuenAi] = useState(daMoTroLy);
  useEffect(() => {
    if (!isAiPage) return;
    setQuenAi(true);
    try {
      localStorage.setItem(AI_KEY, '1');
    } catch {
      /* không lưu được thì lần sau lại có chữ */
    }
  }, [isAiPage]);
  const nhanAi = useNhanTroLy();
  // trang có nút Cảnh ở đầu trang; Ngắm cảnh nằm trong bảng đó. Hôm nay tự lo hai bảng này trong TodayView.
  const sceneBtns = isToday || SCENE_PAGES.has(pathname);
  const shellScene = !isToday && SCENE_PAGES.has(pathname);
  const inMore = MORE_PATHS.has(duongChon);
  const canh = useCanh();
  // người mới mở link mời thì vào thẳng phòng, chưa qua màn Chào
  const oPhong = pathname.startsWith('/phong');
  const phongKin = useManPhong((s) => s.kin);
  // phòng học phủ kín màn ở ngoài khung này, nên lời báo cũng phải ra ngoài mới thấy được
  const raNgoai = (n: ReactElement) => (oPhong ? createPortal(n, document.body) : n);
  const chao = (!welcomed && !oPhong) || pathname === '/chao';

  // thông báo cập nhật (goi-thong-bao.css) tránh dải đáy của Hôm nay
  useEffect(() => {
    const root = document.documentElement;
    if (isToday) root.dataset.today = '1';
    else delete root.dataset.today;
    return () => {
      delete root.dataset.today;
    };
  }, [isToday]);

  // "Thêm việc" từ trang (nút ở Hôm nay, bảng Lịch hôm nay) dùng chung bảng thêm nhanh của khung
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ text?: string; today?: boolean } | undefined>).detail;
      setAdd({ ...(d?.text ? { text: d.text } : {}), ...(d?.today ? { today: true } : {}) });
    };
    window.addEventListener('nhip:add', on);
    return () => window.removeEventListener('nhip:add', on);
  }, []);
  const setScenePanel = useTodayUi((s) => s.setScenePanel);
  const setNgam = useTodayUi((s) => s.setNgam);
  const ngam = useTodayUi((s) => s.ngam);
  const scenePanel = useTodayUi((s) => s.scenePanel);
  const canhChon = useStore((s) => canhDaChon(s.data.settings));

  // Ngắm cảnh ở Hộp việc, Lịch: ẩn đầu trang, nội dung và thanh dưới; chạm bất kỳ đâu hoặc Esc để hiện lại
  useEffect(() => {
    if (!shellScene || !ngam) return;
    const root = document.documentElement;
    root.dataset.ngam = '1';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNgam(false);
    };
    document.addEventListener('keydown', onKey);
    // gắn sau một nhịp để chính cú chạm vừa mở không tắt ngay
    const cham = () => setNgam(false);
    const hen = window.setTimeout(() => document.addEventListener('click', cham), 0);
    return () => {
      window.clearTimeout(hen);
      document.removeEventListener('click', cham);
      delete root.dataset.ngam;
      document.removeEventListener('keydown', onKey);
    };
  }, [shellScene, ngam, setNgam]);
  // rời trang thì thôi ngắm và đóng bảng cảnh
  useEffect(() => {
    if (isToday) return;
    useTodayUi.getState().setNgam(false);
    useTodayUi.getState().setScenePanel(false);
  }, [pathname, isToday]);

  const inboxCount = unscheduledTasks(data.tasks).length; // cùng số với Hộp việc, khay Lịch và Trợ lý
  const closeSettings = () => {
    setSettingsOpen(false);
    requestAnimationFrame(() => moreBtnRef.current?.focus());
  };

  const khacExtra =
    installKind || !guide.visible ? (
      <div className="kh-extra">
        {installKind && (
          <button type="button" className="kh-cai" onClick={cai}>
            <NhipMark size={36} />
            <span>
              <b>Cài Nhịp lên điện thoại</b>
              <small>{installKind === 'ios' ? 'Mở như app, nhắc việc trên màn hình khóa' : installKind === 'apk' ? 'Có widget và nhắc việc đúng giờ' : 'Mở nhanh từ màn hình chính'}</small>
            </span>
            <Icon name="chevR" size={18} />
          </button>
        )}
        {!guide.visible && guide.count < guide.total && (
          <button type="button" className="kh-row" aria-label={`Bắt đầu, xong ${guide.count} trên ${guide.total} bước`} onClick={() => openGuide()}>
            <MIcon name="check" size={18} />
            <span>Bắt đầu</span>
            <b className="m-num">{guide.count}/{guide.total}</b>
          </button>
        )}
      </div>
    ) : null;

  const ctx: MobileOutletCtx = { openMenu: () => navigate('/khac'), openSettings: () => setSettingsOpen(true), khacExtra };

  const startPress = () => {
    longFired.current = false;
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      longFired.current = true;
      scrimDown.current = false;
      haptic(15);
      setQuick(true);
    }, LONG_PRESS_MS);
  };
  const endPress = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  // hồ là nền chung của mọi trang, trừ màn Chào và trang Trợ lý
  const coHo = !isAiPage;
  const displayName = data.settings.displayName?.trim() || profile?.displayName || (user ? 'Tài khoản' : 'Bạn');

  return (
    <div className={`m-root${hidden ? ' m-paused' : ''}`}>
      <div className="m-stage m-stage--work">
        <LakeScene canh={canh} trang={chao ? 'nay' : hoTrang(pathname)} an={!coHo || (oPhong && phongKin)} />
      {!coHo && <SceneArt canh={canh} />}
        {!chao && !oPhong && <LakeRipple />}
        {/* đầu trang làm việc: lớp tối mờ dần để chữ không chìm vào cành hoa (đợt wow 21/12); Hôm nay, Tập trung giữ tranh rõ */}
        {!chao && !isToday && !pathname.startsWith('/tap-trung') && <div className="m-topfade" aria-hidden="true" />}
        {!coHo && <SceneFx canh={canh} variant="page" />}
        {/* trang Trợ lý tự có đầu trang, không lặp hàng tên app cho rộng chỗ */}
        {!chao && !isAiPage && (
          <header className="m-head">
            <div className="m-head-logo">
              <NhipChu />
            </div>
            <div className="m-head-acts">
              {sceneBtns && <NutCanh onClick={() => setScenePanel(true)} />}
              <NutLoa className="m-head-btn" size={23} />
              <button type="button" className={'m-head-btn' + (quenAi && !nhanAi.chu ? '' : ' m-head-ai') + (nhanAi.chu ? (nhanAi.dang ? ' dang' : ' xong') : '')} aria-label={nhanAi.chu ? `Trợ lý Nhịp, ${nhanAi.chu.toLowerCase()}` : 'Trợ lý Nhịp'} onPointerDown={() => prefetchRoute('/tro-ly')} onClick={() => navigate('/tro-ly')}>
                {nhanAi.dang ? <i className="vong" aria-hidden="true" /> : <MIcon name="spark" size={quenAi && !nhanAi.chu ? 23 : 20} />}
                {(nhanAi.chu || !quenAi) && <span>{nhanAi.chu || 'Trợ lý'}</span>}
              </button>
              <button ref={moreBtnRef} type="button" className="m-head-btn m-head-avatar" aria-label="Tài khoản và cài đặt" aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(true)}>
                <Avatar name={displayName} src={profile?.avatarUrl ?? undefined} size={32} />
              </button>
            </div>
          </header>
        )}
        {chao ? (
          pathname === '/chao' && welcomed ? (
            <ChaoPage onDone={() => navigate('/hom-nay')} />
          ) : (
            <ChaoPage onDone={() => setWelcomed(true)} />
          )
        ) : (
          <div className="m-layer">
            <TrangTroi path={pathname} mobile className="m-page-anim">
              <Outlet context={ctx} />
            </TrangTroi>
          </div>
        )}
      </div>

      {shellScene && (
        <>
          <ScenePanel open={scenePanel} onClose={() => setScenePanel(false)} current={canh} chosen={canhChon} onNgam={() => setNgam(true)} />
          {ngam && (
            <button type="button" className="m-ngam-restore" onClick={() => setNgam(false)}>
              <MIcon name="eye" size={18} />
              Hiện lại
            </button>
          )}
        </>
      )}

      {/* Dock 5 mục: Hôm nay, Hộp việc, Thêm, Lịch, Trợ lý (kính --panel, nằm trong vùng ngón cái) */}
      {!chao && <nav className={`m-nav${isToday ? ' m-nav--today' : ''}`} aria-label="Điều hướng chính">
        {[
          { path: '/hom-nay', label: 'Hôm nay', icon: 'horizon' as MIconName },
          // trang đã tự hiện số việc chưa xếp giờ thì thanh dưới không lặp lại
          { path: '/hop-viec', label: 'Hộp việc', icon: 'inbox' as MIconName, badge: pageShowsUnscheduledCount(pathname) ? 0 : inboxCount },
          { path: '', label: 'Thêm', icon: 'plus' as MIconName },
          { path: '/lich', label: 'Lịch', icon: 'cal' as MIconName },
          { path: '/khac', label: 'Tất cả', icon: 'grid' as MIconName },
        ].map((t) => {
          if (!t.path) {
            return (
              <button
                key="add"
                type="button"
                className="m-tab m-tab--add"
                data-tour="add"
                aria-label="Thêm việc nhanh (giữ để mở thêm lựa chọn)"
                aria-haspopup="menu"
                aria-expanded={quick}
                onPointerDown={startPress}
                onPointerUp={endPress}
                onPointerLeave={endPress}
                onPointerCancel={endPress}
                onContextMenu={(e) => e.preventDefault()}
                onClick={() => {
                  if (longFired.current) {
                    longFired.current = false;
                    return;
                  }
                  setAdd({});
                }}
              >
                <MIcon name={t.icon} size={20} />
                <span>{t.label}</span>
              </button>
            );
          }
          const on = !moreOpen && (t.path === '/khac' ? inMore : duongChon.startsWith(t.path));
          return (
            <button key={t.path} type="button" className={`m-tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onPointerDown={() => prefetchRoute(t.path)} onClick={() => navigate(t.path)}>
              <MIcon name={t.icon} size={20} />
              <span>{t.label}</span>
              {t.badge ? <em className="m-tab-badge m-num">{t.badge}</em> : null}
            </button>
          );
        })}
      </nav>}
      {!chao && <GachSong chon=".m-nav .m-tab.on" song="span::after" />}
      {add && (
        <TaskForm
          initial={add.text ? { title: add.text, text: add.text } : isToday || add.today ? { title: '', date: today() } : undefined}
          onClose={() => setAdd(null)}
        />
      )}

      {quick && (
        <>
          <div
            className="m-quick-scrim"
            // lần nhấc tay sau khi giữ nút Thêm cũng rơi vào nền: chỉ đóng khi ngón tay chạm xuống từ nền
            onPointerDown={() => { scrimDown.current = true; }}
            onClick={() => { if (scrimDown.current) setQuick(false); }}
            aria-hidden="true"
          />
          <div className="m-quick" role="menu" aria-label="Thêm nhanh">
            <button type="button" role="menuitem" autoFocus onClick={() => { setQuick(false); setAdd({}); }}>
              <MIcon name="plus" size={20} /> Việc mới
            </button>
            <button type="button" role="menuitem" onClick={() => { setQuick(false); navigate('/tap-trung?min=25&go=1'); }}>
              <MIcon name="timer" size={20} /> Tập trung 25 phút
            </button>
            <button type="button" role="menuitem" onClick={() => { setQuick(false); navigate('/nhat-ky'); }}>
              <MIcon name="journal" size={20} /> Viết nhật ký
            </button>
          </div>
        </>
      )}

      <BangCai />
      <MoiCai noi={chao ? null : isToday ? 'nay' : SCENE_PAGES.has(pathname) ? 'lam' : null} />
      <BottomSheet open={settingsOpen} onClose={closeSettings} label="Cài đặt" surfaceClassName="settings-shell">
        <SettingsContent variant="mobile" onClose={closeSettings} />
        <SettingsStatus />
      </BottomSheet>

      {/* Slide-up AI Bottom Sheet */}
      <BottomSheet
        open={panelOpen && !isAiPage}
        onClose={() => {
          setPanel(false);
          cancelPending();
        }}
        label="Trợ lý Nhịp"
        tall
      >
        <AgentChat variant="sheet" />
      </BottomSheet>

      {toast && !settingsOpen && !addSheetOpen && !(pathname === '/lich' && isBarToast(toast)) && raNgoai(
        <div
          aria-hidden={toastRa || undefined}
          className={`m-toast${toastRa ? ' m-toast--ra' : ''}${dialogOpen && !toastRa ? ' m-toast--over' : ''}${(isToday || pathname === '/tap-trung') && !moreOpen && !(panelOpen && !isAiPage) ? ' m-toast--today' : ''}${pathname === '/lich' ? ' m-toast--calendar' : ''}${pathname.startsWith('/hop-viec') || pathname.startsWith('/muc-tieu') || pathname.startsWith('/thoi-quen') ? ' m-toast--inbox' : ''}`}
          role="status"
          aria-live="polite"
          {...vuot}
        >
          {isWinToast(toast.message) && <Duck key={toast.message} state="done" size={40} className="toast-duck" />}
          {isLoiToast(toast.message) && <DauLoi />}
          <span>{toast.message}</span>
          {toast.undoable && (
            <button type="button" onClick={undo}>
              Hoàn tác
            </button>
          )}
          {toast.action && !toast.undoable && (
            <button
              type="button"
              onClick={() => {
                toast.action?.run();
                dismissToast();
              }}
            >
              {toast.action.label}
            </button>
          )}
          <NutTat tat={dismissToast} />
          {toast.undoable && <ToastDem toast={toast} />}
        </div>,
      )}

      {!chao && <BaoTroLy />}
      {!chao && <BatDauHost variant="mobile" />}
      <AuthModal />
      <FeedbackModal />
      <MemoryDialog />
    </div>
  );
}
