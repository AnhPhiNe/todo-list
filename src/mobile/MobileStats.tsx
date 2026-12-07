import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import './stats-m.css';
import { DeltaArrow } from '../components/DeltaArrow';
import { HabitWeeksChart, PlanActualChart, STATS_TABS, StatsPanel, StatsTabs, useStatsTab } from '../components/StatsCharts';
import { compareRanges, fmtCompact, habitRateSeries, hasMoveData, missedGroups, missedTasks, movedGroups, planVsActual } from '../lib/insights';
import {
  GOLD_FIRST_HOUR,
  buildSeries,
  byLabel,
  goldenHours,
  habitRate,
  monotonePath,
  summarize,
  tasksDone,
  type Range,
} from '../lib/stats';
import { useFirstViewToday } from '../lib/feedback';
import { useHint } from '../lib/hint';
import { fmtClock, fmtDateShort, fmtDuration } from '../lib/time';
import { MIcon } from './MobileIcons';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import { useHorizontalSwipe } from './useSwipeX';

const BUCKETS = [6, 8, 10, 12, 14, 16, 18, 20];

/** Một mục của dải "So với kỳ trước": mũi tên SVG, chênh lệch và tên chỉ số. */
function CmpItem({ value, fmt, unit, full }: { value: number | null; fmt: (n: number) => string; unit: string; full: string }) {
  if (value === null) return null;
  if (value === 0) {
    return (
      <span className="m-cmp" role="img" aria-label={`Bằng kỳ trước, ${full}`}>
        <b>= kỳ trước</b> {unit}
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
  const goldHint = useHint('m-stats-gold');
  // cột mọc lên 400ms, chỉ lần xem đầu tiên trong ngày
  const firstView = useFirstViewToday('stats', today);
  const [rise, setRise] = useState(firstView);
  useEffect(() => {
    if (!rise) return;
    const id = setTimeout(() => setRise(false), 900);
    return () => clearTimeout(id);
  }, [rise]);
  const data = useStore((s) => s.data);

  const [sp] = useSearchParams();
  const [range, setRange] = useState<Range>(() => (sp.get('r') === '30' ? 30 : sp.get('r') === '90' ? 90 : 7));
  const [tab, setTab] = useStatsTab();
  const [selPlan, setSelPlan] = useState(6);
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

  const goalMin = data.settings.focusGoalMinutes;
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));

  const summary = useMemo(() => summarize(data.focus, today, range), [data.focus, today, range]);
  const doneCount = useMemo(() => tasksDone(data.tasks, today, range), [data.tasks, today, range]);
  const habPct = useMemo(() => habitRate(data.habits, today, range), [data.habits, today, range]);
  const series = useMemo(() => buildSeries(range, today, data.focus), [range, today, data.focus]);
  const dist = useMemo(() => byLabel(data.focus, today, range), [data.focus, today, range]);
  const gh = useMemo(() => goldenHours(data.focus, today, range), [data.focus, today, range]);
  const cmp = useMemo(() => compareRanges(data, today, range), [data, today, range]);
  const plan = useMemo(() => planVsActual(data.tasks, data.focus, today), [data.tasks, data.focus, today]);
  const habitSeries = useMemo(() => habitRateSeries(data.habits, today, range), [data.habits, today, range]);
  // từng thói quen trong khoảng đang xem, khớp thẻ "Từng thói quen" của máy tính
  const habitRows = useMemo(
    () => data.habits.map((h) => ({ id: h.id, name: h.name, labelId: h.labelId, pct: habitRate([h], today, range) })).sort((a, b) => b.pct - a.pct),
    [data.habits, today, range],
  );
  const moved = useMemo(() => movedGroups(data.tasks, today, range), [data.tasks, today, range]);
  const missed = useMemo(() => missedTasks(data.tasks, today, now, range), [data.tasks, today, now, range]);
  const missedG = useMemo(() => missedGroups(missed), [missed]);
  const [showAllMissed, setShowAllMissed] = useState(false);

  const bucketStats = useMemo(() => {
    const raw = BUCKETS.map((h) => {
      const i = h - GOLD_FIRST_HOUR;
      const mins = (gh.values[i] ?? 0) + (gh.values[i + 1] ?? 0);
      return {
        h,
        label: `${String(h).padStart(2, '0')}h`,
        rangeText: `${String(h).padStart(2, '0')}:00 – ${String(h + 2).padStart(2, '0')}:00`,
        min: mins,
      };
    });
    const maxMin = Math.max(1, ...raw.map((b) => b.min));
    const best = raw.reduce((bestIdx, item, idx, arr) => (item.min > arr[bestIdx].min ? idx : bestIdx), 0);
    return { items: raw, maxMin, bestIdx: best };
  }, [gh]);

  const activeBucketIdx = selBucket ?? bucketStats.bestIdx;
  const activeSlot = bucketStats.items[activeBucketIdx] ?? bucketStats.items[0];

  const barSelected = series[Math.min(selBar, Math.max(0, series.length - 1))];
  const maxBar = Math.max(goalMin, 120, ...series.map((s) => s.minutes));
  const rangeName = range === 7 ? '7 ngày' : range === 30 ? '30 ngày' : '3 tháng';
  const planTotal = plan.reduce((a, d) => a + d.planned, 0);
  const actualTotal = plan.reduce((a, d) => a + d.actual, 0);
  const daysSpan = range === 90 ? 84 : range;
  const distTotal = Math.max(1, dist.reduce((a, d) => a + d.minutes, 0));

  return (
    <>
      <header className="m-topbar m-stats-topbar">
        <h1 className="m-topbar-title">Thống kê</h1>
        {/* Khoảng thời gian là bộ lọc, không phải tab: chip viền nhỏ có mũi tên, khác hẳn thanh tab nội dung bên dưới */}
        <label className="m-range">
          <span className="m-sr">Khoảng thời gian</span>
          <select value={range} onChange={(e) => setRange(Number(e.target.value) as Range)}>
            {([7, 30, 90] as const).map((r) => (
              <option key={r} value={r}>
                {r === 90 ? '3 tháng' : `${r} ngày`}
              </option>
            ))}
          </select>
          <MIcon name="chevD" size={14} />
        </label>
      </header>

      <div className="m-scroll-area m-no-sb" style={{ touchAction: 'pan-y' }} {...tabSwipeHandlers}>
        <StatsTabs tab={tab} onTab={setTab} className="m-seg m-st-tabs" />
        <StatsPanel tab={tab} className="m-st-panel st-fade">
        {tab === 'tap-trung' && (
          <>
        {/* Tóm tắt hợp nhất — bỏ 3 hộp lồng nhau, đồng bộ st-top / ledger của Desktop */}
        <div className="m-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(226,234,248,0.82)' }}>
                Tập trung trung bình · {rangeName}
              </div>
              <div className="m-num m-display" style={{ fontSize: 28, fontWeight: 800, marginTop: 3 }}>
                {fmtDuration(summary.avgMinutes)}{' '}
                <span style={{ fontSize: 12.5, fontWeight: 600, fontFamily: 'var(--fb)', letterSpacing: 0, color: 'rgba(226,234,248,0.82)' }}>/ ngày</span>
              </div>
              <div className="m-num" style={{ fontSize: 12, color: 'rgba(220,230,246,0.8)', marginTop: 2 }}>
                Tổng {fmtDuration(summary.totalMinutes)}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(226,234,248,0.82)' }}>Việc hoàn thành</div>
              <div className="m-num m-display" style={{ fontSize: 22, fontWeight: 800, marginTop: 3 }}>
                {doneCount}{' '}
                <span style={{ fontSize: 12, fontWeight: 600, fontFamily: 'var(--fb)', letterSpacing: 0, color: 'rgba(220,230,246,0.8)' }}>việc</span>
              </div>
              <div className="m-num" style={{ fontSize: 11.5, color: 'rgba(220,230,246,0.78)', marginTop: 2 }}>
                TB {(doneCount / daysSpan).toFixed(1).replace('.', ',')} việc/ngày
              </div>
            </div>
            <div style={{ paddingLeft: 14, borderLeft: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(226,234,248,0.82)' }}>Duy trì thói quen</div>
              {data.habits.length === 0 ? (
                <div style={{ fontSize: 12, marginTop: 6, color: 'rgba(220,230,246,0.72)' }}>Chưa có thói quen nào.</div>
              ) : (
                <>
                  <div className="m-num m-display" style={{ fontSize: 22, fontWeight: 800, marginTop: 3, color: '#9BF0C6' }}>{habPct}%</div>
                  <div style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.12)', marginTop: 8, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${habPct}%`, background: '#7CE3B0', borderRadius: 999 }} />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* So với khoảng cùng độ dài liền trước */}
          <div className="m-cmp-row" role="group" aria-label={`So với ${rangeName} liền trước`}>
            <span className="m-cmp-h">So với {rangeName} trước</span>
            {cmp.focusAvg === null && cmp.done === null && cmp.habit === null ? (
              <span className="m-cmp-none">Chưa có dữ liệu của kỳ trước để so sánh.</span>
            ) : (
              <>
                <CmpItem value={cmp.focusAvg === null ? null : Math.abs(cmp.focusAvg) < 5 ? 0 : cmp.focusAvg} fmt={fmtCompact} unit="tập trung/ngày" full="tập trung mỗi ngày" />
                <CmpItem value={cmp.done} fmt={(n) => `${n} việc`} unit="" full="việc xong" />
                <CmpItem value={cmp.habit} fmt={(n) => `${n}%`} unit="thói quen" full="tỉ lệ thói quen" />
              </>
            )}
          </div>
        </div>

        {/* Biểu đồ Nhịp tập trung — Twilight Lavender đồng bộ Desktop */}
        <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>Nhịp tập trung</div>
              <div className="m-num" style={{ fontSize: 12, color: '#BFD9FF', fontWeight: 600, marginTop: 2 }}>
                {range === 7 && barSelected
                  ? `${barSelected.label}: ${fmtDuration(barSelected.minutes)} · ${barSelected.minutes >= goalMin ? 'Đạt mục tiêu' : 'Chưa đạt'}`
                  : `Cao nhất: ${fmtDuration(Math.max(0, ...series.map((s) => s.minutes)))}`}
              </div>
            </div>
            <span className="m-num" style={{ fontSize: 11.5, padding: '4px 10px', borderRadius: 999, background: 'rgba(158,194,255,0.14)', border: '1px solid rgba(158,194,255,0.28)', color: '#DCEBFF', fontWeight: 600, flexShrink: 0 }}>
              Mục tiêu {fmtCompact(goalMin)}
            </span>
          </div>

          {range === 7 ? (
            <div style={{ position: 'relative', paddingTop: 10 }}>
              <div style={{ position: 'absolute', left: 0, right: 0, top: `${132 - Math.round((goalMin / maxBar) * 112)}px`, borderTop: '1px dashed rgba(207,195,255,0.45)', pointerEvents: 'none' }} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, alignItems: 'end', height: 144 }}>
                {series.map((pt, idx) => {
                  const hPx = Math.max(12, Math.round((pt.minutes / maxBar) * 112));
                  const on = idx === selBar;
                  const hit = pt.minutes >= goalMin;
                  const bg = hit
                    ? 'linear-gradient(180deg, #D3E6FF, #7DB4F0)'
                    : pt.minutes > 0
                      ? 'rgba(158, 194, 255, 0.34)'
                      : 'rgba(158, 194, 255, 0.14)';
                  return (
                    <button key={pt.date} type="button" onClick={() => setSelBar(idx)} style={{ minHeight: 44, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 5 }}>
                      <span className="m-num" style={{ fontSize: 11.5, fontWeight: 700, color: on ? '#fff' : 'rgba(220,230,246,0.86)' }}>
                        {on && pt.minutes > 0 ? fmtCompact(pt.minutes) : ''}
                      </span>
                      <div className={rise ? 'm-bar-rise' : undefined} style={{ width: '100%', maxWidth: 30, height: hPx, borderRadius: '8px 8px 3px 3px', background: bg, border: on ? '1.5px solid #fff' : pt.isToday ? '1px dashed rgba(226,234,248,0.55)' : undefined }} />
                      <span style={{ fontSize: 11, fontWeight: 700, padding: pt.isToday ? '1px 6px' : 0, borderRadius: 999, background: pt.isToday ? 'rgba(255,255,255,0.18)' : 'transparent', color: pt.isToday ? '#fff' : 'rgba(220,230,246,0.78)' }}>
                        {pt.isToday ? 'Nay' : pt.label.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (() => {
            const topY = Math.max(180, goalMin, ...series.map((s) => s.minutes));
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
                      <stop offset="0%" stopColor="#9EC2FF" stopOpacity="0.34" />
                      <stop offset="100%" stopColor="#9EC2FF" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <text x="2" y="24" fontSize="11.5" fill="rgba(220,230,246,0.8)">{Math.round(topY / 60)}g</text>
                  <text x="2" y={goalY} fontSize="11.5" fill="rgba(255,210,122,0.9)">{Math.round(goalMin / 60)}g</text>
                  <line x1="28" x2="328" y1={goalY} y2={goalY} stroke="rgba(255,210,122,0.45)" strokeDasharray="4 4" />
                  {areaD && <path d={areaD} fill="url(#m-st-area)" />}
                  {pathD && <path d={pathD} fill="none" stroke="#B5D2FF" strokeWidth="2.5" strokeLinecap="round" />}
                  {pts.map(([x, y], i) => (
                    <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={i === pts.length - 1 ? 4 : 2.2} fill="#EFEAFF" stroke="#1B2B48" strokeWidth="1.4" />
                  ))}
                </svg>
                <div className="m-num" style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 28, fontSize: 11.5, fontWeight: 600, color: 'rgba(220,230,246,0.82)' }}>
                  {picks.map((p, idx) => <span key={idx}>{p.isToday ? 'Nay' : p.short}</span>)}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Phân bổ theo nhãn (thanh tỷ lệ 1 cột) & Giờ vàng trong ngày */}
        <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>Phân bổ theo nhãn</div>
          </div>
          {dist.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {dist.map((d) => {
                const lb = labelsById.get(d.labelId);
                const col = lb?.color ?? '#9EC2FF';
                const pct = Math.round((d.minutes / distTotal) * 100);
                return (
                  <div key={d.labelId} style={{ display: 'grid', gridTemplateColumns: '88px minmax(0, 1fr) auto', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                    <span className="m-trunc" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
                      <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: col, flexShrink: 0 }} />
                      <span className="m-trunc">{lb?.name ?? 'Khác'}</span>
                    </span>
                    <div style={{ height: 7, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${Math.max(4, pct)}%`, borderRadius: 999, background: col }} />
                    </div>
                    <span className="m-num" style={{ fontWeight: 700, color: 'rgba(226,234,248,0.88)', whiteSpace: 'nowrap' }}>
                      {fmtDuration(d.minutes)} <span style={{ fontWeight: 600, color: 'rgba(220,230,246,0.75)' }}>{pct}%</span>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'rgba(220,230,246,0.72)' }}>Chưa có phiên tập trung nào trong khoảng này.</div>
          )}

          {!gh.enough ? (
            <div style={{ paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 12, color: 'rgba(220,230,246,0.72)' }}>
              Giờ vàng sẽ hiện sau vài phiên tập trung.
            </div>
          ) : (
          <div style={{ paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 12.5 }}>
              <span style={{ fontWeight: 700 }}>Giờ vàng · <span className="m-num" style={{ color: '#FFE49E' }}>{activeSlot.rangeText}</span></span>
              <b className="m-num" style={{ color: 'rgba(226,234,248,0.88)' }}>{fmtCompact(activeSlot.min)} TB/ngày</b>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 5 }}>
              {bucketStats.items.map((slot, idx) => {
                const on = idx === activeBucketIdx;
                const peak = idx === bucketStats.bestIdx && gh.enough;
                const hBar = slot.min === 0 ? 2 : Math.max(8, Math.round(Math.pow(slot.min / bucketStats.maxMin, 0.72) * 32));
                const barBg = slot.min === 0
                  ? 'rgba(158,194,255,0.22)'
                  : peak
                    ? 'linear-gradient(180deg, #FFE49E, rgba(255,210,122,0.52))'
                    : `rgba(158,194,255,${(0.32 + (slot.min / bucketStats.maxMin) * 0.32).toFixed(2)})`;
                return (
                  <button
                    key={slot.h}
                    type="button"
                    onClick={() => setSelBucket(idx)}
                    style={{
                      minHeight: 48,
                      borderRadius: 8,
                      padding: '4px 2px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      gap: 5,
                      background: on ? 'rgba(255,255,255,0.08)' : 'transparent',
                    }}
                  >
                    <span style={{ width: '100%', height: hBar, borderRadius: 3, background: barBg }} />
                    <span className="m-num" style={{ fontSize: 11.5, fontWeight: 700, color: on ? '#FFE49E' : 'rgba(220,230,246,0.86)' }}>{slot.label}</span>
                  </button>
                );
              })}
            </div>
            {goldHint.open && <div style={{ fontSize: 12, color: 'rgba(226,234,248,0.82)' }}>Phù hợp nhất cho việc cần tập trung sâu</div>}
          </div>
          )}
        </div>

          </>
        )}

        {tab === 'ke-hoach' && (
          <>
        {/* Kế hoạch so với thực tế (chế độ 7 ngày) */}
        {(
          <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>Kế hoạch so với thực tế</div>
            {range === 7 && (
            <div className="m-key">
              <span><i className="m-k-plan" />Đã xếp lịch</span>
              <span><i className="m-k-act" />Tập trung thực tế</span>
            </div>
            )}
            {range !== 7 ? (
              <p className="m-note">
                Kế hoạch so với thực tế chỉ xem theo 7 ngày.{' '}
                <button type="button" className="m-st-link" onClick={() => setRange(7)}>
                  Xem 7 ngày
                </button>
              </p>
            ) : planTotal === 0 && actualTotal === 0 ? (
              <p className="m-note">Chưa có việc xếp lịch hay phiên tập trung nào trong 7 ngày qua.</p>
            ) : (
              <>
                <PlanActualChart days={plan} rise={rise} compact selected={selPlan} onSelect={setSelPlan} />
                {plan[selPlan] && (
                  <p className="m-note m-num" aria-live="polite">
                    {plan[selPlan].label}: xếp <strong>{fmtDuration(plan[selPlan].planned)}</strong> · tập trung <strong>{fmtDuration(plan[selPlan].actual)}</strong>
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* Việc hay bị dời: chỉ hiện khi đã có việc bị dời, để danh sách việc bị lỡ không bị đọc nhầm là thuộc mục này */}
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
          {missed.length > 0 ? (
            <ul className="m-rowlist" aria-label="Việc bị lỡ">
              {(showAllMissed ? missedG : missedG.slice(0, 5)).map((g) => (
                <li key={g.latest.id}>
                  <i aria-hidden="true" style={{ background: labelsById.get(g.labelId)?.color ?? '#888' }} />
                  <span className="m-trunc">{g.title}</span>
                  <span className="m-num m-rl-d">
                    {g.count > 1 ? `lỡ ${g.count} lần · ` : ''}
                    {fmtDateShort(g.latest.date!)}
                    {g.count === 1 && g.latest.start !== undefined ? ` · ${fmtClock(g.latest.start)}` : ''}
                  </span>
                </li>
              ))}
              {missedG.length > 5 && (
                <li className="m-rl-more">
                  <button type="button" className="m-rl-toggle" aria-expanded={showAllMissed} onClick={() => setShowAllMissed((v) => !v)}>
                    {showAllMissed ? 'Thu gọn' : `Xem thêm ${missedG.length - 5}`}
                  </button>
                </li>
              )}
            </ul>
          ) : (
            <p className="m-note">Không có việc nào quá giờ mà chưa xong trong {rangeName} qua.</p>
          )}
          {moved.length === 0 && !hasMoveData(data.tasks) && (
            <p className="m-note m-st-foot">Nhịp bắt đầu đếm số lần dời việc từ hôm nay; việc hay bị dời sẽ hiện ở đây khi có.</p>
          )}
        </div>
          </>
        )}

        {tab === 'thoi-quen' && (
          <>
        <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>Duy trì thói quen</div>
            <span className="m-num" style={{ fontSize: 12, color: 'rgba(220,230,246,0.8)' }}>{rangeName}</span>
          </div>
          <div className="m-num m-display" style={{ fontSize: 28, fontWeight: 800, color: '#9BF0C6' }}>{habPct}%</div>
          <div style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${habPct}%`, background: '#7CE3B0', borderRadius: 999 }} />
          </div>
        </div>

        {/* Giữ thói quen theo tuần */}
        <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <div className="m-display" style={{ fontSize: 15, fontWeight: 800 }}>Giữ thói quen theo {habitSeries.byDay ? 'ngày' : 'tuần'}</div>
            <span className="m-num" style={{ fontSize: 12, color: 'rgba(220,230,246,0.8)' }}>{habitSeries.caption}</span>
          </div>
          {habitSeries.points.every((w) => w.pct === null) ? (
            <p className="m-note">Chưa có thói quen nào được làm. Khi bạn tưới bụi cây đầu tiên, đường này sẽ hiện ra.</p>
          ) : (
            <HabitWeeksChart weeks={habitSeries.points} rise={rise} compact byDay={habitSeries.byDay} />
          )}
        </div>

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
                    <i aria-hidden="true" style={{ background: col }} />
                    <span className="m-trunc">{r.name}</span>
                    <span className="m-hab-bar" aria-hidden="true">
                      <span style={{ width: `${Math.max(3, r.pct)}%`, background: col }} />
                    </span>
                    <b className="m-num">{r.pct}%</b>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

          </>
        )}
        </StatsPanel>
      </div>
    </>
  );
}
