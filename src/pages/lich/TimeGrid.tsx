import { Fragment, memo, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from '../../components/Icon';
import { CoGap } from '../../components/UuTien';
import { EvTip } from './EvTip';
import { layoutLanesMin } from './lanes';
import { CAP, type Ev } from '../../lib/calendar';
import { dayLoad } from '../../lib/lichModel';
import { fmtClock, fmtDuration, fmtDurationShort, fromIso, WEEKDAY_SHORT, weekday, type IsoDate } from '../../lib/time';
import { ppmOf, type Lich } from './useLich';

const endClock = (m: number) => (m >= 1440 ? '24:00' : fmtClock(m));
/** "5 giờ 15 phút", "2 giờ", "45 phút" */
const durFull = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} giờ${r ? ` ${r} phút` : ''}` : `${r} phút`;
};
const wk = (d: IsoDate) => WEEKDAY_SHORT[weekday(d)];

interface Props {
  L: Lich;
  /** id việc đang được nhấc lên (đang kéo) */
  liftId: string | null;
}

/** Ngày không còn ô ngày lẻ loi (ngày đã ở tiêu đề): thay bằng dải sức chứa của ngày đó. */
function DaySummary({ L, date }: { L: Lich; date: IsoDate }) {
  const { td, now, evsOn, api } = L;
  const load = dayLoad(evsOn(date), date, td, now);
  const free = L.freeGapsOn(date).reduce((n, g) => n + g.end - g.start, 0);
  const over = load > CAP;
  // sức chứa ngày nằm ở dòng phụ dưới tiêu đề; dải này chỉ hiện khi quá sức (để bấm Nhẹ bớt)
  if (!over) return null;
  return (
    <div className={'gHead dSum' + (over ? ' over' : '')} data-testid="day-summary">
      <div className="gutter" />
      <div className="dSumIn">
        <p>
          <b>{load ? `Đã xếp ${durFull(load)}` : 'Chưa xếp việc nào'}</b>
          <span> trên {durFull(CAP)}</span>
          {!over && free > 0 && (
            <>
              <span className="dot">·</span>
              <span>
                còn trống {durFull(free)}
                {date === td ? ' tới 22:00' : ''}
              </span>
            </>
          )}
        </p>
        {over && (
          <button type="button" className="overTag" onClick={() => api.setSheet({ k: 'lighten', date })}>
            Quá sức {fmtDurationShort(load - CAP)} · Nhẹ bớt
          </button>
        )}
      </div>
    </div>
  );
}

type Laid = ReturnType<typeof layoutLanesMin>[number] & { hep?: boolean };

/** Từ ba việc trùng giờ: làn đầu đủ rộng để đọc tên, các việc còn lại gộp theo từng khoảng giờ liền nhau ở bên phải. */
function gopLan(all: Laid[]): { laid: Laid[]; gop: Array<{ start: number; end: number; n: number }> } {
  const laid: Laid[] = [];
  const gop: Array<{ start: number; end: number; n: number }> = [];
  const du: Laid[] = [];
  for (const x of all) {
    if (x.lanes <= 2) laid.push(x);
    else if (x.lane === 0) laid.push({ ...x, lanes: 1, hep: true });
    else du.push(x);
  }
  for (const x of du.sort((p, q) => p.ev.start - q.ev.start)) {
    const { start } = x.ev;
    const end = start + Math.max(x.ev.duration, 30);
    const last = gop.at(-1);
    if (last && start < last.end) {
      last.end = Math.max(last.end, end);
      last.n++;
    } else gop.push({ start, end, n: 1 });
  }
  return { laid, gop };
}

function TimeGridBase({ L, liftId }: Props) {
  const { view, mobile, days, td, now, selId, api, evsOn, labelOf, tasksById, begin, movedRef, tray, keyMove } = L;
  const k = ppmOf(view, mobile);
  const a = 0;
  const b = 1440;
  const H = (b - a) * k;
  const hours: number[] = [];
  for (let h = Math.ceil(a / 60); h < b / 60; h++) hours.push(h);
  const showNow = days.includes(td) && now >= a && now <= b;
  const compactHead = mobile && (view === 'd' || view === '3');

  const startDrag = (e: PointerEvent, item: Parameters<typeof begin>[1]) => begin(e, item);

  const onEvDown = (e: PointerEvent<HTMLElement>, ev: Ev) => {
    if (ev.done || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.rz')) return;
    const r = e.currentTarget.getBoundingClientRect();
    startDrag(e, { k: 'mv', id: ev.id, grab: (e.clientY - r.top) / k });
  };
  const onKey = (e: KeyboardEvent<HTMLElement>, ev: Ev) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      api.openDetail(ev.id);
      return;
    }
    if (ev.done) return;
    if (keyMove(e, ev.id)) e.preventDefault();
  };

  return (
    <div className={'g' + view + ' n' + days.length + (compactHead ? ' headless' : '')} data-testid="grid">
      {!mobile && <EvTip />}
      {view === 'd' && !mobile ? (
        <DaySummary L={L} date={days[0]} />
      ) : (
      <div className="gHead">
        <div className="gutter" />
        {days.map((d) => {
          const evs = evsOn(d);
          const load = dayLoad(evs, d, td, now);
          const over = load > CAP;
          return (
            <div
              key={d}
              className={'dHead' + (d === td ? ' isToday' : '') + (d < td ? ' past' : '')}
              title={`Đã xếp ${fmtDuration(load)} / ${fmtDuration(CAP)}`}
            >
              <button
                type="button"
                className="dName"
                aria-label={`Xem ngày ${wk(d)} ${fromIso(d).getDate()}/${fromIso(d).getMonth() + 1}${d === td ? ', hôm nay' : ''}`}
                aria-current={d === td ? 'date' : undefined}
                onClick={() => api.goDay(d, 'd')}
              >
                <small>{wk(d)}</small>
                <b>{fromIso(d).getDate()}</b>
              </button>
              {over ? (
                <button type="button" className="overTag" aria-label={`Đã xếp ${fmtDuration(load)}, quá sức chứa ${fmtDuration(CAP)}. Nhẹ bớt`} onClick={() => api.setSheet({ k: 'lighten', date: d })}>
                  Quá sức · {fmtDurationShort(load)}
                </button>
              ) : (
                load > 0 && <span className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (load / CAP) * 100)}%` }} /></span>
              )}
            </div>
          );
        })}
      </div>
      )}
      <div className="gScroll">
        {days.every((d) => evsOn(d).length === 0) && (
          <div className="gHint" aria-hidden="true">
            <p>
              <Icon name="plus" />
              Chạm vào giờ bất kỳ để thêm việc
            </p>
          </div>
        )}
        <div className="gBody" style={{ height: H }}>
          <div className="gutter">
            {hours.map((h) => (
              <span key={h} className={days.includes(td) && Math.abs(h * 60 - now) < 20 ? 'hide' : undefined} style={{ top: (h * 60 - a) * k }}>
                {h}:00
              </span>
            ))}
            {showNow && (
              <b className="nowTag" style={{ top: (now - a) * k }}>
                {fmtClock(now)}
              </b>
            )}
          </div>
          {days.map((d) => {
            const list = evsOn(d).filter((e) => e.start + e.duration > a && e.start < b);
            const xepLan = layoutLanesMin(list);
            // cột ngày hẹp mà nhiều việc trùng giờ: việc đầu hiện đủ, phần còn lại gộp thành "+N việc"
            const { laid, gop } = days.length > 1 ? gopLan(xepLan) : { laid: xepLan as Laid[], gop: [] };
            return (
              <div
                key={d}
                className={'col' + (d === td ? ' isToday' : '') + (d < td ? ' past' : '')}
                data-day={d}
                data-from={a}
                data-ppm={k}
                style={{ ['--hour' as string]: `${60 * k}px`, ['--off' as string]: `${(Math.ceil(a / 60) * 60 - a) * k}px` }}
                onPointerDown={(e) => {
                  const t = e.target as HTMLElement;
                  if (t.closest('.ev') || e.button !== 0) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  const m = a + (e.clientY - r.top) / k;
                  startDrag(e, { k: 'new', date: d, s0: Math.max(0, Math.min(1425, Math.round((m - 7) / 15) * 15)) });
                }}
                onClick={(e) => {
                  const t = e.target as HTMLElement;
                  if (movedRef.current || t.closest('.ev') || t.closest('button')) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  const m = Math.max(0, Math.min(1425, Math.floor((a + (e.clientY - r.top) / k) / 15) * 15));
                  const fr = L.freeAtOn(d, m);
                  if (fr) api.setSheet({ k: 'free', date: d, s: fr.start, e: fr.end });
                  else api.openAdd(d, m);
                }}
                onPointerMove={(e) => {
                  const bar = e.currentTarget.querySelector<HTMLElement>('.hbar');
                  if (!bar) return;
                  const t = e.target as HTMLElement;
                  if (e.pointerType !== 'mouse' || t.closest('.ev') || t.closest('button')) {
                    bar.style.display = 'none';
                    return;
                  }
                  const r = e.currentTarget.getBoundingClientRect();
                  const m = Math.max(0, Math.min(1425, Math.floor((a + (e.clientY - r.top) / k) / 15) * 15));
                  bar.style.display = 'block';
                  bar.style.top = `${(m - a) * k}px`;
                  bar.textContent = `+ ${fmtClock(m)}`;
                }}
                onPointerLeave={(e) => {
                  const bar = e.currentTarget.querySelector<HTMLElement>('.hbar');
                  if (bar) bar.style.display = 'none';
                }}
              >
                <div className="hbar" aria-hidden="true" />
                {laid.map(({ ev, lane, lanes, hep }) => {
                  const task = tasksById.get(ev.id);
                  const clashing = !ev.done && L.blockedOn(d).some((o) => o.id !== ev.id && !o.done && o.start < ev.start + ev.duration && ev.start < o.start + o.duration);
                  const missed = L.isMissedEv(ev);
                  const liveNow = L.isLive(ev);
                  const gap = !ev.done && Boolean(task?.urgent);
                  const top = (Math.max(ev.start, a) - a) * k;
                  // quãng tới việc kế tiếp (px): khối thấp được nới tối thiểu 22px cho dễ đọc, nhưng không chồm lên việc sát ngay dưới
                  const toiKe = Math.min(b - ev.start, ...list.filter((o) => o.id !== ev.id && o.start >= ev.start + ev.duration).map((o) => o.start - ev.start)) * k;
                  const ht = Math.max(Math.min(22, toiKe - 1.5), (Math.min(ev.start + ev.duration, b) - Math.max(ev.start, a)) * k - 3);
                  const cls =
                    'ev' + (ev.done ? ' done' : '') + (clashing ? ' clash' : '') + (missed ? ' missed' : '') + (liveNow ? ' live' : '') + (task?.repeatSeriesId ? ' rep' : '') +
                    (selId === ev.id ? ' sel' : '') + (ht < 40 ? ' short' : '') + (ht < 30 ? ' tiny' : '') + (ht >= 40 && ht < 66 ? ' snug' : '') + (lanes > 1 ? ' lane' : '') + (hep ? ' hep' : '') + (liftId === ev.id ? ' lifting' : '');
                  const cho = { left: `calc(${(lane / lanes) * 100}% + 3px)`, width: hep ? 'calc(62% - 6px)' : `calc(${100 / lanes}% - 6px)` };
                  /** kéo mép dưới để đổi độ dài; `lech` là quãng từ ngón tay tới giờ kết thúc thật */
                  const keoMep = (e: PointerEvent<HTMLElement>) => {
                    e.stopPropagation();
                    if (e.button === 0) startDrag(e, { k: 'rz', id: ev.id, lech: ev.start + ev.duration - a - (e.clientY - e.currentTarget.closest('.col')!.getBoundingClientRect().top) / k });
                  };
                  // khối thấp (việc 15 phút) không đủ chỗ đặt tay nắm bên trong: cho nó thò xuống dưới mép, nhưng không lấn sang việc kế tiếp
                  const duoi = top + ht;
                  const ho = Math.max(0, Math.min(15, toiKe - ht));
                  return (
                    <Fragment key={ev.id}>
                    <div
                      className={cls}
                      tabIndex={0}
                      role="button"
                      data-id={ev.id}
                      aria-label={`${ev.title}, ${fmtClock(ev.start)} đến ${endClock(ev.start + ev.duration)}${gap ? ', gấp' : ''}${clashing ? ', trùng giờ' : ''}${missed ? ', bị lỡ' : ''}. Mũi tên để dời, Enter để mở`}
                      style={{ ['--c' as string]: labelOf(ev.labelId).color, top, height: ht, ...cho }}
                      onPointerDown={(e) => onEvDown(e, ev)}
                      onClick={() => {
                        if (movedRef.current) return;
                        api.openDetail(ev.id);
                      }}
                      onDoubleClick={(e) => {
                        if ((e.target as HTMLElement).closest('.rz')) return;
                        api.setSheet({ k: 'edit', id: ev.id });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        api.openDetail(ev.id);
                      }}
                      onKeyDown={(e) => onKey(e, ev)}
                    >
                      <b>
                        {ev.done && <Icon name="check" />}
                        {gap && <CoGap />}
                        {ev.title}
                      </b>
                      <small>
                        <span className="tt">
                          {fmtClock(ev.start)}
                          <span className="te">–{endClock(ev.start + ev.duration)}</span>
                        </span>
                        {task?.repeatSeriesId && <Icon name="repeat" />}
                        {gap && <em className="flag">Gấp</em>}
                        {clashing ? <em className="flag">Trùng giờ</em> : missed ? <em className="flag miss">Bị lỡ</em> : null}
                      </small>
                      {lanes > 1 && <span className="plus" aria-hidden="true">+{lanes - 1}</span>}
                      {!ev.done && ht >= 34 && (
                        <span
                          className="rz"
                          aria-hidden="true"
                          title="Kéo để đổi thời lượng"
                          onPointerDown={keoMep}
                        />
                      )}
                    </div>
                    {!ev.done && ht < 34 && (
                      <span
                        className="rzThap"
                        aria-hidden="true"
                        title="Kéo để đổi thời lượng"
                        data-rz={ev.id}
                        style={{ top: duoi, ...cho, ['--ho' as string]: `${ho}px` }}
                      >
                        <i
                          onPointerDown={keoMep}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!movedRef.current) api.openDetail(ev.id);
                          }}
                        />
                      </span>
                    )}
                    </Fragment>
                  );
                })}
                {gop.map((g) => (
                  <button
                    key={`gop${g.start}`}
                    type="button"
                    className="evGop"
                    style={{ top: (Math.max(g.start, a) - a) * k, height: Math.max(22, (Math.min(g.end, b) - Math.max(g.start, a)) * k - 3) }}
                    aria-label={`Còn ${g.n} việc trùng giờ. Xem ngày này`}
                    title="Xem cả ngày"
                    onClick={() => api.goDay(d, 'd')}
                  >
                    +{g.n}
                    <span> việc</span>
                  </button>
                ))}
                {L.newPreview?.date === d && (
                  <div className="draft" style={{ top: (L.newPreview.start - a) * k, height: Math.max(22, L.newPreview.duration * k - 3) }} aria-hidden="true">
                    {fmtClock(L.newPreview.start)}–{endClock(L.newPreview.start + L.newPreview.duration)}
                  </div>
                )}
                {d === td && now >= a && now <= b && (
                  <div className="nowLine" style={{ top: (now - a) * k }}>
                    <i />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const keys: Array<keyof Lich> = ['view', 'mobile', 'days', 'td', 'now', 'selId', 'evsOn', 'blockedOn', 'labelOf', 'tray', 'newPreview'];
export const TimeGrid = memo(TimeGridBase, (p, n) => p.liftId === n.liftId && keys.every((key) => p.L[key] === n.L[key]));
