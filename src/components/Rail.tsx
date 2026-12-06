import { activeGoalCount } from '../lib/goals';
import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { askAgent } from '../lib/agentActions';
import { fmtTimer, isPaused, leftSeconds, type FocusRun } from '../lib/focus';
import { useClock } from '../lib/useClock';
import { RUN_EVENT, loadRun } from '../store/focus';
import { useStore } from '../store/store';
import { prefetchRoute } from '../lib/routeChunks';
import { useAuth } from '../store/auth';
import { AccountMenu } from './AccountMenu';
import { RailInstallCard } from './InstallPrompt';
import { isWelcomed } from './Welcome';
import { Icon } from './Icon';
import { RailCreate } from './RailCreate';
import { GROUPS, ROUTES } from './routes';

export function Rail({ onAsk, onSettings }: { onAsk: () => void; onSettings: () => void }) {
  const data = useStore((s) => s.data);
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

  const user = useAuth((s) => s.user);
  const authOpen = useAuth((s) => s.authModalOpen);
  const inbox = data.tasks.filter((t) => t.status === 'inbox').length;
  const goals = activeGoalCount(data.goals);
  const hDone = data.habits.filter((h) => h.log[td]).length;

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
      <RailCreate />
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
      <RailInstallCard busy={authOpen || !(user || isWelcomed())} />
      {now >= 19 * 60 && (
        <button type="button" className="rail-eve" onClick={() => askAgent('Chuẩn bị cho ngày mai')}>
          <Icon name="spark" size={14} style={{ color: '#FFD27A' }} />
          <span>Chuẩn bị ngày mai</span>
          <Icon name="arrow" size={14} />
        </button>
      )}
      <AccountMenu onSettings={onSettings} />
    </nav>
  );
}
