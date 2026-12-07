import { useMemo, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { DeltaArrow } from '../components/DeltaArrow';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { ProgressRing } from '../components/ProgressRing';
import { weekdayPattern } from '../lib/habitTrends';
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

/**
 * Tab Thói quen của Thống kê, trả lời "mình có đang tiến bộ không" trong đúng khoảng đang chọn ở góc phải:
 * một thẻ chính (vòng tỉ lệ + so với kỳ trước | nhịp theo thứ trong tuần) và một thẻ từng thói quen.
 * Không gắn nhãn khoảng thời gian riêng cho từng thẻ: bộ chọn 7 ngày / 30 ngày / 3 tháng đã nói điều đó.
 */
export function StatsHabits({ habits, labels, today, range, rangeName, rate, delta, showTip, hideTip }: Props) {
  const pDays = windowDays(range);
  const pattern = useMemo(() => weekdayPattern(habits, today, pDays), [habits, today, pDays]);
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

  if (habits.length === 0) {
    return (
      <div className="hb">
        <section className="lsec hb-empty">
          <EmptyState
            art="habit"
            title="Chưa có thói quen nào để thống kê"
            description="Tạo một thói quen nhỏ, tick vài ngày là thấy nhịp của bạn ở đây."
            action={
              <Link className="b w" to="/thoi-quen">
                <Icon name="plus" />
                Tạo thói quen
              </Link>
            }
          />
        </section>
      </div>
    );
  }

  return (
    <div className="hb" onMouseLeave={hideTip}>
      <section className="lsec hb-main" aria-label={`Duy trì thói quen, ${rangeName}`}>
        <div className="hb-hero">
          <div className="sec">Duy trì thói quen</div>
          <div className="hb-ring">
            <ProgressRing pct={rate} size={132} stroke={11} color={['#7CE3B0', '#CFFBE4']} label={`Duy trì thói quen ${rate}% trong ${rangeName}`}>
              <span className="hb-big">{rate}%</span>
            </ProgressRing>
            {delta !== null && (
              <span className={'hb-delta' + (delta > 0 ? ' up' : '')}>
                {delta !== 0 && <DeltaArrow up={delta > 0} />}
                {delta === 0 ? 'Giữ nhịp như kỳ trước' : `${Math.abs(delta)}% so với kỳ trước`}
              </span>
            )}
          </div>
        </div>

        <div className="hb-wd">
          <div className="sec">
            Nhịp trong tuần
            {started && pattern.best !== null && (
              <span className="hb-line">
                Mạnh nhất <b>{WEEKDAY_LONG[pattern.best]}</b>
                {pattern.weakest !== null && (
                  <>
                    {' · '}hay lỡ <b className="soft">{WEEKDAY_LONG[pattern.weakest]}</b>
                  </>
                )}
              </span>
            )}
          </div>
          {!started ? (
            <p className="note">Tick thói quen vài ngày để thấy thứ nào bạn làm tốt nhất.</p>
          ) : (
            <div className="vbars" role="img" aria-label={pattern.days.map((d) => `${WEEKDAY_LONG[d.weekday]} ${d.pct ?? 0}%`).join(', ')}>
              {pattern.days.map((d) => {
                const cls = d.weekday === pattern.best ? 'best' : d.weekday === pattern.weakest ? 'weak' : '';
                return (
                  <span
                    key={d.weekday}
                    className={'vb ' + cls + (d.pct === null ? ' none' : '')}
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
          )}
        </div>
      </section>

      {rows.length > 0 && (
        <section className="lsec hb-list" aria-label={`Từng thói quen, ${rangeName}`}>
          <div className="sec">Từng thói quen</div>
          <ul className={'hrows' + (rows.length > 6 ? ' two' : '')}>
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
