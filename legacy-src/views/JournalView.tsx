import type { AppState } from '../types';
import {
  addDays,
  dateKey,
  fmtDur,
  getBestStreak,
  getStreak,
  getTodayDate,
  getTodayKey,
  HCOLS,
  SPECIES_META,
  WD_FULL,
} from '../utils/dates';
import { FlowerCrownStandalone } from '../components/BotanicalArt';
import { Ic, type IconName } from '../components/IconSprite';

const MOOD_META = {
  sunny: { label: 'Trọn vẹn', icon: 'sun' as IconName, cls: 'sunny' },
  calm: { label: 'Bình tĩnh', icon: 'sprout' as IconName, cls: 'calm' },
  tired: { label: 'Hơi mệt', icon: 'moon' as IconName, cls: 'tired' },
};

function formatReflectionDate(dk: string): string {
  const [y, m, d] = dk.split('-').map(Number);
  if (!y || !m || !d) return dk;
  const dt = new Date(y, m - 1, d);
  const tk = getTodayKey();
  const yk = dateKey(addDays(getTodayDate(), -1));
  if (dk === tk) return `Hôm nay · ${d}/${m}`;
  if (dk === yk) return `Hôm qua · ${d}/${m}`;
  return `${WD_FULL[dt.getDay()]} · ${d}/${m}`;
}

export function JournalView({
  state,
  onOpenShutdown,
}: {
  state: AppState;
  onOpenShutdown: () => void;
}) {
  const tk = getTodayKey();
  const td = getTodayDate();
  const reflections = state.reflections || {};
  const sortedEntries = Object.entries(reflections).sort((a, b) => b[0].localeCompare(a[0]));
  const hasTodayReflection = Boolean(reflections[tk]);

  const totalFocusMins = Object.values(state.focusLog).reduce((a, b) => a + b, 0);
  const totalTasksDone = Object.values(state.tasksByDate).reduce(
    (sum, list) => sum + list.filter((t) => t.done).length,
    0
  );
  const maxStreak = state.habits.reduce((m, h) => Math.max(m, getStreak(h), getBestStreak(h, 28)), 0);
  const fullWeekCount = state.habits.filter((h) => {
    let ok = 0;
    for (let i = 0; i < 7; i++) if (h.log[dateKey(addDays(td, -i))]) ok++;
    return ok === 7;
  }).length;

  const achievements: Array<{
    id: string;
    icon: IconName;
    title: string;
    desc: string;
    cur: number;
    target: number;
    unit: string;
    tone: 'emerald' | 'amber' | 'cobalt' | 'rose';
  }> = [
    {
      id: 'first-seed',
      icon: 'sprout',
      title: 'Hạt mầm đầu tiên',
      desc: 'Tưới ít nhất 1 thói quen trong nhà kính',
      cur: Math.min(1, state.habits.filter((h) => Object.keys(h.log).length > 0).length),
      target: 1,
      unit: 'loài',
      tone: 'emerald',
    },
    {
      id: 'streak-7',
      icon: 'flame',
      title: 'Hoa Hoàng Kim',
      desc: 'Giữ bất kỳ thói quen nào liền 7 ngày',
      cur: Math.min(7, maxStreak),
      target: 7,
      unit: 'ngày',
      tone: 'amber',
    },
    {
      id: 'streak-21',
      icon: 'award',
      title: 'Giữ lửa 21 ngày',
      desc: 'Duy trì 21 ngày liên tiếp không đứt mạch',
      cur: Math.min(21, maxStreak),
      target: 21,
      unit: 'ngày',
      tone: 'rose',
    },
    {
      id: 'perfect-wk',
      icon: 'star-f',
      title: 'Tuần trọn 7/7',
      desc: 'Đóng kín 7/7 ngày trong tuần',
      cur: Math.min(1, fullWeekCount),
      target: 1,
      unit: 'tuần',
      tone: 'amber',
    },
    {
      id: 'focus-3h',
      icon: 'clock',
      title: '3 giờ sâu',
      desc: 'Tích lũy 180 phút tập trung Pomodoro',
      cur: Math.min(180, totalFocusMins),
      target: 180,
      unit: 'p',
      tone: 'cobalt',
    },
    {
      id: 'journal-3',
      icon: 'book',
      title: 'Sổ tay đều nhịp',
      desc: 'Hoàn tất ít nhất 3 buổi Khép ngày',
      cur: Math.min(3, sortedEntries.length),
      target: 3,
      unit: 'ngày',
      tone: 'rose',
    },
  ];

  const unlockedCount = achievements.filter((a) => a.cur >= a.target).length;

  return (
    <section className="sec-view fade-in" aria-label="Nhật ký và Thành tựu">
      <div className="sec-h">
        <div>
          <h2>Nhật ký &amp; Thành tựu</h2>
          <p>Lưu giữ cảm xúc cuối ngày cùng vườn hoa và các huy hiệu bạn đã chinh phục</p>
        </div>

        <button type="button" className="jrn-cta-btn" onClick={onOpenShutdown}>
          <Ic name="moon" /> {hasTodayReflection ? 'Sửa Khép ngày hôm nay' : 'Viết Khép ngày hôm nay'}
        </button>
      </div>

      {/* VISUAL KPI STRIP WITH JEWEL ICONS */}
      <div className="jrn-stats-v2 tnum">
        <div className="jrn-kpi-v2">
          <span className="jrn-kpi-ic sky">
            <Ic name="book" />
          </span>
          <div>
            <b>{sortedEntries.length}</b>
            <span>Ngày khép sổ</span>
          </div>
        </div>
        <div className="jrn-kpi-v2">
          <span className="jrn-kpi-ic emerald">
            <Ic name="check" />
          </span>
          <div>
            <b>{totalTasksDone}</b>
            <span>Việc đã xong</span>
          </div>
        </div>
        <div className="jrn-kpi-v2">
          <span className="jrn-kpi-ic amber">
            <Ic name="clock" />
          </span>
          <div>
            <b>{fmtDur(totalFocusMins)}</b>
            <span>Tập trung sâu</span>
          </div>
        </div>
        <div className="jrn-kpi-v2">
          <span className="jrn-kpi-ic rose">
            <Ic name="award" />
          </span>
          <div>
            <b>
              {unlockedCount}/{achievements.length}
            </b>
            <span>Huy hiệu mở</span>
          </div>
        </div>
      </div>

      <div className="jrn-grid">
        {/* LEFT: EDITORIAL VERTICAL REFLECTION TIMELINE (ZERO NESTED BOX CLUTTER) */}
        <div className="jrn-col jrn-col-v2">
          <div className="jrn-col-head">
            <h3>
              <Ic name="book" /> Dòng nhật ký
            </h3>
            <span className="tnum">{sortedEntries.length} ghi chép</span>
          </div>

          {!hasTodayReflection && (
            <button type="button" className="jrn-today-banner" onClick={onOpenShutdown}>
              <span className="jrn-tb-ic">
                <Ic name="moon" />
              </span>
              <div className="jrn-tb-txt">
                <b>Hôm nay chưa khép sổ</b>
                <span>Bấm để ghi 1 dòng tổng kết &amp; nhận nhận xét AI</span>
              </div>
              <span className="jrn-tb-go">
                <Ic name="r" />
              </span>
            </button>
          )}

          <div className="jrn-v-timeline">
            {sortedEntries.length > 0 ? (
              sortedEntries.map(([dk, entry]) => {
                const mood = MOOD_META[entry.mood] || MOOD_META.calm;
                const focusMins = state.focusLog[dk] || 0;
                const dayTasks = state.tasksByDate[dk];
                const taskSummary = dayTasks
                  ? `${dayTasks.filter((t) => t.done).length}/${dayTasks.length}`
                  : state.taskHist[dk]
                    ? `${state.taskHist[dk].done}/${state.taskHist[dk].all}`
                    : null;
                return (
                  <article key={dk} className="jrn-tl-item">
                    <span className={`jrn-tl-dot ${mood.cls}`} aria-hidden="true" />
                    <div className="jrn-tl-body">
                      <div className="jrn-tl-top">
                        <b>{formatReflectionDate(dk)}</b>
                        <span className={`jrn-mood ${mood.cls}`}>
                          <Ic name={mood.icon} /> {mood.label}
                        </span>
                      </div>
                      <p className="jrn-tl-quote">
                        {entry.note || 'Đã hoàn thành nghi thức Khép ngày.'}
                      </p>
                      <div className="jrn-tl-meta tnum">
                        <span>{entry.closedAt}</span>
                        {focusMins > 0 && <span>· {fmtDur(focusMins)} tập trung</span>}
                        {taskSummary && <span>· {taskSummary} việc</span>}
                      </div>
                    </div>
                  </article>
                );
              })
            ) : (
              <div className="ibx-empty">
                <span className="insp-empty-ic">
                  <Ic name="book" />
                </span>
                <b>Chưa có dòng nhật ký nào</b>
                <p>Mỗi tối khi bấm Khép ngày, cảm xúc và điều biết ơn của bạn sẽ hiện dọc theo dòng thời gian này.</p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: VISUAL BOTANICAL FLOWER GALLERY + 3x2 BADGE SHOWCASE */}
        <div className="jrn-col jrn-col-v2">
          <div className="jrn-col-head">
            <h3>
              <Ic name="award" /> Vườn hoa &amp; Huy hiệu
            </h3>
            <span className="tnum">
              {unlockedCount}/{achievements.length} đạt mốc
            </span>
          </div>

          {/* VISUAL 4-FLOWER GALLERY */}
          <div className="jrn-flower-gallery">
            {SPECIES_META.map((sp, spIdx) => {
              const matched = state.habits.filter((h) => h.species === spIdx);
              const best = matched.reduce((m, h) => Math.max(m, getStreak(h), getBestStreak(h, 28)), 0);
              const unlocked = best >= 3;
              const golden = best >= 7;
              const color = matched[0]?.color || HCOLS[spIdx % HCOLS.length];
              return (
                <div
                  key={sp.name}
                  className={`jrn-fl-tile ${golden ? 'gold' : unlocked ? 'open' : 'seed'}`}
                  title={sp.name}
                >
                  <div className="jrn-fl-stage">
                    <FlowerCrownStandalone sp={spIdx} color={color} size={52} uid={`jrn-${spIdx}`} />
                  </div>
                  <b>{sp.name}</b>
                  <span className="tnum">
                    {golden ? `★ ${best} ngày` : unlocked ? `${best} ngày` : `${best}/3 ngày`}
                  </span>
                </div>
              );
            })}
          </div>

          {/* VISUAL 3x2 APPLE-FITNESS BADGE GRID (70% LESS TEXT NOISE) */}
          <div className="jrn-badge-grid">
            {achievements.map((a) => {
              const done = a.cur >= a.target;
              const pct = Math.min(100, Math.round((a.cur / a.target) * 100));
              return (
                <div
                  key={a.id}
                  className={`jrn-badge-tile ${done ? `done tone-${a.tone}` : ''}`}
                  title={`${a.title} — ${a.desc}`}
                >
                  <span className={`jrn-bd-medallion ${done ? a.tone : ''}`}>
                    <Ic name={a.icon} />
                  </span>
                  <b>{a.title}</b>
                  <small className="tnum">
                    {done ? 'Đã đạt ✓' : `${a.cur}/${a.target} ${a.unit}`}
                  </small>
                  <div className="jrn-bd-bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
