import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { Icon } from '../components/Icon';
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
import { fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import './stats.css';

const GOLD = '#F5C76E';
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

/** Nhãn gọn cho biểu đồ hẹp: 1g40, 45p. */
function fmtShort(m: number): string {
  if (m < 60) return `${m}p`;
  const r = m % 60;
  return `${Math.floor(m / 60)}g${r ? String(r).padStart(2, '0') : ''}`;
}

/** Thanh có góc trên bo tròn. */
function roundedBar(x: number, y: number, w: number, h: number): string {
  const r = Math.min(8, h, w / 2);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

export function StatsPage() {
  const data = useStore((s) => s.data);
  const { today } = useClock();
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
  const [table, setTable] = useState(false);
  const [tip, setTip] = useState<Tip | null>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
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
  const best = series.reduce<SeriesPoint | null>((a, p) => (!a || p.minutes > a.minutes ? p : a), null);
  const hit = series.filter((p) => p.minutes >= goal).length;
  const empty = summary.totalMinutes === 0;
  const hasAny = data.focus.length > 0;
  const shareSum = shares.reduce((a, s) => a + s.minutes, 0) || 1;
  const avgTasks = (done / days).toFixed(1).replace('.', ',');

  const showTip = (x: number, y: number, title: string, text: string) => setTip({ x: Math.max(100, Math.min(innerWidth - 100, x)), y: Math.max(58, y), title, text });
  const hideTip = () => setTip(null);

  /* ----- biểu đồ chính ----- */
  const W = size.w;
  const H = Math.max(150, size.h - 4);
  const compact = W > 0 && W < 460;
  const L = compact ? 38 : 44;
  const PR = W - (compact ? 14 : 68);
  const T = 26;
  const B = 26;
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
          <line className="gl" x1={L} x2={PR} y1={yv(g)} y2={yv(g)} />
          <text x={L - 10} y={yv(g) + 4} textAnchor="end">
            {g / 60} giờ
          </text>
        </g>,
      );
    const goalLine = (
      <g>
        <line className="goal" x1={L} x2={PR} y1={yGoal} y2={yGoal} />
        {compact ? (
          <text x={PR - 2} y={yGoal - 5} textAnchor="end" style={{ fill: '#FFD684', fontWeight: 700, fontSize: 11 }}>
            Mục tiêu {fmtDuration(goal)}
          </text>
        ) : (
          <>
            <text x={PR + 10} y={yGoal - 1} style={{ fill: '#FFD684', fontWeight: 700 }}>
              Mục tiêu
            </text>
            <text x={PR + 10} y={yGoal + 14} style={{ fill: 'rgba(255,214,132,.92)' }}>
              {fmtDuration(goal)}
            </text>
          </>
        )}
      </g>
    );
    const defs = (
      <defs>
        <linearGradient id="gbHit" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE69A" stopOpacity=".98" />
          <stop offset="1" stopColor="#E6A138" stopOpacity=".28" />
        </linearGradient>
        <linearGradient id="gbPeak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF4C6" stopOpacity="1" />
          <stop offset="1" stopColor="#F2AA3E" stopOpacity=".46" />
        </linearGradient>
        <linearGradient id="gbSub" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9EC2FF" stopOpacity=".42" />
          <stop offset="1" stopColor="#9EC2FF" stopOpacity=".10" />
        </linearGradient>
        <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={GOLD} stopOpacity=".26" />
          <stop offset="1" stopColor={GOLD} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="gbToday" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B9D3FF" stopOpacity=".55" />
          <stop offset="1" stopColor="#9EC2FF" stopOpacity=".14" />
        </linearGradient>
        <pattern id="stripe" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="3" height="8" fill="rgba(255,255,255,.16)" />
        </pattern>
      </defs>
    );

    if (range === 7) {
      const bw = (PR - L) / n;
      const w = Math.min(50, bw * 0.44);
      return (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ giờ tập trung 7 ngày gần nhất">
          {defs}
          {grid}
          {goalLine}
          {series.map((p, i) => {
            const x = L + i * bw + (bw - w) / 2;
            const y = yv(p.minutes);
            const isHit = p.minutes >= goal;
            const isBest = p === best && p.minutes > 0;
            const fill = isBest ? 'url(#gbPeak)' : isHit ? 'url(#gbHit)' : p.isToday ? 'url(#gbToday)' : 'url(#gbSub)';
            const cx = x + w / 2;
            const ly = y - 10 - (p.isToday && !isHit ? 15 : 0);
            const lbl = (isHit ? '✓ ' : '') + (compact ? fmtShort(p.minutes) : fmtDuration(p.minutes));
            const showLbl = !compact || isBest || p.isToday || activeIdx === i;
            const nearGoal = showLbl && Math.abs(ly - 4 - yGoal) < 11;
            const pw = Math.max(46, lbl.length * 6.6 + 12);
            return (
              <g key={p.date}>
                <path className="bar" d={roundedBar(x, y, w, H - B - y)} fill={fill} />
                {p.isToday && !isHit && <path d={roundedBar(x, y, w, H - B - y)} fill="url(#stripe)" stroke="rgba(200,224,255,.9)" strokeWidth="1.5" strokeDasharray="4 3" pointerEvents="none" />}
                {!isHit && p.minutes > 0 && (
                  <line x1={x + 6} x2={x + w - 6} y1={y + 1} y2={y + 1} stroke={p.isToday ? 'rgba(190,218,255,.8)' : 'rgba(186,212,255,.45)'} strokeWidth="1.6" strokeLinecap="round" />
                )}
                {nearGoal && <rect x={cx - pw / 2} y={ly - 13} width={pw} height={18} rx={6} fill="rgba(18,30,52,.92)" stroke="rgba(255,255,255,.12)" strokeWidth="1" />}
                {showLbl && (
                  <text className="vl" x={cx} y={ly} textAnchor="middle" style={{ fill: isBest ? '#FFF0B8' : isHit ? '#FFE29A' : p.isToday ? '#D6E7FF' : 'rgba(255,255,255,.82)' }}>
                    {lbl}
                  </text>
                )}
                {p.isToday && !isHit && !compact && (
                  <text x={cx} y={y - 10} textAnchor="middle" style={{ fill: '#BFD8FF', fontSize: 12, fontWeight: 600 }}>
                    còn {fmtDuration(goal - p.minutes)}
                  </text>
                )}
                {p.isToday && <rect x={cx - 36} y={H - 22} width={72} height={22} rx={11} fill="rgba(255,255,255,.18)" />}
                <text x={cx} y={H - 7} textAnchor="middle" style={p.isToday ? { fill: '#fff', fontWeight: 700 } : undefined}>
                  {p.isToday ? 'Hôm nay' : p.label.split(' ')[0]}
                </text>
                <rect
                  className="hit"
                  x={L + i * bw}
                  y={0}
                  width={bw}
                  height={H - B}
                  tabIndex={0}
                  role="img"
                  aria-label={`${p.label}: ${fmtDuration(p.minutes)}`}
                  onMouseMove={(e) => {
                    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                    showTip(r.left + cx, r.top + Math.max(18, y - 26), p.label, `${fmtDuration(p.minutes)} · ${isHit ? 'Đạt mục tiêu' : `Còn thiếu ${fmtDuration(goal - p.minutes)}`}`);
                  }}
                  onMouseLeave={hideTip}
                  onClick={() => {
                    setActiveIdx(i);
                    const r = (document.querySelector('.pg-stats .cv svg') as SVGSVGElement | null)?.getBoundingClientRect();
                    if (r) showTip(r.left + cx, r.top + Math.max(18, y - 26), p.label, `${fmtDuration(p.minutes)} · ${isHit ? 'Đạt mục tiêu' : `Còn thiếu ${fmtDuration(goal - p.minutes)}`}`);
                  }}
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
    const xv = (i: number) => L + 12 + (i * (PR - L - 24)) / (m - 1);
    const pts = line.map((p, i): [number, number] => [xv(i), yv(p.minutes)]);
    const d = monotonePath(pts);
    const bi = best ? line.indexOf(best) : -1;
    const step = range === 90 ? 2 : 5;
    return (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Biểu đồ giờ tập trung ${range === 90 ? '12 tuần' : '30 ngày'} gần nhất`}>
        {defs}
        {grid}
        {goalLine}
        <path d={`${d}L${xv(m - 1)} ${H - B}L${xv(0)} ${H - B}Z`} fill="url(#ga)" />
        <path d={d} fill="none" stroke={GOLD} strokeWidth="2.4" strokeLinecap="round" />
        {line.map((p, i) =>
          i % step === 0 || i === m - 1 ? (
            <text key={p.date} x={xv(i)} y={H - 7} textAnchor="middle">
              {p.short}
            </text>
          ) : null,
        )}
        {best && bi >= 0 && best.minutes > 0 && (
          <g>
            <circle cx={xv(bi)} cy={yv(best.minutes)} r={9} fill={GOLD} opacity=".2" />
            <circle cx={xv(bi)} cy={yv(best.minutes)} r={4.5} fill="#FFF2BE" stroke="#1B2B48" strokeWidth="2" />
            <text x={Math.max(L + 42, Math.min(PR - 42, xv(bi)))} y={Math.max(14, yv(best.minutes) - 12)} textAnchor="middle" style={{ fill: '#FFE8A6', fontSize: 11.5, fontWeight: 700 }}>
              {fmtDuration(best.minutes)}
            </text>
          </g>
        )}
        <circle cx={xv(m - 1)} cy={yv(line[m - 1].minutes)} r={4.5} fill={GOLD} stroke="#1B2B48" strokeWidth="2" />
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
        <div className="kpis">
          <div className="kpi pri">
            <div className="kpi-k">
              <span>Tập trung trung bình</span>
              {summary.deltaMinutes !== null && Math.abs(summary.deltaMinutes) >= 5 && (
                <span className={'pill-d ' + (summary.deltaMinutes > 0 ? 'up' : 'dn')}>
                  {summary.deltaMinutes > 0 ? '▲ +' : '▼ −'}
                  {fmtDuration(Math.abs(summary.deltaMinutes))}
                </span>
              )}
            </div>
            <div className="kpi-v">
              <b>{fmtDuration(summary.avgMinutes)}</b>
              <span>mỗi ngày</span>
            </div>
            <div className="kpi-s">Tổng {fmtDuration(summary.totalMinutes)}</div>
          </div>
          <div className="kpi">
            <div className="kpi-k">
              <span>Việc hoàn thành</span>
            </div>
            <div className="kpi-v">
              <b>{done}</b>
              <span>việc</span>
            </div>
            <div className="kpi-s">TB {avgTasks} việc mỗi ngày</div>
          </div>
          <div className="kpi">
            <div className="kpi-k">
              <span>Duy trì thói quen</span>
            </div>
            <div className="kpi-v">
              <b>{hRate}%</b>
              <span>hoàn thành</span>
            </div>
            <div className="kpi-s">
              <div className="kbar">
                <i style={{ width: `${hRate}%` }} />
              </div>
              <span>{days} ngày qua</span>
            </div>
          </div>
        </div>

        <section className="chcard" aria-label="Giờ tập trung theo thời gian">
          <div className="sec">
            Giờ tập trung<span>{range === 90 ? 'trung bình mỗi ngày, theo tuần' : 'mỗi ngày'}</span>
            <div className="ckey" style={{ display: range === 7 && !table && !empty ? 'inline-flex' : 'none' }}>
              <span>
                <i style={{ background: 'linear-gradient(180deg,#FFE8A3,#E8A63C)' }} />
                Đạt mục tiêu
              </span>
              <span>
                <i style={{ background: 'rgba(158,194,255,.45)' }} />
                Chưa đạt
              </span>
              <span>
                <i style={{ background: 'repeating-linear-gradient(45deg,rgba(158,194,255,.65) 0 3px,rgba(158,194,255,.16) 3px 6px)', outline: '1px dashed rgba(200,224,255,.8)' }} />
                Hôm nay
              </span>
            </div>
            {!empty && (
              <button className="tbtn" type="button" onClick={() => setTable((v) => !v)}>
                {table ? 'Xem biểu đồ' : 'Xem dạng bảng'}
              </button>
            )}
          </div>
          <div className={'cv' + (table ? ' tb' : '')} ref={chartRef} onMouseLeave={hideTip}>
            {empty ? (
              <div style={{ height: '100%', display: 'grid', placeItems: 'center', textAlign: 'center', color: 'var(--tx2)', padding: 24 }}>
                <div>
                  <div style={{ font: '800 22px var(--fd)', color: '#fff', marginBottom: 6 }}>{hasAny ? `Chưa có phiên nào trong ${range === 90 ? '3 tháng' : `${range} ngày`} qua` : 'Chưa có phiên tập trung nào'}</div>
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
          <div className="insrow">
            {!empty && best && (
              <div className="ins">
                Đạt mục tiêu <b>{hit}/{n}</b> {range === 90 ? 'tuần' : 'ngày'} · cao nhất <b>{best.label}</b> ({fmtDuration(best.minutes)})
              </div>
            )}
            {gold.enough && (
              <div className="coach">
                <Icon name="spark" />
                Giữ khung {gold.from}–{gold.to} giờ cho việc khó nhất
              </div>
            )}
          </div>
        </section>

        <div className="low">
          <section className="lcard" aria-label="Giờ tập trung theo nhãn">
            <div className="sec">Theo nhãn</div>
            {shares.length === 0 ? (
              <p style={{ color: 'var(--tx2)', fontSize: 13.5, marginTop: 8 }}>Chưa có giờ tập trung trong khoảng này.</p>
            ) : (
              <>
                <div className="stk" onMouseLeave={hideTip}>
                  {shares.map((s) => {
                    const lb = labelOf(s.labelId);
                    return (
                      <i
                        key={s.labelId}
                        style={{ flex: s.minutes, background: lb?.color ?? '#888' }}
                        onMouseMove={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          showTip(r.left + r.width / 2, r.top - 8, lb?.name ?? 'Khác', `${fmtDuration(s.minutes)} · ${Math.round((s.minutes / shareSum) * 100)}%`);
                        }}
                      />
                    );
                  })}
                </div>
                <div className="lg">
                  {shares.map((s) => {
                    const lb = labelOf(s.labelId);
                    return (
                      <span key={s.labelId}>
                        <i style={{ background: lb?.color ?? '#888' }} />
                        <em>{lb?.name ?? 'Khác'}</em>
                        <b>{fmtDuration(s.minutes)}</b>
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </section>
          <section className="lcard" aria-label="Giờ vàng">
            <div className="sec">
              Giờ vàng<span>{gold.enough ? `tốt nhất từ ${gold.from} đến ${gold.to} giờ` : 'chưa đủ dữ liệu'}</span>
            </div>
            {gold.enough ? (
              <>
                <div className="strip" onMouseLeave={hideTip}>
                  {gold.values.map((v, i) => {
                    const mxv = Math.max(...gold.values) || 1;
                    const a = v / mxv;
                    const bg = a >= 0.75 ? `rgba(245,199,110,${(0.58 + 1.6 * (a - 0.75)).toFixed(2)})` : `rgba(255,255,255,${(0.07 + 0.16 * a).toFixed(2)})`;
                    const h = i + GOLD_FIRST_HOUR;
                    return (
                      <i
                        key={h}
                        style={{ background: bg }}
                        onMouseMove={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          showTip(r.left + r.width / 2, r.top - 8, `${h}:00 – ${h + 1}:00`, `${v} phút trung bình/ngày`);
                        }}
                      />
                    );
                  })}
                </div>
                <div className="sl">
                  {[5, 8, 12, 18, 23].map((h) => (
                    <span key={h} style={{ gridColumn: h - 5 + 1 }}>
                      {h}g
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p style={{ color: 'var(--tx2)', fontSize: 13.5, marginTop: 8 }}>Cần thêm vài phiên tập trung để Nhịp tìm ra khung giờ bạn làm tốt nhất.</p>
            )}
          </section>
        </div>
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
          <line x1={xv(i)} x2={xv(i)} y1={T} y2={H - B} stroke="rgba(255,255,255,.3)" />
          <circle cx={xv(i)} cy={yv(series[i].minutes)} r={5} fill={GOLD} stroke="#1B2B48" strokeWidth="2" />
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
          const idx = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - L - 12) / ((PR - L - 24) / (n - 1)))));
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
