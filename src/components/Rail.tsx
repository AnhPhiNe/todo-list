import { useEffect, useState, type MouseEvent } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { pageShowsUnscheduledCount, UNSCHEDULED } from '../lib/labels';
import { fmtTimer, isPaused, leftSeconds, type FocusRun } from '../lib/focus';
import { RUN_EVENT, loadRun } from '../store/focus';
import { unscheduledTasks } from '../lib/agentViews';
import { useStore } from '../store/store';
import { useDuongChon } from '../lib/chuyenTrang';
import { prefetchRoute } from '../lib/routeChunks';
import { useAssistant } from '../store/assistant';
import { useNhanTroLy } from '../store/baoTroLy';
import { AccountMenu } from './AccountMenu';
import { NutCaiRail } from './MoiCai';
import { NhipChu } from './NhipMark';
import { moAmThanh, useCoTieng } from './am-thanh/AmThanh';
import { Icon } from './Icon';
import { RailCreate } from './RailCreate';
import { RAIL_GROUPS, ROUTES } from './routes';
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
  const chon = useDuongChon();
  // đang có phiên tập trung thì huy hiệu ở mục Tập trung đã đủ, không hiện thêm thẻ

  const inbox = unscheduledTasks(data.tasks).length; // cùng số với Hộp việc, khay Lịch và Trợ lý

  const phong = useSoBanHoc();
  const coTieng = useCoTieng();
  const bangMo = useCoBang();

  const nhanAi = useNhanTroLy();
  const extra = (key: string) => {
    if (key === 'ai' && nhanAi.chu && !pathname.startsWith('/tro-ly'))
      return (
        <span className="rail-ai" aria-label={nhanAi.chu} title={nhanAi.chu}>
          {nhanAi.dang && <i className="vong" aria-hidden="true" />}
          {!gon && !nhanAi.dang && (nhanAi.chu === 'Chờ duyệt' ? 'Duyệt' : 'Xem')}
        </span>
      );
    if (key === 'room' && phong.n) return <em className="ban" aria-label={`${phong.n} bạn đang học`} title={`${phong.n} bạn đang học`}>{phong.n}</em>;
    // trang tự hiện số việc chưa xếp giờ thì thanh bên không nhắc lại con số đó
    if (key === 'inbox' && inbox && !pageShowsUnscheduledCount(pathname)) return <em aria-label={`${inbox} việc ${UNSCHEDULED}`}>{inbox}</em>;
    if (key === 'focus' && liveRun) {
      return <span className={`fbadge${livePaused ? ' p' : ''}`}>{fmtTimer(leftSeconds(liveRun, nowMs))}</span>;
    }
    return null;
  };

  // ở Hôm nay: mở khung chat cạnh hồ thay vì rời trang (bấm lần nữa để đóng); trong khung có nút mở toàn trang
  const moTroLy = (e: MouseEvent) => {
    if (!pathname.startsWith('/hom-nay') || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const s = useAssistant.getState();
    s.setPanel(!s.panelOpen);
  };

  return (
    <nav className="rail" aria-label="Điều hướng">
      <div className="brand2">
        <NhipChu className="logo-chu" />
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
      {/* phần giữa tự cuộn khi màn hình thấp, để hàng tài khoản luôn nằm trong tầm mắt */}
      <div className="rail-ds">
        {RAIL_GROUPS.map((g, i) => (
          <div key={i} className="rail-nhom" role="group" aria-label={g.ten ?? 'Hằng ngày'}>
            {g.ten && <span className="rail-ten" aria-hidden="true">{g.ten}</span>}
            {g.keys.filter((k) => (k !== 'room' || phong.mo) && (k !== 'rank' || bangMo)).map((k) => {
              const r = ROUTES.find((x) => x.key === k)!;
              return (
                <NavLink
                  key={k}
                  to={r.path}
                  className={'nv' + (chon === r.path || chon.startsWith(r.path + '/') ? ' on' : '')}
                  title={gon ? r.label : undefined}
                  onClick={k === 'ai' ? moTroLy : undefined}
                  onMouseEnter={() => prefetchRoute(r.path)}
                  onFocus={() => prefetchRoute(r.path)}
                >
                  <Icon name={r.icon} />
                  <span className="nv-t">{r.label}</span>
                  {extra(k)}
                  <svg className="nv-wave" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><path d="M0 3Q6 0 12.500 3T25 3T37.500 3T50 3T62.500 3T75 3T87.500 3T100 3" /></svg>
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>
      {/* Hôm nay đã có nút loa ở góc; trang khác chỉ hiện khi đang có tiếng, để tắt được ngay */}
      {coTieng && !pathname.startsWith('/hom-nay') && (
        <button type="button" className="nv at-loa co" data-am-thanh="" aria-haspopup="dialog" title={gon ? 'Âm thanh' : undefined} aria-label="Âm thanh, đang bật" onClick={moAmThanh}>
          <Icon name="sound" />
          <span className="nv-t">Âm thanh</span>
        </button>
      )}
      <NutCaiRail gon={gon} />
      <AccountMenu onSettings={onSettings} />
    </nav>
  );
}
