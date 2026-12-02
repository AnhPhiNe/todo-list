import { activeGoalCount } from '../lib/goals';
import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from '../components/AuthModal';
import { FeedbackModal } from '../components/FeedbackModal';
import { NightDecor } from '../components/NightDecor';
import { Scene } from '../components/Scene';
import { SyncActions } from '../components/SyncActions';
import { GoogleCalendarSettings } from '../components/GoogleCalendarSettings';
import { Welcome, isWelcomed } from '../components/Welcome';
import { useFocusWatcher } from '../components/useFocusWatcher';
import { askAgent, cancelPending } from '../lib/agentActions';
import { dayStats } from '../lib/focus';
import { streak } from '../lib/habits';
import { computeSky } from '../lib/sky';
import { habitRate } from '../lib/stats';
import { today as isoToday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useAssistant } from '../store/assistant';
import { DeleteAccount, PrivacyNote } from '../components/AccountPrivacy';
import { FocusGoalPicker, fmtGoalLong } from '../components/FocusGoalPicker';
import { SYNC_LABEL, remainingCredits, trialQuotaShort, useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { MAX_MEMORIES, appDataSchema } from '../store/types';
import { workspaceAccount } from '../store/workspace';
import { BottomSheet } from './BottomSheet';
import { MIcon, type MIconName } from './MobileIcons';
import { NotifySettings } from '../components/NotifySettings';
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
      <MobileSettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />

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

      {toast && (
        <div
          className={`m-toast${isToday && !moreOpen && !searchOpen && !settingsOpen && !(panelOpen && !isAiPage) ? ' m-toast--today' : ''}`}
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

/** Ô "Tên gọi": lưu khi rời ô hoặc nhấn Enter (một lần Hoàn tác cho cả lần sửa). */
function NameField({ value, onSave, className, style }: { value: string; onSave: (v: string) => void; className?: string; style?: CSSProperties }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => {
    const trimmed = v.trim();
    if (trimmed === value) {
      setV(value);
      return;
    }
    const t = trimmed.slice(0, 20);
    if (t !== value) onSave(t);
    else setV(value);
  };
  return (
    <input
      type="text"
      className={className}
      style={style}
      aria-label="Tên gọi"
      maxLength={20}
      value={v}
      placeholder="Để trống cũng được"
      autoComplete="nickname"
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function MobileSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const resetDemo = useStore((s) => s.resetDemoUndoable);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const syncState = useAuth((s) => s.syncState);
  const openAuth = useAuth((s) => s.openAuthModal);
  const signOut = useAuth((s) => s.signOut);
  const [signingOut, setSigningOut] = useState(false);
  const [sureReset, setSureReset] = useState(false);
  const [sureClear, setSureClear] = useState(false);
  const [memOpen, setMemOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setSureReset(false);
      setSureClear(false);
      setMemOpen(false);
      setDataOpen(false);
    }
  }, [open]);

  const goal = data.settings.focusGoalMinutes;

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ app: 'nhip', version: 1, data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhip-sao-luu-${isoToday()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Đã tải bản sao lưu về máy.');
  };

  const importData = async (f: File | undefined) => {
    if (!f) return;
    const account = workspaceAccount();
    try {
      const json = JSON.parse(await f.text()) as { data?: unknown };
      if (account !== workspaceAccount()) return;
      const parsed = appDataSchema.safeParse(json.data ?? json);
      if (!parsed.success) {
        say('Tệp này không phải bản sao lưu của Nhịp.');
        return;
      }
      change('Đã nhập dữ liệu từ bản sao lưu', () => parsed.data);
      onClose();
    } catch {
      say('Không đọc được tệp này.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} label="Cài đặt">
      <div className="m-sheet-body" style={{ maxHeight: '78dvh' }}>
        <div className="m-sheet-head m-sheet-head--sticky">
          <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <MIcon name="gear" size={18} />
            Cài đặt
          </h3>
          <button type="button" className="m-icon-btn" onClick={onClose} aria-label="Đóng">
            <MIcon name="x" size={17} />
          </button>
        </div>

        <div className="m-card" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 800 }}>
              {user ? profile?.displayName || user.email || 'Tài khoản Google' : 'Tài khoản & Đồng bộ'}
            </div>
            <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.68)', marginTop: 2 }}>
              {user
                ? `${SYNC_LABEL[syncState]} · ${trialQuotaShort(profile)}`
                : 'Đăng nhập Google để đồng bộ và dùng thử Trợ lý'}
            </div>
          </div>
          {user ? (
            <button
              type="button"
              className="m-btn"
              style={{ height: 44, padding: '0 12px' }}
              disabled={signingOut}
              aria-busy={signingOut}
              onClick={() => {
                setSigningOut(true);
                void signOut()
                  .then((ok) => { if (!ok) say('Chưa đăng xuất được. Bạn thử lại nhé.'); })
                  .finally(() => setSigningOut(false));
              }}
            >
              {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
            </button>
          ) : (
            <button
              type="button"
              className="m-btn m-btn--primary"
              style={{ height: 44, padding: '0 12px' }}
              onClick={() => {
                onClose();
                openAuth();
              }}
            >
              Đăng nhập
            </button>
          )}
        </div>

        {user && <PlansRow onGo={onClose} />}

        <SyncActions buttonClass="m-btn" exportData={exportData} />
        <GoogleCalendarSettings buttonClass="m-btn" />

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>Tên gọi</div>
          <NameField value={data.settings.displayName ?? ''} onSave={(t) => change(t ? `Đã đặt tên gọi là ${t}` : 'Đã xóa tên gọi', (d) => ({ ...d, settings: { ...d.settings, displayName: t || undefined } }))} style={{ width: '100%', minHeight: 44, padding: '0 12px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.05)', color: 'inherit', font: 'inherit', fontSize: 16 }} />
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>Mục tiêu tập trung mỗi ngày</div>
          <FocusGoalPicker
            variant="mobile"
            value={goal}
            onChange={(m) => change(`Đã đổi mục tiêu tập trung thành ${fmtGoalLong(m)} mỗi ngày`, (d) => ({ ...d, settings: { ...d.settings, focusGoalMinutes: m } }))}
          />
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 12 }}>
          <NotifySettings variant="mobile" />
        </div>

        <div className="set-disc" style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 8 }}>
          <button type="button" className="set-disc-btn" aria-expanded={memOpen} onClick={() => setMemOpen((v) => !v)}>
            <div className="set-disc-copy">
              <b>
                Nhịp nhớ gì về bạn
                <span className="set-disc-ct">{data.memories.length}/{MAX_MEMORIES}</span>
              </b>
              <span>Quy tắc và thói quen Trợ lý ghi nhớ khi bạn duyệt.</span>
            </div>
            <span className={`set-disc-chev${memOpen ? ' open' : ''}`} aria-hidden="true">
              <MIcon name="chevD" size={18} />
            </span>
          </button>
          {memOpen && (
            <div className="set-disc-body">
              {data.memories.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,0.68)' }}>
                  Chưa nhớ điều nào. Nói với Trợ lý rồi duyệt để Nhịp ghi nhớ.
                </p>
              ) : (
                data.memories.map((m) => (
                  <div key={m.id} className="m-card" style={{ padding: '4px 4px 4px 12px', minHeight: 48, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <span style={{ padding: '3px 8px', borderRadius: 999, background: 'rgba(255,210,122,0.16)', color: '#FFD27A', fontWeight: 700, flexShrink: 0 }}>
                      {m.kind === 'rule' ? 'Luật' : 'Thói quen'}
                    </span>
                    <span style={{ flex: 1 }}>{m.text}</span>
                    <button
                      type="button"
                      className="m-icon-btn"
                      style={{ width: 44, height: 44, background: 'transparent' }}
                      aria-label={`Quên “${m.text}”`}
                      onClick={() => change(`Đã quên “${m.text}”`, (d) => ({ ...d, memories: d.memories.filter((x) => x.id !== m.id) }))}
                    >
                      <MIcon name="x" size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="set-disc" style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 8 }}>
          <button
            type="button"
            className="set-disc-btn"
            aria-expanded={dataOpen}
            onClick={() => {
              setDataOpen((v) => !v);
              setSureClear(false);
              setSureReset(false);
            }}
          >
            <div className="set-disc-copy">
              <b>Dữ liệu &amp; Quyền riêng tư</b>
              <span>Sao lưu JSON, làm mới dữ liệu, quyền riêng tư{user ? ' và xóa tài khoản' : ''}.</span>
            </div>
            <span className={`set-disc-chev${dataOpen ? ' open' : ''}`} aria-hidden="true">
              <MIcon name="chevD" size={18} />
            </span>
          </button>
          {dataOpen && (
            <div className="set-disc-body">
              <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>Sao lưu</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="m-btn" style={{ flex: 1 }} onClick={exportData}>
                  Tải sao lưu
                </button>
                <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => fileRef.current?.click()}>
                  Nhập tệp
                </button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importData(e.target.files?.[0])} />
              </div>

              <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.78)', marginTop: 4 }}>Làm mới dữ liệu</div>
              {sureClear && user && (
                <div className="sync-actions">
                  <p>Dữ liệu đã lưu của tài khoản sẽ được xóa trên các thiết bị khi đồng bộ.</p>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="m-btn"
                  style={{ flex: 1 }}
                  onClick={() => {
                    if (!sureClear) return setSureClear(true);
                    setSureClear(false);
                    change('Đã xóa dữ liệu đã lưu', (d) => ({ ...emptyData(), settings: d.settings }));
                    onClose();
                  }}
                >
                  {sureClear ? 'Xác nhận xóa' : 'Trang trắng'}
                </button>
                <button
                  type="button"
                  className="m-btn m-btn--coral"
                  style={{ flex: 1 }}
                  onClick={() => {
                    if (!sureReset) return setSureReset(true);
                    setSureReset(false);
                    resetDemo();
                    onClose();
                  }}
                >
                  {sureReset ? 'Xác nhận đặt lại' : 'Đặt lại mẫu'}
                </button>
              </div>

              <PrivacyNote />
              {user && <DeleteAccount buttonClass="m-btn" onDone={onClose} />}
            </div>
          )}
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 12 }}>
          <SupportSection variant="mobile" showFeedback onBeforeOpen={onClose} />
        </div>
      </div>
    </BottomSheet>
  );
}
