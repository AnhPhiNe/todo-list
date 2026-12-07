import { useMemo, type MouseEvent } from 'react';
import { DeltaArrow } from '../components/DeltaArrow';
import { ProgressRing } from '../components/ProgressRing';
import { monthlyRates, weekdayPattern } from '../lib/habitTrends';
import { habitRate, windowDays, type Range } from '../lib/stats';
import type { Habit, Label } from '../store/types';
import { WL as WEEKDAY_LONG, WN as WEEKDAY_SHORT } from './habits/parts';

interface Props {
  habits: Habit[];
  labels: Label[];
  today: string;
  range: Range;
  rangeName: string;
  /** tỉ lệ giữ thói quen trong khoảng xem (0..100) */
  rate: number;
  /** chênh lệch điểm % so với kỳ liền trước, null khi chưa có kỳ trước */
  delta: number | null;
  showTip: (x: number, y: number, title: string, text: string) => void;
  hideTip: () => void;
}

/** Số ngày xét nhịp theo thứ: 7 ngày quá ít (mỗi thứ chỉ một lần) nên dùng 4 tuần. */
const patternDays = (range: Range) => (range === 7 ? 28 : windowDays(range));

/**
 * Tab Thói quen của Thống kê, trả lời "mình có đang tiến bộ không":
 * vòng tỉ lệ + so với kỳ trước, nhịp theo thứ trong tuần, xu hướng 6 tháng, và bảng gọn từng thói quen.
 * Chuỗi ngày và tick nằm ở trang Thói quen nên không lặp lại ở đây.
 */
export function StatsHabits({ habits, labels, today, range, rangeName, rate, delta, showTip, hideTip }: Props) {
  const pDays = patternDays(range);
  const pattern = useMemo(() => weekdayPattern(habits, today, pDays), [habits, today, pDays]);
  const months = useMemo(() => monthlyRates(habits, today, 6), [habits, today]);
  const rows = useMemo(
    () =>
      habits
        .map((h) => ({ id: h.id, name: h.name, color: labels.find((l) => l.id === h.labelId)?.color ?? '#9BF0C6', pct: habitRate([h], today, range) }))
        .sort((a, b) => b.pct - a.pct),
    [habits, labels, today, range],
  );
  const tipAt = (e: MouseEvent<HTMLElement>, title: string, text: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    showTip(r.left + r.width / 2, r.top - 6, title, text);
  };
  const started = pattern.days.some((d) => d.pct !== null);
  const anyMonth = months.some((m) => m.pct !== null);

  return (
    <div className="hb" onMouseLeave={hideTip}>
      <section className="lsec hb-hero" aria-label="Duy trì thói quen">
        <div className="sec">
          Duy trì thói quen<span>{rangeName}</span>
        </div>
        <div className="hb-ring">
          <ProgressRing pct={rate} size={112} stroke={10} color={['#7CE3B0', '#CFFBE4']} label={`Duy trì thói quen ${rate}% trong ${rangeName}`}>
            <span className="hb-big">{rate}%</span>
          </ProgressRing>
          {delta !== null && (
            <span className={'hb-delta' + (delta > 0 ? ' up' : '')}>
              {delta !== 0 && <DeltaArrow up={delta > 0} />}
              {delta === 0 ? 'Giữ nhịp như kỳ trước' : `${Math.abs(delta)}% so với kỳ trước`}
            </span>
          )}
        </div>
      </section>

      <section className="lsec hb-wd" aria-label="Nhịp theo thứ trong tuần">
        <div className="sec">
          Nhịp trong tuần
          {range === 7 ? (
            <span className="fixed" title="Mỗi thứ cần xuất hiện vài lần mới thấy nhịp, nên khi xem 7 ngày biểu đồ này dùng 4 tuần gần nhất">
              4 tuần
            </span>
          ) : (
            <span>{rangeName}</span>
          )}
        </div>
        {!started ? (
          <p className="note">Tick thói quen vài ngày để thấy thứ nào bạn làm tốt nhất.</p>
        ) : (
          <>
            {pattern.best !== null && (
              <p className="hb-line">
                Mạnh nhất <b>{WEEKDAY_LONG[pattern.best]}</b>
                {pattern.weakest !== null && (
                  <>
                    {' · '}hay lỡ <b className="soft">{WEEKDAY_LONG[pattern.weakest]}</b>
                  </>
                )}
              </p>
            )}
            <div className="vbars" role="img" aria-label={pattern.days.map((d) => `${WEEKDAY_LONG[d.weekday]} ${d.pct ?? 0}%`).join(', ')}>
              {pattern.days.map((d) => {
                const cls = d.weekday === pattern.best ? 'best' : d.weekday === pattern.weakest ? 'weak' : '';
                return (
                  <span
                    key={d.weekday}
                    className={'vb ' + cls}
                    onMouseMove={(e) => tipAt(e, WEEKDAY_LONG[d.weekday], d.slots ? `${d.done}/${d.slots} lượt · ${d.pct}%` : 'Chưa có dữ liệu')}
                  >
                    <em>{d.pct === null ? '–' : `${d.pct}%`}</em>
                    <span className="vb-track">
                      <i style={{ height: `${Math.max(3, d.pct ?? 0)}%` }} />
                    </span>
                    <small>{WEEKDAY_SHORT[d.weekday]}</small>
                  </span>
                );
              })}
            </div>
          </>
        )}
      </section>

      <section className="lsec hb-mo" aria-label="Tỉ lệ giữ thói quen theo tháng">
        <div className="sec">
          Theo tháng
          <span className="fixed" title="Biểu đồ này luôn xem 6 tháng gần nhất, không đổi theo 7 ngày / 30 ngày / 3 tháng">
            Luôn 6 tháng
          </span>
        </div>
        {!anyMonth ? (
          <p className="note">Chưa có tháng nào để so.</p>
        ) : (
          <div className="vbars mo" role="img" aria-label={months.map((m) => `Tháng ${m.month}: ${m.pct === null ? 'chưa có' : `${m.pct}%`}`).join(', ')}>
            {months.map((m) => (
              <span
                key={m.key}
                className={'vb' + (m.current ? ' cur' : '') + (m.pct === null ? ' none' : '')}
                onMouseMove={(e) => tipAt(e, `Tháng ${m.month}/${m.year}`, m.pct === null ? 'Chưa có thói quen nào' : `${m.pct}%${m.current ? ' · đang diễn ra' : ''}`)}
              >
                <em>{m.pct === null ? '–' : `${m.pct}%`}</em>
                <span className="vb-track">{m.pct !== null && <i style={{ height: `${Math.max(3, m.pct)}%` }} />}</span>
                <small>Th{m.month}</small>
              </span>
            ))}
          </div>
        )}
      </section>

      {rows.length > 0 && (
        <section className="lsec hb-list" aria-label={`Từng thói quen, ${rangeName}`}>
          <div className="sec">
            Từng thói quen<span>{rangeName}</span>
          </div>
          <ul className="hrows">
            {rows.map((r) => (
              <li key={r.id}>
                <span className="hr-nm">
                  <i style={{ background: r.color }} aria-hidden="true" />
                  <em>{r.name}</em>
                </span>
                <span className="hr-bar" aria-hidden="true">
                  <i style={{ width: `${Math.max(3, r.pct)}%`, background: r.color }} />
                </span>
                <b className="hr-p">{r.pct}%</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
