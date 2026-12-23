import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { pageShowsUnscheduledCount, UNSCHEDULED } from '../lib/labels';
import { fmtTimer, isPaused, leftSeconds, type FocusRun } from '../lib/focus';
import { RUN_EVENT, loadRun } from '../store/focus';
import { unscheduledTasks } from '../lib/agentViews';
import { useStore } from '../store/store';
import { prefetchRoute } from '../lib/routeChunks';
import { useAssistant } from '../store/assistant';
import { useAuth } from '../store/auth';
import { AccountMenu } from './AccountMenu';
import { RailInstallCard } from './InstallPrompt';
import { NhipGlyph } from './NhipMark';
import { isWelcomed } from '../pages/ChaoPage';
import { Icon } from './Icon';
import { RailCreate } from './RailCreate';
import { GROUPS, ROUTES } from './routes';
import { useCoBang } from '../store/daMo';
import { useSoBanHoc } from '../store/useSoBanHoc';
import { useXepHang } from '../store/xepHang';

const FOLD_KEY = 'nhip-rail-gon';
const readFold = () => {
  try {
    return localStorage.getItem(FOLD_KEY) === '1';
  } catch {
    return false;
  }
};

export function Rail({ onSettings }: { onAsk?: () => void; onSettings: () => void }) {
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

  const phong = useSoBanHoc();
  const bangMo = useCoBang();

  const extra = (key: string) => {
    if (key === 'room' && phong.n) return <em className="ban" aria-label={`${phong.n} bạn đang học`} title={`${phong.n} bạn đang học`}>{phong.n}</em>;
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
        <NhipGlyph className="logo-glyph" />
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
      <RailCreate />
      {/* một danh sách cách đều, không chia nhóm: khoảng ngắt mà không có tên nhóm thì người xem phải đoán */}
      {GROUPS.flatMap((g) => ROUTES.filter((r) => r.group === g && (r.key !== 'room' || phong.mo) && (r.key !== 'rank' || bangMo))).map((r) => (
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
      {/* ở Hôm nay: mở khung chat cạnh hồ thay vì rời trang (bấm lần nữa để đóng); trong khung có nút mở toàn trang */}
      <NavLink
        to="/tro-ly"
        onClick={(e) => {
          if (!pathname.startsWith('/hom-nay') || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          const s = useAssistant.getState();
          s.setPanel(!s.panelOpen);
        }}
        title={gon ? 'Trợ lý Nhịp' : undefined} className={({ isActive }) => 'nv rl-assist' + (isActive ? ' on' : '')} onMouseEnter={() => prefetchRoute('/tro-ly')} onFocus={() => prefetchRoute('/tro-ly')}>
        <Icon name="spark" />
        <span className="nv-t">Trợ lý Nhịp</span>
        <svg className="nv-wave" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><path d="M0 3Q6 0 12.500 3T25 3T37.500 3T50 3T62.500 3T75 3T87.500 3T100 3" /></svg>
      </NavLink>
      <div className="sp" />
      {!gon && <RailInstallCard busy={authOpen || !(user || isWelcomed())} />}
      <AccountMenu onSettings={onSettings} />
    </nav>
  );
}
