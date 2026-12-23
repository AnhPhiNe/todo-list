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
import { Duck } from '../components/duck/Duck';
import { Icon } from '../components/Icon';
import { useSoBanHoc } from '../store/useSoBanHoc';
import { useXepHang } from '../store/xepHang';
import './khac.css';

/**
 * Tab "Tất cả" trên điện thoại (22/12, trước là "Khác"): mỗi trang một ô lớn có hình cho thấy đang tới đâu,
 * để không ai bỏ lỡ chức năng; Trợ lý đứng đầu, Tập trung có nút làm ngay; cài đặt và hỗ trợ gom riêng ở dưới.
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

  const phong = useSoBanHoc();
  const bang = useXepHang();

  /* Thói quen: việc chưa tích hôm nay, theo giờ nhắc */
  const habits = data.habits;
  const doneN = habits.filter((h) => h.log[td]).length;
  const nextH = [...habits].filter((h) => !h.log[td]).sort((a, b) => (a.at ?? '99').localeCompare(b.at ?? '99'))[0];
  const habitSub = !habits.length ? 'Gieo thói quen đầu tiên' : nextH ? `${doneN}/${habits.length}, tiếp: ${nextH.name}` : `Xong cả ${habits.length} hôm nay`;

  /* Nhật ký */
  const jd = journalDay(td, now);
  const entry = data.journal.find((e) => e.date === jd);
  const jStreak = useMemo(() => journalStreak(data.journal, jd), [data.journal, jd]);
  const journalSub = entry ? `Đã viết hôm nay${jStreak > 1 ? ` · chuỗi ${jStreak} ngày` : ''}` : 'Hôm nay bạn thấy sao?';

  /* Mục tiêu: mục tiêu đang làm có hạn gần nhất */
  const idx = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const active = data.goals.filter((g) => !g.done);
  const g0 = [...active].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))[0];
  const goalSub = g0 ? `${Math.round(progress(g0, idx) * 100)}% · ${g0.title}` : 'Đặt mục tiêu đầu tiên';

  /* Nhìn lại: phút tập trung tuần này */
  const week = useMemo(() => {
    const mon = startOfWeek(td);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      return data.focus.reduce((s, f) => (f.date === d ? s + f.minutes : s), 0);
    });
  }, [data.focus, td]);
  const weekMin = week.reduce((s, m) => s + m, 0);
  const reviewSub = weekMin ? `Tuần này ${fmtDuration(weekMin)}` : 'Xem tuần qua làm được gì';

  /** ô của một trang: biểu tượng, tên, hình nhỏ cho thấy đang tới đâu, một dòng nói rõ */
  const o = (path: string, icon: MIconName, hue: string, name: string, sub: string, hinh?: React.ReactNode) => (
    <li className="kh-o" style={{ ['--hue' as string]: hue }}>
      <button type="button" onPointerDown={() => prefetchRoute(path)} onClick={() => go(path)}>
        <span className="ic" aria-hidden="true">
          <MIcon name={icon} size={22} />
        </span>
        <b>{name}</b>
        <small>{sub}</small>
        {hinh && (
          <span className="kh-hinh" aria-hidden="true">
            {hinh}
          </span>
        )}
      </button>
    </li>
  );
  const vach = (p: number) => (
    <span className="kh-vach">
      <i style={{ width: `${Math.max(0, Math.min(1, p)) * 100}%` }} />
    </span>
  );
  const cao = Math.max(...week, 1);

  return (
    <div className="kh">
      <h1 className="kh-title">Tất cả</h1>

      <ul className="kh-luoi" aria-label="Các trang">
        <li className="kh-o kh-dai" style={{ ['--hue' as string]: '#ffd2a1' }}>
          <button type="button" onPointerDown={() => prefetchRoute('/tro-ly')} onClick={() => go('/tro-ly')}>
            <Duck size={50} className="kh-vit" />
            <span className="t">
              <b>Trợ lý Nhịp</b>
              <small>Nhắn một câu, Nhịp lo xếp lịch</small>
            </span>
            <Icon name="chevR" />
          </button>
        </li>
        <li className="kh-o kh-dai" style={{ ['--hue' as string]: '#ffd2a1' }}>
          <button type="button" onPointerDown={() => prefetchRoute('/tap-trung')} onClick={() => go('/tap-trung')}>
            <span className="ic" aria-hidden="true">
              <MIcon name="timer" size={22} />
            </span>
            <span className="t">
              <b>Tập trung</b>
              <small>{focusSub}</small>
              {!running && vach(goal ? stats.total / goal : 0)}
            </span>
          </button>
          {running ? (
            <span className="kh-live" aria-hidden="true" />
          ) : (
            <button type="button" className="kh-start" aria-label="Bắt đầu tập trung 25 phút" onClick={() => go('/tap-trung?min=25&go=1')}>
              <Icon name="play" />
              25 phút
            </button>
          )}
        </li>
        {phong.mo && (
          <li className="kh-o kh-dai" style={{ ['--hue' as string]: '#ffd2a1' }}>
            <button type="button" onPointerDown={() => prefetchRoute('/phong')} onClick={() => go('/phong')}>
              <span className="ic" aria-hidden="true">
                <MIcon name="lodge" size={22} />
              </span>
              <span className="t">
                <b>Học cùng bạn</b>
                <small>{!phong.phong ? 'Rủ bạn vào chung một phòng' : phong.n ? `${phong.n} bạn đang học` : 'Chưa ai học lúc này'}</small>
              </span>
              <Icon name="chevR" />
            </button>
          </li>
        )}
        {bang.tai !== 'chuaMo' && (
          <li className="kh-o kh-dai" style={{ ['--hue' as string]: '#ffd2a1' }}>
            <button type="button" onPointerDown={() => prefetchRoute('/xep-hang')} onClick={() => go('/xep-hang')}>
              <span className="ic" aria-hidden="true">
                <MIcon name="sail" size={22} />
              </span>
              <span className="t">
                <b>Xếp hạng</b>
                <small>{bang.toi?.joined ? `Bạn đang có tên là ${bang.toi.name}` : 'Xem ai học chăm nhất tuần này'}</small>
              </span>
              <Icon name="chevR" />
            </button>
          </li>
        )}
        {o(
          '/thoi-quen',
          'sprig',
          '#8fd3c0',
          'Thói quen',
          habitSub,
          habits.length > 0 && (
            <span className="kh-cham">
              {habits.slice(0, 8).map((h, i) => (
                <i key={h.id} className={i < doneN ? 'on' : ''} />
              ))}
            </span>
          ),
        )}
        {o('/muc-tieu', 'target', '#f3a9b9', 'Mục tiêu', goalSub, g0 && vach(progress(g0, idx)))}
        {o('/nhat-ky', 'journal', '#c3b0ec', 'Nhật ký', journalSub)}
        {o(
          '/nhin-lai',
          'review',
          '#9cc4f0',
          'Nhìn lại',
          reviewSub,
          weekMin > 0 && (
            <span className="kh-cot">
              {week.map((m, i) => (
                <i key={i} className={m ? 'on' : ''} style={{ height: `${Math.max(3, (m / cao) * 20)}px` }} />
              ))}
            </span>
          ),
        )}
      </ul>

      <div className="kh-phu" role="group" aria-label="Cài đặt và hỗ trợ">
        <button type="button" className="kh-row" onClick={onSettings}>
          <MIcon name="gear" size={19} />
          <span>Cài đặt</span>
        </button>
        <button type="button" className="kh-row" onPointerDown={() => prefetchRoute('/gop-y')} onClick={() => go('/gop-y')}>
          <MIcon name="chat" size={19} />
          <span>Góp ý</span>
          {gopyNews && <em className="kh-new">Mới</em>}
        </button>
        {metered && (
          <button type="button" className="kh-row" onPointerDown={() => prefetchRoute('/goi')} onClick={() => go('/goi')}>
            <MIcon name="spark" size={19} />
            <span>Còn {remainingCredits(profile)} lượt Trợ lý</span>
          </button>
        )}
        <button type="button" className="kh-row" onClick={onUrgentBug}>
          <MIcon name="flag" size={19} />
          <span>Báo lỗi gấp</span>
        </button>
        {extra}
      </div>
    </div>
  );
}

/** Trang /khac trong khung điện thoại: lấy Cài đặt và các dòng phụ (cài app, Bắt đầu) từ khung. */
export function MobileKhacPage() {
  const ctx = useOutletContext<MobileOutletCtx | undefined>();
  const openUrgentBug = useAuth((s) => s.openUrgentBug);
  return <MobileKhac onSettings={() => ctx?.openSettings()} onUrgentBug={openUrgentBug} extra={ctx?.khacExtra} />;
}
