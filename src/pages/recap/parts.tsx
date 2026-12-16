import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { fmtG, type BarChart } from '../../lib/recap';

export const IC = {
  chev: (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  ),
  next: (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  ),
  cal: (
    <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  ),
  book: (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true">
      <path d="M4 5.5C6.5 4.6 9.5 4.6 12 6c2.5-1.4 5.5-1.4 8-.5v13c-2.5-.9-5.5-.9-8 .5-2.5-1.4-5.5-1.4-8-.5z M12 6v13" />
    </svg>
  ),
};

export const Dot = ({ color }: { color: string }) => <i className="dot" style={{ '--c': color } as CSSProperties} aria-hidden="true" />;

export function SecHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="vSecHd">
      <h2>{title}</h2>
      {aside !== undefined && <span>{aside}</span>}
    </div>
  );
}

export const readOf = (b: BarChart['bars'][number]) => `${b.full} · ${b.ghost ? 'chưa tới' : b.value ? fmtG(b.value) : 'chưa có phiên'}`;

interface BarsProps {
  chart: BarChart;
  sel: number;
  onSel: (i: number) => void;
  /** nhiều cột mảnh (30 ngày, 12 tuần): kéo ngón tay để đọc */
  dense?: boolean;
  /** nhãn trục thưa: chỉ hiện mỗi `step` cột */
  step?: number;
}

/** Biểu đồ cột mảnh: ngày hiện tại màu nhấn, vạch chỉ tiêu nét đứt, chạm cột đọc giá trị. */
export function Bars({ chart, sel, onSel, dense, step = 1 }: BarsProps) {
  const n = chart.bars.length;
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (!dense) return;
    const bars = e.currentTarget.querySelector('.vBars');
    if (!bars) return;
    const r = bars.getBoundingClientRect();
    if (!r.width) return;
    const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)));
    if (i !== sel) onSel(i);
  };
  return (
    <div className={'vChart' + (dense ? ' dense' : '')}>
      <div className="vPlot" onPointerMove={pick} onPointerDown={pick}>
        <div className="vBars" role="group" aria-label={chart.title} style={{ '--n': n } as CSSProperties}>
          {chart.bars.map((b, i) => (
            <button
              key={b.from}
              type="button"
              aria-pressed={i === sel}
              aria-label={readOf(b)}
              className={(b.now ? 'now ' : '') + (b.ghost ? 'fut' : '')}
              onClick={() => onSel(i)}
            >
              <i style={{ height: `${Math.min(100, b.ghost ? 14 : (b.value / chart.max) * 100)}%` }} />
            </button>
          ))}
          <div className="vTgt" style={{ bottom: `${Math.min(100, (chart.target / chart.max) * 100)}%` }}>
            <span>{chart.targetLabel}</span>
          </div>
        </div>
      </div>
      <div className="vDays" style={{ '--n': n } as CSSProperties} aria-hidden="true">
        {chart.bars.map((b, i) => (
          <span key={b.from} className={b.now ? 'now' : ''}>
            {i === n - 1 || (i % step === 0 && n - 1 - i >= Math.ceil(step / 2)) ? b.label : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
