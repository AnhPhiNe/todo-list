import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { DeltaArrow } from '../components/DeltaArrow';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { ProgressRing } from '../components/ProgressRing';
import { streak } from '../lib/habits';
import { weekdayPattern } from '../lib/habitTrends';
import { habitRate, windowDays, type Range } from '../lib/stats';
import { addDays, fmtDayMonth, weekday } from '../lib/time';
import type { Habit, Label } from '../store/types';
import { Flame, WL as WEEKDAY_LONG, WN as WEEKDAY_SHORT } from './habits/parts';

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
 * Tab Thói quen của Thống kê:
 * - Thẻ chính: vòng tỉ lệ + so với kỳ trước | nhịp theo thứ (T2–CN) với nhãn % bám đỉnh cột & sắc vàng cát cho ngày hay lỡ.
 * - Thẻ từng thói quen: thanh sạch (0% không có chấm giả), chuỗi lửa hiện tại, bấm mở thẳng trang Thói quen.
 */
export function StatsHabits({ habits, labels, today, range, rangeName, rate, delta, showTip, hideTip }: Props) {
  const pDays = windowDays(range);
  const pattern = useMemo(() => weekdayPattern(habits, today, pDays), [habits, today, pDays]);
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, -(6 - i))), [today]);
  const rows = useMemo(
    () =>
      habits
        .map((h) => ({
          id: h.id,
          name: h.name,
          color: labels.find((l) => l.id === h.labelId)?.color ?? '#9BF0C6',
          pct: habitRate([h], today, range),
          streak: streak(h, today),
          days7: last7.map((d) => ({ date: d, done: Boolean(h.log[d]), isToday: d === today })),
        }))
        .sort((a, b) => b.pct - a.pct || b.streak - a.streak),
    [habits, labels, today, range, last7],
  );
  const tipAt = (el: HTMLElement, title: string, text: string) => {
    const r = el.getBoundingClientRect();
    showTip(r.left + r.width / 2, r.top - 6, title, text);
  };
  const started = pattern.days.some((d) => d.pct !== null);
  const bestPct = pattern.best !== null ? pattern.days[pattern.best].pct : null;
  const weakPct = pattern.weakest !== null ? pattern.days[pattern.weakest].pct : null;
  const bestCount = bestPct !== null ? pattern.days.filter((d) => d.pct === bestPct).length : 0;
  const weakCount = weakPct !== null ? pattern.days.filter((d) => d.pct === weakPct).length : 0;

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
                Mạnh nhất <b>{bestCount > 1 ? `${bestCount} thứ (${bestPct}%)` : WEEKDAY_LONG[pattern.best]}</b>
                {pattern.weakest !== null && (
                  <>
                    {' · '}hay lỡ <b className="weak">{weakCount > 1 ? `${weakCount} thứ (${weakPct}%)` : WEEKDAY_LONG[pattern.weakest]}</b>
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
                const isBest = bestPct !== null && d.pct === bestPct;
                const isWeak = weakPct !== null && d.pct === weakPct && weakPct !== bestPct;
                const cls = isBest ? 'best' : isWeak ? 'weak' : '';
                const detail = d.slots ? `${d.done}/${d.slots} lượt · ${d.pct}%` : 'Chưa có dữ liệu';
                const fillH = d.pct === null || d.pct === 0 ? 0 : Math.max(8, Math.round(d.pct * 0.82));
                return (
                  <span
                    key={d.weekday}
                    className={'vb ' + cls + (d.pct === null ? ' none' : '')}
                    tabIndex={0}
                    onMouseMove={(e) => tipAt(e.currentTarget, WEEKDAY_LONG[d.weekday], detail)}
                    onFocus={(e) => tipAt(e.currentTarget, WEEKDAY_LONG[d.weekday], detail)}
                    onBlur={hideTip}
                  >
                    <span className="vb-stage">
                      <em>{d.pct === null ? '–' : `${d.pct}%`}</em>
                      <i className={fillH === 0 ? 'empty' : undefined} style={fillH > 0 ? { height: `${fillH}%` } : undefined} />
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
          <div className="sec">
            Từng thói quen
            <span className="hb-list-sub">{range === 7 ? '7 ngày gần nhất · bấm để mở ở trang Thói quen' : 'Bấm để mở ở trang Thói quen'}</span>
          </div>
          <ul className={'hrows' + (rows.length >= 2 ? ' two' : '')}>
            {rows.map((r) => (
              <li key={r.id}>
                <Link className="hr-link" to="/thoi-quen" title={r.name}>
                  <span className="hr-nm">
                    <i style={{ background: r.color }} aria-hidden="true" />
                    <em>{r.name}</em>
                  </span>
                  {range === 7 ? (
                    <span className="hr-dots7" aria-label={`${r.days7.filter((x) => x.done).length} trên 7 ngày gần nhất`}>
                      {r.days7.map((d) => (
                        <span
                          key={d.date}
                          className={d.done ? 'hit' : d.isToday ? 'now' : undefined}
                          style={d.done ? { background: r.color } : undefined}
                          title={`${WEEKDAY_SHORT[weekday(d.date)]} ${fmtDayMonth(d.date)}: ${d.done ? 'Đã làm' : 'Chưa làm'}`}
                        />
                      ))}
                    </span>
                  ) : (
                    <span className="hr-bar" aria-hidden="true">
                      {r.pct > 0 && <i style={{ width: `${r.pct}%`, background: r.color }} />}
                    </span>
                  )}
                  <span className={'hr-sk' + (r.streak === 0 ? ' none' : r.streak >= 7 ? ' hot' : '')} title={`Chuỗi hiện tại: ${r.streak} ngày`}>
                    <Flame dim={r.streak === 0} />
                    {r.streak}
                  </span>
                  <b className={'hr-p' + (r.pct === 0 ? ' zero' : '')}>{r.pct}%</b>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
