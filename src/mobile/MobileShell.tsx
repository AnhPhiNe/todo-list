import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from '../components/AuthModal';
import { FeedbackModal } from '../components/FeedbackModal';
import { SceneArt } from '../components/SceneArt';
import { SceneFx } from '../components/SceneFx';
import { useTodayUi } from '../store/todayUi';
import { toggleSong, useSongOn } from '../lib/tiengSong';
import { ScenePanel } from '../components/ScenePanel';
import { Avatar } from '../ui/Avatar';
import { useCanh } from '../lib/useCanh';
import { haptic } from '../lib/useDragMove';
import { SettingsContent, SettingsHeader, SettingsStatus } from '../components/SettingsModal';
import { ChaoPage, isWelcomed } from '../pages/ChaoPage';
import { BatDauHost, useGuideStatus } from '../components/BatDauStrip';
import { openGuide } from '../lib/onboarding';
import { InstallHelpSheet, useInstallHelpKind, type InstallHelpKind } from '../components/InstallPrompt';
import { promptInstall } from '../lib/install';
import { CONTACT_THREADS_URL, SUPPORT_PLEDGE } from '../lib/plans';
import { useFocusWatcher } from '../components/useFocusWatcher';
import { askAgent, cancelPending } from '../lib/agentActions';
import { today } from '../lib/time';
import { useAssistant } from '../store/assistant';
import { remainingCredits, useAuth } from '../store/auth';
import { unscheduledTasks } from '../lib/agentViews';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { Icon } from '../components/Icon';
import { MIcon, type MIconName } from './MobileIcons';
import { DelayedSkeleton, lazyPage } from '../lib/lazyRoute';
import { prefetchRoute } from '../lib/routeChunks';
import { foldVi } from '../lib/fold';
import { taskLink } from '../lib/taskLink';
import { pageShowsUnscheduledCount } from '../lib/labels';

const MobileAssistantContent = lazyPage(() => import('./MobileAssistant').then((m) => ({ default: m.MobileAssistantContent })));
import { MobileMemorySheet } from './MobileMemorySheet';
import { MobileAddSheet, useAddSheetOpen, type AddDetails } from './MobileAddSheet';
import { TaskForm } from '../components/task-form/TaskForm';
import { isBarToast } from '../components/Toast';
import './mobile.css';
import './mobile-moi.css';

const SUB_ROUTES: Array<{ path: string; name: string; icon: MIconName }> = [
  { path: '/hom-nay', name: 'Hôm nay', icon: 'horizon' },
  { path: '/hop-viec', name: 'Hộp việc', icon: 'inbox' },
  { path: '/lich', name: 'Lịch', icon: 'cal' },
  { path: '/tro-ly', name: 'Trợ lý Nhịp', icon: 'spark' },
  { path: '/tap-trung', name: 'Tập trung', icon: 'timer' },
  { path: '/thoi-quen', name: 'Thói quen', icon: 'sprig' },
  { path: '/muc-tieu', name: 'Mục tiêu', icon: 'target' },
  { path: '/nhin-lai', name: 'Nhìn lại', icon: 'review' },
  { path: '/nhat-ky', name: 'Nhật ký', icon: 'journal' },
];

const SCENE_PAGES = new Set(['/hop-viec', '/lich']);

const MORE_PATHS = new Set(['/tap-trung', '/thoi-quen', '/muc-tieu', '/nhin-lai', '/nhat-ky', '/goi']);

export interface MobileOutletCtx {
  openSearch: () => void;
  /** mở Menu (danh sách trang, Hoàn tác, Cài đặt); dùng cho nút ảnh đại diện ở đầu trang */
  openMenu: () => void;
}

/** Dòng "Gói và lượt · còn N" ở hub Thêm và sheet Cài đặt, dẫn tới /goi. */
function PlansRow({ onGo }: { onGo: () => void }) {
  const navigate = useNavigate();
  const profile = useAuth((s) => s.profile);
  // hồ sơ chưa tải xong thì không đoán số lượt (tránh hiện "còn 5" với người đã mua)
  const unlimited = !profile || Boolean(profile.aiTrialExempt) || profile.plan === 'pro';
  return (
    <button
      type="button"
      className="m-plan-row"
      onClick={() => {
        onGo();
        navigate('/goi', { replace: true }); // thay mục lịch sử của bảng, Back không lùi qua một bước thừa
      }}
    >
      <MIcon name="spark" size={17} style={{ color: '#CFC6FF' }} />
      <b>Gói và lượt{unlimited ? '' : ` · còn ${remainingCredits(profile)}`}</b>
      <span aria-hidden="true">›</span>
    </button>
  );
}

/**
 * Thẻ lượt Trợ lý ở đầu Menu: luôn thấy số lượt còn lại và lối mua gói.
 * Hết lượt thì đổi sang vàng nắng và nói rõ "Đã hết lượt". Người dùng không giới hạn thì không hiện (vẫn có dòng trong Hỗ trợ).
 */
function HubCreditsCard({ onGo }: { onGo: () => void }) {
  const navigate = useNavigate();
  const profile = useAuth((s) => s.profile);
  if (!profile || profile.aiTrialExempt || profile.plan === 'pro') return null;
  const left = remainingCredits(profile);
  const out = left <= 0;
  const low = !out && left <= 2;
  const go = () => {
    onGo();
    navigate('/goi', { replace: true });
  };
  // còn nhiều lượt: một dòng mảnh; sắp hết hoặc hết: thẻ vàng nổi bật có nút Mua gói
  if (!out && !low) {
    return (
      <button type="button" className="m-hub-credits slim" onClick={go}>
        <MIcon name="spark" size={16} />
        <span className="m-hub-credits-txt">
          <b>Còn {left} lượt Trợ lý</b>
        </span>
        <span className="m-hub-credits-link">Xem gói ›</span>
      </button>
    );
  }
  return (
    <button type="button" className="m-hub-credits out" onClick={go}>
      <MIcon name="spark" size={18} />
      <span className="m-hub-credits-txt">
        <b>{out ? 'Đã hết lượt Trợ lý' : `Sắp hết lượt · còn ${left}`}</b>
        <small>{out ? 'Mua gói để dùng tiếp, lượt mua không hết hạn' : 'Mua thêm để không bị gián đoạn'}</small>
      </span>
      <span className="m-hub-credits-cta">Mua gói</span>
    </button>
  );
}

export function MobileShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useFocusWatcher();

  const data = useStore((s) => s.data);
  const toast = useStore((s) => s.toast);
  const dismissToast = useStore((s) => s.dismissToast);
  const undo = useStore((s) => s.undo);
  const canUndo = useStore((s) => s.history.length > 0);
  const profile = useAuth((s) => s.profile);

  const panelOpen = useAssistant((s) => s.panelOpen);
  const setPanel = useAssistant((s) => s.setPanel);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const user = useAuth((s) => s.user);
  const hasCreditsCard = useAuth((s) => Boolean(s.profile && !s.profile.aiTrialExempt && s.profile.plan !== 'pro'));
  const openUrgentBug = useAuth((s) => s.openUrgentBug);
  // làm xong cả 4 bước thì thôi hiện "Bắt đầu" trong Menu cho gọn
  const guide = useGuideStatus();
  // Menu luôn có lối cài Nhịp khi chưa cài (thẻ mời ở Hôm nay có thể đã bị ẩn hoặc Chrome chưa cho hộp cài)
  const installKind = useInstallHelpKind();
  const [installHelp, setInstallHelp] = useState<Exclude<InstallHelpKind, 'prompt'> | null>(null);
  const say = useStore((s) => s.say);
  const song = useSongOn();

  const [welcomed, setWelcomed] = useState(() => Boolean(useAuth.getState().user) || isWelcomed());
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  /** bảng Thêm việc dùng chung (mở bằng nút Thêm ở dock hoặc sự kiện nhip:add); `text` là chữ điền sẵn */
  const [add, setAdd] = useState<{ text?: string; today?: boolean } | null>(null);
  const [detail, setDetail] = useState<AddDetails | null>(null);
  const addSheetOpen = useAddSheetOpen((s) => s.open > 0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  const moreBtnRef = useRef<HTMLButtonElement>(null);

  // Tab ẩn thì tạm dừng mọi chuyển động nền cho đỡ tốn pin
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(dismissToast, 5000);
    return () => clearTimeout(id);
  }, [toast, dismissToast]);

  const isToday = pathname.startsWith('/hom-nay');
  const isAiPage = pathname.startsWith('/tro-ly');
  // trang có nút Đổi cảnh và Ngắm cảnh ở đầu trang (mockup Bên hồ chiều). Hôm nay tự lo hai bảng này trong TodayView.
  const sceneBtns = isToday || SCENE_PAGES.has(pathname);
  const shellScene = !isToday && SCENE_PAGES.has(pathname);
  const inMore = MORE_PATHS.has(pathname);
  const canh = useCanh();
  const chao = !welcomed || pathname === '/chao';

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
  const canhChon = useStore((s) => s.data.settings.canh) ?? 'auto';

  // Ngắm cảnh ở Hộp việc, Lịch: ẩn đầu trang, nội dung và thanh dưới; chạm bất kỳ đâu hoặc Esc để hiện lại
  useEffect(() => {
    if (!shellScene || !ngam) return;
    const root = document.documentElement;
    root.dataset.ngam = '1';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNgam(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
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
  const closeMore = () => {
    setMoreOpen(false);
    requestAnimationFrame(() => moreBtnRef.current?.focus());
  };
  const closeSettings = () => setSettingsOpen(false);

  const hubItems = SUB_ROUTES.slice(4);

  const ctx: MobileOutletCtx = { openSearch: () => setSearchOpen(true), openMenu: () => setMoreOpen(true) };
  const displayName = profile?.displayName || (user ? 'Tài khoản' : 'Bạn');

  return (
    <div className={`m-root${hidden ? ' m-paused' : ''}`}>
      <div className="m-stage m-stage--work">
        <SceneArt canh={canh} variant={chao ? 'chao' : isToday ? 'today' : undefined} />
        <SceneFx canh={canh} variant={isToday && !chao ? 'today' : 'page'} />
        {!chao && (
          <header className="m-head">
            <div className="m-head-logo">
              <svg viewBox="0 0 32 32" aria-hidden="true">
                <circle fill="currentColor" stroke="none" cx="16" cy="13" r="6" />
                <path d="M5 16a11 11 0 0 1 22 0M2 20q6-3 14 0t14 0M6 24q5-2.3 10 0t10 0M12 28q3-1 8 0" />
              </svg>
              Nhịp
            </div>
            <div className="m-head-acts">
              {sceneBtns && (
                <button type="button" className="m-head-btn" aria-label="Đổi cảnh" onClick={() => setScenePanel(true)}>
                  <Icon name="horizon" size={21} />
                </button>
              )}
              <button type="button" className="m-head-btn" aria-label="Tìm việc" onClick={() => setSearchOpen(true)}>
                <MIcon name="search" size={21} />
              </button>
              {sceneBtns && (
                <button type="button" className="m-head-btn" aria-label="Ngắm cảnh" onClick={() => setNgam(true)}>
                  <MIcon name="eye" size={21} />
                </button>
              )}
              <button ref={moreBtnRef} type="button" className="m-head-btn m-head-avatar" aria-label="Menu" aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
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
            <div key={pathname} className="m-page-anim">
              <Outlet context={ctx} />
            </div>
          </div>
        )}
      </div>

      {shellScene && (
        <>
          <ScenePanel open={scenePanel} onClose={() => setScenePanel(false)} current={canh} chosen={canhChon} />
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
          { path: '/tro-ly', label: 'Trợ lý', icon: 'spark' as MIconName },
        ].map((t) => {
          if (!t.path) {
            return (
              <button key="add" type="button" className="m-tab m-tab--add" data-tour="add" aria-label="Thêm việc nhanh" onClick={() => setAdd({})}>
                <MIcon name={t.icon} size={20} />
                <span>{t.label}</span>
              </button>
            );
          }
          const on = !moreOpen && pathname.startsWith(t.path);
          return (
            <button key={t.path} type="button" className={`m-tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onPointerDown={() => prefetchRoute(t.path)} onClick={() => navigate(t.path)}>
              <MIcon name={t.icon} size={20} />
              <span>{t.label}</span>
              {t.badge ? <em className="m-tab-badge m-num">{t.badge}</em> : null}
            </button>
          );
        })}
      </nav>}
      {add && (
        <MobileAddSheet
          today={today()}
          destination={isToday || add.today ? 'today' : 'inbox'}
          {...(add.text ? { initialText: add.text } : {})}
          onClose={() => setAdd(null)}
          onDetails={(init) => {
            setAdd(null);
            setDetail(init);
          }}
        />
      )}
      {detail && <TaskForm initial={detail} onClose={() => setDetail(null)} />}

      <BottomSheet open={moreOpen} onClose={closeMore} label="Menu">
        <div className="m-sheet-body m-hub-body">
          <div className="m-sheet-head m-hub-head">
            <h3>Menu</h3>
            <button type="button" className="m-icon-btn" aria-label="Đóng Menu" onClick={closeMore}>
              <MIcon name="x" size={17} />
            </button>
          </div>
          <button type="button" className="m-hub-row m-hub-undo" disabled={!canUndo} onClick={() => {
            haptic(10);
            undo();
            setMoreOpen(false);
          }}>
            <MIcon name="undo" size={17} /> <span>Hoàn tác</span> <small>{canUndo ? 'Thay đổi gần nhất' : 'Chưa có gì để hoàn tác'}</small>
          </button>
          <button type="button" className="m-hub-search" onClick={() => {
            setMoreOpen(false);
            setSearchOpen(true);
          }}>
            <MIcon name="search" size={18} />
            Tìm nhanh việc hoặc trang
          </button>
          {/* các trang: lưới 3 cột, biểu tượng trên chữ, là phần nổi nhất của Menu */}
          <div className="m-hub-grid">
            {hubItems.map(({ path, name, icon }) => {
              const active = pathname === path;
              return (
                <button key={path} type="button" className="m-hub-item"
                  aria-current={active ? 'page' : undefined}
                  onPointerDown={() => prefetchRoute(path)}
                  onClick={() => {
                    setMoreOpen(false);
                    navigate(path, { replace: true });
                  }}>
                  <MIcon name={icon} size={20} />
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
          {user && <HubCreditsCard onGo={() => setMoreOpen(false)} />}

          {/* mục phụ: danh sách chữ, không viền, nhẹ hơn các trang */}
          <div className="m-hub-list">
            {user && !hasCreditsCard && (
              <button type="button" className="m-hub-row" onClick={() => {
                setMoreOpen(false);
                navigate('/goi', { replace: true });
              }}>
                <MIcon name="spark" size={17} /> <span>Gói và lượt</span> <i aria-hidden="true">›</i>
              </button>
            )}
            <button type="button" className="m-hub-row" aria-pressed={song} onClick={() => {
              setMoreOpen(false);
              void toggleSong().then((r) => {
                if (r === 'error') say('Không bật được tiếng sóng trên thiết bị này.');
              });
            }}>
              <Icon name={song ? 'sound' : 'mute'} size={17} /> <span>Tiếng sóng</span> <small>{song ? 'Đang bật' : 'Tắt'}</small>
            </button>
            <button type="button" className="m-hub-row" onClick={() => {
              setMoreOpen(false);
              setSettingsOpen(true);
            }}>
              <MIcon name="gear" size={17} /> <span>Cài đặt</span> <i aria-hidden="true">›</i>
            </button>
            {installKind && (
              <button type="button" className="m-hub-row" onClick={() => {
                if (installKind !== 'prompt') {
                  setMoreOpen(false);
                  return setInstallHelp(installKind);
                }
                // Giữ Menu mở trong lúc hộp cài của Chrome hiện: đóng Menu là lùi lịch sử, Chrome hiểu là rời trang và hủy hộp cài
                void promptInstall().then((r) => {
                  setMoreOpen(false);
                  if (r === 'accepted') say('Đã cài Nhịp. Lần sau mở từ màn hình chính nhé.');
                  else if (r === 'unavailable') setInstallHelp('manual');
                  else say('Chưa cài Nhịp. Lúc nào cần thì vào Menu, chọn Cài Nhịp nhé.');
                });
              }}>
                <MIcon name="install" size={17} /> <span>Cài Nhịp lên màn hình chính</span> <i aria-hidden="true">›</i>
              </button>
            )}
            {!guide.visible && (
              <button type="button" className="m-hub-row" aria-label={`Bắt đầu, xong ${guide.count} trên ${guide.total} bước`} onClick={() => {
                setMoreOpen(false);
                openGuide();
              }}>
                <MIcon name="check" size={17} /> <span>Bắt đầu</span>
                <b className="m-hub-count m-num" aria-hidden="true">{guide.count}/{guide.total}</b>
                <i aria-hidden="true">›</i>
              </button>
            )}
            <button type="button" className="m-hub-row" onClick={() => {
              setMoreOpen(false);
              openFeedback();
            }}>
              <MIcon name="chat" size={17} /> <span>Góp ý cho bản Beta</span> <small>15 giây</small> <i aria-hidden="true">›</i>
            </button>
            <button type="button" className="m-hub-row" onClick={() => {
              setMoreOpen(false);
              openUrgentBug();
            }}>
              <MIcon name="flag" size={17} /> <span>Báo lỗi gấp</span> <i aria-hidden="true">›</i>
            </button>
          </div>
          <p className="m-hub-foot">
            {SUPPORT_PLEDGE}
            {CONTACT_THREADS_URL && (
              <>
                {' '}
                <a href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">Nhắn qua Threads</a>
              </>
            )}
          </p>
        </div>
      </BottomSheet>

      <MobileSearchSheet open={searchOpen} onClose={() => setSearchOpen(false)} />
      <InstallHelpSheet kind={installHelp} onClose={() => setInstallHelp(null)} />
      <BottomSheet open={settingsOpen} onClose={closeSettings} label="Cài đặt" surfaceClassName="settings-shell">
        <SettingsHeader onClose={closeSettings} />
        <SettingsContent variant="mobile" onClose={closeSettings} plans={<PlansRow onGo={closeSettings} />} />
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
        <Suspense fallback={<DelayedSkeleton />}>
          <MobileAssistantContent isSheet />
        </Suspense>
      </BottomSheet>

      {toast && !settingsOpen && !addSheetOpen && !(pathname === '/lich' && isBarToast(toast)) && (
        <div
          className={`m-toast${isToday && !moreOpen && !searchOpen && !(panelOpen && !isAiPage) ? ' m-toast--today' : ''}${pathname === '/lich' ? ' m-toast--calendar' : ''}${pathname.startsWith('/hop-viec') || pathname.startsWith('/muc-tieu') || pathname.startsWith('/thoi-quen') ? ' m-toast--inbox' : ''}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          {toast.undoable && (
            <button type="button" onClick={undo}>
              Hoàn tác
            </button>
          )}
        </div>
      )}

      {!chao && <BatDauHost variant="mobile" />}
      <AuthModal />
      <FeedbackModal />
      <MobileMemorySheet />
    </div>
  );
}

function MobileSearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const data = useStore((s) => s.data);
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQ('');
    }
  }, [open]);

  const norm = foldVi(q.trim());
  const matchedRoutes = SUB_ROUTES.filter((r) => !norm || foldVi(r.name).includes(norm));
  // việc đang mở lên trước, việc đã xong xếp sau
  const matchedTasks = norm
    ? [
        ...data.tasks.filter((t) => t.status !== 'done' && foldVi(t.title).includes(norm)),
        ...data.tasks.filter((t) => t.status === 'done' && foldVi(t.title).includes(norm)),
      ].slice(0, 6)
    : [];

  return (
    <BottomSheet open={open} onClose={onClose} label="Tìm nhanh" initialFocus={inputRef}>
      <div className="m-sheet-body" style={{ maxHeight: '72dvh' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 16, padding: '0 6px 0 12px' }}>
          <MIcon name="firefly" size={16} style={{ color: '#FFD27A' }} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm trang, việc… hoặc hỏi Nhịp"
            aria-label="Tìm nhanh"
            style={{ flex: 1, height: 46, background: 'transparent', border: 0, outline: 'none', fontSize: 14 }}
          />
          <button type="button" className="m-icon-btn" style={{ background: 'transparent' }} onClick={onClose} aria-label="Đóng">
            <MIcon name="x" size={17} />
          </button>
        </div>

        {norm && (
          <button
            type="button"
            className="m-ai-card"
            style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', fontSize: 13, fontWeight: 700 }}
            onClick={() => {
              onClose();
              askAgent(q.trim());
            }}
          >
            <MIcon name="firefly" size={16} style={{ color: '#FFD27A' }} />
            <span className="m-trunc">Hỏi Trợ lý Nhịp: “{q.trim()}”</span>
          </button>
        )}

        {matchedTasks.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="m-sheet-kicker">Việc tìm thấy</div>
            {matchedTasks.map((t) => {
              const lb = data.labels.find((l) => l.id === t.labelId);
              return (
                <button
                  key={t.id}
                  type="button"
                  className="m-card"
                  style={{ padding: '10px 12px', minHeight: 44, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}
                  onClick={() => {
                    onClose();
                    navigate(taskLink(t), { replace: true });
                  }}
                >
                  <i style={{ width: 8, height: 8, borderRadius: 999, background: lb?.color ?? '#FF9AC6', flexShrink: 0 }} />
                  <span className="m-trunc" style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>{t.title}</span>
                  {t.status === 'done' && <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.7)', flexShrink: 0 }}>Đã xong</span>}
                  {t.status === 'later' && <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.7)', flexShrink: 0 }}>Để sau</span>}
                </button>
              );
            })}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {matchedRoutes.map((r) => (
            <button
              key={r.path}
              type="button"
              className="m-card"
              style={{ padding: '10px 12px', minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 700 }}
              onClick={() => {
                onClose();
                navigate(r.path, { replace: true });
              }}
            >
              <MIcon name={r.icon} size={15} />
              <span className="m-trunc">{r.name}</span>
            </button>
          ))}
        </div>
      </div>
    </BottomSheet>
  );
}
