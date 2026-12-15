import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { pageShowsUnscheduledCount, UNSCHEDULED } from '../lib/labels';
import { fmtTimer, isPaused, leftSeconds, type FocusRun } from '../lib/focus';
import { modKeyLabel } from '../lib/keys';
import { RUN_EVENT, loadRun } from '../store/focus';
import { unscheduledTasks } from '../lib/agentViews';
import { useStore } from '../store/store';
import { CANH_LIST, canhGhiDe, canhHienTai } from '../lib/canh';
import { useClock } from '../lib/useClock';
import { WEEKDAY_NAME, fmtClock, fromIso, weekday } from '../lib/time';
import { prefetchRoute } from '../lib/routeChunks';
import { useAuth } from '../store/auth';
import { AccountMenu } from './AccountMenu';
import { RailInstallCard } from './InstallPrompt';
import { isWelcomed } from '../pages/ChaoPage';
import { Icon } from './Icon';
import { RailCreate } from './RailCreate';
import { GROUPS, ROUTES } from './routes';

const FOLD_KEY = 'nhip-rail-gon';
const readFold = () => {
  try {
    return localStorage.getItem(FOLD_KEY) === '1';
  } catch {
    return false;
  }
};

/** Khung ngày giờ và cảnh ở đầu thanh bên (mockup 1 Mặt hồ): gợn sóng tĩnh, không chuyển động. */
function RailLake() {
  const { today, now } = useClock();
  const chon = useStore((s) => s.data.settings.canh);
  const canh = canhGhiDe() ?? canhHienTai({ canh: chon }, now);
  const d = fromIso(today);
  return (
    <div className="rail-lake" role="group" aria-label={`${WEEKDAY_NAME[weekday(today)]}, ${d.getDate()}/${d.getMonth() + 1}, ${fmtClock(now)}`}>
      <div className="rl-tm">
        <b>{fmtClock(now)}</b>
        <span className="rl-meta"><span className="rl-d">{WEEKDAY_NAME[weekday(today)]} · {d.getDate()}/{d.getMonth() + 1}</span><span className="rl-c">{CANH_LIST.find((c) => c.key === canh)?.ten}</span></span>
      </div>
      <svg className="rl-wv" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 5Q10 0 20 5T40 5T60 5T80 5T100 5T120 5T140 5T160 5T180 5T200 5" /></svg>
    </div>
  );
}

export function Rail({ onAsk, onSettings }: { onAsk: () => void; onSettings: () => void }) {
  const data = useStore((s) => s.data);
  // thu gọn thanh bên còn cột biểu tượng 80px (như mockup), nhớ giữa các lần mở
  const [gon, setGon] = useState(readFold);
  useEffect(() => {
    document.documentElement.classList.toggle('rail-gon', gon);
    try {
      if (gon) localStorage.setItem(FOLD_KEY, '1');
      else localStorage.removeItem(FOLD_KEY);
    } catch {
      /* chế độ riêng tư: chỉ nhớ trong phiên */
    }
    return () => document.documentElement.classList.remove('rail-gon');
  }, [gon]);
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

  const { pathname } = useLocation();
  // đang có phiên tập trung thì huy hiệu ở mục Tập trung đã đủ, không hiện thêm thẻ

  const user = useAuth((s) => s.user);
  const authOpen = useAuth((s) => s.authModalOpen);
  const inbox = unscheduledTasks(data.tasks).length; // cùng số với Hộp việc, khay Lịch và Trợ lý

  const extra = (key: string) => {
    // trang tự hiện số việc chưa xếp giờ thì thanh bên không nhắc lại con số đó
    if (key === 'inbox' && inbox && !pageShowsUnscheduledCount(pathname)) return <em aria-label={`${inbox} việc ${UNSCHEDULED}`}>{inbox}</em>;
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
        <span className="brand-t">Nhịp</span>
        <button
          type="button"
          className="rail-fold"
          aria-expanded={!gon}
          aria-label={gon ? 'Mở thanh bên' : 'Thu gọn thanh bên'}
          title={gon ? 'Mở thanh bên' : 'Thu gọn thanh bên'}
          onClick={() => setGon((v) => !v)}
        >
          <Icon name="fold" />
        </button>
      </div>
      <RailLake />
      <RailCreate />
      <button type="button" className="nv askb" onClick={onAsk} title={gon ? 'Tìm việc' : 'Tìm trang, việc, thói quen; thêm việc nhanh hoặc hỏi Trợ lý'}>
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
              title={gon ? r.label : undefined}
              onMouseEnter={() => prefetchRoute(r.path)}
              onFocus={() => prefetchRoute(r.path)}
            >
              <Icon name={r.icon} />
              <span className="nv-t">{r.label}</span>
              {extra(r.key)}
              <svg className="nv-wave" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><path d="M0 3Q6 0 12.500 3T25 3T37.500 3T50 3T62.500 3T75 3T87.500 3T100 3" /></svg>
            </NavLink>
          ))}
        </div>
      ))}
      <div className="sp" />
      {!gon && <RailInstallCard busy={authOpen || !(user || isWelcomed())} />}
      <NavLink to="/tro-ly" title={gon ? 'Trợ lý Nhịp' : undefined} className={({ isActive }) => 'rl-assist' + (isActive ? ' on' : '')} onMouseEnter={() => prefetchRoute('/tro-ly')} onFocus={() => prefetchRoute('/tro-ly')}>
        <Icon name="spark" />
        <span className="nv-t">Trợ lý Nhịp</span>
      </NavLink>
      <AccountMenu onSettings={onSettings} />
    </nav>
  );
}
