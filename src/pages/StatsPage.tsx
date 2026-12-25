import { Icon } from '../components/Icon';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { MISSED_DAYS, rescuePlan } from '../lib/lichModel';
import { doneKey } from '../lib/hopViec';
import { longestStreak, streak, worstDay } from '../lib/habits';
import { buildSeries, minutesByDay } from '../lib/stats';
import { fmtClock, fmtDayMonth, WEEKDAY_SHORT, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import { mungMotLan } from '../ui/anMung';
import { useHuong, useTruot } from '../ui/truot';
import type { AppData } from '../store/types';
import { Bars, Dot, IC, SecHead, readOf } from './recap/parts';
import { HabitWeekdays } from './StatsHabits';
import { WL as WEEKDAY_LONG } from './habits/parts';
import { ChuaLam, Habits3, LabelSplit, MonthHeat, NhanNgay, Notes, WeekStack, type Note } from './recap/v3';
import './recap/base.css';
import './stats.css';
import './recap/v3.css';

const KINDS: Array<[RecapKind, string]> = [
  ['ngay', 'Ngày'],
  ['tuan', 'Tuần'],
  ['thang', 'Tháng'],
];

/** Giờ tập trung hơn hay kém kỳ trước: chỗ so sánh duy nhất của trang, đứng cạnh biểu đồ nó nói tới. */
function SoSanh({ cur, prev, text }: { cur: number; prev: number; text: string }) {
  const d = cur - prev;
  if (d === 0) return null;
  return (
    <span className={'r3So' + (d > 0 ? ' up' : '')}>
      <svg viewBox="0 0 10 10" aria-hidden="true">
        <path d={d > 0 ? 'M5 1.5 9 8.5H1z' : 'M5 8.5 1 1.5h8z'} fill="currentColor" />
      </svg>
      <span className="sr-only">{d > 0 ? 'nhiều hơn' : 'ít hơn'}</span>
      <b className="num">{fmtG(Math.abs(d))}</b> <span>{text}</span>
    </span>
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
  const vung = useRef<HTMLDivElement>(null);
  useTruot(vung, `${kind}:${off}`, useHuong(KINDS.findIndex(([key]) => key === kind) * 1e4 + off));
  // mở tổng kết tuần này: mỗi ngày có việc đã xong là một chiếc đèn (ban ngày là chim)
  const ngayCoViec = useMemo(() => (kind === 'tuan' && off === 0 ? new Set(tasksDoneIn(data.tasks, p).map((t) => doneKey(t))).size : 0), [data.tasks, kind, off, p]);
  useEffect(() => {
    if (!ngayCoViec) return;
    const id = setTimeout(() => mungMotLan('tuan', ngayCoViec), 700);
    return () => clearTimeout(id);
  }, [ngayCoViec]);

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
            <button type="button" className="ar" title="Kỳ trước" aria-label="Kỳ trước" disabled={noData || off <= minOff} onClick={() => go(kind, off - 1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <span className="lb" aria-live="polite">
              {p.sub}
            </span>
            <button type="button" className="ar" title="Kỳ sau" aria-label="Kỳ sau" disabled={noData || off >= 0} onClick={() => go(kind, off + 1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
        <div ref={vung} className="vPanel" role="tabpanel" id="rc-panel" aria-labelledby={`rc-tab-${kind}`}>
          {noData ? <Empty /> : <Content key={`${kind}:${off}`} p={p} data={data} today={today} now={now} open={open} setOpen={setOpen} setSp={setSp} />}
        </div>
      </div>
    </div>
  );
}

/** Cột mẫu cho màn chưa có dữ liệu: T2 tới CN, phút tập trung. */
const MAU_TUAN = [['T2', 50], ['T3', 80], ['T4', 35], ['T5', 95], ['T6', 60], ['T7', 25], ['CN', 45]] as const;

/** Chưa có dữ liệu: nói ngắn phải làm gì, bên cạnh là hình mẫu để biết trang này sẽ cho xem gì. */
function Empty() {
  return (
    <div className="vEmpty">
      <div>
        <h2>Chưa có gì để nhìn lại</h2>
        <p>Xong một việc hoặc học một phiên là có ngay.</p>
        <div className="vEmpty-nut">
          <Link className="u-btn u-btn--primary" to="/tap-trung">
            Học 25 phút
          </Link>
          <Link className="u-btn vEmpty-phu" to="/hop-viec">
            Mở Hộp việc
          </Link>
        </div>
      </div>
      <figure aria-label="Hình mẫu: một tuần trông thế nào khi đã có dữ liệu">
        <figcaption>Ví dụ một tuần của bạn</figcaption>
        <dl>
          <div>
            <dt>Tập trung</dt>
            <dd>6g30</dd>
          </div>
          <div>
            <dt>Việc xong</dt>
            <dd>14</dd>
          </div>
          <div>
            <dt>Thói quen</dt>
            <dd>9/12</dd>
          </div>
        </dl>
        <ol aria-hidden="true">
          {MAU_TUAN.map(([thu, phut], i) => (
            <li key={thu} style={{ animationDelay: `${i * 60}ms` }}>
              <i style={{ height: `${phut}%` }} />
              {thu}
            </li>
          ))}
        </ol>
      </figure>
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
  const soVoi = cmp.text.replace('So với', 'so với').replace(', cùng số ngày', '');
  const habitText = tot.habitTotal ? `${tot.habitMet}/${tot.habitTotal}` : '–';

  const reschedule = (id: string) =>
    setSp((q) => {
      const n = new URLSearchParams(q);
      n.set('editTask', id);
      return n;
    });

  const summary = (
    <section className="vSec">
      <p className="vSay">
        {say.split(', nhiều nhất cho ')[0].replace(/\.$/, '')}
        {say.includes(', nhiều nhất cho ') && <span className="r3Duoi">, nhiều nhất cho {say.split(', nhiều nhất cho ')[1].replace(/\.$/, '')}</span>}.
      </p>
      <div className="vNums">
        <div className="vNum">
          <b className="num">{tot.done}</b>
          <small>
            <Icon name="check" />
            việc xong
          </small>
        </div>
        <div className="vNum">
          <b className="num">{fmtG(tot.minutes)}</b>
          <small>
            <Icon name="timer" />
            tập trung
          </small>
        </div>
        <div className="vNum">
          <b className="num">{habitText}</b>
          <small>
            <Icon name="leaf" />
            thói quen đạt
          </small>
        </div>
      </div>
    </section>
  );

  const timeHead = (aside: string) => (
    <div className="vSecHd">
      <h2>Thời gian đi đâu</h2>
      {tot.minutes && showDelta ? <SoSanh cur={tot.minutes} prev={prev.minutes} text={soVoi} /> : <span className="num">{aside}</span>}
    </div>
  );

  /* ----- đáng chú ý ----- */
  const notes: Note[] = [];
  const titles = (xs: string[]) => (xs.length > 2 ? `${xs.slice(0, 2).join(', ')}…` : xs.join(', '));
  const hours = useMemo(() => (p.kind === 'ngay' ? hourlyIn(data.focus, p) : []), [data.focus, p]);

  if (p.kind === 'ngay') {
    const tt = hours.map((h) => h.reduce((a, x) => a + x.minutes, 0));
    const mx = Math.max(0, ...tt);
    if (mx >= 20) {
      const pk = tt.indexOf(mx);
      let a = pk;
      while (a > 0 && tt[a - 1] >= mx * 0.75) a--;
      let b = pk;
      while (b < tt.length - 1 && tt[b + 1] >= mx * 0.75) b++;
      notes.push({
        key: 'vang',
        icon: 'sun',
        color: '#7fdcb7',
        title: `Giờ vàng ${HOUR_FIRST + a}–${HOUR_FIRST + b + 1}h`,
        sub: 'Tập trung nhiều nhất',
        action: p.isCurrent ? { label: 'Xem lịch mai', to: '/lich' } : undefined,
      });
    }
  } else {
    if (p.kind === 'tuan' && p.isCurrent) {
      if (!missed.length && planned > 0) {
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

  /* ----- đã xếp mà chưa làm ----- */
  const loIds = new Set(missed.flatMap((m) => m.ids));
  const loPhut = data.tasks.reduce((a, t) => (loIds.has(t.id) ? a + t.duration : a), 0);
  const loViec = missed.map((m) => ({ key: m.key, title: m.title, minutes: data.tasks.reduce((a, t) => (m.ids.includes(t.id) ? a + t.duration : a), 0) }));
  const doiHet = () => {
    const by = new Map(rescuePlan(data.tasks, today, now, loIds).map((x) => [x.id, x]));
    if (!by.size) {
      useStore.getState().say('7 ngày tới đã kín giờ, chưa dời được');
      return;
    }
    useStore.getState().change(`Đã dời ${by.size} việc vào giờ trống`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => (by.has(t.id) ? { ...t, date: by.get(t.id)!.date, start: by.get(t.id)!.start } : t)),
    }));
  };
  const chuaLam = (max: number, action?: { label: string; onClick: () => void }) =>
    missed.length > 0 && <ChuaLam count={loIds.size} minutes={loPhut} max={max} viec={loViec} action={action} />;

  const habits = <Habits3 stats={stats} p={p} today={today} colorOf={colorOf} labelOf={(h) => h.labelId} />;

  /* ----- ngày ----- */
  if (p.kind === 'ngay') {
    const sess = focusIn(data.focus, p);
    const done = tasksDoneIn(data.tasks, p);
    const doneShown = moreDang ? done : done.slice(0, 6);
    const sessOf = (title: string) => sess.filter((f) => f.title.trim().toLowerCase() === title.trim().toLowerCase()).length;
    return (
      <div className="vCols">
        <div>
          {summary}
          <section className="vSec">
            {timeHead(tot.minutes ? '' : 'chưa có phiên')}
            {sess.length || missed.length ? (
              <NhanNgay key={p.start} focus={sess} alloc={alloc} lo={loPhut} colorOf={colorOf} nameOf={nameOf}>
                {chuaLam(Math.max(loPhut, ...alloc.map((x) => x.minutes)), p.off > -MISSED_DAYS ? { label: 'Dời vào giờ trống', onClick: doiHet } : undefined)}
              </NhanNgay>
            ) : (
              <p className="r3Trong">
                {p.isCurrent ? 'Bắt đầu một phiên, việc bạn học sẽ hiện ở đây.' : 'Ngày này không có phiên tập trung nào.'}
                {p.isCurrent && <Link to="/tap-trung">Tập trung ngay</Link>}
              </p>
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
        <section className="vSec r3Xong">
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
              {done.length > 6 && (
                <button type="button" className="vMore" onClick={() => setMoreDang((v) => !v)}>
                  {moreDang ? 'Thu gọn' : `Xem thêm ${done.length - 6}`}
                </button>
              )}
            </>
          ) : (
            <p className="vOk dim">Chưa có việc nào xong.</p>
          )}
        </section>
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
        <LabelSplit gon={p.kind === 'tuan'} alloc={alloc} colorOf={colorOf} nameOf={nameOf} />
        {p.kind === 'tuan' && missed.length > 0 && <ul className="r3Viec r3Lo">{chuaLam(Math.max(tot.minutes, loPhut), p.isCurrent ? { label: 'Xếp sang tuần tới', onClick: planAll } : undefined)}</ul>}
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
      </section>
    </div>
  );
  return (
    <div className="vCols">
      {left}
      {right}
      {open && <Detail p={p} data={data} c={c} missed={missed} miles={miles} today={today} colorOf={colorOf} reschedule={reschedule} stats={stats} />}
    </div>
  );
}

interface DetailProps {
  p: Period;
  data: AppData;
  c: BarChart;
  missed: MissedRow[];
  miles: ReturnType<typeof milestonesIn>;
  today: string;
  colorOf: (id: string) => string;
  reschedule: (id: string) => void;
  stats: ReturnType<typeof habitStats>;
}

/** Mục gập: chia ba phần Thời gian, Việc, Thói quen và mỗi lần chỉ xem một phần, để không phải nhìn cả chục biểu đồ cùng lúc. */
function Detail({ p, data, c, missed, miles, today, colorOf, reschedule, stats }: DetailProps) {
  const goal = data.settings.focusGoalMinutes;
  const gold = useMemo(() => goldenIn(data.focus, p), [data.focus, p]);
  const gv = Math.max(...gold.values, 1);
  const byGoal = useMemo(() => doneByGoal(data, p), [data, p]);
  const plan = useMemo(() => planRows(data.tasks, data.focus, p, today), [data.tasks, data.focus, p, today]);
  const moved = useMemo(() => movedIn(data.tasks, p), [data.tasks, p]);
  const [allMissed, setAllMissed] = useState(false);
  const missedShown = allMissed ? missed : missed.slice(0, 5);

  const t30 = useMemo(() => trend(30, today, data.focus, goal), [today, data.focus, goal]);
  const t12 = useMemo(() => trend(90, today, data.focus, goal), [today, data.focus, goal]);
  const [range, setRange] = useState<30 | 90>(30);
  const [sel, setSel] = useState<number | null>(null);
  const tr = range === 30 ? t30 : t12;
  const trSum = tr.bars.reduce((a, b) => a + b.value, 0);
  const trTop = tr.bars.reduce((m, b, i) => (b.value > tr.bars[m].value ? i : m), 0);
  const avg = range === 30 ? Math.round(trSum / Math.max(1, tr.bars.length)) : Math.round(trSum / Math.max(1, tr.bars.length));

  /* theo tuần (tháng) hoặc theo ngày (tuần): đã làm so với đã xếp lịch; chưa xếp lịch gì thì so với chỉ tiêu */
  const rows = plan.length
    ? plan.map((r) => ({ key: r.full, label: r.label, full: r.full, act: r.actual, ref: r.planned }))
    : c.bars.filter((b) => !b.ghost).map((b) => ({ key: b.from, label: b.label, full: b.full, act: b.value, ref: c.target }));
  const refName = plan.length ? 'đã xếp lịch' : 'chỉ tiêu';
  const rowMax = Math.max(1, ...rows.flatMap((r) => [r.act, r.ref]));
  const anyRow = rows.some((r) => r.act || r.ref);

  const habitsById = useMemo(() => new Map(data.habits.map((h) => [h.id, h])), [data.habits]);
  const streaks = stats.map((st) => ({ id: st.id, name: st.name, n: habitsById.get(st.id) ? streak(habitsById.get(st.id)!, today) : 0 })).filter((x) => x.n > 0);

  const coViec = missed.length + moved.length + byGoal.length + miles.length > 0;
  const muc = [
    { id: 'gio', ten: 'Thời gian' },
    ...(coViec ? [{ id: 'viec', ten: 'Việc' }] : []),
    ...(data.habits.length ? [{ id: 'quen', ten: 'Thói quen' }] : []),
  ];
  const [chon, setChon] = useState('gio');
  const xem = muc.some((m) => m.id === chon) ? chon : 'gio';
  const than = useRef<HTMLDivElement>(null);
  useTruot(than, xem, useHuong(muc.findIndex((m) => m.id === xem)));

  return (
    <section className="vSec r3Detail" id="rc-detail" aria-label={`Chi tiết ${p.kind === 'thang' ? 'tháng' : 'tuần'}`}>
      {muc.length > 1 && (
        <div className="r3Muc" role="tablist" aria-label="Xem chi tiết về">
          {muc.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={xem === m.id} onClick={() => setChon(m.id)}>
              {m.ten}
            </button>
          ))}
        </div>
      )}
      <div ref={than}>
      {xem === 'gio' && (
        <div className="r3Hai">
        <div>
        <div className="vSecHd">
          <h2>Giờ tập trung</h2>
          <span>chỉ tiêu {fmtG(goal)}/ngày</span>
        </div>
        <div className="r3Tabs" role="tablist" aria-label="Khoảng thời gian">
          {([30, 90] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={range === r}
              onClick={() => {
                setRange(r);
                setSel(null);
              }}
            >
              {r === 30 ? '30 ngày' : '12 tuần'}
            </button>
          ))}
        </div>
        {trSum ? (
          <>
            <Bars chart={tr} sel={sel ?? tr.def} onSel={setSel} dense step={range === 30 ? 7 : 3} />
            <p className="r3Sum" aria-live="polite">
              {sel !== null ? (
                readOf(tr.bars[sel])
              ) : (
                <>
                  Trung bình <b>{fmtG(avg)}</b> mỗi ngày · cao nhất <b>{tr.bars[trTop].full.replace(' · trung bình ngày', '')}</b> với {fmtG(tr.bars[trTop].value)}
                  {range === 90 ? '/ngày' : ''}.
                </>
              )}
            </p>
          </>
        ) : (
          <p className="vOk dim">{range === 30 ? '30 ngày qua chưa có phiên tập trung nào.' : '12 tuần qua chưa có phiên tập trung nào.'}</p>
        )}

        </div>
        <div>
        {anyRow && (
          <div className="r3Blk">
            <div className="vSecHd">
              <h2>{p.kind === 'tuan' ? 'Theo ngày' : 'Theo tuần'}</h2>
              <span>đã làm / {refName}</span>
            </div>
            {rows.map((r) => (
              <div className="r3W" key={r.key} role="img" aria-label={`${r.full}: tập trung ${fmtG(r.act)}, ${refName} ${fmtG(r.ref)}`}>
                <span>{r.label}</span>
                <span className="tr">
                  {r.ref > 0 && <i className="pl" style={{ width: `${(r.ref / rowMax) * 100}%` }} />}
                  <i className={'ac' + (r.ref > 0 && r.act >= r.ref ? ' ok' : '')} style={{ width: `${(r.act / rowMax) * 100}%` }} />
                </span>
                <span className="num">
                  <b>{r.act ? fmtG(r.act) : '0'}</b> / {fmtG(r.ref)}
                </span>
              </div>
            ))}
            <div className="r3Leg" aria-hidden="true">
              <span>
                <i className="ac" />
                đã tập trung
              </span>
              <span>
                <i className="ac ok" />
                đạt
              </span>
              <span>
                <i className="pl" />
                {refName}
              </span>
            </div>
          </div>
        )}

        {gold.enough ? (
          <div className="r3Blk">
            <div className="vSecHd">
              <h2>Giờ vàng</h2>
              <span>{goldenText(gold)}</span>
            </div>
            <div className="vStrip" role="img" aria-label={`Giờ tập trung trong ngày từ 5 đến 23 giờ, nhiều nhất ${goldenText(gold)}`}>
              {gold.values.map((v, i) => {
                const h = i + 5;
                return <i key={h} className={h >= gold.from && h < gold.to ? 'pk' : ''} style={{ height: `${v ? Math.max(8, (v / gv) * 100) : 4}%` }} />;
              })}
            </div>
          </div>
        ) : (
          <p className="r3Lack">
            <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
            <span>
              Cần thêm vài phiên tập trung để thấy <b>giờ vàng</b> của bạn.
            </span>
          </p>
        )}
        </div>
        </div>
      )}
      {xem === 'viec' && (
        <div className="r3Hai">
        {(missed.length > 0 || moved.length > 0) && (
        <div>
        {missed.length > 0 && (
          <div className="r3Blk">
            <div className="vSecHd">
              <h2>Việc bị lỡ</h2>
              <span>{missed.length}</span>
            </div>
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
            {missed.length > 5 && (
              <button type="button" className="vMore" aria-expanded={allMissed} onClick={() => setAllMissed((v) => !v)}>
                {allMissed ? 'Thu gọn' : `Xem thêm ${missed.length - 5} việc`}
              </button>
            )}
          </div>
        )}
        {moved.length > 0 && (
          <div className="r3Blk">
            <div className="vSecHd">
              <h2>Việc hay bị dời</h2>
            </div>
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
        </div>
        )}
        {(byGoal.length > 0 || miles.length > 0) && (
        <div>
        {byGoal.length > 0 && (
          <div className="r3Blk">
            <div className="vSecHd">
              <h2>Mục tiêu</h2>
              <span>việc xong {p.kind === 'thang' ? 'tháng này' : 'tuần này'}</span>
            </div>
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
        {miles.length > 0 && (
          <div className="r3Blk">
            <div className="vSecHd">
              <h2>Cột mốc</h2>
            </div>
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
        </div>
        )}
        </div>
      )}
      {xem === 'quen' && (
        <div className="r3Hai">
        <div>
        <HabitWeekdays habits={data.habits} p={p} />
        </div>
        <div>
        {streaks.length > 0 && (
          <div className="r3Blk">
            <div className="vSecHd">
              <h2>Chuỗi đang giữ</h2>
            </div>
            <ul className="r3Chuoi">
              {streaks.map((x) => (
                <li key={x.id}>
                  {x.name}
                  <b>{x.n} ngày</b>
                </li>
              ))}
            </ul>
          </div>
        )}
        </div>
        </div>
      )}
      </div>
    </section>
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
