import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { DeltaArrow } from '../components/DeltaArrow';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { ProgressRing } from '../components/ProgressRing';
import { PlanActualChart, StatsPanel, StatsTabs, useStatsTab } from '../components/StatsCharts';
import { useFirstViewToday } from '../lib/feedback';
import { compareRanges, fmtCompact, missedGroups, missedTasks, movedGroups, planVsActual } from '../lib/insights';
import {
  buildSeries,
  byLabel,
  GOLD_FIRST_HOUR,
  goldenHours,
  habitRate,
  monotonePath,
  summarize,
  tasksDone,
  type Range,
  type SeriesPoint,
} from '../lib/stats';
import { fmtClock, fmtDayMonth, fmtDuration, WEEKDAY_SHORT, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import { StatsHabits } from './StatsHabits';
import './stats.css';

// Clear Sky cho tập trung; Dusk Iris dành riêng cho Trợ lý Nhịp (DESIGN.md)
const SKY = '#9EC2FF';
const RANGES: Array<[Range, string]> = [
  [7, '7 ngày'],
  [30, '30 ngày'],
  [90, '3 tháng'],
];

/** Đo kích thước phần tử bằng callback ref: đổi tab hay ẩn/hiện lại luôn gắn lại ResizeObserver, không bị SVG rỗng. */
function useSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
}

interface Tip {
  x: number;
  y: number;
  title: string;
  text: string;
}

/** Thanh cột góc trên bo tròn, chân phẳng tựa trục 0 giờ. */
function roundedBar(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(8, h / 2, w / 2);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

/** Một mục của dải "So với kỳ trước": mũi tên lên/xuống vẽ bằng SVG, chênh lệch và tên chỉ số. */
function CmpItem({ value, fmt, unit, full }: { value: number | null; fmt: (n: number) => string; unit: string; full: string }) {
  if (value === null) return null;
  if (value === 0) {
    return (
      <span className="cmp" role="img" aria-label={`Bằng kỳ trước, ${full}`}>
        <b>Ngang kỳ trước</b>
      </span>
    );
  }
  const up = value > 0;
  return (
    <span className={'cmp ' + (up ? 'up' : 'dn')} role="img" aria-label={`${up ? 'Tăng' : 'Giảm'} ${fmt(Math.abs(value))} ${full}`}>
      <DeltaArrow up={up} />
      <b>{fmt(Math.abs(value))}</b>
      {unit ? ` ${unit}` : ''}
    </span>
  );
}

export function StatsPage() {
  const data = useStore((s) => s.data);
  const { today, now } = useClock();
  const firstView = useFirstViewToday('stats', today);
  const [rise, setRise] = useState(firstView);
  useEffect(() => {
    if (!rise) return;
    const id = setTimeout(() => setRise(false), 900);
    return () => clearTimeout(id);
  }, [rise]);

  const [sp, setSp] = useSearchParams();
  const range: Range = sp.get('r') === '30' ? 30 : sp.get('r') === '90' ? 90 : 7;
  const setRange = (r: Range) =>
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('r', String(r));
        return n;
      },
      { replace: true },
    );

  const [tab, setTab] = useStatsTab();
  const [table, setTable] = useState(false);
  const [tip, setTip] = useState<Tip | null>(null);
  const [hoverBar, setHoverBar] = useState<number | null>(null);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [showAllShares, setShowAllShares] = useState(false);
  const [chartRef, size] = useSize<HTMLDivElement>();

  const goal = data.settings.focusGoalMinutes;
  const labelOf = (id: string) => data.labels.find((l) => l.id === id);

  const series = useMemo(() => buildSeries(range, today, data.focus), [range, today, data.focus]);
  const summary = useMemo(() => summarize(data.focus, today, range), [data.focus, today, range]);
  const done = useMemo(() => tasksDone(data.tasks, today, range), [data.tasks, today, range]);
  const hRate = useMemo(() => habitRate(data.habits, today, range), [data.habits, today, range]);
  const shares = useMemo(() => byLabel(data.focus, today, range), [data.focus, today, range]);
  const gold = useMemo(() => goldenHours(data.focus, today, range), [data.focus, today, range]);
  const cmp = useMemo(() => compareRanges(data, today, range), [data, today, range]);
  const plan = useMemo(() => planVsActual(data.tasks, data.focus, today, range), [data.tasks, data.focus, today, range]);
  const moved = useMemo(() => movedGroups(data.tasks, today, range), [data.tasks, today, range]);
  const missed = useMemo(() => missedTasks(data.tasks, today, now, range), [data.tasks, today, now, range]);
  const missedG = useMemo(() => missedGroups(missed), [missed]);
  const [showAllMissed, setShowAllMissed] = useState(false);

  const planTotal = plan.reduce((a, d) => a + d.planned, 0);
  const actualTotal = plan.reduce((a, d) => a + d.actual, 0);
  const planPct = planTotal ? Math.min(100, Math.round((actualTotal / planTotal) * 100)) : 0;
  const planCaption = range === 7 ? '7 ngày gần nhất' : range === 30 ? '4 tuần gần nhất' : '12 tuần gần nhất';
  const rangeName = range === 90 ? '3 tháng' : `${range} ngày`;
  const best = series.reduce<SeriesPoint | null>((a, p) => (!a || p.minutes > a.minutes ? p : a), null);
  const hit = series.filter((p) => p.minutes >= goal).length;
  const empty = summary.totalMinutes === 0;
  const hasAny = data.focus.length > 0;
  const shareSum = shares.reduce((a, s) => a + s.minutes, 0) || 1;
  const goldInsight = useMemo(() => {
    if (!gold.enough) return null;
    const peakMins = Math.round(
      gold.values
        .slice(Math.max(0, gold.from - GOLD_FIRST_HOUR), Math.max(1, gold.to - GOLD_FIRST_HOUR))
        .reduce((a, b) => Math.max(a, b), 0),
    );
    let morning = 0;
    let afternoon = 0;
    let evening = 0;
    gold.values.forEach((v, i) => {
      const h = i + GOLD_FIRST_HOUR;
      if (h < 12) morning += v;
      else if (h < 18) afternoon += v;
      else evening += v;
    });
    const total = morning + afternoon + evening;
    const [bestPeriod, bestVal] = ([
      ['buổi sáng', morning],
      ['buổi chiều', afternoon],
      ['buổi tối', evening],
    ] as const).reduce((a, b) => (b[1] > a[1] ? b : a));
    return { peakMins, bestPeriod, bestPct: total > 0 ? Math.round((bestVal / total) * 100) : 0 };
  }, [gold]);

  const showTip = (x: number, y: number, title: string, text: string) =>
    setTip({ x: Math.max(100, Math.min(innerWidth - 100, x)), y: Math.max(58, y), title, text });
  const hideTip = () => {
    setTip(null);
    setHoverBar(null);
  };

  /** Xếp lại việc bị lỡ: mở trình sửa việc sẵn có của app (?editTask=...). */
  const reschedule = (id: string) =>
    setSp((p) => {
      const n = new URLSearchParams(p);
      n.set('editTask', id);
      return n;
    });

  /* ----- Biểu đồ chính (Hướng A): đạt mục tiêu = Clear Sky sáng trong, chưa đạt = xanh sương kính mờ ----- */
  const goalText = `Mục tiêu ${fmtCompact(goal)}`;
  const pillW = Math.max(74, Math.ceil(goalText.length * 6.6 + 18));
  const W = size.w;
  const H = Math.max(150, size.h - 4);
  const L = 40;
  const PR = Math.max(L + 80, W - pillW - 14);
  const T = 26;
  const B = 28;
  const base = H - B;
  const n = series.length;
  const mx = Math.max(0, ...series.map((p) => p.minutes));
  const max = Math.ceil((Math.max(goal, mx) + 10) / 60) * 60;
  const yv = (v: number) => T + (1 - v / max) * (H - T - B);
  const yGoal = yv(goal);

  const chart = (() => {
    if (!W || empty) return null;
    const grid: React.ReactNode[] = [];
    const yStep = max > 360 ? 120 : 60;
    for (let g = 0; g <= max; g += yStep)
      grid.push(
        <g key={g}>
          <line className={g === 0 ? 'gl base' : 'gl'} x1={L} x2={PR} y1={yv(g)} y2={yv(g)} />
          <text x={L - 10} y={yv(g) + 4} textAnchor="end">
            {g / 60}g
          </text>
        </g>,
      );
    const goalLine = (
      <g>
        <line className="goal" x1={L} x2={PR} y1={yGoal} y2={yGoal} />
        <rect x={PR + 8} y={yGoal - 11} width={pillW} height={22} rx={11} fill="rgba(255,210,122,.14)" stroke="rgba(255,210,122,.5)" />
        <text x={PR + 8 + pillW / 2} y={yGoal + 3.5} textAnchor="middle" style={{ fill: '#FFE29E', fontSize: 11, fontWeight: 700 }}>
          {goalText}
        </text>
      </g>
    );
    const defs = (
      <defs>
        {/* Hướng A: Đạt mục tiêu = Clear Sky sáng trong; Chưa đạt = sương kính xanh dịu để tách bạch ngay */}
        <linearGradient id="gbHit" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#CFE3FF" />
          <stop offset="1" stopColor="#7DA7E6" />
        </linearGradient>
        <linearGradient id="gbPeak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E1EEFF" />
          <stop offset="1" stopColor="#8DB6F0" />
        </linearGradient>
        <linearGradient id="gbSub" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9EC2FF" stopOpacity=".36" />
          <stop offset="1" stopColor="#7DA3E0" stopOpacity=".2" />
        </linearGradient>
        <linearGradient id="gbToday" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9EC2FF" stopOpacity=".46" />
          <stop offset="1" stopColor="#7DA3E0" stopOpacity=".24" />
        </linearGradient>
        <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SKY} stopOpacity=".28" />
          <stop offset="1" stopColor={SKY} stopOpacity="0" />
        </linearGradient>
      </defs>
    );

    if (range === 7) {
      const bw = (PR - L) / n;
      const w = Math.min(38, Math.max(22, bw * 0.34));
      return (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ giờ tập trung 7 ngày gần nhất">
          {defs}
          {grid}
          {goalLine}
          {series.map((p, i) => {
            const x = L + i * bw + (bw - w) / 2;
            const y = yv(p.minutes);
            const h = base - y;
            const isHit = p.minutes >= goal;
            const isBest = p === best && p.minutes > 0;
            const cx = x + w / 2;
            let labelY = p.isToday && !isHit ? Math.min(yGoal, y) - 9 : y - 8;
            if (!isHit && !p.isToday && Math.abs(labelY - yGoal) < 12) labelY = y + 14;
            if (isHit && yGoal - labelY < 13) labelY = Math.max(12, Math.min(labelY, yGoal - 13));
            const lbl = fmtCompact(p.minutes);
            const hovered = hoverBar === i;
            const tipForBar = (el: SVGRectElement) => {
              const svg = el.ownerSVGElement;
              if (!svg) return;
              const r = svg.getBoundingClientRect();
              showTip(
                r.left + cx,
                r.top + Math.max(18, y - 16),
                p.label,
                `${fmtCompact(p.minutes)} · ${isHit ? 'Đạt mục tiêu' : `còn ${fmtCompact(goal - p.minutes)} nữa`}`,
              );
            };
            return (
              <g key={p.date} className={hovered ? 'bar-g on' : 'bar-g'}>
                {p.isToday && !isHit ? (
                  <>
                    <path d={roundedBar(x, yGoal, w, base - yGoal)} fill="rgba(255,210,122,.05)" stroke="rgba(255,226,158,.72)" strokeWidth="1.5" strokeDasharray="4 3" />
                    {h > 0 && <path className="bar" d={roundedBar(x, y, w, h)} fill="url(#gbToday)" stroke="rgba(190,214,255,.4)" strokeWidth="1" />}
                  </>
                ) : (
                  <>
                    {h > 0 ? (
                      <path
                        className="bar"
                        d={roundedBar(x, y, w, h)}
                        fill={isBest ? 'url(#gbPeak)' : isHit ? 'url(#gbHit)' : 'url(#gbSub)'}
                        stroke={!isHit ? 'rgba(190,214,255,.42)' : undefined}
                        strokeWidth={!isHit ? 1 : undefined}
                      />
                    ) : (
                      <line x1={x} x2={x + w} y1={base - 1} y2={base - 1} stroke="rgba(158,194,255,.32)" strokeWidth="2" strokeLinecap="round" />
                    )}
                    {isHit && <line x1={x + 6} x2={x + w - 6} y1={y + 1.5} y2={y + 1.5} stroke="#EBF4FF" strokeWidth="2" strokeLinecap="round" />}
                  </>
                )}
                {p.minutes > 0 && (
                  <text className="vl" x={cx} y={labelY} textAnchor="middle" style={{ fill: isBest ? '#EEF5FF' : isHit ? '#DCEBFF' : '#C8D6EE' }}>
                    {lbl}
                  </text>
                )}
                {p.isToday && <rect x={cx - 33} y={H - 22} width={66} height={20} rx={10} fill="rgba(255,255,255,.14)" stroke="rgba(255,255,255,.32)" />}
                <text x={cx} y={H - 8} textAnchor="middle" style={p.isToday ? { fill: '#fff', fontWeight: 700 } : undefined}>
                  {p.isToday ? 'Hôm nay' : p.label.split(' ')[0]}
                </text>
                <rect
                  className="hit"
                  x={L + i * bw}
                  y={0}
                  width={bw}
                  height={base}
                  tabIndex={0}
                  role="img"
                  aria-label={`${p.label}: ${fmtDuration(p.minutes)}`}
                  onMouseMove={(e) => {
                    setHoverBar(i);
                    tipForBar(e.currentTarget);
                  }}
                  onFocus={(e) => {
                    setHoverBar(i);
                    tipForBar(e.currentTarget);
                  }}
                  onBlur={hideTip}
                  onMouseLeave={hideTip}
                />
              </g>
            );
          })}
        </svg>
      );
    }

    const line = series[n - 1].isToday && series[n - 1].minutes === 0 ? series.slice(0, -1) : series;
    const m = line.length;
    const xv = (i: number) => L + 12 + (i * (PR - L - 24)) / Math.max(1, m - 1);
    const pts = line.map((p, i): [number, number] => [xv(i), yv(p.minutes)]);
    const d = monotonePath(pts);
    const bi = best ? line.indexOf(best) : -1;
    const step = range === 90 ? 2 : 5;
    return (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Biểu đồ giờ tập trung ${range === 90 ? '12 tuần' : '30 ngày'} gần nhất`}>
        {defs}
        {grid}
        {goalLine}
        <path d={`${d}L${xv(m - 1)} ${base}L${xv(0)} ${base}Z`} fill="url(#ga)" />
        <path d={d} fill="none" stroke={SKY} strokeWidth="2.4" strokeLinecap="round" />
        {line.map((p, i) =>
          i % step === 0 || i === m - 1 ? (
            <text key={p.date} x={xv(i)} y={H - 8} textAnchor="middle">
              {p.short}
            </text>
          ) : null,
        )}
        {best && bi >= 0 && best.minutes > 0 && (
          <g>
            <circle cx={xv(bi)} cy={yv(best.minutes)} r={9} fill={SKY} opacity=".2" />
            <circle cx={xv(bi)} cy={yv(best.minutes)} r={4.5} fill="#E6F2FF" stroke="#16233C" strokeWidth="2" />
            <text x={Math.max(L + 36, Math.min(PR - 36, xv(bi)))} y={Math.max(14, yv(best.minutes) - 11)} textAnchor="middle" style={{ fill: '#E6F2FF', fontSize: 11.5, fontWeight: 700 }}>
              {fmtCompact(best.minutes)}
            </text>
          </g>
        )}
        <circle cx={xv(m - 1)} cy={yv(line[m - 1].minutes)} r={4.5} fill={SKY} stroke="#16233C" strokeWidth="2" />
        <HoverLine xv={xv} yv={yv} series={line} range={range} L={L} PR={PR} T={T} H={H} B={B} showTip={showTip} hideTip={hideTip} />
      </svg>
    );
  })();

  return (
    <div className="pg-stats" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Thống kê">
        <div className="seg" role="group" aria-label="Khoảng thời gian">
          {RANGES.map(([r, label]) => (
            <button key={r} type="button" aria-pressed={range === r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>
              {label}
            </button>
          ))}
        </div>
      </PageHeader>

      <div className="body">
        <StatsTabs tab={tab} onTab={setTab} className="st-tabs" />
        <StatsPanel tab={tab} className="st-panel st-fade">
          {tab === 'tap-trung' && (
            <>
              <div className="st-top">
                <div className="st-lead">
                  {!empty && (
                    <ProgressRing pct={(hit / n) * 100} size={64} stroke={6} color={['#FFE29E', '#FFB45C']} label={`Đạt mục tiêu ${hit} trên ${n} ${range === 90 ? 'tuần' : 'ngày'}`}>
                      <span className="ring-n">
                        {hit}
                        <small>/{n}</small>
                      </span>
                    </ProgressRing>
                  )}
                  <div>
                    <div className="st-lead-val">
                      <b>{fmtCompact(summary.avgMinutes)}</b>
                      <span className="st-unit">mỗi ngày</span>
                    </div>
                    <div className="st-story">
                      Tổng <strong>{fmtCompact(summary.totalMinutes)}</strong>
                      {!empty && (
                        <>
                          {' · '}
                          <strong>{hit}</strong> {range === 90 ? 'tuần' : 'ngày'} đạt mục tiêu {fmtCompact(goal)}
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="st-cmp" role="group" aria-label={`So với ${rangeName} liền trước`}>
                  <span className="st-cmp-h">So với {rangeName} trước</span>
                  {cmp.focusAvg === null ? (
                    <span className="st-cmp-none">Chưa có kỳ trước để so</span>
                  ) : (
                    <CmpItem value={Math.abs(cmp.focusAvg) < 5 ? 0 : cmp.focusAvg} fmt={fmtCompact} unit="mỗi ngày" full="tập trung mỗi ngày" />
                  )}
                </div>
              </div>

              <section className="chcard" aria-label="Giờ tập trung theo thời gian">
                <div className="sec">
                  Nhịp tập trung
                  {range === 7 && !table && !empty && (
                    <div className="ckey">
                      <span>
                        <i style={{ background: 'linear-gradient(180deg,#CFE3FF,#7DA7E6)' }} />
                        Đạt mục tiêu
                      </span>
                      <span>
                        <i style={{ background: 'rgba(158,194,255,.28)', border: '1px solid rgba(190,214,255,.42)' }} />
                        Chưa đạt
                      </span>
                    </div>
                  )}
                  {!empty && (
                    <button className="tbtn" type="button" onClick={() => setTable((v) => !v)}>
                      {table ? 'Xem biểu đồ' : 'Xem dạng bảng'}
                    </button>
                  )}
                </div>
                <div className={'cv' + (table ? ' tb' : '') + (rise ? ' rise' : '')} ref={chartRef} onMouseLeave={hideTip}>
                  {empty ? (
                    <div style={{ height: '100%', display: 'grid', placeItems: 'center', textAlign: 'center', color: 'var(--tx2)', padding: 24 }}>
                      <div>
                        <div style={{ font: '800 22px var(--fd)', color: '#F5F7FC', marginBottom: 6 }}>
                          {hasAny ? `Chưa có phiên nào trong ${rangeName} qua` : 'Chưa có phiên tập trung nào'}
                        </div>
                        <div style={{ marginBottom: 16 }}>
                          {hasAny ? 'Thử xem khoảng dài hơn, hoặc bắt đầu một phiên mới.' : 'Khi bạn hoàn thành các phiên, biểu đồ sẽ hiện ở đây.'}
                        </div>
                        <Link className="b w" to="/tap-trung">
                          Bắt đầu một phiên
                        </Link>
                      </div>
                    </div>
                  ) : table ? (
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>{range === 90 ? 'Tuần' : 'Ngày'}</th>
                          <th>Giờ tập trung</th>
                          <th>Mục tiêu {fmtCompact(goal)}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {series.map((p) => (
                          <tr key={p.date}>
                            <td>{p.label}</td>
                            <td>{fmtCompact(p.minutes)}</td>
                            <td style={{ color: p.minutes >= goal ? '#9BF0C6' : 'var(--tx3)' }}>{p.minutes >= goal ? 'Đạt ✓' : 'Chưa'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    chart
                  )}
                </div>
              </section>

              <div className={'low' + (showAllShares || shares.length > 4 ? ' low-start' : '')}>
                <section className="lsec st-card" aria-label="Giờ tập trung theo nhãn">
                  <div className="sec">
                    Phân bổ theo nhãn
                    {shares.length > 0 && <span className="lsec-sum">Tổng {fmtCompact(summary.totalMinutes)}</span>}
                  </div>
                  {shares.length === 0 ? (
                    <p className="note">Chưa có giờ tập trung trong khoảng này.</p>
                  ) : (() => {
                    const hasMore = shares.length > 5;
                    const topShares = hasMore ? shares.slice(0, 5) : shares;
                    const otherShares = hasMore ? shares.slice(5) : [];
                    const otherIds = new Set(otherShares.map((s) => s.labelId));
                    const otherMinutes = otherShares.reduce((a, s) => a + s.minutes, 0);
                    const segItems = [
                      ...topShares.map((s) => ({
                        key: s.labelId,
                        name: labelOf(s.labelId)?.name ?? 'Khác',
                        color: labelOf(s.labelId)?.color ?? '#9EC2FF',
                        minutes: s.minutes,
                        isOther: false,
                      })),
                      ...(hasMore
                        ? [
                            {
                              key: '__other__',
                              name: `${otherShares.length} nhãn khác`,
                              color: 'rgba(216,228,248,.3)',
                              minutes: otherMinutes,
                              isOther: true,
                            },
                          ]
                        : []),
                    ];
                    const visibleShares = hasMore && !showAllShares ? topShares : shares;
                    return (
                      <div
                        className="share-box"
                        onMouseLeave={() => {
                          setHoverLabel(null);
                          hideTip();
                        }}
                      >
                        <div className="segbar" role="img" aria-label={segItems.map((s) => `${s.name} ${Math.round((s.minutes / shareSum) * 100)}%`).join(', ')}>
                          {segItems.map((s) => {
                            const pct = Math.round((s.minutes / shareSum) * 100);
                            const on = hoverLabel === s.key || (s.isOther && hoverLabel !== null && otherIds.has(hoverLabel));
                            const dim = hoverLabel !== null && !on;
                            return (
                              <span
                                key={s.key}
                                className={'segbar-part' + (on ? ' on' : dim ? ' dim' : '')}
                                style={{ flexGrow: Math.max(1, s.minutes), background: s.color }}
                                onMouseMove={(e) => {
                                  setHoverLabel(s.key);
                                  const r = e.currentTarget.getBoundingClientRect();
                                  showTip(r.left + r.width / 2, r.top - 6, s.name, `${fmtCompact(s.minutes)} · ${pct}%`);
                                }}
                              />
                            );
                          })}
                        </div>
                        <div className="lrows">
                          {visibleShares.map((s) => {
                            const lb = labelOf(s.labelId);
                            const color = lb?.color ?? '#9EC2FF';
                            const name = lb?.name ?? 'Khác';
                            const pct = Math.round((s.minutes / shareSum) * 100);
                            const on = hoverLabel === s.labelId || (hoverLabel === '__other__' && otherIds.has(s.labelId));
                            const dim = hoverLabel !== null && !on;
                            return (
                              <div
                                key={s.labelId}
                                className={'lrow' + (on ? ' on' : dim ? ' dim' : '')}
                                onMouseEnter={() => setHoverLabel(s.labelId)}
                                onMouseMove={(e) => {
                                  const r = e.currentTarget.getBoundingClientRect();
                                  showTip(r.left + r.width / 2, r.top - 6, name, `${fmtCompact(s.minutes)} · ${pct}%`);
                                }}
                              >
                                <span className="lrow-nm">
                                  <i style={{ background: color }} />
                                  <em>{name}</em>
                                </span>
                                <b className="lrow-t">{fmtCompact(s.minutes)}</b>
                                <small className="lrow-p">{pct}%</small>
                              </div>
                            );
                          })}
                        </div>
                        {hasMore && (
                          <div className="share-more">
                            <button type="button" className="rl-more-btn" aria-expanded={showAllShares} onClick={() => setShowAllShares((v) => !v)}>
                              {showAllShares ? 'Thu gọn' : `Xem thêm ${otherShares.length} nhãn`}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </section>
                <section className="lsec st-card" aria-label="Giờ vàng">
                  <div className="sec">
                    Giờ vàng trong ngày
                    {gold.enough ? (
                      <span className="gold-pill">
                        {String(gold.from).padStart(2, '0')}:00 – {String(gold.to).padStart(2, '0')}:00
                      </span>
                    ) : (
                      <span className="lsec-sum">chưa đủ dữ liệu</span>
                    )}
                  </div>
                  {gold.enough ? (
                    <>
                      <div className="strip" onMouseLeave={hideTip}>
                        {gold.values.map((v, i) => {
                          const mxv = Math.max(...gold.values) || 1;
                          const a = v / mxv;
                          const h = i + GOLD_FIRST_HOUR;
                          const isPeak = h >= gold.from && (h < gold.to || (gold.from === gold.to && h === gold.from));
                          const pctH = v === 0 ? 0 : Math.max(16, Math.round(16 + Math.pow(a, 0.72) * 84));
                          const bg = isPeak
                            ? 'linear-gradient(180deg,#FFE49E 0%,rgba(255,210,122,.46) 100%)'
                            : v > 0
                              ? `linear-gradient(180deg,rgba(170,200,245,${(0.62 + a * 0.38).toFixed(2)}) 0%,rgba(120,156,214,${(0.62 + a * 0.38).toFixed(2)}) 100%)`
                              : undefined;
                          const showSlot = (el: HTMLElement) => {
                            const r = el.getBoundingClientRect();
                            showTip(r.left + r.width / 2, r.top - 6, `${h}:00 – ${h + 1}:00`, v ? `${fmtCompact(v)} mỗi ngày` : 'Chưa có phiên nào');
                          };
                          return (
                            <span
                              key={h}
                              className={'gcol' + (isPeak ? ' pk' : '')}
                              tabIndex={0}
                              role="img"
                              aria-label={`${h} đến ${h + 1} giờ: ${v ? `${fmtCompact(v)} mỗi ngày` : 'chưa có phiên'}`}
                              onMouseMove={(e) => showSlot(e.currentTarget)}
                              onFocus={(e) => showSlot(e.currentTarget)}
                              onBlur={hideTip}
                            >
                              {v > 0 && <i className={isPeak ? 'pk' : 'act'} style={{ height: `${pctH}%`, background: bg }} />}
                            </span>
                          );
                        })}
                      </div>
                      <div className="sl">
                        {[6, 10, 14, 18, 22].map((h) => (
                          <span key={h} style={{ gridColumn: h - GOLD_FIRST_HOUR + 1 }}>
                            {h}g
                          </span>
                        ))}
                      </div>
                      {goldInsight && (
                        <p className="coach-note">
                          <Icon name="spark" />
                          <span>
                            Đỉnh <strong>{fmtCompact(goldInsight.peakMins)}/ngày</strong> · tập trung tốt nhất {goldInsight.bestPeriod} ({goldInsight.bestPct}%)
                          </span>
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="note">Cần thêm vài phiên tập trung để Nhịp tìm ra khung giờ bạn làm tốt nhất.</p>
                  )}
                </section>
              </div>
            </>
          )}

          {tab === 'ke-hoach' && (
            <div className="st-pl">
              <div className="kpis" role="group" aria-label="Tóm tắt kế hoạch">
                {planTotal > 0 && (
                  <div className="kpi kpi-ring">
                    <ProgressRing pct={planPct} size={52} stroke={5.5} color={['#FFE29E', '#FFB45C']} label={`Tập trung bằng ${planPct}% giờ đã xếp lịch`}>
                      {planPct}%
                    </ProgressRing>
                    <span>
                      <b>
                        {fmtCompact(actualTotal)}
                        <small> / {fmtCompact(planTotal)}</small>
                      </b>
                      <em>tập trung / xếp lịch</em>
                    </span>
                  </div>
                )}
                <div className="kpi">
                  <Icon name="flag" />
                  <span>
                    <b>
                      {done}
                      {cmp.done !== null && cmp.done !== 0 && (
                        <small className={'kpi-d' + (cmp.done > 0 ? ' up' : '')} aria-label={`${cmp.done > 0 ? 'nhiều hơn' : 'ít hơn'} kỳ trước ${Math.abs(cmp.done)} việc`}>
                          <DeltaArrow up={cmp.done > 0} />
                          {Math.abs(cmp.done)}
                        </small>
                      )}
                    </b>
                    <em>việc xong</em>
                  </span>
                </div>
                <div className={'kpi' + (missed.length ? ' warn' : ' calm')}>
                  <Icon name="clock" />
                  <span>
                    <b>{missed.length}</b>
                    <em>việc chưa làm kịp</em>
                  </span>
                </div>
                {moved.length > 0 && (
                  <div className="kpi">
                    <Icon name="repeat" />
                    <span>
                      <b>{moved.length}</b>
                      <em>việc hay dời</em>
                    </span>
                  </div>
                )}
              </div>

              <section className="lsec st-plcard" aria-label="Kế hoạch so với thực tế">
                <div className="sec">
                  Kế hoạch so với thực tế
                  <span className="pl-cap">· {planCaption}</span>
                  <div className="ckey">
                    <span>
                      <i className="k-plan" />
                      Đã xếp lịch
                    </span>
                    <span>
                      <i className="k-act" />
                      Tập trung thực tế
                    </span>
                  </div>
                </div>
                {planTotal === 0 && actualTotal === 0 ? (
                  <p className="note">Chưa có việc xếp lịch hay phiên tập trung nào trong {rangeName} qua.</p>
                ) : (
                  <PlanActualChart days={plan} rise={rise} showTip={showTip} hideTip={hideTip} />
                )}
              </section>

              {(moved.length > 0 || missedG.length > 0) && (
                <section className="lsec st-todo" aria-label="Cần xếp lại">
                  <div className="sec">
                    Cần xếp lại<span>{missed.length > 0 ? `${missed.length} việc bị lỡ` : ''}</span>
                  </div>
                  {missedG.length > 0 && (() => {
                    const canCollapse = missedG.length > 7;
                    const visibleMissed = canCollapse && !showAllMissed ? missedG.slice(0, 6) : missedG;
                    return (
                      <ul className={'rowlist rowlist-missed' + (visibleMissed.length >= 2 ? ' two' : '')} aria-label="Việc bị lỡ">
                        {visibleMissed.map((g) => (
                          <li key={g.latest.id}>
                            <i style={{ background: labelOf(g.labelId)?.color ?? '#888' }} aria-hidden="true" />
                            <div className="rl-main">
                              <span className="rl-nm" title={g.title}>
                                {g.title}
                              </span>
                              <span className="rl-n">
                                {g.count > 1 ? `lỡ ${g.count} lần · gần nhất ` : ''}
                                {WEEKDAY_SHORT[weekday(g.latest.date!)]} {fmtDayMonth(g.latest.date!)}
                                {g.count === 1 && g.latest.start !== undefined ? ` · ${fmtClock(g.latest.start)}` : ''}
                              </span>
                            </div>
                            <button type="button" className="rl-act" aria-label={`Xếp lại: ${g.title}`} title="Chọn ngày giờ mới" onClick={() => reschedule(g.latest.id)}>
                              Xếp lại
                            </button>
                          </li>
                        ))}
                        {canCollapse && (
                          <li className="rl-more">
                            <button type="button" className="rl-more-btn" aria-expanded={showAllMissed} onClick={() => setShowAllMissed((v) => !v)}>
                              {showAllMissed ? 'Thu gọn' : `Xem thêm ${missedG.length - 6}`}
                            </button>
                          </li>
                        )}
                      </ul>
                    );
                  })()}
                  {moved.length > 0 && (
                    <>
                      {missedG.length > 0 && <div className="st-sub">Hay bị dời</div>}
                      <ul className={'rowlist' + (moved.length >= 2 ? ' two' : '')} aria-label="Việc hay bị dời">
                        {moved.map((g) => (
                          <li key={g.latest.id}>
                            <i style={{ background: labelOf(g.labelId)?.color ?? '#888' }} aria-hidden="true" />
                            <span className="rl-nm" title={g.title}>
                              {g.title}
                            </span>
                            <span className="rl-n">dời {g.moves} lần</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>
              )}

              {!missed.length && (
                <p className="st-pl-quiet">
                  <span>
                    <Icon name="spark" /> Không có việc bị lỡ trong {rangeName} qua
                  </span>
                </p>
              )}
            </div>
          )}

          {tab === 'thoi-quen' && (
            <StatsHabits habits={data.habits} labels={data.labels} today={today} range={range} rangeName={rangeName} rate={hRate} delta={cmp.habit} showTip={showTip} hideTip={hideTip} />
          )}
        </StatsPanel>
      </div>

      {tip &&
        createPortal(
          <div className="pg-stats" style={{ display: 'contents' }}>
            <div className="tip" style={{ left: tip.x, top: tip.y, opacity: 1 }}>
              <b>{tip.title}</b>
              <span>{tip.text}</span>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

interface HoverProps {
  xv: (i: number) => number;
  yv: (v: number) => number;
  series: SeriesPoint[];
  range: Range;
  L: number;
  PR: number;
  T: number;
  H: number;
  B: number;
  showTip: (x: number, y: number, title: string, text: string) => void;
  hideTip: () => void;
}

/** Đường kẻ dọc và chấm khi rê chuột trên biểu đồ đường. */
function HoverLine({ xv, yv, series, range, L, PR, T, H, B, showTip, hideTip }: HoverProps) {
  const [i, setI] = useState<number | null>(null);
  const n = series.length;
  return (
    <g>
      {i !== null && (
        <>
          <line x1={xv(i)} x2={xv(i)} y1={T} y2={H - B} stroke="rgba(158,194,255,.35)" />
          <circle cx={xv(i)} cy={yv(series[i].minutes)} r={5} fill={SKY} stroke="#16233C" strokeWidth="2" />
        </>
      )}
      <rect
        className="hit"
        x={L}
        y={0}
        width={PR - L}
        height={H - B}
        onMouseMove={(e) => {
          const svg = e.currentTarget.ownerSVGElement as SVGSVGElement;
          const r = svg.getBoundingClientRect();
          const idx = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - L - 12) / Math.max(1, (PR - L - 24) / Math.max(1, n - 1)))));
          setI(idx);
          showTip(r.left + xv(idx), r.top + Math.max(18, yv(series[idx].minutes) - 14), series[idx].label, `${fmtCompact(series[idx].minutes)}${range === 90 ? ' mỗi ngày' : ' tập trung'}`);
        }}
        onMouseLeave={() => {
          setI(null);
          hideTip();
        }}
      />
    </g>
  );
}
