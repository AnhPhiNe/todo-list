import { activeGoalCount } from '../lib/goals';
import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { askAgent } from '../lib/agentActions';
import { dayStats, fmtTimer, isPaused, leftSeconds, type FocusRun } from '../lib/focus';
import { useClock } from '../lib/useClock';
import { RUN_EVENT, loadRun } from '../store/focus';
import { SYNC_LABEL, remainingCredits, useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { prefetchRoute } from '../lib/routeChunks';
import { Icon } from './Icon';
import { GROUPS, ROUTES } from './routes';

const fmtShort = (m: number) => (m < 60 ? `${m}p` : `${Math.floor(m / 60)}g${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);

/** Chip nhỏ ở đáy thanh bên: số lượt Trợ lý còn lại, bấm mở trang Gói và lượt. */
export function CreditsChip() {
  const profile = useAuth((s) => s.profile);
  // hồ sơ chưa tải xong thì không đoán số lượt (tránh hiện "Còn 5" với người đã mua)
  const unlimited = !profile || Boolean(profile.aiTrialExempt) || profile.plan === 'pro';
  const left = remainingCredits(profile);
  return (
    <Link
      to="/goi"
      className="rail-credits"
      aria-label={unlimited ? 'Gói và lượt Trợ lý. Mở trang Gói và lượt' : `Còn ${left} lượt Trợ lý. Mở trang Gói và lượt`}
    >
      <span aria-hidden="true">✦ {unlimited ? 'Gói và lượt' : `Còn ${left} lượt`}</span>
    </Link>
  );
}

export function Rail({ onAsk, onSettings }: { onAsk: () => void; onSettings: () => void }) {
  const data = useStore((s) => s.data);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const syncState = useAuth((s) => s.syncState);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const { today: td, now } = useClock();
  const [run, setRun] = useState<FocusRun | null>(() => loadRun());
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const sync = () => {
      setRun(loadRun());
      setNowMs(Date.now());
    };
    window.addEventListener(RUN_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(RUN_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const liveRun = run && !run.ended ? run : null;
  const livePaused = liveRun ? isPaused(liveRun) : false;

  useEffect(() => {
    if (!liveRun || livePaused) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [liveRun, livePaused]);

  const inbox = data.tasks.filter((t) => t.status === 'inbox').length;
  const goals = activeGoalCount(data.goals);
  const hDone = data.habits.filter((h) => h.log[td]).length;
  const focusToday = dayStats(data.focus, td).total;
  const goalMin = data.settings.focusGoalMinutes;
  const pct = Math.min(100, Math.round((focusToday / Math.max(1, goalMin)) * 100));
  const focusLabel = `${fmtShort(focusToday)}/${fmtShort(goalMin)}`;
  const displayName = profile?.displayName || (user ? 'Tài khoản' : 'Bạn');
  const avatarChar = (displayName.trim()[0] || 'B').toUpperCase();
  const subLabel = user
    ? syncState === 'synced' && data.habits.length
      ? `${hDone}/${data.habits.length} thói quen · đã đồng bộ`
      : SYNC_LABEL[syncState]
    : data.habits.length
      ? `${hDone}/${data.habits.length} thói quen hôm nay`
      : 'Hồ sơ & Cài đặt';

  const extra = (key: string) => {
    if (key === 'inbox' && inbox) return <em>{inbox}</em>;
    if (key === 'goal' && goals) return <span className="ct">{goals}</span>;
    if (key === 'habit' && data.habits.length)
      return <span className="ct">{hDone === data.habits.length ? '✓' : `${hDone}/${data.habits.length}`}</span>;
    if (key === 'focus' && liveRun) {
      return <span className={`fbadge${livePaused ? ' p' : ''}`}>{fmtTimer(leftSeconds(liveRun, nowMs))}</span>;
    }
    return null;
  };

  return (
    <nav className="rail" aria-label="Điều hướng">
      <div className="brand2">
        <svg viewBox="0 0 34 34" aria-hidden="true">
          <circle cx="17" cy="17" r="17" fill="#fff" />
          <path d="M17 27V16" stroke="#0F7B56" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F" />
        </svg>
        Nhịp
      </div>
      <button type="button" className="askb" onClick={onAsk}>
        <Icon name="spark" size={17} style={{ color: '#FFD27A' }} />
        Hỏi Nhịp…<kbd>Ctrl K</kbd>
      </button>
      {GROUPS.map((g) => (
        <div key={g} style={{ display: 'contents' }}>
          <div className="gl2">{g}</div>
          {ROUTES.filter((r) => r.group === g).map((r) => (
            <NavLink
              key={r.key}
              to={r.path}
              className={({ isActive }) => 'nv' + (isActive ? ' on' : '')}
              onMouseEnter={() => prefetchRoute(r.path)}
              onFocus={() => prefetchRoute(r.path)}
            >
              <Icon name={r.icon} />
              {r.label}
              {extra(r.key)}
            </NavLink>
          ))}
        </div>
      ))}
      <div className="sp" />
      {now >= 19 * 60 && (
        <button type="button" className="rail-eve" onClick={() => askAgent('Chuẩn bị cho ngày mai')}>
          <Icon name="spark" size={15} style={{ color: '#FFD27A' }} />
          <span>Chuẩn bị ngày mai</span>
          <small>→</small>
        </button>
      )}
      {user && <CreditsChip />}
      <div className="rail-util">
        <button type="button" className="nv" onClick={onSettings}>
          <Icon name="gear" />
          Cài đặt
        </button>
        <button type="button" className="nv rail-fb" onClick={openFeedback}>
          <Icon name="chat" />
          Góp ý
        </button>
      </div>
      <button type="button" className="me" onClick={onSettings} aria-label="Hồ sơ và cài đặt">
        <span className="av">
          {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" /> : avatarChar}
          {user && <i className={`sync-dot ${syncState}`} aria-hidden="true" />}
        </span>
        <div>
          <div className="me-top">
            <b>{displayName}</b>
            <em className="me-stat">{focusLabel}</em>
          </div>
          <small>{subLabel}</small>
          {focusToday > 0 && (
            <span className="me-bar" aria-hidden="true">
              <i style={{ width: `${pct}%` }} />
            </span>
          )}
        </div>
      </button>
    </nav>
  );
}
