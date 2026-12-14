import { activeGoalCount } from '../lib/goals';
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { pageShowsUnscheduledCount, UNSCHEDULED } from '../lib/labels';
import { askAgent } from '../lib/agentActions';
import { fmtTimer, isPaused, leftSeconds, type FocusRun } from '../lib/focus';
import { useClock } from '../lib/useClock';
import { modKeyLabel } from '../lib/keys';
import { nextUp } from '../lib/nextUp';
import { fmtClock } from '../lib/time';
import { RUN_EVENT, loadRun } from '../store/focus';
import { unscheduledTasks } from '../lib/agentViews';
import { useStore } from '../store/store';
import { prefetchRoute } from '../lib/routeChunks';
import { useAuth } from '../store/auth';
import { AccountMenu } from './AccountMenu';
import { RailInstallCard } from './InstallPrompt';
import { isWelcomed } from '../pages/ChaoPage';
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

  const navigate = useNavigate();
  const { pathname } = useLocation();
  // đang có phiên tập trung thì huy hiệu ở mục Tập trung đã đủ, không hiện thêm thẻ
  const next = liveRun ? null : nextUp(data, td, now);

  const user = useAuth((s) => s.user);
  const authOpen = useAuth((s) => s.authModalOpen);
  const inbox = unscheduledTasks(data.tasks).length; // cùng số với Hộp việc, khay Lịch và Trợ lý
  const goals = activeGoalCount(data.goals);
  const hDone = data.habits.filter((h) => h.log[td]).length;

  const extra = (key: string) => {
    // trang tự hiện số việc chưa xếp giờ thì thanh bên không nhắc lại con số đó
    if (key === 'inbox' && inbox && !pageShowsUnscheduledCount(pathname)) return <em aria-label={`${inbox} việc ${UNSCHEDULED}`}>{inbox}</em>;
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
        <svg className="logo-glyph" viewBox="0 0 32 32" aria-hidden="true">
          <circle fill="currentColor" stroke="none" cx="16" cy="13" r="6" />
          <path d="M5 16a11 11 0 0 1 22 0M2 20q6-3 14 0t14 0M6 24q5-2.3 10 0t10 0M12 28q3-1 8 0" />
        </svg>
        Nhịp
      </div>
      <RailCreate />
      <button type="button" className="nv askb" onClick={onAsk} title="Tìm trang, việc, thói quen; thêm việc nhanh hoặc hỏi Trợ lý">
        <Icon name="search" />
        <span className="askb-t">Tìm việc</span>
        <kbd>{modKeyLabel('K')}</kbd>
      </button>
      {GROUPS.map((g) => (
        <div key={g} style={{ display: 'contents' }}>
          <hr className="rl-sep" />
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
      {next && (
        <div className={`rail-next${next.live ? ' live' : ''}`}>
          <div className="rn-txt">
            <span className="rn-k">
              {next.live ? 'Đang diễn ra' : 'Tiếp theo'} · {fmtClock(next.task.start ?? 0)}
            </span>
            <b title={next.task.title}>{next.task.title}</b>
          </div>
          <button
            type="button"
            className="rn-go"
            aria-label="Bắt đầu tập trung cho việc tiếp theo"
            title="Bắt đầu tập trung cho việc này"
            onClick={() =>
              navigate(
                `/tap-trung?task=${encodeURIComponent(next.task.title)}&min=${Math.min(next.task.duration, 180)}&p=${encodeURIComponent(next.task.labelId)}`,
              )
            }
          >
            <Icon name="timer" size={16} />
          </button>
        </div>
      )}
      <RailInstallCard busy={authOpen || !(user || isWelcomed())} />
      {now >= 19 * 60 && (
        <button type="button" className="rail-eve" onClick={() => askAgent('Chuẩn bị cho ngày mai')}>
          <Icon name="firefly" size={14} style={{ color: '#FFD27A' }} />
          <span>Chuẩn bị ngày mai</span>
          <Icon name="arrow" size={14} />
        </button>
      )}
      <NavLink to="/tro-ly" className={({ isActive }) => 'rl-assist' + (isActive ? ' on' : '')} onMouseEnter={() => prefetchRoute('/tro-ly')} onFocus={() => prefetchRoute('/tro-ly')}>
        <Icon name="spark" />
        Trợ lý Nhịp
      </NavLink>
      <AccountMenu onSettings={onSettings} />
    </nav>
  );
}
