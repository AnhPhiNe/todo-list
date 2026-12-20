import { useMemo, useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { useAuth } from '../store/auth';
import type { MobileOutletCtx } from './MobileShell';
import { useStore } from '../store/store';
import { useClock } from '../lib/useClock';
import { addDays, startOfWeek, fmtDuration } from '../lib/time';
import { dayStats, isPaused, leftSeconds } from '../lib/focus';
import { loadRun, RUN_EVENT } from '../store/focus';
import { toggleHabitDay } from '../store/habits';
import { indexTasks, nextTask, progress } from '../lib/goals';
import { journalDay, entryToDraft, streak as journalStreak } from '../lib/journal';
import { getDrafts, setDraft, useDrafts } from '../store/journal';
import { Face } from '../pages/journal/parts';
import { haptic } from '../lib/useDragMove';
import { prefetchRoute } from '../lib/routeChunks';
import { useGopYHasNews } from '../lib/useFeedbackBoot';
import { MIcon } from './MobileIcons';
import { Icon } from '../components/Icon';
import './khac.css';

const QUICK_MIN = [10, 25, 50, 90] as const;
const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

/**
 * Tab "Khác" trên điện thoại (A+, duyệt 21/12): 5 trang phụ thành ô làm được việc ngay.
 * Bấm tên ô để mở trang; nút trong ô làm luôn: bắt đầu tập trung, tích thói quen, chọn cảm xúc nhật ký.
 */
export function MobileKhac({ onSettings, onUrgentBug, extra }: { onSettings: () => void; onUrgentBug: () => void; extra?: React.ReactNode }) {
  const navigate = useNavigate();
  const data = useStore((s) => s.data);
  const { today: td, now } = useClock();
  const gopyNews = useGopYHasNews();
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

  /* Thói quen: việc chưa tích hôm nay, theo giờ nhắc */
  const habits = data.habits;
  const doneN = habits.filter((h) => h.log[td]).length;
  const todo = [...habits].filter((h) => !h.log[td]).sort((a, b) => (a.at ?? '99').localeCompare(b.at ?? '99')).slice(0, 3);
  const [ticked, setTicked] = useState<string | null>(null);
  const tick = (id: string) => {
    toggleHabitDay(id, td, td);
    haptic(12);
    setTicked(id);
    window.setTimeout(() => setTicked(null), 600);
  };

  /* Nhật ký */
  const jd = journalDay(td, now);
  const entry = data.journal.find((e) => e.date === jd);
  const drafts = useDrafts();
  const curMood = drafts[jd]?.mood ?? entry?.mood ?? null;
  const jStreak = useMemo(() => journalStreak(data.journal, jd), [data.journal, jd]);
  const pickMood = (m: number) => {
    const base = getDrafts()[jd] ?? entryToDraft(entry);
    setDraft(jd, { ...base, mood: m });
    haptic(10);
    go('/nhat-ky');
  };

  /* Mục tiêu: mục tiêu đang làm có hạn gần nhất */
  const idx = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const active = data.goals.filter((g) => !g.done);
  const g0 = [...active].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))[0];
  const nx = g0 ? nextTask(g0, idx) : null;
  const gp = g0 ? Math.round(progress(g0, idx) * 100) : 0;
  const goalColor = g0 ? (data.labels.find((l) => l.id === g0.labelId)?.color ?? '#9fe0c8') : '#9fe0c8';

  /* Nhìn lại: phút tập trung 7 ngày tuần này */
  const week = useMemo(() => {
    const mon = startOfWeek(td);
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      return { d, m: data.focus.reduce((s, f) => (f.date === d ? s + f.minutes : s), 0) };
    });
  }, [data.focus, td]);
  const weekMin = week.reduce((s, x) => s + x.m, 0);
  const weekMax = Math.max(60, ...week.map((x) => x.m));

  const head = (path: string, icon: Parameters<typeof MIcon>[0]['name'], name: string, aside: React.ReactNode) => (
    <button type="button" className="kh-h" onPointerDown={() => prefetchRoute(path)} onClick={() => go(path)}>
      <MIcon name={icon} size={20} />
      <b>{name}</b>
      <small>{aside}</small>
      <Icon name="chevR" />
    </button>
  );

  return (
    <div className="kh">
      <h1 className="kh-title">Khác</h1>

      <section className="kh-card" aria-label="Tập trung">
        {head('/tap-trung', 'timer', 'Tập trung', `${stats.total} / ${goal} phút`)}
        {running ? (
          <button type="button" className="kh-run" onClick={() => go('/tap-trung')}>
            <span className="dot" aria-hidden="true" />
            {run.phase === 'break' ? 'Đang nghỉ' : isPaused(run) ? 'Đang tạm dừng' : 'Đang tập trung'}
            {run.title ? ` · ${run.title}` : ''}
            <em>{run.overtime ? 'đếm thêm' : `còn ${Math.max(1, Math.ceil(leftSeconds(run, Date.now()) / 60))} phút`}</em>
          </button>
        ) : (
          <div className="kh-qs" role="group" aria-label="Bắt đầu tập trung ngay">
            {QUICK_MIN.map((m) => (
              <button key={m} type="button" className={m === 25 ? 'p' : undefined} aria-label={`Bắt đầu tập trung ${m} phút`} onClick={() => go(`/tap-trung?min=${m}&go=1`)}>
                {m}′
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="kh-card" aria-label="Thói quen">
        {head('/thoi-quen', 'sprig', 'Thói quen', habits.length ? `${doneN} / ${habits.length} hôm nay` : '')}
        {!habits.length ? (
          <button type="button" className="kh-empty" onClick={() => go('/thoi-quen')}>
            <MIcon name="plus" size={18} /> Gieo thói quen đầu tiên
          </button>
        ) : todo.length ? (
          <ul className="kh-hb">
            {todo.map((h) => (
              <li key={h.id}>
                <button type="button" aria-pressed={false} aria-label={`Đánh dấu đã làm: ${h.name}`} className={ticked === h.id ? 'on' : undefined} onClick={() => tick(h.id)}>
                  <i aria-hidden="true">{ticked === h.id && <Icon name="check" />}</i>
                  <span>{h.name}</span>
                  {h.at && <small className="m-num">{h.at}</small>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="kh-ok">
            <i aria-hidden="true">
              <Icon name="check" />
            </i>
            Xong hết thói quen hôm nay.
          </p>
        )}
      </section>

      <section className="kh-card" aria-label="Nhật ký">
        {head('/nhat-ky', 'journal', 'Nhật ký', entry ? 'Đã viết hôm nay' : jStreak > 1 ? `Chuỗi ${jStreak} ngày` : 'Hôm nay bạn thấy sao?')}
        <div className="kh-faces" role="radiogroup" aria-label="Cảm xúc hôm nay">
          {[0, 1, 2, 3, 4].map((m) => (
            <button key={m} type="button" role="radio" style={{ ['--mc' as string]: ['#8497c4', '#a08fc4', '#bdb2a6', '#86b8a4', '#e3bf86'][m] }} aria-checked={curMood === m} aria-label={['Mệt', 'Hơi chán', 'Bình thường', 'Ổn', 'Tuyệt'][m]} onClick={() => pickMood(m)}>
              <Face mood={m} />
            </button>
          ))}
        </div>
      </section>

      <div className="kh-two">
        <section className="kh-card kh-sm" aria-label="Mục tiêu">
          {head('/muc-tieu', 'target', 'Mục tiêu', '')}
          {g0 ? (
            <button type="button" className="kh-goal" onClick={() => go('/muc-tieu')}>
              <b>{g0.title}</b>
              <small>{nx ? `Tiếp: ${nx.task.title}` : `${active.length} đang theo đuổi`}</small>
              <span className="pb" aria-hidden="true">
                <i style={{ width: `${gp}%`, background: goalColor }} />
              </span>
            </button>
          ) : (
            <button type="button" className="kh-empty" onClick={() => go('/muc-tieu')}>
              Đặt mục tiêu đầu tiên
            </button>
          )}
        </section>
        <section className="kh-card kh-sm" aria-label="Nhìn lại">
          {head('/nhin-lai', 'review', 'Nhìn lại', '')}
          <button type="button" className="kh-wk" onClick={() => go('/nhin-lai')} aria-label={`Tuần này tập trung ${fmtDuration(weekMin)}`}>
            <small>Tuần này {weekMin ? fmtDuration(weekMin) : 'chưa có phiên'}</small>
            <span className="bars" aria-hidden="true">
              {week.map((x, i) => (
                <i key={x.d} className={x.d === td ? 'td' : x.d > td ? 'fut' : undefined} style={{ height: `${Math.max(6, Math.round((x.m / weekMax) * 100))}%` }} title={WD[i]} />
              ))}
            </span>
          </button>
        </section>
      </div>

      <div className="kh-rows">
        <button type="button" className="kh-row" onClick={onSettings}>
          <MIcon name="gear" size={18} />
          <span>Cài đặt</span>
        </button>
        <button type="button" className="kh-row" onPointerDown={() => prefetchRoute('/gop-y')} onClick={() => go('/gop-y')}>
          <MIcon name="chat" size={18} />
          <span>Góp ý</span>
          {gopyNews && <em className="kh-new">Mới</em>}
        </button>
      </div>
      {extra}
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
