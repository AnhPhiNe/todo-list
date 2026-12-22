import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fmtG, HOUR_COUNT, HOUR_FIRST, type HabitStat, type LabelSlice, type Period } from '../../lib/recap';
import { addDays, fromIso, WEEKDAY_SHORT } from '../../lib/time';
import { toggleHabitDay } from '../../store/habits';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../components/icons';

type ColorOf = (id: string) => string;
type NameOf = (id: string) => string;
const css = (o: Record<string, string | number>) => o as CSSProperties;
const total = (s: LabelSlice[]) => s.reduce((a, x) => a + x.minutes, 0);
/** khúc lớn nhất nằm dưới cùng; khúc trên cùng bo tròn */
const ordered = (s: LabelSlice[], order: string[]) => [...s].sort((a, b) => order.indexOf(a.labelId) - order.indexOf(b.labelId));

/** Ngày: 18 cột theo giờ 6g–23g, cao theo phút trong giờ đó, chia màu theo nhãn. */
export function HourCols({ hours, order, colorOf, nowHour }: { hours: LabelSlice[][]; order: string[]; colorOf: ColorOf; nowHour: number | null }) {
  const PX = 96; // 60 phút
  return (
    <div className="r3Hours">
      <div className="r3Hrs" role="img" aria-label={hours.map((h, i) => (total(h) ? `${HOUR_FIRST + i} giờ: ${fmtG(total(h))}` : '')).filter(Boolean).join(', ') || 'Chưa có phiên tập trung'}>
        {hours.map((h, i) => {
          const hr = HOUR_FIRST + i;
          const t = total(h);
          const cls = ['h', t ? '' : 'e', nowHour !== null && hr > nowHour ? 'fut' : '', hr === nowHour ? 'now' : ''].filter(Boolean).join(' ');
          return (
            <span key={hr} className={cls}>
              {t > 0 && (
                <>
                  <b className="num" style={{ bottom: Math.round((t / 60) * PX) + 4 }}>
                    {fmtG(t)}
                  </b>
                  <span className="stk">
                    {ordered(h, order).map((x) => (
                      <i key={x.labelId} style={css({ height: Math.max(3, Math.round((x.minutes / 60) * PX)), '--c': colorOf(x.labelId) })} />
                    ))}
                  </span>
                </>
              )}
            </span>
          );
        })}
      </div>
      <div className="r3Hx" aria-hidden="true">
        {[6, 9, 12, 15, 18, 21].map((h) => (
          <span key={h} className={nowHour !== null && h <= nowHour && nowHour < h + 3 ? 'nw' : ''}>
            {h}h
          </span>
        ))}
      </div>
    </div>
  );
}

/** Tuần: 7 cột chồng theo nhãn, số giờ trên đầu, đường mục tiêu; ngày chưa tới là một chấm. */
export function WeekStack({ days, order, colorOf, goal, today }: { days: Array<{ date: string; slices: LabelSlice[] }>; order: string[]; colorOf: ColorOf; goal: number; today: string }) {
  const H = 104; // chừa chỗ cho số giờ trên đầu cột
  const top = Math.max(goal, ...days.map((d) => total(d.slices)), 60);
  const scale = H / (top * 1.05);
  const peak = Math.max(...days.filter((d) => d.date <= today).map((d) => total(d.slices)), 0);
  return (
    <div className="r3Week">
      <div className="r3Bars">
        <div className="goal" style={{ bottom: Math.round(goal * scale) }}>
          <span>
            <span className="r3HideM">mục tiêu </span>
            {fmtG(goal)}
          </span>
        </div>
        {days.map((d, i) => {
          const t = total(d.slices);
          const fut = d.date > today;
          return (
            <div key={d.date} className={'c' + (fut ? ' fut' : '') + (d.date === today ? ' td' : '') + (t > 0 && t === peak ? ' mx' : '')} aria-label={`${WEEKDAY_SHORT[i]}: ${fut ? 'chưa tới' : t ? fmtG(t) : 'chưa có phiên'}`} role="img">
              {!fut && t > 0 && <b className="num">{fmtG(t)}</b>}
              {!fut && t > 0 && (
                <span className="stk">
                  {ordered(d.slices, order).map((x) => (
                    <i key={x.labelId} style={css({ height: Math.max(3, Math.round(x.minutes * scale)), '--c': colorOf(x.labelId) })} />
                  ))}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="r3Wx" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.date} className={d.date === today ? 'on' : ''}>
            {WEEKDAY_SHORT[i]}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Tháng: lịch nhiệt, ô càng đậm càng nhiều giờ tập trung; hôm nay có viền. */
export function MonthHeat({ p, minutes, today }: { p: Period; minutes: Map<string, number>; today: string }) {
  const lead = (fromIso(p.start).getDay() + 6) % 7;
  const max = Math.max(60, ...minutes.values());
  const lv = (m: number) => (m <= 0 ? 0 : m < max * 0.34 ? 1 : m < max * 0.67 ? 2 : 3);
  const cells: ReactNode[] = [];
  for (let i = 0; i < lead; i++) cells.push(<span key={`x${i}`} className="d x" />);
  for (let i = 0; i < p.days; i++) {
    const d = addDays(p.start, i);
    const m = minutes.get(d) ?? 0;
    const fut = d > today;
    cells.push(
      <span key={d} className={'d ' + (fut ? 'fut' : `l${lv(m)}`) + (d === today ? ' td' : '')} title={fut ? undefined : `${i + 1}: ${m ? fmtG(m) : 'chưa có phiên'}`}>
        {i + 1}
      </span>,
    );
  }
  return (
    <div className="r3Month">
      <div className="r3Cal" role="img" aria-label={`Giờ tập trung từng ngày trong ${p.sub}`}>
        {WEEKDAY_SHORT.map((w) => (
          <span key={w} className="h">
            {w}
          </span>
        ))}
        {cells}
      </div>
      <div className="r3Scale" aria-hidden="true">
        <span>ít</span>
        <i />
        <i className="l1" />
        <i className="l2" />
        <i className="l3" />
        <span>nhiều</span>
      </div>
    </div>
  );
}

/** Thanh chia theo nhãn + chú thích có số giờ. */
export function LabelSplit({ alloc, colorOf, nameOf }: { alloc: LabelSlice[]; colorOf: ColorOf; nameOf: NameOf }) {
  if (!alloc.length) return null;
  return (
    <>
      <div className="r3Split" aria-hidden="true">
        {alloc.map((a) => (
          <i key={a.labelId} style={css({ flex: a.minutes, '--c': colorOf(a.labelId) })} />
        ))}
      </div>
      <ul className="r3Legend">
        {alloc.map((a) => (
          <li key={a.labelId} style={css({ '--c': colorOf(a.labelId) })}>
            {nameOf(a.labelId)} <b className="num">{fmtG(a.minutes)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

export interface Note {
  key: string;
  icon: IconName;
  color: string;
  title: string;
  sub?: string;
  action?: { label: string; to?: string; onClick?: () => void };
}

export function Notes({ notes }: { notes: Note[] }) {
  if (!notes.length) return null;
  return (
    <section className="vSec">
      <div className="vSecHd">
        <h2>Đáng chú ý</h2>
      </div>
      <ul className="r3Notes">
        {notes.map((n) => (
          <li key={n.key} className="r3Note">
            <span className="ic" style={css({ '--c': n.color })}>
              <Icon name={n.icon} />
            </span>
            <span className="tx">
              <b>{n.title}</b>
              {n.sub && <span>{n.sub}</span>}
            </span>
            {n.action &&
              (n.action.to ? (
                <Link className="go" to={n.action.to}>
                  {n.action.label}
                </Link>
              ) : (
                <button type="button" className="go" onClick={n.action.onClick}>
                  {n.action.label}
                </button>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Thói quen: ngày = vòng tích (chạm được), tuần = 7 chấm + đúng nhịp/thiếu, tháng = thanh + số ngày. */
export function Habits3({ stats, p, today, colorOf, labelOf }: { stats: HabitStat[]; p: Period; today: string; colorOf: ColorOf; labelOf: (h: HabitStat) => string }) {
  if (!stats.length) {
    return (
      <section className="vSec">
        <div className="vSecHd">
          <h2>Thói quen</h2>
        </div>
        <p className="vOk">Chưa có thói quen nào.</p>
        <Link className="vLink" to="/thoi-quen">
          Tạo thói quen
        </Link>
      </section>
    );
  }
  const met = stats.filter((s) => s.met).length;
  const title = p.kind === 'ngay' ? (p.off === 0 ? 'Thói quen hôm nay' : 'Thói quen hôm đó') : p.kind === 'tuan' ? (p.isCurrent ? 'Thói quen tuần này' : 'Thói quen tuần đó') : p.isCurrent ? 'Thói quen tháng này' : 'Thói quen tháng đó';
  const aside = p.kind === 'ngay' ? `${met}/${stats.length}` : p.kind === 'tuan' ? `${met}/${stats.length} đúng nhịp` : 'ngày đã làm / cần làm';
  return (
    <section className="vSec">
      <div className="vSecHd">
        <h2>{title}</h2>
        <span className={p.kind === 'thang' ? 'r3HideM' : ''}>{aside}</span>
      </div>
      <ul className="r3Habs">
        {stats.map((h) => {
          const c = colorOf(labelOf(h));
          if (p.kind === 'ngay') {
            return (
              <li key={h.id} className="r3Hab">
                <span className="nm">{h.name}</span>
                <button
                  type="button"
                  className={'chk' + (h.met ? ' on' : '')}
                  style={css({ '--c': c })}
                  aria-pressed={h.met}
                  aria-label={`${h.name}: ${h.met ? 'đã làm' : 'chưa làm'}`}
                  disabled={p.start > today}
                  onClick={() => toggleHabitDay(h.id, p.start, today)}
                >
                  {h.met && (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </button>
              </li>
            );
          }
          if (p.kind === 'tuan') {
            const left = Math.max(0, h.need - h.n);
            return (
              <li key={h.id} className="r3Hab">
                <span className="nm">{h.name}</span>
                <span className="dots" role="img" aria-label={`${h.name}: ${h.n}/${h.need} buổi`}>
                  {h.days.map((x, i) => (
                    <i key={i} className={x ? 'on' : x === null ? 'fut' : addDays(p.start, i) === today ? 'td' : ''} style={css({ '--c': c })} />
                  ))}
                </span>
                <span className={'st' + (h.met ? ' ok' : '')}>
                  {h.met ? 'đúng nhịp' : ''}
                  {!h.met && <span className="sr-only">thiếu {left} buổi</span>}
                </span>
              </li>
            );
          }
          const want = h.want ?? 1;
          return (
            <li key={h.id} className="r3Hab">
              <span className="nm">{h.name}</span>
              <span className="mbar" aria-hidden="true">
                <i style={css({ width: `${Math.min(100, Math.round((h.n / want) * 100))}%`, '--c': c })} />
              </span>
              <span className="st num" aria-label={`${h.n} trên ${want} ngày`}>
                {h.n}/{want}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
