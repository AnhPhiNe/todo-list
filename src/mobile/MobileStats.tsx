import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DeltaArrow } from '../components/DeltaArrow';
import { EmptyState } from '../components/EmptyState';
import { ProgressRing } from '../components/ProgressRing';
import { PlanActualChart, STATS_TABS, StatsPanel, StatsTabs, useStatsTab } from '../components/StatsCharts';
import { useFirstViewToday } from '../lib/feedback';
import { streak } from '../lib/habits';
import { weekdayPattern } from '../lib/habitTrends';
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
  windowDays,
  type Range,
} from '../lib/stats';
import { addDays, fmtClock, fmtDateShort, fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { Flame, WL as WEEKDAY_LONG, WN as WEEKDAY_SHORT } from '../pages/habits/parts';
import { useStore } from '../store/store';
import { MIcon } from './MobileIcons';
import './stats-m.css';
import { useHorizontalSwipe } from './useSwipeX';

const BUCKETS = [6, 8, 10, 12, 14, 16, 18, 20];

/** Thanh cột góc trên bo tròn, chân phẳng tựa trục 0 giờ. */
function roundedBar(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(7, h / 2, w / 2);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

/** Một mục của dải "So với kỳ trước": mũi tên SVG, chênh lệch và tên chỉ số. */
function CmpItem({ value, fmt, unit, full }: { value: number | null; fmt: (n: number) => string; unit: string; full: string }) {
  if (value === null) return null;
  if (value === 0) {
    return (
      <span className="m-cmp" role="img" aria-label={`Bằng kỳ trước, ${full}`}>
        <b>Ngang kỳ trước</b>
      </span>
    );
  }
  const up = value > 0;
  return (
    <span className={`m-cmp ${up ? 'up' : 'dn'}`} role="img" aria-label={`${up ? 'Tăng' : 'Giảm'} ${fmt(Math.abs(value))} ${full}`}>
      <DeltaArrow up={up} size={12} />
      <b>{fmt(Math.abs(value))}</b>
      {unit ? ` ${unit}` : ''}
    </span>
  );
}

export function MobileStats() {
  const { today, now } = useClock();
  const firstView = useFirstViewToday('stats', today);
  const [rise, setRise] = useState(firstView);
  useEffect(() => {
    if (!rise) return;
    const id = setTimeout(() => setRise(false), 900);
    return () => clearTimeout(id);
  }, [rise]);
  const data = useStore((s) => s.data);

  const [sp, setSp] = useSearchParams();
  const range: Range = sp.get('r') === '30' ? 30 : sp.get('r') === '90' ? 90 : 7;
  const setRange = (r: Range) => {
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('r', String(r));
        return n;
      },
      { replace: true },
    );
    setSelBar(6);
    setSelPlan(99);
    setSelBucket(null);
  };

  const [tab, setTab] = useStatsTab();
  const [selPlan, setSelPlan] = useState(99);
  const [selBar, setSelBar] = useState(6);
  const [selBucket, setSelBucket] = useState<number | null>(null);
  const tabSwipeHandlers = useHorizontalSwipe({
    enabled: true,
    onSwipe: (dir) => {
      const idx = STATS_TABS.findIndex(([k]) => k === tab);
      const next = idx + dir;
      if (next >= 0 && next < STATS_TABS.length) setTab(STATS_TABS[next][0]);
    },
  });

  const reschedule = (id: string) =>
    setSp((p) => {
      const n = new URLSearchParams(p);
      n.set('editTask', id);
      return n;
    });

  const goalMin = data.settings.focusGoalMinutes;
  const labelsById = useMemo(() => new Map(data.labels.map((l) => [l.id, l])), [data.labels]);

  const summary = useMemo(() => summarize(data.focus, today, range), [data.focus, today, range]);
  const doneCount = useMemo(() => tasksDone(data.tasks, today, range), [data.tasks, today, range]);
  const habPct = useMemo(() => habitRate(data.habits, today, range), [data.habits, today, range]);
  const series = useMemo(() => buildSeries(range, today, data.focus), [range, today, data.focus]);
  const dist = useMemo(() => byLabel(data.focus, today, range), [data.focus, today, range]);
  const gh = useMemo(() => goldenHours(data.focus, today, range), [data.focus, today, range]);
  const cmp = useMemo(() => compareRanges(data, today, range), [data, today, range]);
  const plan = useMemo(() => planVsActual(data.tasks, data.focus, today, range), [data.tasks, data.focus, today, range]);
  const pattern = useMemo(() => weekdayPattern(data.habits, today, windowDays(range)), [data.habits, today, range]);
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, -(6 - i))), [today]);
  const habitRows = useMemo(
    () =>
      data.habits
        .map((h) => ({
          id: h.id,
          name: h.name,
          labelId: h.labelId,
          pct: habitRate([h], today, range),
          streak: streak(h, today),
          days7: last7.map((d) => ({ date: d, done: Boolean(h.log[d]), isToday: d === today })),
        }))
        .sort((a, b) => b.pct - a.pct || b.streak - a.streak),
    [data.habits, today, range, last7],
  );
  const moved = useMemo(() => movedGroups(data.tasks, today, range), [data.tasks, today, range]);
  const missed = useMemo(() => missedTasks(data.tasks, today, now, range), [data.tasks, today, now, range]);
  const missedG = useMemo(() => missedGroups(missed), [missed]);
  const [showAllMissed, setShowAllMissed] = useState(false);
  const [showAllDist, setShowAllDist] = useState(false);

  const bucketStats = useMemo(() => {
    const raw = BUCKETS.map((h) => {
      const i = h - GOLD_FIRST_HOUR;
      const mins = (gh.values[i] ?? 0) + (gh.values[i + 1] ?? 0);
      return {
        h,
        label: `${h}g`,
        rangeText: `${String(h).padStart(2, '0')}:00 – ${String(h + 2).padStart(2, '0')}:00`,
        min: mins,
      };
    });
    const maxMin = Math.max(1, ...raw.map((b) => b.min));
    const best = raw.reduce((bestIdx, item, idx, arr) => (item.min > arr[bestIdx].min ? idx : bestIdx), 0);
    let morning = 0;
    let afternoon = 0;
    let evening = 0;
    gh.values.forEach((v, idx) => {
      const h = idx + GOLD_FIRST_HOUR;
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
    return {
      items: raw,
      maxMin,
      bestIdx: best,
      bestPeriod,
      bestPeriodPct: total > 0 ? Math.round((bestVal / total) * 100) : 0,
    };
  }, [gh]);

  const activeBucketIdx = selBucket ?? bucketStats.bestIdx;
  const activeSlot = bucketStats.items[activeBucketIdx] ?? bucketStats.items[0];

  const activeBarIdx = Math.min(selBar, Math.max(0, series.length - 1));
  const barSelected = series[activeBarIdx];
  const activePlanIdx = Math.min(selPlan, Math.max(0, plan.length - 1));
  const rangeName = range === 7 ? '7 ngày' : range === 30 ? '30 ngày' : '3 tháng';
  const planCaption = range === 7 ? '7 ngày gần nhất' : range === 30 ? '4 tuần gần nhất' : '12 tuần gần nhất';
  const planTotal = plan.reduce((a, d) => a + d.planned, 0);
  const actualTotal = plan.reduce((a, d) => a + d.actual, 0);
  const planPct = planTotal ? Math.min(100, Math.round((actualTotal / planTotal) * 100)) : 0;
  const distTotal = Math.max(1, dist.reduce((a, d) => a + d.minutes, 0));
  const hitCount = series.filter((p) => p.minutes >= goalMin).length;
  const focusEmpty = summary.totalMinutes === 0;
  const habitStarted = pattern.days.some((d) => d.pct !== null);
  const bestWdPct = pattern.best !== null ? pattern.days[pattern.best].pct : null;
  const weakWdPct = pattern.weakest !== null ? pattern.days[pattern.weakest].pct : null;
  const bestWdCount = bestWdPct !== null ? pattern.days.filter((d) => d.pct === bestWdPct).length : 0;
  const weakWdCount = weakWdPct !== null ? pattern.days.filter((d) => d.pct === weakWdPct).length : 0;

  return (
    <>
      <header className="m-topbar m-stats-topbar">
        <h1 className="m-topbar-title">Thống kê</h1>
        {/* Bộ lọc khoảng thời gian: bọc overlay căn giữa tuyệt đối + 1 mũi tên duy nhất */}
        <span className="m-range">
          <span className="m-range-txt" aria-hidden="true">
            {rangeName}
          </span>
          <MIcon name="chevD" size={14} />
          <select aria-label="Khoảng thời gian" value={range} onChange={(e) => setRange(Number(e.target.value) as Range)}>
            {([7, 30, 90] as const).map((r) => (
              <option key={r} value={r}>
                {r === 90 ? '3 tháng' : `${r} ngày`}
              </option>
            ))}
          </select>
        </span>
      </header>

      <div className="m-scroll-area m-no-sb" style={{ touchAction: 'pan-y' }} {...tabSwipeHandlers}>
        <StatsTabs tab={tab} onTab={setTab} className="m-seg m-st-tabs" />
        <StatsPanel tab={tab} className="m-st-panel st-fade">
          {tab === 'tap-trung' && (
            <>
              {/* Hero Tập trung sạch sẽ — đồng bộ Desktop (không lặp Việc xong & Thói quen của 2 tab kia) */}
              <div className="m-card m-st-hero">
                {!focusEmpty && (
                  <ProgressRing
                    pct={(hitCount / Math.max(1, series.length)) * 100}
                    size={58}
                    stroke={5.5}
                    color={['#FFE29E', '#FFB45C']}
                    label={`Đạt mục tiêu ${hitCount} trên ${series.length} ${range === 90 ? 'tuần' : 'ngày'}`}
                  >
                    <span className="m-ring-n m-num">
                      {hitCount}
                      <small>/{series.length}</small>
                    </span>
                  </ProgressRing>
                )}
                <div className="m-st-hero-tx">
                  <div className="m-st-hero-val m-num">
                    <b>{fmtCompact(summary.avgMinutes)}</b>
                    <span>mỗi ngày</span>
                  </div>
                  <div className="m-st-hero-sub m-num">
                    Tổng <strong>{fmtCompact(summary.totalMinutes)}</strong>
                    {!focusEmpty && (
                      <>
                        {' · '}
                        {hitCount} {range === 90 ? 'tuần' : 'ngày'} đạt {fmtCompact(goalMin)}
                      </>
                    )}
                  </div>
                  <div className="m-st-hero-cmp" role="group" aria-label={`So với ${rangeName} liền trước`}>
                    <span className="m-cmp-lbl">So với {rangeName} trước:</span>
                    {cmp.focusAvg === null ? (
                      <span className="m-cmp-none">Chưa có kỳ trước</span>
                    ) : (
                      <CmpItem value={Math.abs(cmp.focusAvg) < 5 ? 0 : cmp.focusAvg} fmt={fmtCompact} unit="/ngày" full="tập trung mỗi ngày" />
                    )}
                  </div>
                </div>
              </div>

              {/* Biểu đồ Nhịp tập trung — SVG chuẩn tỉ lệ theo Hướng A */}
              <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>
                      Nhịp tập trung
                    </div>
                    <div className="m-num" style={{ fontSize: 12, color: '#BFD9FF', fontWeight: 600, marginTop: 2 }}>
                      {focusEmpty
                        ? `Chưa có phiên trong ${rangeName} qua`
                        : range === 7 && barSelected
                          ? `${barSelected.label}: ${fmtCompact(barSelected.minutes)} · ${barSelected.minutes >= goalMin ? 'Đạt mục tiêu' : 'Chưa đạt'}`
                          : `Cao nhất: ${fmtCompact(Math.max(0, ...series.map((s) => s.minutes)))}`}
                    </div>
                  </div>
                  <span className="m-goal-pill m-num">Mục tiêu {fmtCompact(goalMin)}</span>
                </div>

                {focusEmpty ? (
                  <div className="m-st-empty">
                    <p className="m-note">Hoàn thành một phiên tập trung để nhịp của bạn hiện lên ở đây.</p>
                    <Link className="m-btn m-btn--primary" to="/tap-trung">
                      Bắt đầu tập trung
                    </Link>
                  </div>
                ) : range === 7 ? (() => {
                  const W = 336;
                  const H = 160;
                  const L = 30;
                  const PR = W - 8;
                  const T = 20;
                  const B = 26;
                  const base = H - B;
                  const mx = Math.max(goalMin, ...series.map((s) => s.minutes));
                  const step = mx > 300 ? 120 : 60;
                  const maxVal = Math.ceil((mx + 15) / step) * step;
                  const yv = (v: number) => T + (1 - v / maxVal) * (base - T);
                  const yGoal = yv(goalMin);
                  const bw = (PR - L) / series.length;
                  const w = Math.min(28, bw * 0.62);
                  return (
                    <svg viewBox={`0 0 ${W} ${H}`} className={'m-fsvg' + (rise ? ' rise' : '')} role="img" aria-label="Biểu đồ giờ tập trung 7 ngày gần nhất">
                      <defs>
                        <linearGradient id="mGbHit" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#CFE3FF" />
                          <stop offset="1" stopColor="#7DA7E6" />
                        </linearGradient>
                        <linearGradient id="mGbSub" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor="#9EC2FF" stopOpacity=".36" />
                          <stop offset="1" stopColor="#7DA3E0" stopOpacity=".2" />
                        </linearGradient>
                      </defs>
                      {Array.from({ length: maxVal / step + 1 }, (_, i) => i * step).map((g) => (
                        <g key={g}>
                          <line x1={L} x2={PR} y1={yv(g)} y2={yv(g)} stroke={g === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)'} />
                          <text x={L - 7} y={yv(g) + 4} textAnchor="end" fontSize="11" fontWeight="600" fill="rgba(220,230,246,0.74)">
                            {g / 60}g
                          </text>
                        </g>
                      ))}
                      <line x1={L} x2={PR} y1={yGoal} y2={yGoal} stroke="#FFD27A" strokeOpacity="0.82" strokeWidth="1.3" strokeDasharray="4 4" />
                      {series.map((pt, idx) => {
                        const x = L + idx * bw + (bw - w) / 2;
                        const y = yv(pt.minutes);
                        const h = Math.max(0, base - y);
                        const cx = x + w / 2;
                        const hit = pt.minutes >= goalMin;
                        const on = idx === activeBarIdx;
                        let lblY = pt.isToday && !hit ? Math.min(yGoal, y) - 7 : y - 6;
                        if (hit && yGoal - lblY < 11) lblY = Math.max(11, Math.min(lblY, yGoal - 11));
                        return (
                          <g key={pt.date} onClick={() => setSelBar(idx)} style={{ cursor: 'pointer' }}>
                            {on && <rect x={L + idx * bw + 2} y={T - 4} width={bw - 4} height={base - T + 6} rx={8} fill="rgba(255,255,255,0.06)" />}
                            {pt.isToday && !hit && (
                              <path d={roundedBar(x, yGoal, w, base - yGoal)} fill="rgba(255,210,122,0.05)" stroke="rgba(255,226,158,0.72)" strokeWidth="1.3" strokeDasharray="4 3" />
                            )}
                            {h > 0 ? (
                              <path
                                className="m-fbar"
                                d={roundedBar(x, y, w, h)}
                                fill={hit ? 'url(#mGbHit)' : 'url(#mGbSub)'}
                                stroke={!hit ? 'rgba(190,214,255,0.4)' : undefined}
                                strokeWidth={!hit ? 1 : undefined}
                              />
                            ) : (
                              <line x1={x} x2={x + w} y1={base - 1} y2={base - 1} stroke="rgba(158,194,255,0.34)" strokeWidth="2" strokeLinecap="round" />
                            )}
                            {pt.minutes > 0 && (
                              <text x={cx} y={lblY} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={on || hit ? '#DCEBFF' : 'rgba(200,214,238,0.85)'}>
                                {fmtCompact(pt.minutes)}
                              </text>
                            )}
                            {pt.isToday && <rect x={cx - 18} y={H - 20} width={36} height={18} rx={9} fill="rgba(255,255,255,0.15)" stroke="rgba(255,255,255,0.3)" />}
                            <text x={cx} y={H - 7} textAnchor="middle" fontSize="11" fontWeight={pt.isToday || on ? 700 : 600} fill={pt.isToday || on ? '#fff' : 'rgba(220,230,246,0.76)'}>
                              {pt.isToday ? 'Nay' : pt.label.split(' ')[0]}
                            </text>
                            <rect x={L + idx * bw} y={0} width={bw} height={H} fill="transparent" />
                          </g>
                        );
                      })}
                    </svg>
                  );
                })() : (() => {
                  const topY = Math.ceil((Math.max(goalMin, ...series.map((s) => s.minutes)) + 20) / 60) * 60;
                  const pts: Array<[number, number]> = series.map((pt, i) => [32 + (i / Math.max(1, series.length - 1)) * 294, 120 - (pt.minutes / topY) * 98]);
                  const pathD = monotonePath(pts);
                  const areaD = pathD ? `${pathD} L${pts[pts.length - 1][0].toFixed(1)} 126 L${pts[0][0].toFixed(1)} 126 Z` : '';
                  const goalY = (120 - (goalMin / topY) * 98).toFixed(1);
                  const picks = [series[0], series[Math.floor(series.length / 3)], series[Math.floor((series.length * 2) / 3)], series[series.length - 1]].filter(Boolean);
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <svg viewBox="0 0 336 138" style={{ width: '100%', height: 138 }}>
                        <defs>
                          <linearGradient id="m-st-area" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#9EC2FF" stopOpacity="0.32" />
                            <stop offset="100%" stopColor="#9EC2FF" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        <text x="2" y="24" fontSize="11" fill="rgba(220,230,246,0.76)">
                          {Math.round(topY / 60)}g
                        </text>
                        <text x="2" y={goalY} fontSize="11" fill="#FFE29E">
                          {Math.round(goalMin / 60)}g
                        </text>
                        <line x1="28" x2="328" y1={goalY} y2={goalY} stroke="#FFD27A" strokeOpacity="0.65" strokeDasharray="4 4" />
                        {areaD && <path d={areaD} fill="url(#m-st-area)" />}
                        {pathD && <path d={pathD} fill="none" stroke="#9EC2FF" strokeWidth="2.4" strokeLinecap="round" />}
                        {pts.map(([x, y], i) => (
                          <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={i === pts.length - 1 ? 4 : 2.2} fill="#E6F2FF" stroke="#16233C" strokeWidth="1.4" />
                        ))}
                      </svg>
                      <div className="m-num" style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 28, fontSize: 11.5, fontWeight: 600, color: 'rgba(220,230,246,0.8)' }}>
                        {picks.map((p, idx) => (
                          <span key={idx}>{p.isToday ? 'Nay' : p.short}</span>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Phân bổ theo nhãn (thanh tỷ trọng ghép) & Giờ vàng (trục chân liền 1 nét + nhận xét dữ liệu thật) */}
              <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>
                    Phân bổ theo nhãn
                  </div>
                  {dist.length > 0 && (
                    <span className="m-num" style={{ fontSize: 12, fontWeight: 600, color: 'rgba(220,230,246,0.72)' }}>
                      Tổng {fmtCompact(summary.totalMinutes)}
                    </span>
                  )}
                </div>
                {dist.length > 0 ? (() => {
                  const hasMore = dist.length > 5;
                  const topDist = hasMore ? dist.slice(0, 5) : dist;
                  const otherDist = hasMore ? dist.slice(5) : [];
                  const otherMin = otherDist.reduce((a, d) => a + d.minutes, 0);
                  const segItems = [
                    ...topDist.map((d) => ({
                      key: d.labelId,
                      name: labelsById.get(d.labelId)?.name ?? 'Khác',
                      color: labelsById.get(d.labelId)?.color ?? '#9EC2FF',
                      minutes: d.minutes,
                    })),
                    ...(hasMore ? [{ key: '__other__', name: `${otherDist.length} nhãn khác`, color: 'rgba(216,228,248,0.3)', minutes: otherMin }] : []),
                  ];
                  const visibleDist = hasMore && !showAllDist ? topDist : dist;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="m-segbar" role="img" aria-label={segItems.map((s) => `${s.name} ${Math.round((s.minutes / distTotal) * 100)}%`).join(', ')}>
                        {segItems.map((s) => (
                          <span key={s.key} style={{ flexGrow: Math.max(1, s.minutes), background: s.color }} />
                        ))}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {visibleDist.map((d) => {
                          const lb = labelsById.get(d.labelId);
                          const col = lb?.color ?? '#9EC2FF';
                          const pct = Math.round((d.minutes / distTotal) * 100);
                          return (
                            <div key={d.labelId} className="m-dist-row">
                              <span className="m-trunc" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
                                <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: col, flexShrink: 0 }} />
                                <span className="m-trunc">{lb?.name ?? 'Khác'}</span>
                              </span>
                              <b className="m-num">{fmtCompact(d.minutes)}</b>
                              <span className="m-num m-dist-p">{pct}%</span>
                            </div>
                          );
                        })}
                      </div>
                      {hasMore && (
                        <div>
                          <button type="button" className="m-rl-toggle" aria-expanded={showAllDist} onClick={() => setShowAllDist((v) => !v)}>
                            {showAllDist ? 'Thu gọn' : `Xem thêm ${otherDist.length} nhãn`}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })() : (
                  <div style={{ fontSize: 12, color: 'rgba(220,230,246,0.72)' }}>Chưa có phiên tập trung nào trong khoảng này.</div>
                )}

                {!gh.enough ? (
                  <div style={{ paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 12, color: 'rgba(220,230,246,0.72)' }}>
                    Giờ vàng sẽ hiện sau vài phiên tập trung.
                  </div>
                ) : (
                  <div style={{ paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="m-display" style={{ fontSize: 14, fontWeight: 800 }}>
                        Giờ vàng
                      </span>
                      <span className="m-gold-pill m-num">
                        {activeSlot.rangeText} · {fmtCompact(activeSlot.min)}/ngày
                      </span>
                    </div>
                    <div className="m-gold-grid">
                      {bucketStats.items.map((slot, idx) => {
                        const on = idx === activeBucketIdx;
                        const peak = idx === bucketStats.bestIdx && gh.enough;
                        const hBar = slot.min === 0 ? 0 : Math.max(8, Math.round(Math.pow(slot.min / bucketStats.maxMin, 0.72) * 36));
                        const barBg = peak
                          ? 'linear-gradient(180deg, #FFE49E, rgba(255,210,122,0.52))'
                          : `rgba(158,194,255,${(0.38 + (slot.min / bucketStats.maxMin) * 0.36).toFixed(2)})`;
                        return (
                          <button
                            key={slot.h}
                            type="button"
                            className={'m-gold-btn' + (on ? ' on' : '')}
                            onClick={() => setSelBucket(idx)}
                          >
                            <span className="m-gold-stage">{hBar > 0 && <i style={{ height: hBar, background: barBg }} />}</span>
                            <span className="m-gold-lbl m-num">{slot.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="m-note m-num">
                      Tập trung tốt nhất <strong>{bucketStats.bestPeriod}</strong> ({bucketStats.bestPeriodPct}%)
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'ke-hoach' && (
            <>
              {/* 3 KPI đồng bộ Desktop */}
              <div className="m-kpis" role="group" aria-label="Tóm tắt kế hoạch">
                {planTotal > 0 && (
                  <div className="m-card m-kpi m-kpi--ring">
                    <ProgressRing pct={planPct} size={48} stroke={5} color={['#FFE29E', '#FFB45C']} label={`Tập trung bằng ${planPct}% giờ đã xếp lịch`}>
                      <span className="m-num" style={{ fontSize: 12.5, fontWeight: 800, color: '#FFE29E' }}>
                        {planPct}%
                      </span>
                    </ProgressRing>
                    <div>
                      <b className="m-num">
                        {fmtCompact(actualTotal)}
                        <small> / {fmtCompact(planTotal)}</small>
                      </b>
                      <em>tập trung / xếp lịch</em>
                    </div>
                  </div>
                )}
                <div className="m-card m-kpi">
                  <div>
                    <b className="m-num">
                      {doneCount}
                      {cmp.done !== null && cmp.done !== 0 && (
                        <small className={'m-kpi-d' + (cmp.done > 0 ? ' up' : '')}>
                          <DeltaArrow up={cmp.done > 0} size={11} />
                          {Math.abs(cmp.done)}
                        </small>
                      )}
                    </b>
                    <em>việc xong</em>
                  </div>
                </div>
                <div className={'m-card m-kpi ' + (missed.length > 0 ? 'm-kpi--warn' : 'm-kpi--calm')}>
                  <div>
                    <b className="m-num">{missed.length}</b>
                    <em>chưa làm kịp</em>
                  </div>
                </div>
              </div>

              {/* Kế hoạch so với thực tế — hoạt động trên cả 3 mốc thời gian */}
              <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>
                    Kế hoạch so với thực tế
                  </div>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(220,230,246,0.72)' }}>{planCaption}</span>
                </div>
                <div className="m-key">
                  <span>
                    <i className="m-k-plan" />
                    Đã xếp lịch
                  </span>
                  <span>
                    <i className="m-k-act" />
                    Tập trung thực tế
                  </span>
                </div>
                {planTotal === 0 && actualTotal === 0 ? (
                  <p className="m-note">Chưa có việc xếp lịch hay phiên tập trung nào trong {rangeName} qua.</p>
                ) : (
                  <>
                    <PlanActualChart days={plan} rise={rise} compact selected={activePlanIdx} onSelect={setSelPlan} />
                    {plan[activePlanIdx] && (
                      <p className="m-note m-num" aria-live="polite">
                        {plan[activePlanIdx].label}: xếp <strong>{fmtDuration(plan[activePlanIdx].planned)}</strong> · tập trung{' '}
                        <strong style={{ color: '#FFE29E' }}>{fmtDuration(plan[activePlanIdx].actual)}</strong>
                      </p>
                    )}
                  </>
                )}
              </div>

              {moved.length > 0 && (
                <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>
                    <span>Việc hay bị dời</span> <span className="m-num m-st-count">· {rangeName} qua</span>
                  </div>
                  <ul className="m-rowlist" aria-label="Việc hay bị dời">
                    {moved.map((g) => (
                      <li key={g.latest.id}>
                        <i aria-hidden="true" style={{ background: labelsById.get(g.labelId)?.color ?? '#888' }} />
                        <span className="m-trunc">{g.title}</span>
                        <b className="m-num">dời {g.moves} lần</b>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>
                  <span>Việc bị lỡ</span>{' '}
                  <span className="m-num m-st-count">
                    · {rangeName} qua{missed.length > 0 ? ` · ${missed.length} việc` : ''}
                  </span>
                </div>
                {missed.length > 0 ? (() => {
                  const canCollapse = missedG.length > 7;
                  const visibleMissed = canCollapse && !showAllMissed ? missedG.slice(0, 6) : missedG;
                  return (
                    <ul className="m-rowlist" aria-label="Việc bị lỡ">
                      {visibleMissed.map((g) => (
                        <li key={g.latest.id} className="m-missed-row">
                          <i aria-hidden="true" style={{ background: labelsById.get(g.labelId)?.color ?? '#888' }} />
                          <div className="m-missed-info">
                            <span className="m-trunc">{g.title}</span>
                            <span className="m-num m-rl-d">
                              {g.count > 1 ? `lỡ ${g.count} lần · ` : ''}
                              {fmtDateShort(g.latest.date!)}
                              {g.count === 1 && g.latest.start !== undefined ? ` · ${fmtClock(g.latest.start)}` : ''}
                            </span>
                          </div>
                          <button type="button" className="m-rl-act" aria-label={`Xếp lại: ${g.title}`} onClick={() => reschedule(g.latest.id)}>
                            Xếp lại
                          </button>
                        </li>
                      ))}
                      {canCollapse && (
                        <li className="m-rl-more">
                          <button type="button" className="m-rl-toggle" aria-expanded={showAllMissed} onClick={() => setShowAllMissed((v) => !v)}>
                            {showAllMissed ? 'Thu gọn' : `Xem thêm ${missedG.length - 6}`}
                          </button>
                        </li>
                      )}
                    </ul>
                  );
                })() : (
                  <p className="m-note">Không có việc nào quá giờ mà chưa xong trong {rangeName} qua.</p>
                )}
              </div>
            </>
          )}

          {tab === 'thoi-quen' && (
            <>
              {data.habits.length === 0 ? (
                <div className="m-card">
                  <EmptyState
                    art="habit"
                    title="Chưa có thói quen nào để thống kê"
                    description="Tạo một thói quen nhỏ, tick vài ngày là thấy nhịp của bạn ở đây."
                    action={
                      <Link className="m-btn m-btn--primary" to="/thoi-quen">
                        <MIcon name="plus" size={14} /> Tạo thói quen
                      </Link>
                    }
                  />
                </div>
              ) : (
                <>
                  {/* Hero vòng tròn + delta đồng bộ Desktop */}
                  <div className="m-card m-st-hero">
                    <ProgressRing pct={habPct} size={64} stroke={6.5} color={['#7CE3B0', '#CFFBE4']} label={`Duy trì thói quen ${habPct}% trong ${rangeName}`}>
                      <span className="m-num" style={{ fontSize: 16, fontWeight: 800, color: '#CFFBE4' }}>
                        {habPct}%
                      </span>
                    </ProgressRing>
                    <div className="m-st-hero-tx">
                      <div className="m-display" style={{ fontSize: 15.5, fontWeight: 800 }}>
                        Duy trì thói quen
                      </div>
                      <div className="m-st-hero-sub" style={{ marginTop: 4 }}>
                        {cmp.habit === null ? (
                          <span>Trong {rangeName} qua</span>
                        ) : cmp.habit === 0 ? (
                          <span>Giữ nhịp như kỳ trước</span>
                        ) : (
                          <span className={'m-hdelta' + (cmp.habit > 0 ? ' up' : '')}>
                            <DeltaArrow up={cmp.habit > 0} size={12} />
                            {Math.abs(cmp.habit)}% so với {rangeName} trước
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Nhịp trong tuần (T2–CN) — đồng bộ 100% với Desktop */}
                  <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 4 }}>
                      <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>
                        Nhịp trong tuần
                      </div>
                      {habitStarted && pattern.best !== null && (
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(226,234,248,0.82)' }}>
                          Mạnh nhất <b style={{ color: '#9BF0C6' }}>{bestWdCount > 1 ? `${bestWdCount} thứ` : WEEKDAY_LONG[pattern.best]}</b>
                          {pattern.weakest !== null && (
                            <>
                              {' · '}lỡ <b style={{ color: '#FFE29E' }}>{weakWdCount > 1 ? `${weakWdCount} thứ` : WEEKDAY_LONG[pattern.weakest]}</b>
                            </>
                          )}
                        </span>
                      )}
                    </div>
                    {!habitStarted ? (
                      <p className="m-note">Tick thói quen vài ngày để thấy thứ nào bạn làm tốt nhất.</p>
                    ) : (
                      <div className="m-vbars" role="img" aria-label={pattern.days.map((d) => `${WEEKDAY_LONG[d.weekday]} ${d.pct ?? 0}%`).join(', ')}>
                        {pattern.days.map((d) => {
                          const isBest = bestWdPct !== null && d.pct === bestWdPct;
                          const isWeak = weakWdPct !== null && d.pct === weakWdPct && weakWdPct !== bestWdPct;
                          const cls = isBest ? 'best' : isWeak ? 'weak' : '';
                          const fillH = d.pct === null || d.pct === 0 ? 0 : Math.max(8, Math.round(d.pct * 0.8));
                          return (
                            <div key={d.weekday} className={'m-vb ' + cls + (d.pct === null ? ' none' : '')}>
                              <div className="m-vb-stage">
                                <em className="m-num">{d.pct === null ? '–' : `${d.pct}%`}</em>
                                <i className={fillH === 0 ? 'empty' : undefined} style={fillH > 0 ? { height: `${fillH}%` } : undefined} />
                              </div>
                              <small>{WEEKDAY_SHORT[d.weekday]}</small>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Từng thói quen (Phương án 2): 7 ô nhịp (7 ngày) hoặc thanh ngắn 74px (30 ngày/3 tháng) + chuỗi lửa + bấm sang /thoi-quen */}
                  {habitRows.length > 0 && (
                    <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>
                        <span>Từng thói quen</span> <span className="m-num m-st-count">· {rangeName}</span>
                      </div>
                      <ul className="m-rowlist m-hab-rows">
                        {habitRows.map((r) => {
                          const col = labelsById.get(r.labelId)?.color ?? '#7CE3B0';
                          return (
                            <li key={r.id}>
                              <Link className="m-hab-link" to="/thoi-quen">
                                <i aria-hidden="true" style={{ background: col }} />
                                <span className="m-trunc">{r.name}</span>
                                {range === 7 ? (
                                  <span className="m-dots7" aria-label={`${r.days7.filter((x) => x.done).length} trên 7 ngày gần nhất`}>
                                    {r.days7.map((d) => (
                                      <span key={d.date} className={d.done ? 'hit' : d.isToday ? 'now' : undefined} style={d.done ? { background: col } : undefined} />
                                    ))}
                                  </span>
                                ) : (
                                  <span className="m-hab-bar" aria-hidden="true">
                                    {r.pct > 0 && <span style={{ width: `${r.pct}%`, background: col }} />}
                                  </span>
                                )}
                                <span className={'m-hab-sk m-num' + (r.streak === 0 ? ' none' : '')}>
                                  <Flame dim={r.streak === 0} />
                                  {r.streak}
                                </span>
                                <b className={'m-num' + (r.pct === 0 ? ' zero' : '')}>{r.pct}%</b>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </StatsPanel>
      </div>
    </>
  );
}
