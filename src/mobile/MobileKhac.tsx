import { useMemo, useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { remainingCredits, useAuth } from '../store/auth';
import type { MobileOutletCtx } from './MobileShell';
import { useStore } from '../store/store';
import { useClock } from '../lib/useClock';
import { addDays, startOfWeek, fmtDuration } from '../lib/time';
import { dayStats, isPaused, leftSeconds } from '../lib/focus';
import { loadRun, RUN_EVENT } from '../store/focus';
import { indexTasks, progress } from '../lib/goals';
import { journalDay, streak as journalStreak } from '../lib/journal';
import { prefetchRoute } from '../lib/routeChunks';
import { useGopYHasNews } from '../lib/useFeedbackBoot';
import { MIcon, type MIconName } from './MobileIcons';
import { Icon } from '../components/Icon';
import './khac.css';

/**
 * Tab "Khác" trên điện thoại (bản gọn 21/12, thay A+): một danh sách, mỗi trang một dòng hai tầng
 * (tên + trạng thái sống). Chỉ Tập trung có nút làm ngay; tích thói quen, chọn cảm xúc đã có ở Hôm nay và trang riêng.
 */
export function MobileKhac({ onSettings, onUrgentBug, extra }: { onSettings: () => void; onUrgentBug: () => void; extra?: React.ReactNode }) {
  const navigate = useNavigate();
  const data = useStore((s) => s.data);
  const { today: td, now } = useClock();
  const gopyNews = useGopYHasNews();
  const profile = useAuth((s) => s.profile);
  const metered = Boolean(profile && !profile.aiTrialExempt && profile.plan !== 'pro');
  const go = (p: string) => navigate(p);

  /* Tập trung */
  const stats = useMemo(() => dayStats(data.focus, td), [data.focus, td]);
  const goal = data.settings.focusGoalMinutes;
  const [run, setRun] = useState(() => loadRun());
  useEffect(() => {
    const sync = () => setRun(loadRun());
    window.addEventListener(RUN_EVENT, sync);
    const id = window.setInterval(sync, 15000);
    return () => {
      window.removeEventListener(RUN_EVENT, sync);
      window.clearInterval(id);
    };
  }, []);
  const running = !!run && !run.ended;
  const focusSub = running
    ? `${run.phase === 'break' ? 'Đang nghỉ' : isPaused(run) ? 'Đang tạm dừng' : 'Đang tập trung'} · ${run.overtime ? 'đếm thêm' : `còn ${Math.max(1, Math.ceil(leftSeconds(run, Date.now()) / 60))} phút`}`
    : `Hôm nay ${stats.total}/${goal} phút`;

  /* Thói quen: việc chưa tích hôm nay, theo giờ nhắc */
  const habits = data.habits;
  const doneN = habits.filter((h) => h.log[td]).length;
  const nextH = [...habits].filter((h) => !h.log[td]).sort((a, b) => (a.at ?? '99').localeCompare(b.at ?? '99'))[0];
  const habitSub = !habits.length ? 'Gieo thói quen đầu tiên' : nextH ? `${doneN}/${habits.length} · tiếp: ${nextH.name}` : `Xong cả ${habits.length} hôm nay`;

  /* Nhật ký */
  const jd = journalDay(td, now);
  const entry = data.journal.find((e) => e.date === jd);
  const jStreak = useMemo(() => journalStreak(data.journal, jd), [data.journal, jd]);
  const journalSub = entry ? `Đã viết hôm nay${jStreak > 1 ? ` · chuỗi ${jStreak} ngày` : ''}` : '';

  /* Mục tiêu: mục tiêu đang làm có hạn gần nhất */
  const idx = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const active = data.goals.filter((g) => !g.done);
  const g0 = [...active].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))[0];
  const goalSub = g0 ? `${g0.title} · ${Math.round(progress(g0, idx) * 100)}%` : 'Đặt mục tiêu đầu tiên';

  /* Nhìn lại: phút tập trung tuần này */
  const weekMin = useMemo(() => {
    const mon = startOfWeek(td);
    const days = new Set(Array.from({ length: 7 }, (_, i) => addDays(mon, i)));
    return data.focus.reduce((s, f) => (days.has(f.date) ? s + f.minutes : s), 0);
  }, [data.focus, td]);
  const reviewSub = weekMin ? `Tuần này tập trung ${fmtDuration(weekMin)}` : 'Tuần này chưa có phiên';

  const row = (path: string, icon: MIconName, hue: string, name: string, sub: string, action?: React.ReactNode) => (
    <li className="kh-li" style={{ ['--hue' as string]: hue }}>
      <button type="button" className="kh-go" onPointerDown={() => prefetchRoute(path)} onClick={() => go(path)}>
        <span className="ic" aria-hidden="true">
          <MIcon name={icon} size={19} />
        </span>
        <span className="t">
          <b>{name}</b>
          {sub && <small>{sub}</small>}
        </span>
        {!action && <Icon name="chevR" />}
      </button>
      {action}
    </li>
  );

  return (
    <div className="kh">
      <h1 className="kh-title">Khác</h1>

      <ul className="kh-list" aria-label="Các trang">
        {row(
          '/tap-trung',
          'timer',
          '#ffd2a1',
          'Tập trung',
          focusSub,
          running ? (
            <span className="kh-live" aria-hidden="true" />
          ) : (
            <button type="button" className="kh-start" aria-label="Bắt đầu tập trung 25 phút" onClick={() => go('/tap-trung?min=25&go=1')}>
              <Icon name="play" />
              25 phút
            </button>
          ),
        )}
        {row('/thoi-quen', 'sprig', '#8fd3c0', 'Thói quen', habitSub)}
        {row('/nhat-ky', 'journal', '#c3b0ec', 'Nhật ký', journalSub)}
        {row('/muc-tieu', 'target', '#f3a9b9', 'Mục tiêu', goalSub)}
        {row('/nhin-lai', 'review', '#9cc4f0', 'Nhìn lại', reviewSub)}
      </ul>

      <div className="kh-list kh-plain">
        <button type="button" className="kh-row" onPointerDown={() => prefetchRoute('/tro-ly')} onClick={() => go('/tro-ly')}>
          <MIcon name="spark" size={19} />
          <span>Trợ lý Nhịp</span>
          <Icon name="chevR" />
        </button>
        <button type="button" className="kh-row" onClick={onSettings}>
          <MIcon name="gear" size={19} />
          <span>Cài đặt</span>
          <Icon name="chevR" />
        </button>
        <button type="button" className="kh-row" onPointerDown={() => prefetchRoute('/gop-y')} onClick={() => go('/gop-y')}>
          <MIcon name="chat" size={19} />
          <span>Góp ý</span>
          {gopyNews && <em className="kh-new">Mới</em>}
          <Icon name="chevR" />
        </button>
        {metered && (
          <button type="button" className="kh-row" onPointerDown={() => prefetchRoute('/goi')} onClick={() => go('/goi')}>
            <MIcon name="spark" size={19} />
            <span>Lượt Trợ lý · còn {remainingCredits(profile)}</span>
            <Icon name="chevR" />
          </button>
        )}
        {extra}
      </div>
      <button type="button" className="kh-urgent" onClick={onUrgentBug}>
        <MIcon name="flag" size={15} /> Báo lỗi gấp
      </button>
    </div>
  );
}

/** Trang /khac trong khung điện thoại: lấy Cài đặt và các dòng phụ (cài app, Bắt đầu) từ khung. */
export function MobileKhacPage() {
  const ctx = useOutletContext<MobileOutletCtx | undefined>();
  const openUrgentBug = useAuth((s) => s.openUrgentBug);
  return <MobileKhac onSettings={() => ctx?.openSettings()} onUrgentBug={openUrgentBug} extra={ctx?.khacExtra} />;
}
