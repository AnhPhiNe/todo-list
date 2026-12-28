import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fmtG, theoViec, type HabitStat, type LabelSlice, type Period } from '../../lib/recap';
import { addDays, fromIso, WEEKDAY_SHORT } from '../../lib/time';
import { mondayOf, streak, weekStates } from '../../lib/habits';
import { toggleHabitDay } from '../../store/habits';
import { useStore } from '../../store/store';
import type { FocusSession } from '../../store/types';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../components/icons';

type ColorOf = (id: string) => string;
type NameOf = (id: string) => string;
const css = (o: Record<string, string | number>) => o as CSSProperties;
const total = (s: LabelSlice[]) => s.reduce((a, x) => a + x.minutes, 0);
/** khúc lớn nhất nằm dưới cùng; khúc trên cùng bo tròn */
const ordered = (s: LabelSlice[], order: string[]) => [...s].sort((a, b) => order.indexOf(a.labelId) - order.indexOf(b.labelId));

export interface ViecCon {
  key: string;
  title: string;
  minutes: number;
}

/**
 * Một dòng thời gian: tên, số phút, thanh dài ngắn. Việc cụ thể nằm trong hộp nhỏ: rê chuột, chạm hoặc Enter thì hiện.
 * Điện thoại không có rê chuột nên hộp bung ngay dưới dòng (CSS).
 */
function Dong({ ten, minutes, max, mau, viec, lo, children }: { ten: string; minutes: number; max: number; mau?: string; viec: ViecCon[]; lo?: boolean; children?: ReactNode }) {
  const [mo, setMo] = useState<'' | 're' | 'ghim'>('');
  const id = useId();
  const them = viec.length - 8;
  return (
    <li
      className={(lo ? 'lo' : '') + (mo ? ' mo' : '')}
      style={mau ? css({ '--c': mau }) : undefined}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setMo((x) => (x === 're' ? '' : x))}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setMo('')}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !mo) return;
        e.stopPropagation();
        setMo('');
      }}
    >
      <button type="button" className="hg" aria-expanded={!!mo} aria-controls={id} onPointerEnter={(e) => e.pointerType === 'mouse' && setMo((x) => x || 're')} onClick={() => setMo((x) => (x === 'ghim' ? '' : 'ghim'))}>
        <b>{ten}</b>
        {!lo && <small>{viec.length} việc</small>}
        <b className="num">{fmtG(minutes)}</b>
        <i aria-hidden="true">
          <u style={{ width: `${Math.min(100, (minutes / Math.max(1, max)) * 100)}%` }} />
        </i>
      </button>
      <ul id={id} className="hop" hidden={!mo}>
        {viec.slice(0, 8).map((v) => (
          <li key={v.key}>
            <span>{v.title || 'Tập trung tự do'}</span>
            <span className="num">{fmtG(v.minutes)}</span>
          </li>
        ))}
        {them > 0 && <li>và {them} việc nữa</li>}
      </ul>
      {children}
    </li>
  );
}

/** Ngày: giờ thật sự đã tập trung cho từng nhãn, nhiều nhất ở trên. `lo` là số phút đã xếp mà chưa làm, để hai loại chung một thước. */
export function NhanNgay({ focus, alloc, lo, colorOf, nameOf, children }: { focus: FocusSession[]; alloc: LabelSlice[]; lo: number; colorOf: ColorOf; nameOf: NameOf; children?: ReactNode }) {
  const max = Math.max(1, lo, ...alloc.map((x) => x.minutes));
  return (
    <ul className="r3Viec">
      {alloc.map((x) => (
        <Dong key={x.labelId} ten={nameOf(x.labelId)} minutes={x.minutes} max={max} mau={colorOf(x.labelId)} viec={theoViec(focus.filter((f) => f.labelId === x.labelId))} />
      ))}
      {children}
    </ul>
  );
}

/** Việc đã tự xếp lịch mà chưa làm: thanh cùng thước với giờ đã tập trung, tên việc ngay dưới, kèm nút sửa. Chỉ nói điều app biết chắc, không gọi là lãng phí. */
export function ChuaLam({ count, minutes, max, viec, action }: { count: number; minutes: number; max: number; viec: ViecCon[]; action?: { label: string; onClick: () => void } }) {
  return (
    <Dong lo ten={`${count} việc đã xếp mà chưa làm`} minutes={minutes} max={max} viec={viec}>
      <div className="chan">
        <p aria-hidden="true">{viec.slice(0, 3).map((v) => v.title).join(', ')}</p>
        {action && (
          <button type="button" className="sua" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
    </Dong>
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
            mục tiêu
            <br />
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
  const lv = (m: number) => (m <= 0 ? 0 : Math.min(4, Math.ceil((m / max) * 4)));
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
        <i className="l4" />
        <span>nhiều</span>
      </div>
    </div>
  );
}

/** Thanh chia theo nhãn + chú thích có số giờ. */
/** `gon`: chỉ chú thích màu, khi biểu đồ phía trên đã chia màu sẵn. */
export function LabelSplit({ alloc, colorOf, nameOf, gon }: { alloc: LabelSlice[]; colorOf: ColorOf; nameOf: NameOf; gon?: boolean }) {
  if (!alloc.length) return null;
  return (
    <>
      {!gon && (
        <div className="r3Split" aria-hidden="true">
          {alloc.map((a) => (
            <i key={a.labelId} style={css({ flex: a.minutes, '--c': colorOf(a.labelId) })} />
          ))}
        </div>
      )}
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
          <li key={n.key} data-k={n.key} className="r3Note">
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
  const aside = p.kind === 'ngay' ? `${met}/${stats.length}` : p.kind === 'tuan' ? `${met}/${stats.length} đạt` : 'ngày đã làm / cần làm';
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
              <HangNgay key={h.id} id={h.id} ten={h.name} met={h.met} mau={c} ngay={p.start} today={today} />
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
                  {h.met ? 'đạt' : ''}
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

/** Một thói quen ở Nhìn lại theo ngày: bấm cả hàng là tích. Bảy chấm và chuỗi ngày tính tới đúng ngày đang xem, giống hộp Thói quen ở Hôm nay. */
function HangNgay({ id, ten, met, mau, ngay, today }: { id: string; ten: string; met: boolean; mau: string; ngay: string; today: string }) {
  const h = useStore((s) => s.data.habits.find((x) => x.id === id));
  const chuoi = h ? streak(h, ngay) : 0;
  return (
    <li className="r3Ngay">
      <button type="button" className={met ? 'on' : ''} style={css({ '--c': mau })} aria-pressed={met} aria-label={`${ten}: ${met ? 'đã làm' : 'chưa làm'}`} disabled={ngay > today} onClick={() => toggleHabitDay(id, ngay, today)}>
        <i className="ck" aria-hidden="true">
          {met && <Icon name="check" />}
        </i>
        <span className="nm">{ten}</span>
        {h && (
          <span className="tuan" aria-hidden="true">
            <span>
              {weekStates(h, mondayOf(ngay), ngay).map((x) => (
                <i key={x.date} className={x.state === 'done' ? 'on' : x.state === 'future' ? 'toi' : x.date === ngay ? 'nay' : ''} />
              ))}
            </span>
            <small>{chuoi ? `${chuoi} ngày liền` : 'chưa có chuỗi'}</small>
          </span>
        )}
      </button>
    </li>
  );
}
