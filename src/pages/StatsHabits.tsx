import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { streak } from '../lib/habits';
import { weekdayPattern } from '../lib/habitTrends';
import type { HabitStat, Period } from '../lib/recap';
import type { Habit } from '../store/types';
import { IC, SecHead } from './recap/parts';
import { WL as WEEKDAY_LONG, WN as WEEKDAY_SHORT } from './habits/parts';

const DAY_HEAD = ['2', '3', '4', '5', '6', '7', 'CN'];

/** Mục "Thói quen" của Nhìn lại: ngày = đã làm/chưa; tuần = hàng 7 chấm + số đạt; tháng = thanh mảnh + phần trăm. */
export function HabitSection({ stats, p }: { stats: HabitStat[]; p: Period }) {
  const met = stats.filter((s) => s.met).length;
  if (!stats.length) {
    return (
      <section className="vSec">
        <SecHead title="Thói quen" />
        <p className="vOk">Chưa có thói quen nào.</p>
        <Link className="vLink" to="/thoi-quen">
          Tạo thói quen
          {IC.next}
        </Link>
      </section>
    );
  }
  if (p.kind === 'ngay') {
    return (
      <section className="vSec">
        <SecHead title={p.off === 0 ? 'Thói quen hôm nay' : 'Thói quen hôm đó'} aside={`${met}/${stats.length}`} />
        <ul className="vRows">
          {stats.map((h) => (
            <li key={h.id}>
              <div className="vRow">
                <span className="tx">
                  <b style={{ fontWeight: 500 }}>{h.name}</b>
                </span>
                <span className={'rt' + (h.met ? ' k' : '')}>{h.met ? 'đã làm' : 'chưa'}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  if (p.kind === 'thang') {
    return (
      <section className="vSec">
        <SecHead title="Thói quen trong tháng" aside={`${met}/${stats.length} đạt`} />
        {stats.map((h) => (
          <div className="vHab m" key={h.id}>
            <span className="nm">{h.name}</span>
            <span className="pc" role="img" aria-label={`${h.name}: ${h.pct}%`}>
              <i style={{ width: `${h.pct}%` }} />
            </span>
            <span className="v num">{h.pct}%</span>
          </div>
        ))}
      </section>
    );
  }
  return (
    <section className="vSec">
      <SecHead title="Thói quen trong tuần" aside={`${met}/${stats.length} đạt`} />
      <div className="vHab hd" aria-hidden="true">
        <span />
        <span className="ds">
          {DAY_HEAD.map((w) => (
            <i key={w}>{w}</i>
          ))}
        </span>
        <span />
      </div>
      {stats.map((h) => (
        <div className="vHab" key={h.id}>
          <span className="nm">{h.name}</span>
          <span className="ds" role="img" aria-label={`${h.name}: ${h.n} ngày, cần ${h.need}`}>
            {h.days.map((x, i) => (
              <i key={i} className={x ? 'on' : x === null ? 'fut' : ''} />
            ))}
          </span>
          <span className={'v num' + (h.met ? ' met' : '')}>
            {h.n}/{h.need}
          </span>
        </div>
      ))}
    </section>
  );
}

/** Trong mục gập: nhịp theo thứ, chuỗi từng thói quen, liên kết sang trang Thói quen. */
export function HabitDetail({ habits, stats, p, today }: { habits: Habit[]; stats: HabitStat[]; p: Period; today: string }) {
  const pattern = useMemo(() => weekdayPattern(habits, p.through, Math.max(1, p.daysThrough)), [habits, p.through, p.daysThrough]);
  const started = pattern.days.some((d) => d.pct !== null);
  const bestPct = pattern.best !== null ? pattern.days[pattern.best].pct : null;
  const weakPct = pattern.weakest !== null ? pattern.days[pattern.weakest].pct : null;
  const byId = useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);
  if (!habits.length) return null;
  return (
    <>
      {started && (
        <div>
          <p className="vSub">Thói quen theo thứ trong tuần</p>
          <div className="vWd" role="img" aria-label={pattern.days.map((d) => `${WEEKDAY_LONG[d.weekday]} ${d.pct ?? 0}%`).join(', ')}>
            {pattern.days.map((d) => (
              <div key={d.weekday} className={d.pct !== null && d.pct === bestPct ? 'best' : d.pct !== null && d.pct === weakPct && weakPct !== bestPct ? 'weak' : ''}>
                <b className="num">{d.pct === null ? '–' : `${d.pct}%`}</b>
                {WEEKDAY_SHORT[d.weekday]}
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="vSub">Chuỗi hiện tại từng thói quen</p>
        {stats.map((s) => {
          const h = byId.get(s.id);
          const n = h ? streak(h, today) : 0;
          return (
            <div className="vKv" key={s.id}>
              <span>
                <span>{s.name}</span>
              </span>
              <b className="num">{n ? `${n} ngày` : 'chưa có'}</b>
            </div>
          );
        })}
        <Link className="vLink" to="/thoi-quen">
          Mở trang Thói quen
          {IC.next}
        </Link>
      </div>
    </>
  );
}
