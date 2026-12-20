import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  barChart,
  byLabelIn,
  comparePeriod,
  dailyIn,
  doneByGoal,
  earliestData,
  focusIn,
  fmtG,
  goalDaysIn,
  goldenIn,
  goldenText,
  habitStats,
  hourlyIn,
  HOUR_FIRST,
  milestonesIn,
  minOffset,
  missedIn,
  movedIn,
  periodOf,
  planRows,
  planToNextWeek,
  sayOf,
  tasksDoneIn,
  totalsOf,
  type BarChart,
  type MissedRow,
  type Period,
  type RecapKind,
} from '../lib/recap';
import { longestStreak, worstDay } from '../lib/habits';
import { buildSeries, minutesByDay } from '../lib/stats';
import { fmtClock, fmtDayMonth, WEEKDAY_SHORT, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';
import { Bars, Dot, IC, SecHead, readOf } from './recap/parts';
import { HabitDetail } from './StatsHabits';
import { WL as WEEKDAY_LONG } from './habits/parts';
import { Habits3, HourCols, LabelSplit, MonthHeat, Notes, WeekStack, type Note } from './recap/v3';
import './recap/base.css';
import './stats.css';
import './recap/v3.css';

const KINDS: Array<[RecapKind, string]> = [
  ['ngay', 'Ngày'],
  ['tuan', 'Tuần'],
  ['thang', 'Tháng'],
];

function Delta({ cur, prev, fmt, what }: { cur: number; prev: number; fmt: (n: number) => string; what: string }) {
  const d = cur - prev;
  if (d === 0) return <em className="eq">không đổi</em>;
  return (
    <em className={d > 0 ? 'up' : ''}>
      <span aria-hidden="true">
        {d > 0 ? '+' : '−'}
        {fmt(Math.abs(d))}
      </span>
      <span className="sr-only">
        {d > 0 ? 'nhiều hơn' : 'ít hơn'} {fmt(Math.abs(d))} {what}
      </span>
    </em>
  );
}

/** Trang Nhìn lại cho cả máy tính và điện thoại: Ngày, Tuần, Tháng, mỗi kỳ có kỳ liền trước để so. */
export function StatsPage() {
  const data = useStore((s) => s.data);
  const { today, now } = useClock();
  const [sp, setSp] = useSearchParams();
  const k = sp.get('k');
  const kind: RecapKind = k === 'ngay' || k === 'thang' ? k : 'tuan';
  const earliest = useMemo(() => earliestData(data), [data]);
  const minOff = minOffset(kind, today, earliest);
  const raw = Number.parseInt(sp.get('o') ?? '0', 10);
  const off = Math.max(minOff, Math.min(0, Number.isFinite(raw) ? -Math.abs(raw) : 0));
  const [open, setOpen] = useState(false);

  const go = (nk: RecapKind, no: number) =>
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.set('k', nk);
        if (no) n.set('o', String(-no)); // đổi dấu: lưu số kỳ lùi lại dạng dương
        else n.delete('o');
        return n;
      },
      { replace: true },
    );
  const p = useMemo(() => periodOf(kind, today, off), [kind, today, off]);
  const noData = earliest === null;

  return (
    <div className="v2pg pg-stats">
      <div className="v2in">
        <header className="vHead">
          <h1>Nhìn lại</h1>
        </header>
        <div className="vBar">
          <div className="vTabs" role="tablist" aria-label="Kỳ xem">
            {KINDS.map(([key, name]) => (
              <button key={key} type="button" role="tab" id={`rc-tab-${key}`} aria-selected={kind === key} aria-controls="rc-panel" onClick={() => go(key, 0)}>
                {name}
              </button>
            ))}
          </div>
          <div className="vNav">
            <button type="button" className="ar" aria-label="Kỳ trước" disabled={noData || off <= minOff} onClick={() => go(kind, off - 1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <span className="lb" aria-live="polite">
              {p.sub}
            </span>
            <button type="button" className="ar" aria-label="Kỳ sau" disabled={noData || off >= 0} onClick={() => go(kind, off + 1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
        <div className="vPanel" role="tabpanel" id="rc-panel" aria-labelledby={`rc-tab-${kind}`}>
          {noData ? <Empty /> : <Content key={`${kind}:${off}`} p={p} data={data} today={today} now={now} open={open} setOpen={setOpen} setSp={setSp} />}
        </div>
      </div>
    </div>
  );
}

function Empty() {
  return (
    <div className="vEmpty">
      <h2>Chưa có gì để nhìn lại</h2>
      <p>Khi bạn xong một việc hoặc bắt đầu một phiên tập trung, mọi thứ sẽ hiện ở đây. Chưa có gì cũng không sao, cứ bắt đầu từ việc nhỏ nhất.</p>
      <ul className="vRows">
        <li>
          <Link className="vRow" to="/hop-viec">
            <span className="tx">
              <b>Mở Hộp việc</b>
              <small>Ghi những việc cần làm</small>
            </span>
            {IC.next}
          </Link>
        </li>
        <li>
          <Link className="vRow" to="/tap-trung">
            <span className="tx">
              <b>Bắt đầu một phiên tập trung</b>
              <small>25 phút là đủ để khởi động</small>
            </span>
            {IC.next}
          </Link>
        </li>
      </ul>
    </div>
  );
}

interface ContentProps {
  p: Period;
  data: AppData;
  today: string;
  now: number;
  open: boolean;
  setOpen: (v: boolean) => void;
  setSp: ReturnType<typeof useSearchParams>[1];
}

function Content({ p, data, today, now, open, setOpen, setSp }: ContentProps) {
  const goal = data.settings.focusGoalMinutes;
  const labelOf = (id: string) => data.labels.find((l) => l.id === id);
  const colorOf = (id: string) => labelOf(id)?.color ?? '#b9b3c6';
  const nameOf = (id: string) => labelOf(id)?.name ?? 'Khác';

  const cmp = useMemo(() => comparePeriod(p, today), [p, today]);
  const tot = useMemo(() => totalsOf(data, p, today), [data, p, today]);
  const prev = useMemo(() => totalsOf(data, cmp.prev, today), [data, cmp, today]);
  const stats = useMemo(() => habitStats(data.habits, p, today), [data.habits, p, today]);
  const alloc = useMemo(() => byLabelIn(data.focus, p), [data.focus, p]);
  const order = alloc.map((a) => a.labelId);
  const say = sayOf(p, tot, alloc[0] ? nameOf(alloc[0].labelId) : null, goalDaysIn(data.focus, p, goal));
  const chart = useMemo(() => barChart(data.focus, p, today, goal), [data.focus, p, today, goal]);
  const gold = useMemo(() => goldenIn(data.focus, p), [data.focus, p]);
  const [planned, setPlanned] = useState(0);
  const [moreDang, setMoreDang] = useState(false);
  const missed = useMemo(() => missedIn(data.tasks, p, today, now), [data.tasks, p, today, now]);

  const showDelta = prev.any;
  const habitText = tot.habitTotal ? `${tot.habitMet}/${tot.habitTotal}` : '–';

  const reschedule = (id: string) =>
    setSp((q) => {
      const n = new URLSearchParams(q);
      n.set('editTask', id);
      return n;
    });

  const summary = (
    <section className="vSec">
      <p className="vSay">{say}</p>
      <div className="vNums">
        <div className="vNum">
          <b className="num">{tot.done}</b>
          <small>việc xong</small>
          {showDelta && <Delta cur={tot.done} prev={prev.done} fmt={(x) => String(x)} what="việc" />}
        </div>
        <div className="vNum">
          <b className="num">{fmtG(tot.minutes)}</b>
          <small>tập trung</small>
          {showDelta && <Delta cur={tot.minutes} prev={prev.minutes} fmt={fmtG} what="tập trung" />}
        </div>
        <div className="vNum">
          <b className="num">{habitText}</b>
          <small>thói quen</small>
          {showDelta && tot.habitTotal > 0 && <Delta cur={tot.habitMet} prev={prev.habitMet} fmt={(x) => String(x)} what="thói quen đạt" />}
        </div>
      </div>
      {showDelta && <p className="vNote">{cmp.text}</p>}
    </section>
  );

  const timeHead = (aside: string) => (
    <div className="vSecHd">
      <h2>Thời gian đi đâu</h2>
      <span className="num">{aside}</span>
    </div>
  );

  /* ----- đáng chú ý ----- */
  const notes: Note[] = [];
  const titles = (xs: string[]) => (xs.length > 2 ? `${xs.slice(0, 2).join(', ')}…` : xs.join(', '));
  const nowHour = p.kind === 'ngay' && p.isCurrent ? Math.floor(now / 60) : null;
  const hours = useMemo(() => (p.kind === 'ngay' ? hourlyIn(data.focus, p) : []), [data.focus, p]);

  if (p.kind === 'ngay') {
    if (p.isCurrent && missed.length) {
      notes.push({ key: 'lo', icon: 'clock', color: '#ff9e88', title: `${missed.length} việc bị lỡ hôm nay`, sub: titles(missed.map((m) => m.title)), action: { label: 'Dời vào giờ trống', to: '/lich' } });
    }
    const tt = hours.map((h) => h.reduce((a, x) => a + x.minutes, 0));
    const mx = Math.max(0, ...tt);
    if (mx >= 20) {
      const pk = tt.indexOf(mx);
      let a = pk;
      while (a > 0 && tt[a - 1] >= mx * 0.75) a--;
      let b = pk;
      while (b < tt.length - 1 && tt[b + 1] >= mx * 0.75) b++;
      const sum = tt.slice(a, b + 1).reduce((x, y) => x + y, 0);
      notes.push({
        key: 'vang',
        icon: 'sun',
        color: '#7fdcb7',
        title: `Giờ vàng ${HOUR_FIRST + a}–${HOUR_FIRST + b + 1}h`,
        sub: `${fmtG(sum)} tập trung, nhiều nhất trong ngày`,
        action: p.isCurrent ? { label: 'Xem lịch mai', to: '/lich' } : undefined,
      });
    }
  } else {
    if (p.kind === 'tuan' && p.isCurrent) {
      if (missed.length) {
        notes.push({ key: 'do', icon: 'repeat', color: '#ff9e88', title: `${missed.length} việc còn dở`, sub: titles(missed.map((m) => m.title)), action: { label: 'Xếp sang tuần tới', onClick: () => planAll() } });
      } else if (planned > 0) {
        notes.push({ key: 'do', icon: 'check', color: '#7fdcb7', title: `Đã xếp ${planned} việc sang tuần tới` });
      }
    }
    if (p.kind === 'thang') {
      const miles = milestonesIn(data.goals, p);
      if (miles.length) notes.push({ key: 'moc', icon: 'flag', color: '#ffc9a3', title: `Đạt ${miles.length} cột mốc`, sub: titles(miles.map((m) => m.title)) });
      let best: { name: string; n: number } | null = null;
      for (const h of data.habits) {
        const n = longestStreak(h, today);
        if (n >= 7 && (!best || n > best.n)) best = { name: h.name, n };
      }
      if (best) notes.push({ key: 'chuoi', icon: 'sprig', color: '#7fdcb7', title: `Chuỗi dài nhất: ${best.name} ${best.n} ngày`, sub: 'Kỷ lục của bạn tới nay' });
    }
    if (gold.enough) notes.push({ key: 'vang', icon: 'sun', color: '#7fdcb7', title: `Giờ vàng ${goldenText(gold)}`, sub: 'Tập trung tốt nhất vào khung này', action: p.isCurrent ? { label: 'Mở Lịch', to: '/lich' } : undefined });
    if (p.isCurrent) {
      let worst: { name: string; wd: number; misses: number; weeks: number } | null = null;
      for (const h of data.habits) {
        const w = worstDay(h, today);
        if (w && (!worst || w.misses > worst.misses)) worst = { name: h.name, wd: w.weekday, misses: w.misses, weeks: w.weeks };
      }
      if (worst) notes.push({ key: 'lo-tq', icon: 'bell', color: '#f49ac1', title: `Hay lỡ ${worst.name} vào ${WEEKDAY_LONG[worst.wd]}`, sub: `${worst.misses} trong ${worst.weeks} tuần gần đây`, action: { label: 'Đặt nhắc', to: '/thoi-quen' } });
    }
  }
  const shownNotes = notes.slice(0, 3);

  const planAll = () => {
    const ids = missed.flatMap((m) => m.ids);
    const patches = planToNextWeek(data.tasks, ids, today);
    useStore.getState().change(`Đã xếp ${ids.length} việc sang tuần tới`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => (patches.has(t.id) ? ({ ...t, ...patches.get(t.id) } as typeof t) : t)),
    }));
    setPlanned(ids.length);
  };

  const habits = <Habits3 stats={stats} p={p} today={today} colorOf={colorOf} labelOf={(h) => h.labelId} />;

  /* ----- ngày ----- */
  if (p.kind === 'ngay') {
    const sess = focusIn(data.focus, p);
    const done = tasksDoneIn(data.tasks, p);
    const doneShown = moreDang ? done : done.slice(0, 5);
    const sessOf = (title: string) => sess.filter((f) => f.title.trim().toLowerCase() === title.trim().toLowerCase()).length;
    return (
      <div className="vCols">
        <div>
          {summary}
          <section className="vSec">
            {timeHead(tot.minutes ? `${fmtG(tot.minutes)} tập trung` : 'chưa có phiên')}
            <HourCols hours={hours} order={order} colorOf={colorOf} nowHour={nowHour} />
            <LabelSplit alloc={alloc} colorOf={colorOf} nameOf={nameOf} />
          </section>
          <section className="vSec">
            <SecHead title="Đã xong" aside={`${done.length} việc`} />
            {done.length ? (
              <>
                <ul className="r3Habs">
                  {doneShown.map((t) => {
                    const n = sessOf(t.title);
                    const meta = [t.start !== undefined ? fmtClock(t.start) : '', n > 1 ? `${n} phiên` : ''].filter(Boolean).join(' · ');
                    return (
                      <li key={t.id} className="r3Hab done">
                        <span className="chk on" style={{ '--c': colorOf(t.labelId) } as React.CSSProperties} aria-hidden="true">
                          <svg viewBox="0 0 24 24">
                            <path d="M5 12.5l4.5 4.5L19 7.5" />
                          </svg>
                        </span>
                        <span className="nm">{t.title}</span>
                        {meta && <span className="st num">{meta}</span>}
                      </li>
                    );
                  })}
                </ul>
                {done.length > 5 && (
                  <button type="button" className="vMore" onClick={() => setMoreDang((v) => !v)}>
                    {moreDang ? 'Thu gọn' : `Xem thêm ${done.length - 5}`}
                  </button>
                )}
              </>
            ) : (
              <p className="vOk dim">Chưa có việc nào xong.</p>
            )}
          </section>
        </div>
        <div>
          <Notes notes={shownNotes} />
          {habits}
          {p.off === 0 && (
            <section className="vSec r3Jr">
              <Link className="vLink" to="/nhat-ky">
                {IC.book}
                Viết nhật ký hôm nay
                {IC.next}
              </Link>
            </section>
          )}
        </div>
      </div>
    );
  }

  /* ----- tuần, tháng ----- */
  const c = chart as BarChart;
  const miles = p.kind === 'thang' ? milestonesIn(data.goals, p) : [];
  const left = (
    <div>
      {summary}
      <section className="vSec">
        {p.kind === 'tuan' ? (
          <>
            {timeHead(tot.minutes ? `${fmtG(tot.minutes)} ${p.isCurrent ? 'tuần này' : 'cả tuần'}` : 'chưa có phiên')}
            <WeekStack days={dailyIn(data.focus, p)} order={order} colorOf={colorOf} goal={goal} today={today} />
          </>
        ) : (
          <>
            {timeHead(tot.minutes ? `${fmtG(tot.minutes)} · ${p.daysThrough} ngày` : 'chưa có phiên')}
            <MonthHeat p={p} minutes={minutesByDay(focusIn(data.focus, p))} today={today} />
          </>
        )}
        <LabelSplit alloc={alloc} colorOf={colorOf} nameOf={nameOf} />
      </section>
    </div>
  );
  const right = (
    <div>
      <Notes notes={shownNotes} />
      {habits}
      <section className="vSec">
        <button type="button" className="vFold" aria-expanded={open} aria-controls="rc-detail" onClick={() => setOpen(!open)}>
          Chi tiết {p.kind === 'thang' ? 'tháng' : 'tuần'}
          <small className="r3FoldSub">
            {tot.done} việc xong{miles.length ? ` · ${miles.length} cột mốc` : missed.length ? ` · ${missed.length} việc lỡ` : ''}
          </small>
          {IC.chev}
        </button>
        {open && <Detail p={p} data={data} c={c} alloc={alloc} missed={missed} miles={miles} today={today} colorOf={colorOf} nameOf={nameOf} reschedule={reschedule} stats={stats} />}
      </section>
    </div>
  );
  return (
    <div className="vCols">
      {left}
      {right}
    </div>
  );
}

interface DetailProps {
  p: Period;
  data: AppData;
  c: BarChart;
  alloc: ReturnType<typeof byLabelIn>;
  missed: MissedRow[];
  miles: ReturnType<typeof milestonesIn>;
  today: string;
  colorOf: (id: string) => string;
  nameOf: (id: string) => string;
  reschedule: (id: string) => void;
  stats: ReturnType<typeof habitStats>;
}

/** Mục gập: những số liệu app có mà màn chính không vẽ, cùng phong cách. */
function Detail({ p, data, c, alloc, missed, miles, today, colorOf, nameOf, reschedule, stats }: DetailProps) {
  const goal = data.settings.focusGoalMinutes;
  const mx = alloc[0]?.minutes ?? 1;
  const gold = useMemo(() => goldenIn(data.focus, p), [data.focus, p]);
  const gv = Math.max(...gold.values, 1);
  const byGoal = useMemo(() => doneByGoal(data, p), [data, p]);
  const plan = useMemo(() => planRows(data.tasks, data.focus, p, today), [data.tasks, data.focus, p, today]);
  const moved = useMemo(() => movedIn(data.tasks, p), [data.tasks, p]);
  const planMax = Math.max(1, ...plan.flatMap((r) => [r.planned, r.actual]));
  const planSum = plan.reduce((a, r) => a + r.planned, 0);
  const actSum = plan.reduce((a, r) => a + r.actual, 0);
  const [allMissed, setAllMissed] = useState(false);
  const missedShown = allMissed ? missed : missed.slice(0, 6);

  const t30 = useMemo(() => trend(30, today, data.focus, goal), [today, data.focus, goal]);
  const t12 = useMemo(() => trend(90, today, data.focus, goal), [today, data.focus, goal]);
  const [s30, setS30] = useState<number | null>(null);
  const [s12, setS12] = useState<number | null>(null);

  return (
    <div className="vFoldBody" id="rc-detail">
      {miles.length > 0 && (
        <div>
          <p className="vSub">Cột mốc</p>
          {miles.map((m) => (
            <div className="vKv" key={m.key}>
              <span>
                <Dot color={colorOf(m.labelId)} />
                <span>
                  {m.title} · {m.goal}
                </span>
              </span>
              <b className="num">{fmtDayMonth(m.date)}</b>
            </div>
          ))}
        </div>
      )}
      <div>
        <p className="vSub">Giờ tập trung theo nhãn</p>
        {alloc.length ? (
          alloc.map((a) => (
            <div className="vLab" key={a.labelId} style={{ '--c': colorOf(a.labelId) } as React.CSSProperties}>
              <i className="dot" />
              <span>{nameOf(a.labelId)}</span>
              <span className="bar">
                <i style={{ width: `${Math.round((a.minutes / mx) * 100)}%` }} />
              </span>
              <span className="v num">{fmtG(a.minutes)}</span>
            </div>
          ))
        ) : (
          <p className="vOk dim">Chưa có giờ tập trung trong kỳ này.</p>
        )}
      </div>
      <div>
        <p className="vSub">Giờ vàng</p>
        {gold.enough ? (
          <>
            <div className="vKv">
              <span>Hay tập trung nhất lúc</span>
              <b>{goldenText(gold)}</b>
            </div>
            <div className="vStrip" role="img" aria-label={`Giờ tập trung trong ngày từ 5 đến 23 giờ, nhiều nhất ${goldenText(gold)}`}>
              {gold.values.map((v, i) => {
                const h = i + 5;
                return <i key={h} className={h >= gold.from && h < gold.to ? 'pk' : ''} style={{ height: `${v ? Math.max(8, (v / gv) * 100) : 4}%` }} />;
              })}
            </div>
          </>
        ) : (
          <p className="vOk dim">Cần thêm vài phiên tập trung để tìm ra khung giờ bạn làm tốt nhất.</p>
        )}
      </div>
      {byGoal.length > 0 && (
        <div>
          <p className="vSub">Việc đã xong theo mục tiêu</p>
          {byGoal.map((g) => (
            <div className="vKv" key={g.key}>
              <span>
                <Dot color={colorOf(g.labelId)} />
                <span>{g.title}</span>
              </span>
              <b className="num">{g.count} việc</b>
            </div>
          ))}
        </div>
      )}
      {plan.length > 0 && (
        <div>
          <p className="vSub">
            Kế hoạch so với thực tế · {fmtG(actSum)} tập trung / {fmtG(planSum)} xếp lịch
          </p>
          {plan.map((r) => (
            <div className="vLab" key={r.full} style={{ gridTemplateColumns: '3.6em minmax(0,1fr) 5.2em' }}>
              <span>{r.label}</span>
              <span className="bar" role="img" aria-label={`${r.full}: xếp lịch ${fmtG(r.planned)}, tập trung ${fmtG(r.actual)}`} style={{ position: 'relative', height: 14, background: 'none' }}>
                <i style={{ position: 'absolute', left: 0, top: 0, height: 5, width: `${(r.planned / planMax) * 100}%`, background: '#ffffff40', opacity: 1 }} />
                <i style={{ position: 'absolute', left: 0, bottom: 0, height: 5, width: `${(r.actual / planMax) * 100}%`, background: '#b8a9d6d9', opacity: 1 }} />
              </span>
              <span className="v num">
                {fmtG(r.actual)}/{fmtG(r.planned)}
              </span>
            </div>
          ))}
        </div>
      )}
      {missed.length > 0 && (
        <div>
          <p className="vSub">Việc bị lỡ</p>
          <ul className="vRows" aria-label="Việc bị lỡ">
            {missedShown.map((m) => (
              <li key={m.key}>
                <div className="vRow" style={{ minHeight: 48 }}>
                  <Dot color={colorOf(m.labelId)} />
                  <span className="tx">
                    <b style={{ fontWeight: 500 }}>{m.title}</b>
                    <small>
                      {m.count > 1 ? `lỡ ${m.count} lần · gần nhất ` : ''}
                      {WEEKDAY_SHORT[weekday(m.latest.date!)]} {fmtDayMonth(m.latest.date!)}
                      {m.count === 1 && m.latest.start !== undefined ? ` · ${fmtClock(m.latest.start)}` : ''}
                    </small>
                  </span>
                  <button type="button" className="vLater" aria-label={`Xếp lại: ${m.title}`} onClick={() => reschedule(m.latest.id)}>
                    Xếp lại
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {missed.length > 6 && (
            <button type="button" className="vMore" aria-expanded={allMissed} onClick={() => setAllMissed((v) => !v)}>
              {allMissed ? 'Thu gọn' : `Xem thêm ${missed.length - 6}`}
            </button>
          )}
        </div>
      )}
      {moved.length > 0 && (
        <div>
          <p className="vSub">Việc hay bị dời</p>
          {moved.map((m) => (
            <div className="vKv" key={m.key}>
              <span>
                <Dot color={colorOf(m.labelId)} />
                <span>{m.title}</span>
              </span>
              <b className="num">dời {m.moves} lần</b>
            </div>
          ))}
        </div>
      )}
      <div>
        <p className="vSub">{t30.title}</p>
        <p className="vSub" style={{ color: 'var(--acc)' }} aria-live="polite">
          {readOf(t30.bars[s30 ?? t30.def])}
        </p>
        <Bars chart={t30} sel={s30 ?? t30.def} onSel={setS30} dense step={7} />
      </div>
      <div>
        <p className="vSub">{t12.title}</p>
        <p className="vSub" style={{ color: 'var(--acc)' }} aria-live="polite">
          {readOf(t12.bars[s12 ?? t12.def])}
        </p>
        <Bars chart={t12} sel={s12 ?? t12.def} onSel={setS12} dense step={3} />
      </div>
      <div>
        <p className="vSub">{p.kind === 'tuan' ? 'Bảng theo ngày' : 'Bảng theo tuần'}</p>
        <table className="vTbl">
          <thead>
            <tr>
              <th>{p.kind === 'tuan' ? 'Ngày' : 'Tuần'}</th>
              <th>Giờ tập trung</th>
              <th>Chỉ tiêu {c.targetLabel}</th>
            </tr>
          </thead>
          <tbody>
            {c.bars.map((b) => (
              <tr key={b.from}>
                <td>{b.full}</td>
                <td className="num">{b.ghost ? '–' : fmtG(b.value)}</td>
                <td className={!b.ghost && b.value >= c.target ? 'ok' : ''}>{b.ghost ? '' : b.value >= c.target ? 'Đạt' : 'Chưa'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <HabitDetail habits={data.habits} stats={stats} p={p} today={today} />
    </div>
  );
}

/** Xu hướng 30 ngày hoặc 12 tuần gần nhất (cột mảnh, cùng kiểu với biểu đồ chính). */
function trend(range: 30 | 90, today: string, focus: AppData['focus'], goal: number): BarChart {
  const series = buildSeries(range, today, focus);
  const bars = series.map((s) => ({ label: s.short, full: range === 90 ? `${s.label} · trung bình ngày` : s.label, value: s.minutes, from: s.date, to: s.date, now: s.isToday, ghost: false }));
  const top = Math.max(goal, ...bars.map((b) => b.value));
  return {
    title: range === 30 ? 'Xu hướng 30 ngày' : 'Xu hướng 12 tuần (trung bình mỗi ngày)',
    bars,
    target: goal,
    targetLabel: fmtG(goal),
    max: Math.max(60, Math.ceil((top * 1.15) / 30) * 30),
    def: bars.length - 1,
  };
}
