import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { HintToggle } from '../components/HintToggle';
import { Icon } from '../components/Icon';
import { DeltaArrow } from '../components/DeltaArrow';
import { HabitWeeksChart, PlanActualChart, StatsPanel, StatsTabs, useStatsTab } from '../components/StatsCharts';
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
  type SeriesPoint,
} from '../lib/stats';
import { compareRanges, fmtCompact, habitRateByWeek, hasMoveData, missedTasks, mostMoved, planVsActual } from '../lib/insights';
import { fmtClock, fmtDayMonth, fmtDuration, WEEKDAY_SHORT, weekday } from '../lib/time';
import { useFirstViewToday } from '../lib/feedback';
import { useHint } from '../lib/hint';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import './stats.css';

/* Thang xanh trời dịu (Clear Sky; tím Dusk Iris dành riêng cho AI) — êm mắt, tuyệt đối không trùng màu 4 nhãn cam/xanh lá/xanh dương/hồng */
// biểu đồ tập trung dùng xanh trời trung tính; tím Dusk Iris dành riêng cho AI (DESIGN.md)
const IRIS = '#9EC2FF';
const RANGES: Array<[Range, string]> = [
  [7, '7 ngày'],
  [30, '30 ngày'],
  [90, '3 tháng'],
];

/** Đo kích thước một phần tử và cập nhật khi nó đổi. */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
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
/** unit là chữ ngắn hiện trên màn hình; ull là câu đầy đủ cho trình đọc màn hình (mũi tên đã nói tăng hay giảm). */
function CmpItem({ value, fmt, unit, full }: { value: number | null; fmt: (n: number) => string; unit: string; full: string }) {
  if (value === null) return null;
  if (value === 0) {
    return (
      <span className="cmp" role="img" aria-label={`Bằng kỳ trước, ${full}`}>
        <b>= kỳ trước</b> {unit}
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
  const keyHint = useHint('stats-key');
  const goldHint = useHint('stats-gold');
  // cột mọc lên 400ms, chỉ lần xem đầu tiên trong ngày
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
  const [chartRef, size] = useSize<HTMLDivElement>();

  const goal = data.settings.focusGoalMinutes;
  const days = windowDays(range);
  const labelOf = (id: string) => data.labels.find((l) => l.id === id);

  const series = useMemo(() => buildSeries(range, today, data.focus), [range, today, data.focus]);
  const summary = useMemo(() => summarize(data.focus, today, range), [data.focus, today, range]);
  const done = useMemo(() => tasksDone(data.tasks, today, range), [data.tasks, today, range]);
  const hRate = useMemo(() => habitRate(data.habits, today, range), [data.habits, today, range]);
  const shares = useMemo(() => byLabel(data.focus, today, range), [data.focus, today, range]);
  const gold = useMemo(() => goldenHours(data.focus, today, range), [data.focus, today, range]);
  const cmp = useMemo(() => compareRanges(data, today, range), [data, today, range]);
  const plan = useMemo(() => planVsActual(data.tasks, data.focus, today), [data.tasks, data.focus, today]);
  const habitWeeks = useMemo(() => habitRateByWeek(data.habits, today), [data.habits, today]);
  const moved = useMemo(() => mostMoved(data.tasks, today, range), [data.tasks, today, range]);
  const missed = useMemo(() => missedTasks(data.tasks, today, now, range), [data.tasks, today, now, range]);
  const planTotal = plan.reduce((a, d) => a + d.planned, 0);
  const actualTotal = plan.reduce((a, d) => a + d.actual, 0);
  const rangeName = range === 90 ? '3 tháng' : `${range} ngày`;
  const best = series.reduce<SeriesPoint | null>((a, p) => (!a || p.minutes > a.minutes ? p : a), null);
  const hit = series.filter((p) => p.minutes >= goal).length;
  const empty = summary.totalMinutes === 0;
  const hasAny = data.focus.length > 0;
  const shareSum = shares.reduce((a, s) => a + s.minutes, 0) || 1;
  const avgTasks = (done / days).toFixed(1).replace('.', ',');

  const showTip = (x: number, y: number, title: string, text: string) => setTip({ x: Math.max(100, Math.min(innerWidth - 100, x)), y: Math.max(58, y), title, text });
  const hideTip = () => setTip(null);

  /* ----- biểu đồ chính: một tông tím oải hương dịu (sáng = đạt, mờ = chưa đạt) ----- */
  const W = size.w;
  const H = Math.max(150, size.h - 4);
  const L = 40;
  const PR = W - 86;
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
    for (let g = 0; g <= max; g += 60)
      grid.push(
        <g key={g}>
          <line className={g === 0 ? 'gl base' : 'gl'} x1={L} x2={PR} y1={yv(g)} y2={yv(g)} />
          <text x={L - 10} y={yv(g) + 4} textAnchor="end">
            {g / 60}g
          </text>
        </g>,
      );
    const goalText = `Mục tiêu ${fmtCompact(goal)}`;
    const goalLine = (
      <g>
        <line className="goal" x1={L} x2={PR} y1={yGoal} y2={yGoal} />
        <rect x={PR + 8} y={yGoal - 11} width={72} height={22} rx={11} fill="rgba(158,194,255,.14)" stroke="rgba(158,194,255,.3)" />
        <text x={PR + 44} y={yGoal + 3.5} textAnchor="middle" style={{ fill: '#DCEBFF', fontSize: 11, fontWeight: 700 }}>
          {goalText}
        </text>
      </g>
    );
    const defs = (
      <defs>
        <linearGradient id="gbHit" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9EC2FF" stopOpacity=".86" />
          <stop offset="1" stopColor="#4F95DC" stopOpacity=".22" />
        </linearGradient>
        <linearGradient id="gbPeak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#BFD9FF" stopOpacity=".95" />
          <stop offset="1" stopColor="#4F95DC" stopOpacity=".3" />
        </linearGradient>
        <linearGradient id="gbSub" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9EC2FF" stopOpacity=".24" />
          <stop offset="1" stopColor="#5E9FE0" stopOpacity=".06" />
        </linearGradient>
        <linearGradient id="gbToday" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B5D2FF" stopOpacity=".66" />
          <stop offset="1" stopColor="#4F95DC" stopOpacity=".18" />
        </linearGradient>
        <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={IRIS} stopOpacity=".28" />
          <stop offset="1" stopColor={IRIS} stopOpacity="0" />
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
            // đặt số ngắn gọn (2g05 / 1g40), tránh vướng đường mục tiêu 2g
            let labelY = p.isToday && !isHit ? Math.min(yGoal, y) - 9 : y - 8;
            if (!isHit && !p.isToday && Math.abs(labelY - yGoal) < 12) labelY = y + 14;
            const lbl = fmtCompact(p.minutes);
            return (
              <g key={p.date}>
                {p.isToday && !isHit ? (
                  <>
                    <path d={roundedBar(x, yGoal, w, base - yGoal)} fill="rgba(158,194,255,.04)" stroke="rgba(190,214,255,.46)" strokeWidth="1.25" strokeDasharray="4 3" />
                    {h > 0 && <path className="bar" d={roundedBar(x, y, w, h)} fill="url(#gbToday)" />}
                  </>
                ) : (
                  <>
                    {h > 0 && (
                      <path
                        className="bar"
                        d={roundedBar(x, y, w, h)}
                        fill={isBest ? 'url(#gbPeak)' : isHit ? 'url(#gbHit)' : 'url(#gbSub)'}
                        stroke={!isHit ? 'rgba(190,214,255,.24)' : undefined}
                        strokeWidth={!isHit ? 1 : undefined}
                      />
                    )}
                    {isHit && <line x1={x + 6} x2={x + w - 6} y1={y + 1.5} y2={y + 1.5} stroke="#E1EEFF" strokeWidth="2" strokeLinecap="round" />}
                  </>
                )}
                {p.minutes > 0 && (
                  <text
                    className="vl"
                    x={cx}
                    y={labelY}
                    textAnchor="middle"
                    style={{ fill: isBest ? '#F4F0FF' : isHit ? '#DCEBFF' : p.isToday ? '#D3E6FF' : 'rgba(218,224,242,.76)' }}
                  >
                    {lbl}
                  </text>
                )}
                {p.isToday && <rect x={cx - 33} y={H - 22} width={66} height={20} rx={10} fill="rgba(158,194,255,.18)" />}
                <text x={cx} y={H - 8} textAnchor="middle" style={p.isToday ? { fill: '#EFEAFF', fontWeight: 700 } : undefined}>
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
                    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                    showTip(r.left + cx, r.top + Math.max(18, y - 20), p.label, `${fmtDuration(p.minutes)} · ${isHit ? 'Đạt mục tiêu' : `Còn thiếu ${fmtDuration(goal - p.minutes)}`}`);
                  }}
                  onMouseLeave={hideTip}
                />
              </g>
            );
          })}
        </svg>
      );
    }

    // hôm nay chưa tập thì không vẽ điểm 0 (tránh đường lao xuống đáy giữa chừng)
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
        <path d={d} fill="none" stroke={IRIS} strokeWidth="2.4" strokeLinecap="round" />
        {line.map((p, i) =>
          i % step === 0 || i === m - 1 ? (
            <text key={p.date} x={xv(i)} y={H - 8} textAnchor="middle">
              {p.short}
            </text>
          ) : null,
        )}
        {best && bi >= 0 && best.minutes > 0 && (
          <g>
            <circle cx={xv(bi)} cy={yv(best.minutes)} r={9} fill={IRIS} opacity=".2" />
            <circle cx={xv(bi)} cy={yv(best.minutes)} r={4.5} fill="#E4F0FF" stroke="#16233C" strokeWidth="2" />
            <text x={Math.max(L + 36, Math.min(PR - 36, xv(bi)))} y={Math.max(14, yv(best.minutes) - 11)} textAnchor="middle" style={{ fill: '#ECE6FF', fontSize: 11.5, fontWeight: 700 }}>
              {fmtCompact(best.minutes)}
            </text>
          </g>
        )}
        <circle cx={xv(m - 1)} cy={yv(line[m - 1].minutes)} r={4.5} fill={IRIS} stroke="#16233C" strokeWidth="2" />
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
        {/* Tầng tổng kết gọn mắt: ít chữ, tương phản mềm đồng đều */}
        <div className="st-top">
          <div className="st-lead">
            <div className="st-lead-val">
              <b>{fmtDuration(summary.avgMinutes)}</b>
            </div>
            <div className="st-story">
              Trung bình mỗi ngày · Tổng <strong>{fmtDuration(summary.totalMinutes)}</strong>
              {!empty && (
                <>
                  {' · '}Đạt mục tiêu <strong>{hit}/{n}</strong>
                </>
              )}
            </div>
          </div>
          <div className="st-ledger">
            <div className="st-stat">
              <small>Việc hoàn thành</small>
              <b>{done}</b>
              <div className="sub2">{avgTasks} việc / ngày</div>
            </div>
            <div className="st-stat">
              <small>Duy trì thói quen</small>
              {data.habits.length === 0 ? (
                <div className="sub2">Chưa có thói quen nào.</div>
              ) : (
                <>
                  <b style={{ color: '#9BF0C6' }}>{hRate}%</b>
                  <div className="sub2">
                    <span className="kbar">
                      <i style={{ width: `${hRate}%` }} />
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* So với khoảng cùng độ dài liền trước */}
        <div className="st-cmp" role="group" aria-label={`So với ${rangeName} liền trước`}>
          <span className="st-cmp-h">So với {rangeName} trước</span>
          {cmp.focusAvg === null && cmp.done === null && cmp.habit === null ? (
            <span className="st-cmp-none">Chưa có dữ liệu của kỳ trước để so sánh.</span>
          ) : (
            <>
              <CmpItem value={cmp.focusAvg === null ? null : Math.abs(cmp.focusAvg) < 5 ? 0 : cmp.focusAvg} fmt={fmtCompact} unit="tập trung/ngày" full="tập trung mỗi ngày" />
              <CmpItem value={cmp.done} fmt={(n) => `${n} việc`} unit="" full="việc xong" />
              <CmpItem value={cmp.habit} fmt={(n) => `${n}%`} unit="thói quen" full="tỉ lệ thói quen" />
            </>
          )}
        </div>

        {/* Biểu đồ trung tâm: Nhịp tập trung */}
        <section className="chcard" aria-label="Giờ tập trung theo thời gian">
          <div className="sec">
            Nhịp tập trung
            <div className="ckey" style={{ display: range === 7 && !table && !empty ? 'inline-flex' : 'none' }}>
              {keyHint.open && (
                <>
                  <span>
                    <i style={{ background: 'linear-gradient(180deg,#B8D4FF,#4F95DC)' }} />
                    Đạt mục tiêu
                  </span>
                  <span>
                    <i style={{ background: 'rgba(158,194,255,.24)', border: '1px solid rgba(190,214,255,.32)' }} />
                    Chưa đạt
                  </span>
                </>
              )}
              <HintToggle open={keyHint.open} onToggle={keyHint.toggle} label="Chú giải màu cột: đạt mục tiêu và chưa đạt" />
            </div>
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
                    {hasAny ? `Chưa có phiên nào trong ${range === 90 ? '3 tháng' : `${range} ngày`} qua` : 'Chưa có phiên tập trung nào'}
                  </div>
                  <div style={{ marginBottom: 16 }}>{hasAny ? 'Thử xem khoảng dài hơn, hoặc bắt đầu một phiên mới.' : 'Khi bạn hoàn thành các phiên, biểu đồ sẽ hiện ở đây.'}</div>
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
                    <th>Mục tiêu {fmtDuration(goal)}</th>
                  </tr>
                </thead>
                <tbody>
                  {series.map((p) => (
                    <tr key={p.date}>
                      <td>{p.label}</td>
                      <td>{fmtDuration(p.minutes)}</td>
                      <td style={{ color: p.minutes >= goal ? '#9BF0C6' : 'var(--tx3)' }}>{p.minutes >= goal ? 'Đạt ✓' : 'Chưa đạt'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              chart
            )}
          </div>
        </section>

        {/* Tầng đáy thoáng: Phân bổ theo nhãn (thanh tỉ lệ từng hàng) + Dải nhịp Giờ vàng */}
        <div className="low">
          <section className="lsec" aria-label="Giờ tập trung theo nhãn">
            <div className="sec">
              Phân bổ theo nhãn
            </div>
            {shares.length === 0 ? (
              <p style={{ color: 'var(--tx2)', fontSize: 13.5, marginTop: 8 }}>Chưa có giờ tập trung trong khoảng này.</p>
            ) : (
              <div className="lrows" onMouseLeave={hideTip}>
                {shares.map((s) => {
                  const lb = labelOf(s.labelId);
                  const color = lb?.color ?? '#888';
                  const name = lb?.name ?? 'Khác';
                  const pct = Math.round((s.minutes / shareSum) * 100);
                  return (
                    <div
                      key={s.labelId}
                      className="lrow"
                      onMouseMove={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        showTip(r.left + r.width / 2, r.top - 6, name, `${fmtDuration(s.minutes)} · ${pct}%`);
                      }}
                    >
                      <span className="lrow-nm">
                        <i style={{ background: color }} />
                        <em>{name}</em>
                      </span>
                      <span className="lrow-bar" aria-hidden="true">
                        <i style={{ width: `${Math.max(4, pct)}%`, background: color }} />
                      </span>
                      <b className="lrow-t">{fmtCompact(s.minutes)}</b>
                      <small className="lrow-p">{pct}%</small>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          <section className="lsec" aria-label="Giờ vàng">
            <div className="sec">
              Giờ vàng trong ngày
              <span className="gold-hl">{gold.enough ? `${String(gold.from).padStart(2, '0')}:00 – ${String(gold.to).padStart(2, '0')}:00` : 'chưa đủ dữ liệu'}</span>
            </div>
            {gold.enough ? (
              <>
                <div className="strip" onMouseLeave={hideTip}>
                  {gold.values.map((v, i) => {
                    const mxv = Math.max(...gold.values) || 1;
                    const a = v / mxv;
                    const h = i + GOLD_FIRST_HOUR;
                    const isPeak = h >= gold.from && (h < gold.to || (gold.from === gold.to && h === gold.from));
                    const pctH = v === 0 ? 0 : Math.max(18, Math.round(18 + Math.pow(a, 0.72) * 82));
                    const bg = isPeak
                      ? 'linear-gradient(180deg,#FFE49E 0%,rgba(255,210,122,.44) 100%)'
                      : v > 0
                        ? `linear-gradient(180deg,rgba(178,210,255,${(0.32 + a * 0.44).toFixed(2)}) 0%,rgba(94,159,224,${(0.14 + a * 0.24).toFixed(2)}) 100%)`
                        : undefined;
                    return (
                      <span
                        key={h}
                        className={'gcol' + (isPeak ? ' pk' : '')}
                        onMouseMove={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          showTip(r.left + r.width / 2, r.top - 6, `${h}:00 – ${h + 1}:00`, v ? `${v} phút trung bình/ngày` : 'Chưa có phiên nào');
                        }}
                      >
                        <i
                          className={v === 0 ? 'z' : isPeak ? 'pk' : 'act'}
                          style={v === 0 ? undefined : { height: `${pctH}%`, background: bg }}
                        />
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
                {goldHint.open && (
                  <p className="coach-note">
                    <Icon name="spark" />
                    <span>Phù hợp nhất cho việc cần tập trung sâu</span>
                  </p>
                )}
              </>
            ) : (
              <p style={{ color: 'var(--tx2)', fontSize: 13.5, marginTop: 8 }}>Cần thêm vài phiên tập trung để Nhịp tìm ra khung giờ bạn làm tốt nhất.</p>
            )}
          </section>
        </div>

          </>
        )}

        {tab === 'ke-hoach' && (
          <div className="ins">
          <section className="lsec" aria-label="Kế hoạch so với thực tế">
              <div className="sec">
                Kế hoạch so với thực tế
                {range === 7 && (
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
                )}
              </div>
              {range !== 7 ? (
                <p className="note">
                  Kế hoạch so với thực tế chỉ xem theo 7 ngày.{' '}
                  <button type="button" className="st-link" onClick={() => setRange(7)}>
                    Xem 7 ngày
                  </button>
                </p>
              ) : planTotal === 0 && actualTotal === 0 ? (
                <p className="note">Chưa có việc xếp lịch hay phiên tập trung nào trong 7 ngày qua.</p>
              ) : (
                <>
                  <PlanActualChart days={plan} rise={rise} />
                  <p className="note">
                    Cả tuần: xếp lịch <strong>{fmtDuration(planTotal)}</strong>, tập trung thực tế <strong>{fmtDuration(actualTotal)}</strong>.
                  </p>
                </>
              )}
          </section>
            <div className="ins-two">
          <section className="lsec" aria-label="Việc hay bị dời">
            <div className="sec">
              Việc hay bị dời<span>{moved.length ? `${moved.length} việc` : ''}</span>
            </div>
            {moved.length > 0 ? (
              <ul className="rowlist">
                {moved.map((t) => (
                  <li key={t.id}>
                    <i style={{ background: labelOf(t.labelId)?.color ?? '#888' }} aria-hidden="true" />
                    <span className="rl-nm">{t.title}</span>
                    <b className="rl-n">{t.moves} lần</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="note">{hasMoveData(data.tasks) ? 'Chưa có việc nào bị dời từ 2 lần trở lên.' : 'Chưa có dữ liệu. Nhịp đếm số lần dời việc từ hôm nay trở đi.'}</p>
            )}
          </section>
          <section className="lsec" aria-label="Việc bị lỡ">
            <div className="sec">
              Việc bị lỡ<span>{missed.length ? `${missed.length} việc` : ''}</span>
            </div>
            {missed.length > 0 ? (
              <ul className="rowlist">
                {missed.slice(0, 5).map((t) => (
                  <li key={t.id}>
                    <i style={{ background: labelOf(t.labelId)?.color ?? '#888' }} aria-hidden="true" />
                    <span className="rl-nm">{t.title}</span>
                    <span className="rl-n">
                      {WEEKDAY_SHORT[weekday(t.date!)]} {fmtDayMonth(t.date!)}
                      {t.start !== undefined ? ` · ${fmtClock(t.start)}` : ''}
                    </span>
                  </li>
                ))}
                {missed.length > 5 && <li className="rl-more">và {missed.length - 5} việc khác</li>}
              </ul>
            ) : (
              <p className="note">Không có việc nào quá giờ mà chưa xong trong {rangeName} qua.</p>
            )}
          </section>
            </div>
          </div>
        )}

        {tab === 'thoi-quen' && (
          <div className="ins hab">
            <section className="lsec" aria-label="Duy trì thói quen">
              <div className="sec">
                Duy trì thói quen<span>{rangeName}</span>
              </div>
              <div className="hab-rate">
                <b style={{ color: '#9BF0C6' }}>{hRate}%</b>
                <span className="kbar">
                  <i style={{ width: `${hRate}%` }} />
                </span>
              </div>
            </section>
          <section className="lsec" aria-label="Giữ thói quen theo tuần">
            <div className="sec">
              Giữ thói quen theo tuần<span>8 tuần gần nhất</span>
            </div>
            {habitWeeks.every((w) => w.pct === null) ? (
              <p className="note">Chưa có thói quen nào được làm. Khi bạn tưới bụi cây đầu tiên, đường này sẽ hiện ra.</p>
            ) : (
              <HabitWeeksChart weeks={habitWeeks} rise={rise} />
            )}
          </section>
          </div>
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
          <circle cx={xv(i)} cy={yv(series[i].minutes)} r={5} fill={IRIS} stroke="#16233C" strokeWidth="2" />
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
          showTip(r.left + xv(idx), r.top + Math.max(18, yv(series[idx].minutes) - 14), series[idx].label, `${fmtDuration(series[idx].minutes)}${range === 90 ? ' mỗi ngày' : ' tập trung'}`);
        }}
        onMouseLeave={() => {
          setI(null);
          hideTip();
        }}
      />
    </g>
  );
}
