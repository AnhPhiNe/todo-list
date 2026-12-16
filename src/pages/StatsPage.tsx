import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  barChart,
  byLabelIn,
  doneByGoal,
  earliestData,
  focusIn,
  fmtG,
  goalDaysIn,
  goldenIn,
  goldenText,
  habitStats,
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
import { buildSeries } from '../lib/stats';
import { fmtClock, fmtDayMonth, WEEKDAY_SHORT, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { laterTask, laterTasks } from '../store/hopViec';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';
import { Bars, Dot, IC, SecHead, readOf } from './recap/parts';
import { HabitDetail, HabitSection } from './StatsHabits';
import './recap/base.css';
import './stats.css';

const KINDS: Array<[RecapKind, string]> = [
  ['ngay', 'Ngày'],
  ['tuan', 'Tuần'],
  ['thang', 'Tháng'],
];

const MORE = 3;

function Delta({ cur, prev, fmt, what }: { cur: number; prev: number; fmt: (n: number) => string; what: string }) {
  const d = cur - prev;
  if (d === 0) return <em className="eq">bằng trước</em>;
  return (
    <em>
      <span aria-hidden="true">
        {d > 0 ? '↑ ' : '↓ '}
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
              ‹
            </button>
            <span className="lb" aria-live="polite">
              {p.sub}
            </span>
            <button type="button" className="ar" aria-label="Kỳ sau" disabled={noData || off >= 0} onClick={() => go(kind, off + 1)}>
              ›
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

  const tot = useMemo(() => totalsOf(data, p, today), [data, p, today]);
  const prev = useMemo(() => totalsOf(data, periodOf(p.kind, today, p.off - 1), today), [data, p, today]);
  const stats = useMemo(() => habitStats(data.habits, p, today), [data.habits, p, today]);
  const alloc = useMemo(() => byLabelIn(data.focus, p), [data.focus, p]);
  const say = sayOf(p, tot, alloc[0] ? nameOf(alloc[0].labelId) : null, goalDaysIn(data.focus, p, goal));
  const chart = useMemo(() => barChart(data.focus, p, today, goal), [data.focus, p, today, goal]);
  const [sel, setSel] = useState<number | null>(null);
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

  const nums = (
    <>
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
      {showDelta && <p className="vNote">Mũi tên là {p.vs}.</p>}
    </>
  );
  const summary = (
    <section className="vSec">
      <p className="vSay">{say}</p>
      {nums}
    </section>
  );

  /* ----- ngày ----- */
  if (p.kind === 'ngay') {
    const sess = focusIn(data.focus, p).sort((a, b) => a.start - b.start);
    const done = tasksDoneIn(data.tasks, p);
    const doneShown = moreDang ? done : done.slice(0, 5);
    return (
      <div className="vCols">
        <div>
          {summary}
          <section className="vSec">
            <SecHead title="Phiên tập trung" aside={`${sess.length} phiên · ${fmtG(tot.minutes)}`} />
            {sess.length ? (
              <ul className="vRows">
                {sess.map((f) => (
                  <li key={f.id}>
                    <div className="vRow" style={{ minHeight: 50 }}>
                      <Dot color={colorOf(f.labelId)} />
                      <span className="tx">
                        <b>{f.title}</b>
                        <small>{fmtClock(f.start)}</small>
                      </span>
                      <span className="rt k num">{fmtG(f.minutes)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="vOk dim">Chưa có phiên tập trung nào.</p>
            )}
          </section>
        </div>
        <div>
          <section className="vSec">
            <SecHead title="Việc đã xong" aside={`${done.length} việc`} />
            {done.length ? (
              <>
                <ul className="vRows">
                  {doneShown.map((t) => (
                    <li key={t.id}>
                      <div className="vRow" style={{ minHeight: 48 }}>
                        <Dot color={colorOf(t.labelId)} />
                        <span className="tx">
                          <b style={{ fontWeight: 500 }}>{t.title}</b>
                        </span>
                      </div>
                    </li>
                  ))}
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
          <HabitSection stats={stats} p={p} />
          {p.off === 0 && (
            <section className="vSec">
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
  const cur = sel ?? c.def;
  const dang = p.kind === 'tuan' && p.isCurrent;
  const shown = moreDang ? missed : missed.slice(0, MORE);
  const miles = p.kind === 'thang' ? milestonesIn(data.goals, p) : [];

  const later = (m: MissedRow) => (m.ids.length === 1 ? laterTask(m.latest) : laterTasks(m.ids));
  const planAll = () => {
    const ids = missed.flatMap((m) => m.ids);
    const patches = planToNextWeek(data.tasks, ids, today);
    useStore.getState().change(`Đã xếp ${ids.length} việc sang tuần tới`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => (patches.has(t.id) ? ({ ...t, ...patches.get(t.id) } as typeof t) : t)),
    }));
    setPlanned(ids.length);
    setMoreDang(false);
  };

  const dangSec = dang
    ? missed.length > 0
      ? (
          <section className="vSec" aria-label="Còn dở">
            <SecHead title="Còn dở" aside={`${missed.length} việc`} />
            <ul className="vRows">
              {shown.map((m) => (
                <li key={m.key}>
                  <div className="vRow">
                    <Dot color={colorOf(m.labelId)} />
                    <button type="button" className="tx" aria-label={`Xếp lại: ${m.title}`} onClick={() => reschedule(m.latest.id)}>
                      <b>{m.title}</b>
                      <small>
                        {nameOf(m.labelId)} · {m.count > 1 ? `lỡ ${m.count} lần` : `dự kiến ${WEEKDAY_SHORT[weekday(m.latest.date!)]}`}
                      </small>
                    </button>
                    <button type="button" className="vLater" aria-label={`Để sau: ${m.title}`} onClick={() => later(m)}>
                      Để sau
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {missed.length > MORE && (
              <button type="button" className="vMore" aria-expanded={moreDang} onClick={() => setMoreDang((v) => !v)}>
                {moreDang ? 'Thu gọn' : `Xem thêm ${missed.length - MORE}`}
              </button>
            )}
            <div className="vAct">
              <button type="button" className="vCta" onClick={planAll}>
                {IC.cal}
                Xếp hết sang tuần tới
              </button>
            </div>
          </section>
        )
      : planned > 0
        ? (
            <section className="vSec">
              <SecHead title="Còn dở" aside="đã xếp xong" />
              <p className="vOk">Đã xếp {planned} việc sang tuần tới.</p>
            </section>
          )
        : null
    : null;

  const left = (
    <div>
      {summary}
      <section className="vSec">
        <div className="vSecHd">
          <h2>{c.title}</h2>
          <span className="rd" aria-live="polite">
            {readOf(c.bars[cur])}
          </span>
        </div>
        <Bars chart={c} sel={cur} onSel={setSel} />
      </section>
    </div>
  );
  const right = (
    <div>
      {dangSec}
      {miles.length > 0 && (
        <section className="vSec">
          <SecHead title="Cột mốc" aside={`${miles.length} mốc`} />
          <ul className="vRows">
            {miles.map((m) => (
              <li key={m.key}>
                <div className="vRow">
                  <Dot color={colorOf(m.labelId)} />
                  <span className="tx">
                    <b style={{ fontWeight: 500 }}>{m.title}</b>
                    <small>{m.goal}</small>
                  </span>
                  <span className="rt num">{fmtDayMonth(m.date)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <HabitSection stats={stats} p={p} />
      <section className="vSec">
        <button type="button" className="vFold" aria-expanded={open} aria-controls="rc-detail" onClick={() => setOpen(!open)}>
          Chi tiết {p.kind === 'thang' ? 'tháng' : 'tuần'}
          {IC.chev}
        </button>
        {open && <Detail p={p} data={data} c={c} alloc={alloc} missed={missed} today={today} colorOf={colorOf} nameOf={nameOf} reschedule={reschedule} stats={stats} />}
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
  today: string;
  colorOf: (id: string) => string;
  nameOf: (id: string) => string;
  reschedule: (id: string) => void;
  stats: ReturnType<typeof habitStats>;
}

/** Mục gập: những số liệu app có mà màn chính không vẽ, cùng phong cách. */
function Detail({ p, data, c, alloc, missed, today, colorOf, nameOf, reschedule, stats }: DetailProps) {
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
