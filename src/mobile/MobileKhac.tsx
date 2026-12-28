import { useMemo, useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { remainingCredits, useAuth } from '../store/auth';
import type { MobileOutletCtx } from './MobileShell';
import { useStore } from '../store/store';
import { soMoc } from '../lib/uuTien';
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
import { useCanh } from '../lib/useCanh';
import { useCoBang } from '../store/daMo';
import { useSoBanHoc } from '../store/useSoBanHoc';
import { useXepHang } from '../store/xepHang';
import './khac.css';

/**
 * Tab "Tất cả" trên điện thoại (28/12): Tập trung trên nền cảnh hồ, Học cùng bạn và Xếp hạng là hai thẻ có hình;
 * Trợ lý và bốn trang của mỗi ngày là một danh sách, bên phải có hình cho thấy đang tới đâu. Việc hôm nay chưa làm thì dòng chữ đổi màu nhấn để khỏi quên.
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

  const canh = useCanh();
  const phong = useSoBanHoc();
  const bang = useXepHang();
  const coBang = useCoBang();

  /* Thói quen: việc chưa tích hôm nay, theo giờ nhắc */
  const habits = data.habits;
  const doneN = habits.filter((h) => h.log[td]).length;
  const nextH = [...habits].filter((h) => !h.log[td]).sort((a, b) => soMoc(a.at ?? '99', b.at ?? '99'))[0];
  const habitSub = !habits.length ? 'Chưa có thói quen nào' : nextH ? `Còn ${habits.length - doneN} hôm nay` : 'Hôm nay xong cả';

  /* Nhật ký */
  const jd = journalDay(td, now);
  const entry = data.journal.find((e) => e.date === jd);
  const jStreak = useMemo(() => journalStreak(data.journal, jd), [data.journal, jd]);
  const journalSub = entry ? (jStreak > 1 ? `Đã viết, ${jStreak} ngày liền` : 'Hôm nay đã viết') : 'Hôm nay chưa viết';

  /** bảy ngày gần nhất, ngày nào đã viết */
  const viet = useMemo(() => Array.from({ length: 7 }, (_, i) => data.journal.some((e) => e.date === addDays(jd, i - 6))), [data.journal, jd]);

  /* Mục tiêu: mục tiêu đang làm có hạn gần nhất */
  const idx = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const active = data.goals.filter((g) => !g.done);
  const g0 = [...active].sort((a, b) => soMoc(a.due ?? '9999', b.due ?? '9999'))[0];
  const goalSub = g0 ? g0.title : 'Chưa có mục tiêu nào';

  /* Nhìn lại: phút tập trung tuần này */
  const week = useMemo(() => {
    const mon = startOfWeek(td);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      return data.focus.reduce((s, f) => (f.date === d ? s + f.minutes : s), 0);
    });
  }, [data.focus, td]);
  const weekMin = week.reduce((s, m) => s + m, 0);
  const reviewSub = weekMin ? `Tuần này ${fmtDuration(weekMin)}` : 'Xem lại tuần qua';

  /** dòng của một trang: biểu tượng, tên, một câu nói rõ đang tới đâu; bên phải là hình nhỏ, hoặc chữ mời khi chưa có gì */
  const o = (path: string, icon: MIconName, hue: string, name: string, sub: string, hinh?: React.ReactNode, nho = false, moi?: string) => (
    <li className="kh-o" style={{ ['--hue' as string]: hue }}>
      <button type="button" onPointerDown={() => prefetchRoute(path)} onClick={() => go(path)}>
        <MIcon name={icon} size={22} />
        <span className="t">
          <b>{name}</b>
          <small className={nho ? 'nho' : undefined}>{sub}</small>
        </span>
        {hinh ? (
          <span className="kh-hinh" aria-hidden="true">
            {hinh}
          </span>
        ) : (
          moi && <span className="kh-moi">{moi}</span>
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
        <li className="kh-tt" style={{ backgroundImage: `linear-gradient(90deg,#0b1030e6,#0b103094 58%,#0b103040),url(/ho/${canh}-900.webp)` }}>
          <button type="button" className="kh-tt-chinh" onPointerDown={() => prefetchRoute('/tap-trung')} onClick={() => go('/tap-trung')}>
            <b>Tập trung</b>
            <small>{focusSub}</small>
            {!running && vach(goal ? stats.total / goal : 0)}
          </button>
          {running ? (
            <span className="kh-live" aria-hidden="true" />
          ) : (
            <button type="button" className="kh-start" aria-label="Bắt đầu tập trung 25 phút" onClick={() => go('/tap-trung?min=25&go=1')}>
              <span>Bắt đầu </span>25 phút
            </button>
          )}
        </li>
        {phong.mo && (
          <li className={'kh-the' + (coBang ? '' : ' ca')}>
            <button type="button" onPointerDown={() => prefetchRoute('/phong')} onClick={() => go('/phong')}>
              <img src="/phong/the-phong.webp" alt="" width={696} height={288} decoding="async" />
              <b>Học cùng bạn</b>
              <small className={phong.n ? 'nho' : undefined}>{!phong.phong ? 'Rủ bạn vào phòng' : phong.n ? `${phong.n} bạn đang học` : 'Chưa ai học'}</small>
            </button>
          </li>
        )}
        {coBang && (
          <li className={'kh-the' + (phong.mo ? '' : ' ca')}>
            <button type="button" onPointerDown={() => prefetchRoute('/xep-hang')} onClick={() => go('/xep-hang')}>
              <span className="kh-buc" aria-hidden="true">
                <i>2</i>
                <i>1</i>
                <i>3</i>
              </span>
              <b>Xếp hạng</b>
              <small>{bang.toi?.joined ? 'Bạn đang có tên' : 'Ai chăm nhất tuần'}</small>
            </button>
          </li>
        )}
        <li className="kh-ds">
          <ul>
            <li className="kh-o kh-tl">
              <button type="button" onPointerDown={() => prefetchRoute('/tro-ly')} onClick={() => go('/tro-ly')}>
                <Duck size={34} className="kh-vit" />
                <span className="t">
                  <b>Trợ lý Nhịp</b>
                  <small>Nhắn để xếp lịch</small>
                </span>
              </button>
              {metered && (
                <button type="button" className="kh-luot" aria-label={`Còn ${remainingCredits(profile)} lượt Trợ lý. Xem chi tiết`} onPointerDown={() => prefetchRoute('/goi')} onClick={() => go('/goi')}>
                  Còn {remainingCredits(profile)} lượt
                </button>
              )}
            </li>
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
              Boolean(nextH),
              'Thêm',
            )}
            {o(
              '/muc-tieu',
              'target',
              '#f3a9b9',
              'Mục tiêu',
              goalSub,
              g0 && (
                <span className="kh-pt">
                  {vach(progress(g0, idx))}
                  <em>{Math.round(progress(g0, idx) * 100)}%</em>
                </span>
              ),
              false,
              'Thêm',
            )}
            {o('/nhat-ky', 'journal', '#c3b0ec', 'Nhật ký', journalSub, viet.some(Boolean) && <span className="kh-cham">{viet.map((v, i) => <i key={i} className={v ? 'on' : ''} />)}</span>, !entry, 'Viết')}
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
        </li>
      </ul>

      <div className="kh-phu" role="group" aria-label="Cài đặt và hỗ trợ">
        {extra}
        <div className="kh-hang">
          <button type="button" className="kh-nut" onClick={onSettings}>
            <MIcon name="gear" size={21} />
            <span>Cài đặt</span>
          </button>
          <button type="button" className="kh-nut" onPointerDown={() => prefetchRoute('/gop-y')} onClick={() => go('/gop-y')}>
            <MIcon name="chat" size={21} />
            <span>Góp ý</span>
            {gopyNews && <em className="kh-new">Mới</em>}
          </button>
          <button type="button" className="kh-nut" onClick={onUrgentBug}>
            <MIcon name="flag" size={21} />
            <span>Báo lỗi gấp</span>
          </button>
        </div>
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
