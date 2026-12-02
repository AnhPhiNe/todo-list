import { activeGoalCount } from '../lib/goals';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from '../components/AuthModal';
import { FeedbackModal } from '../components/FeedbackModal';
import { NightDecor } from '../components/NightDecor';
import { Scene } from '../components/Scene';
import { SettingsContent, SettingsHeader, SettingsStatus } from '../components/SettingsModal';
import { Welcome, isWelcomed } from '../components/Welcome';
import { useFocusWatcher } from '../components/useFocusWatcher';
import { askAgent, cancelPending } from '../lib/agentActions';
import { dayStats } from '../lib/focus';
import { streak } from '../lib/habits';
import { computeSky } from '../lib/sky';
import { habitRate } from '../lib/stats';
import { useClock } from '../lib/useClock';
import { useAssistant } from '../store/assistant';
import { remainingCredits, useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { MIcon, type MIconName } from './MobileIcons';
import { SupportSection } from '../components/SupportSection';
import { DelayedSkeleton, lazyPage } from '../lib/lazyRoute';
import { prefetchRoute } from '../lib/routeChunks';
import { foldVi } from '../lib/fold';

const MobileAssistantContent = lazyPage(() => import('./MobileAssistant').then((m) => ({ default: m.MobileAssistantContent })));
import { MobileMemorySheet } from './MobileMemorySheet';
import './mobile.css';

const SUB_ROUTES: Array<{ path: string; name: string; icon: MIconName }> = [
  { path: '/hom-nay', name: 'Hôm nay', icon: 'sun' },
  { path: '/hop-viec', name: 'Hộp việc', icon: 'inbox' },
  { path: '/lich', name: 'Lịch', icon: 'cal' },
  { path: '/tro-ly', name: 'Trợ lý Nhịp', icon: 'spark' },
  { path: '/tap-trung', name: 'Tập trung', icon: 'timer' },
  { path: '/thoi-quen', name: 'Thói quen', icon: 'leaf' },
  { path: '/muc-tieu', name: 'Mục tiêu', icon: 'goal' },
  { path: '/thong-ke', name: 'Thống kê', icon: 'chart' },
  { path: '/nhat-ky', name: 'Nhật ký', icon: 'book' },
  { path: '/de-sau', name: 'Để sau & Đã xong', icon: 'inbox' },
];

const MORE_PATHS = new Set(['/tap-trung', '/thoi-quen', '/muc-tieu', '/thong-ke', '/nhat-ky', '/goi', '/de-sau']);
const fmtShort = (m: number) => (m < 60 ? `${m}p` : `${Math.floor(m / 60)}g${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);

export interface MobileOutletCtx {
  openSearch: () => void;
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

export function MobileShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { today, now } = useClock();
  useFocusWatcher();

  const data = useStore((s) => s.data);
  const toast = useStore((s) => s.toast);
  const dismissToast = useStore((s) => s.dismissToast);
  const undo = useStore((s) => s.undo);

  const panelOpen = useAssistant((s) => s.panelOpen);
  const setPanel = useAssistant((s) => s.setPanel);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const user = useAuth((s) => s.user);

  const [welcomed, setWelcomed] = useState(() => Boolean(useAuth.getState().user) || isWelcomed());
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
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
  const inMore = MORE_PATHS.has(pathname);
  const sky = useMemo(() => computeSky(now), [now]);
  const sceneBg: React.CSSProperties = {
    background: `linear-gradient(180deg, ${sky.vars['--band0']}, ${sky.vars['--band1']} 62%, ${sky.vars['--band2']})`,
  };

  useEffect(() => {
    const root = document.documentElement;
    Object.entries(sky.vars).forEach(([k, v]) => root.style.setProperty(k, v));
    root.dataset.nen = 'lai';
    if (sky.night >= 0.5) root.dataset.night = '1';
    else delete root.dataset.night;
  }, [sky]);

  const inboxCount = data.tasks.filter((t) => t.status === 'inbox').length;
  const focusToday = dayStats(data.focus, today).total;
  const habDoneToday = data.habits.filter((h) => h.log[today]).length;
  const bestStreak = data.habits.reduce((m, h) => Math.max(m, streak(h, today)), 0);
  const activeGoals = activeGoalCount(data.goals);
  const weekHabitPct = habitRate(data.habits, today, 7);

  const closeMore = () => {
    setMoreOpen(false);
    requestAnimationFrame(() => moreBtnRef.current?.focus());
  };
  const closeSettings = () => setSettingsOpen(false);

  const hubItems: Array<{ path?: string; name: string; sub: string; icon: MIconName; isSettings?: boolean }> = [
    { path: '/tap-trung', name: 'Tập trung', sub: `${fmtShort(focusToday)} / ${fmtShort(data.settings.focusGoalMinutes)}`, icon: 'timer' },
    { path: '/thoi-quen', name: 'Thói quen', sub: `${habDoneToday}/${data.habits.length} · ${bestStreak} ngày`, icon: 'leaf' },
    { path: '/muc-tieu', name: 'Mục tiêu', sub: `${activeGoals} đang theo`, icon: 'goal' },
    { path: '/thong-ke', name: 'Thống kê', sub: `${weekHabitPct}% duy trì tuần`, icon: 'chart' },
    { path: '/nhat-ky', name: 'Nhật ký', sub: `${data.journal.length} ký ức`, icon: 'book' },
    { path: '/de-sau', name: 'Để sau & Đã xong', sub: `${data.tasks.filter((t) => t.status === 'later').length} việc để sau`, icon: 'inbox' },
    { name: 'Cài đặt', sub: `${data.memories.length} quy tắc · ${fmtShort(data.settings.focusGoalMinutes)}`, icon: 'gear', isSettings: true },
  ];

  const ctx: MobileOutletCtx = { openSearch: () => setSearchOpen(true) };

  return (
    <div className={`m-root${hidden ? ' m-paused' : ''}`}>
      <div className={`m-stage${!isToday ? ' m-stage--work' : ''}`}>
        {!isToday && (
          <div className="m-scene-wrap" style={sceneBg} aria-hidden="true">
            <Scene />
          </div>
        )}
        {!isToday && (
          <div className="m-horizon" aria-hidden="true">
            <NightDecor night={sky.night} variant="mobile" />
            <svg viewBox="0 0 600 90" preserveAspectRatio="none">
              <path d="M0 70 Q160 32 330 56 T600 44 L600 90 L0 90 Z" fill="var(--s2)" opacity=".14" />
              <path d="M0 78 Q210 50 410 68 T600 58 L600 90 L0 90 Z" fill="var(--s1)" opacity=".1" />
            </svg>
          </div>
        )}
        {!isToday && <div className="m-noise" aria-hidden="true" />}
        <div className="m-layer">
          <div key={pathname} className="m-page-anim">
            <Outlet context={ctx} />
          </div>
        </div>
      </div>

      {/* Floating Frosted Bottom Tab Bar */}
      <nav className={`m-nav${isToday ? ' m-nav--today' : ''}`} aria-label="Điều hướng chính">
        {[
          { path: '/hom-nay', label: 'Hôm nay', icon: 'sun' as MIconName },
          { path: '/hop-viec', label: 'Hộp việc', icon: 'inbox' as MIconName, badge: inboxCount },
          { path: '/lich', label: 'Lịch', icon: 'cal' as MIconName },
          { path: '/tro-ly', label: 'Trợ lý', icon: 'spark' as MIconName },
        ].map((t) => {
          const on = !moreOpen && pathname.startsWith(t.path);
          return (
            <button key={t.path} type="button" className={`m-tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onPointerDown={() => prefetchRoute(t.path)} onClick={() => navigate(t.path)}>
              <MIcon name={t.icon} size={20} />
              <span>{t.label}</span>
              {t.badge ? <em className="m-tab-badge m-num">{t.badge}</em> : null}
            </button>
          );
        })}
        <button
          ref={moreBtnRef}
          type="button"
          className={`m-tab${moreOpen || inMore ? ' on' : ''}`}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          onClick={() => setMoreOpen((v) => !v)}
        >
          <MIcon name="more" size={20} />
          <span>Thêm</span>
        </button>
      </nav>

      {/* Hub Sheet: Thêm */}
      <BottomSheet open={moreOpen} onClose={closeMore} label="Thêm">
        <div className="m-sheet-body">
          <button
            type="button"
            className="m-input"
            style={{ display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', color: 'rgba(255,255,255,0.8)', fontWeight: 500 }}
            onClick={() => {
              setMoreOpen(false);
              setSearchOpen(true);
            }}
          >
            <MIcon name="spark" size={17} style={{ color: '#FFD27A' }} />
            <span>Tìm nhanh việc, trang hoặc hỏi Nhịp...</span>
          </button>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {hubItems.map((it, idx) => {
              const active = Boolean(it.path && pathname.startsWith(it.path));
              const fullRow = hubItems.length % 2 === 1 && idx === hubItems.length - 1;
              return (
                <button
                  key={it.name}
                  type="button"
                  onPointerDown={() => it.path && prefetchRoute(it.path)}
                  onClick={() => {
                    setMoreOpen(false);
                    if (it.isSettings) setSettingsOpen(true);
                    else if (it.path) navigate(it.path, { replace: true }); // thay mục lịch sử của bảng, Back không lùi về trang cũ qua một bước thừa
                  }}
                  style={{
                    gridColumn: fullRow ? '1 / -1' : undefined,
                    minHeight: fullRow ? 62 : 82,
                    borderRadius: 22,
                    padding: '13px 14px',
                    textAlign: 'left',
                    display: fullRow ? 'flex' : undefined,
                    alignItems: fullRow ? 'center' : undefined,
                    gap: fullRow ? 12 : undefined,
                    border: active ? '1px solid #fff' : '1px solid rgba(255,255,255,0.12)',
                    background: active ? '#fff' : 'rgba(255,255,255,0.07)',
                    color: active ? '#13221A' : '#fff',
                  }}
                >
                  <MIcon name={it.icon} size={20} />
                  <div>
                    <div className="m-display" style={{ fontSize: 14.5, fontWeight: 800, marginTop: fullRow ? 0 : 8 }}>{it.name}</div>
                    <div className="m-num" style={{ fontSize: 11.5, marginTop: 2, color: active ? '#5B6A60' : 'rgba(255,255,255,0.6)' }}>
                      {it.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="m-card"
            onClick={() => {
              setMoreOpen(false);
              openFeedback();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 14px',
              borderRadius: 18,
              width: '100%',
              textAlign: 'left',
              // góp ý không phải AI: dùng vàng nắng thay tím Dusk Iris (DESIGN.md)
              background: 'linear-gradient(135deg, rgba(255,210,122,0.14), rgba(255,255,255,0.05))',
              border: '1px solid rgba(255,210,122,0.28)',
            }}
          >
            <MIcon name="chat" size={17} style={{ color: '#FFD27A' }} />
            <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700 }}>Góp ý cho bản Beta</span>
            <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.78)' }}>15 giây</span>
          </button>

          {user && <PlansRow onGo={() => setMoreOpen(false)} />}

          <SupportSection variant="mobile" onBeforeOpen={() => setMoreOpen(false)} />
        </div>
      </BottomSheet>

      <MobileSearchSheet open={searchOpen} onClose={() => setSearchOpen(false)} />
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

      {toast && !settingsOpen && (
        <div
          className={`m-toast${isToday && !moreOpen && !searchOpen && !(panelOpen && !isAiPage) ? ' m-toast--today' : ''}`}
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

      {!welcomed && <Welcome onDone={() => setWelcomed(true)} />}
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
      return;
    }
    requestAnimationFrame(() => inputRef.current?.focus());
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
    <BottomSheet open={open} onClose={onClose} label="Tìm nhanh">
      <div className="m-sheet-body" style={{ maxHeight: '72dvh' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 16, padding: '0 6px 0 12px' }}>
          <MIcon name="spark" size={16} style={{ color: '#FFD27A' }} />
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
            <MIcon name="spark" size={16} style={{ color: '#D4CAFF' }} />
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
                    const dest =
                      t.status === 'scheduled'
                        ? '/lich'
                        : t.status === 'inbox'
                          ? '/hop-viec'
                          : t.status === 'done'
                            ? `/de-sau?tab=done&id=${encodeURIComponent(t.id)}`
                            : '/de-sau?tab=later';
                    navigate(dest, { replace: true });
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
