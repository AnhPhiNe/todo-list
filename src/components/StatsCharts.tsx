import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fmtCompact, type HabitWeek, type PlanDay } from '../lib/insights';
import { monotonePath } from '../lib/stats';
import './stats-charts.css';

/** Chiều rộng hiện tại của một phần tử, cập nhật khi nó đổi. Biểu đồ vẽ đúng pixel nên chữ không bị co theo màn hình. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.floor(el.clientWidth));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Cột góc trên bo tròn, chân phẳng tựa trục 0. */
function topRounded(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(5, h / 2, w / 2);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

/** Trục giờ: mốc mỗi 1 giờ, thưa ra 2 giờ khi cao. */
function hourAxis(maxValue: number): { max: number; step: number } {
  const step = maxValue > 360 ? 120 : 60;
  return { max: Math.ceil(Math.max(60, maxValue) / step) * step, step };
}

interface PlanProps {
  days: PlanDay[];
  /** cột mọc 400ms: chỉ lần xem đầu tiên trong ngày */
  rise: boolean;
  /** điện thoại: cột hẹp, không ghi số trên cột (có dòng chi tiết bên dưới) */
  compact?: boolean;
  selected?: number;
  onSelect?: (index: number) => void;
}

/**
 * Kế hoạch so với thực tế: mỗi ngày hai cột ghép cạnh nhau, phút đã xếp lịch (mờ, viền sáng)
 * và phút tập trung thực tế (vàng nắng). Không dùng tím Dusk Iris, không dùng 4 màu nhãn.
 */
export function PlanActualChart({ days, rise, compact = false, selected, onSelect }: PlanProps) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = compact ? 176 : 206;
  const L = compact ? 34 : 40;
  const R = 6;
  const T = compact ? 10 : 24;
  const B = 26;
  const base = H - B;
  const { max, step } = hourAxis(Math.max(0, ...days.flatMap((d) => [d.planned, d.actual])));
  const yv = (v: number) => T + (1 - v / max) * (base - T);
  const slot = (W - L - R) / days.length;
  const bw = Math.max(8, Math.min(compact ? 14 : 28, (slot - 8) / 2));
  const total = (key: 'planned' | 'actual') => days.reduce((a, d) => a + d[key], 0);

  return (
    <div className="sc" ref={ref}>
      {W > 0 && (
        <svg
          className={'sc-svg' + (rise ? ' rise' : '')}
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="group"
          aria-label={`Kế hoạch so với thực tế 7 ngày: đã xếp lịch ${fmtCompact(total('planned'))}, tập trung thực tế ${fmtCompact(total('actual'))}`}
        >
          {Array.from({ length: max / step + 1 }, (_, i) => i * step).map((g) => (
            <g key={g}>
              <line className={g === 0 ? 'sc-gl base' : 'sc-gl'} x1={L} x2={W - R} y1={yv(g)} y2={yv(g)} />
              <text className="sc-ax" x={L - 8} y={yv(g) + 4} textAnchor="end">
                {g / 60}g
              </text>
            </g>
          ))}
          {days.map((d, i) => {
            const cx = L + i * slot + slot / 2;
            const xp = cx - bw - 1.5;
            const xa = cx + 1.5;
            const yp = yv(d.planned);
            const ya = yv(d.actual);
            const on = selected === i;
            const text = `${d.label}: đã xếp ${fmtCompact(d.planned)}, tập trung ${fmtCompact(d.actual)}`;
            return (
              <g key={d.date} role="img" aria-label={text}>
                <title>{text}</title>
                {on && <rect x={L + i * slot + 2} y={T - 4} width={slot - 4} height={base - T + 4} rx={8} className="sc-sel" />}
                {d.planned > 0 && <path className="sc-bar sc-plan" d={topRounded(xp, yp, bw, base - yp)} />}
                {d.actual > 0 && <path className="sc-bar sc-act" d={topRounded(xa, ya, bw, base - ya)} />}
                {!compact && d.planned > 0 && (
                  <text className="sc-vl" x={xp + bw / 2} y={yp - 6} textAnchor="middle">
                    {fmtCompact(d.planned)}
                  </text>
                )}
                {!compact && d.actual > 0 && (
                  <text className="sc-vl act" x={xa + bw / 2} y={ya - 6} textAnchor="middle">
                    {fmtCompact(d.actual)}
                  </text>
                )}
                <text className={'sc-ax x' + (d.isToday ? ' today' : '')} x={cx} y={H - 8} textAnchor="middle">
                  {d.isToday ? (compact ? 'Nay' : 'Hôm nay') : d.weekday}
                </text>
                {onSelect && (
                  <rect
                    className="sc-hit"
                    x={L + i * slot}
                    y={0}
                    width={slot}
                    height={H}
                    tabIndex={0}
                    role="button"
                    aria-label={text}
                    aria-pressed={on}
                    onClick={() => onSelect(i)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect(i);
                      }
                    }}
                  />
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

interface HabitProps {
  weeks: HabitWeek[];
  rise: boolean;
  compact?: boolean;
  /** mỗi điểm là một ngày (khi xem 7 ngày), không phải một tuần */
  byDay?: boolean;
}

/** Tỉ lệ giữ thói quen theo tuần, 8 tuần gần nhất: một đường xanh mạ non (Meadow Mint, màu của sự lớn lên). */
export function HabitWeeksChart({ weeks, rise, compact = false, byDay = false }: HabitProps) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = compact ? 158 : 190;
  const L = compact ? 38 : 44;
  const R = 16;
  const T = 22;
  const B = 26;
  const base = H - B;
  const n = weeks.length;
  const xs = (i: number) => L + 12 + (i * (W - L - R - 24)) / Math.max(1, n - 1);
  const yv = (pct: number) => T + (1 - pct / 100) * (base - T);
  // đoạn liền mạch các tuần có dữ liệu; tuần chưa có thói quen thì đường đứt
  const segments: Array<Array<{ i: number; pct: number }>> = [];
  weeks.forEach((w, i) => {
    if (w.pct === null) return;
    const last = segments[segments.length - 1];
    if (last && last[last.length - 1].i === i - 1) last.push({ i, pct: w.pct });
    else segments.push([{ i, pct: w.pct }]);
  });
  const spacing = (W - L - R - 24) / Math.max(1, n - 1);
  const labelStep = spacing < 44 ? 2 : 1;
  const best = weeks.reduce<HabitWeek | null>((a, w) => (w.pct !== null && (!a || (a.pct ?? 0) < w.pct) ? w : a), null);
  const summary = weeks.filter((w) => w.pct !== null).map((w) => `${w.label} ${w.pct}%`).join('; ');

  return (
    <div className="sc" ref={ref}>
      {W > 0 && (
        <svg className={'sc-svg' + (rise ? ' rise' : '')} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Tỉ lệ giữ thói quen theo ${byDay ? 'ngày' : 'tuần'}, ${n} ${byDay ? 'ngày' : 'tuần'} gần nhất. ${summary}`}>
          {[0, 50, 100].map((g) => (
            <g key={g}>
              <line className={g === 0 ? 'sc-gl base' : 'sc-gl'} x1={L} x2={W - R} y1={yv(g)} y2={yv(g)} />
              <text className="sc-ax" x={L - 8} y={yv(g) + 4} textAnchor="end">
                {g}%
              </text>
            </g>
          ))}
          {segments.map((seg, k) =>
            seg.length > 1 ? (
              <path key={k} className="sc-line" pathLength={1} d={monotonePath(seg.map((p): [number, number] => [xs(p.i), yv(p.pct)]))} />
            ) : null,
          )}
          {weeks.map((w, i) => {
            if (w.pct === null) return null;
            const showLabel = !compact || w.isCurrent || w === best;
            return (
              <g key={w.end} className="sc-dot-g">
                <title>{`${w.label}: ${w.pct}%`}</title>
                <circle className={'sc-dot' + (w.isCurrent ? ' now' : '')} cx={xs(i)} cy={yv(w.pct)} r={w.isCurrent ? 5 : 3.6} />
                {showLabel && (
                  <text className="sc-vl hab" x={xs(i)} y={yv(w.pct) - 10} textAnchor="middle">
                    {w.pct}%
                  </text>
                )}
              </g>
            );
          })}
          {weeks.map((w, i) =>
            (n - 1 - i) % labelStep === 0 ? (
              <text key={w.end} className={'sc-ax x' + (w.isCurrent ? ' today' : '')} x={xs(i)} y={H - 8} textAnchor="middle">
                {w.isCurrent ? 'Nay' : w.short}
              </text>
            ) : null,
          )}
        </svg>
      )}
    </div>
  );
}

/* ----- Tab của trang Thống kê (dùng chung desktop và mobile), lưu trên URL ?tab= ----- */
export type StatsTab = 'tap-trung' | 'ke-hoach' | 'thoi-quen';
export const STATS_TABS: Array<[StatsTab, string]> = [
  ['tap-trung', 'Tập trung'],
  ['ke-hoach', 'Kế hoạch'],
  ['thoi-quen', 'Thói quen'],
];

/** Tab hiện tại đọc từ ?tab=, mặc định "tap-trung"; đổi tab giữ nguyên các tham số khác (như r). */
export function useStatsTab() {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get('tab');
  const tab: StatsTab = STATS_TABS.some(([k]) => k === raw) ? (raw as StatsTab) : 'tap-trung';
  const setTab = (t: StatsTab) =>
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('tab', t);
        return n;
      },
      { replace: true },
    );
  return [tab, setTab] as const;
}

/** Thanh tab dạng phân đoạn: role tablist, mũi tên trái/phải, Home/End. */
export function StatsTabs({ tab, onTab, className }: { tab: StatsTab; onTab: (t: StatsTab) => void; className: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = STATS_TABS.findIndex(([k]) => k === tab);
    let j = i;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % STATS_TABS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + STATS_TABS.length) % STATS_TABS.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = STATS_TABS.length - 1;
    else return;
    e.preventDefault();
    onTab(STATS_TABS[j][0]);
    refs.current[j]?.focus();
  };
  return (
    <div className={className} role="tablist" aria-label="Nhóm thống kê" onKeyDown={onKey}>
      {STATS_TABS.map(([k, label], i) => (
        <button
          key={k}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          id={`st-tab-${k}`}
          aria-selected={tab === k}
          aria-controls={`st-panel-${k}`}
          tabIndex={tab === k ? 0 : -1}
          className={tab === k ? 'on' : ''}
          onClick={() => onTab(k)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Khung nội dung của một tab; gắn key theo tab để mờ dần vào 200ms khi đổi. */
export function StatsPanel({ tab, className, children }: { tab: StatsTab; className: string; children: ReactNode }) {
  return (
    <div key={tab} className={className} role="tabpanel" id={`st-panel-${tab}`} aria-labelledby={`st-tab-${tab}`}>
      {children}
    </div>
  );
}
