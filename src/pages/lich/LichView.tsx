import { useEffect, useRef, useState } from 'react';
import { useMedia } from '../../lib/useMedia';
import { createPortal } from 'react-dom';
import { TaskForm } from '../../components/task-form/TaskForm';
import { Icon } from '../../components/Icon';
import { QUICK_PLAN_LABEL, SCHEDULE_LABEL, UNSCHEDULED_TITLE } from '../../lib/labels';
import { fmtClock, fmtDuration, fromIso, WEEKDAY_LONG, WEEKDAY_SHORT, weekday, type IsoDate } from '../../lib/time';
import { CAP } from '../../lib/calendar';
import { dayLoad } from '../../lib/lichModel';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import { useHorizontalSwipe } from '../../mobile/useSwipeX';
import { IconButton, Sheet, Tabs } from '../../ui';
import { MeoNho } from '../../ui/MeoNho';
import { MonthGrid } from './MonthGrid';
import { LichSheets, TrayList } from './Sheets';
import { TimeGrid } from './TimeGrid';
import { UndoBar } from './UndoBar';
import { useLich, type LichView as View, type Lich, type Pv } from './useLich';
import './lich.css';
import { useHuong, useTruot } from '../../ui/truot';

const endClock = (m: number) => (m >= 1440 ? '24:00' : fmtClock(m));
const wk = (d: IsoDate) => WEEKDAY_SHORT[weekday(d)];
const dmy = (d: IsoDate) => `${Number(d.slice(8))} tháng ${Number(d.slice(5, 7))}`;

/** Bóng khối khi kéo: hiện khung giờ, báo trùng TRƯỚC khi thả. */
function Ghost({ pv }: { pv: Pv }) {
  let body;
  let cls = 'ghost';
  let style: React.CSSProperties;
  if (pv.k === 'mo' || !pv.rect) {
    cls += ' off';
    style = { left: pv.point.x + 12, top: pv.point.y + 12 };
    const text =
      pv.why ? pv.why : pv.off === 'inbox' ? 'Thả để đưa về Hộp việc' : pv.off === 'tray' ? 'Thả để bỏ giờ, giữ ngày' : pv.k === 'mo' ? (pv.date ? `Dời sang ${wk(pv.date)} ${dmy(pv.date)}` : 'Thả vào ô ngày để dời') : 'Thả vào lưới để đặt giờ';
    body = (
      <>
        <b>{pv.title}</b>
        <small>{text}</small>
      </>
    );
  } else {
    const end = pv.start! + pv.duration!;
    const hit = pv.hit[0];
    if (hit) cls += ' clash';
    // khối không tràn ra ngoài khung lưới, nhưng luôn còn đủ chỗ cho dòng giờ
    const khung = document.querySelector('.pg-lich .gScroll')?.getBoundingClientRect();
    let { top, height } = pv.rect;
    if (khung?.height) {
      const duoi = Math.min(top + height, khung.bottom - 2);
      top = Math.max(khung.top + 2, Math.min(top, khung.bottom - 26));
      height = Math.max(24, duoi - top);
    }
    if (height < 44) cls += ' ngan';
    style = { left: pv.rect.left, top, width: pv.rect.width, height };
    body = (
      <>
        <b>
          {fmtClock(pv.start!)}–{endClock(end)}
          {pv.k === 'rz' ? ` · ${fmtDuration(pv.duration!)}` : ''}
        </b>
        <small>{pv.title}</small>
        {(hit || pv.qua) && (
          <span className="ghostTip">
            <Icon name="flag" />
            {hit ? `Đè lên “${hit.title}”` : 'Giờ này đã qua'}
          </span>
        )}
      </>
    );
  }
  return createPortal(
    <div className="pg-lich" style={{ display: 'contents' }}>
      <div className={cls} style={{ ...style, ['--c' as string]: pv.color }} aria-hidden="true">
        {body}
      </div>
    </div>,
    document.body,
  );
}

function MoreMenu({ L }: { L: Lich }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || L.mobile) return;
    const off = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', off);
    return () => {
      document.removeEventListener('pointerdown', off);
      document.removeEventListener('keydown', off);
    };
  }, [open, L.mobile]);
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="lcMore" ref={ref}>
      <IconButton icon="more" title="Thêm tùy chọn" aria-label="Thêm tùy chọn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} />
      {open && L.mobile && (
        <Sheet open onClose={() => setOpen(false)} title="Lịch" className="lc-move-m">
          <div className="lc-opts">
            <button type="button" role="menuitem" className="lc-opt" onClick={run(L.api.openNew)}>
              <Icon name="plus" />
              <span className="l">Thêm việc</span>
            </button>
            <button type="button" role="menuitem" className="lc-opt" onClick={run(L.api.askPlan)}>
              <Icon name="firefly" />
              <span className="l">{SCHEDULE_LABEL}</span>
            </button>
            <button type="button" role="menuitem" className="lc-opt" onClick={run(L.api.quickPlan)}>
              <Icon name="clock" />
              <span className="l">{QUICK_PLAN_LABEL}</span>
            </button>
            {L.missed.length > 0 && (
              <button type="button" role="menuitem" className="lc-opt" onClick={run(L.api.rescue)}>
                <Icon name="back" />
                <span className="l">Dời việc lỡ vào hôm nay</span>
              </button>
            )}
          </div>
        </Sheet>
      )}
      {open && !L.mobile && (
        <div className="lcMenu" role="menu">
          <button type="button" role="menuitem" onClick={run(L.api.openNew)}>
            <Icon name="plus" />
            Thêm việc
          </button>
          <button type="button" role="menuitem" onClick={run(L.api.askPlan)}>
            <Icon name="firefly" />
            {SCHEDULE_LABEL}
          </button>
          <button type="button" role="menuitem" onClick={run(L.api.quickPlan)}>
            <Icon name="clock" />
            {QUICK_PLAN_LABEL}
          </button>
          {L.missed.length > 0 && (
            <button type="button" role="menuitem" onClick={run(L.api.rescue)}>
              <Icon name="back" />
              Dời việc lỡ vào hôm nay
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function rangeText(L: Lich): string {
  const { view, days, selDay, td } = L;
  if (view === 'm') return `Tháng ${Number(selDay.slice(5, 7))}, ${selDay.slice(0, 4)}`;
  if (days.length === 1 && L.mobile) return `${Number(days[0].slice(8))}/${Number(days[0].slice(5, 7))}${days[0] === td ? ' · hôm nay' : ''}`;
  if (days.length === 1) return `${WEEKDAY_LONG[weekday(days[0])]}, ${dmy(days[0])}${days[0] === td ? ' · hôm nay' : ''}`;
  const a = days[0];
  const b = days[days.length - 1];
  return `${Number(a.slice(8))}${a.slice(5, 7) !== b.slice(5, 7) ? '/' + Number(a.slice(5, 7)) : ''} – ${dmy(b)}`;
}

/** Dòng trạng thái: đang làm, tiếp theo, việc bị lỡ. */
function NowText({ L }: { L: Lich }) {
  const { live, next, missed, api, now, data } = L;
  const first = live[0];
  const bits = [];
  if (live.length > 1) {
    bits.push(
      <button key="live" type="button" className="nt live clash" onClick={() => api.openDetail(first.id)}>
        <i />
        Đang làm <b>{first.title}</b>
        <span className="cw">trùng giờ với</span>
        <b>{live[1].title}</b>
      </button>,
    );
  } else if (first) {
    bits.push(
      <button key="live" type="button" className="nt live" onClick={() => api.openDetail(first.id)}>
        <i />
        Đang làm <b>{first.title}</b>
        <em>còn {fmtDuration(first.start + first.duration - now)}</em>
      </button>,
    );
  }
  // đang làm thì không nhắc thêm "Tiếp theo" (đã thấy ngay dưới trên lưới) — chỉ một mục
  if (next && !first) {
    bits.push(
      <button key="next" type="button" className="nt next" onClick={() => api.openDetail(next.id)}>
        Tiếp theo{' '}
        <b>
          {fmtClock(next.start ?? 0)} {next.title}
        </b>
      </button>,
    );
  }
  if (missed.length) {
    bits.push(
      <button key="miss" type="button" className="nt miss" aria-label={`${missed.length} việc bị lỡ, dời vào giờ trống`} onClick={api.rescue}>
        {missed.length} việc bị lỡ<u> · Dời vào giờ trống</u>
      </button>,
    );
  }
  // Ngày (máy tính): sức chứa nằm ở đây thay cho dải trên lưới; quá sức thì dải "Nhẹ bớt" trên lưới vẫn hiện
  if (L.view === 'd' && !L.mobile) {
    const load = dayLoad(L.evsOn(L.selDay), L.selDay, L.td, now);
    if (load <= CAP) {
      bits.push(
        <span key="load" className="nt load" title={`Đã xếp ${fmtDuration(load)} trên ${fmtDuration(CAP)}`}>
          {load ? <>Đã xếp <b>{fmtDuration(load)}</b> / {fmtDuration(CAP)}</> : 'Chưa xếp việc nào'}
        </span>,
      );
    }
  }
  void data;
  if (!bits.length) return <p className="nowText" />;
  return (
    <p className="nowText">
      {bits.flatMap((b, i) => (i ? [<span key={'s' + i} className="sep" aria-hidden="true" />, b] : [b]))}
    </p>
  );
}

/** Mobile: dải 7 ngày của tuần đang xem. Các ngày đang xem nằm trên một dải nền liền; dưới mỗi ngày là chấm màu nhãn (tối đa 3, nhiều hơn thì một vạch ngắn). */
function Strip7({ L }: { L: Lich }) {
  const { selDay, days, td, now, evsOn, labelOf, api } = L;
  const monday = (() => {
    const d = fromIso(selDay);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  })();
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const inView = week.filter((d) => days.includes(d));
  const from = inView.length ? week.indexOf(inView[0]) : 0;
  const hang = useRef<HTMLDivElement>(null);
  useTruot(hang, week[0], useHuong(week[0]));
  return (
    <div ref={hang} className="strip7" role="group" aria-label="Chọn ngày trong tuần">
      {inView.length > 0 && <span className="selBand" aria-hidden="true" style={{ ['--from' as string]: from, ['--span' as string]: inView.length }} />}
      {week.map((d) => {
        const list = evsOn(d);
        const over = dayLoad(list, d, td, now) > CAP;
        return (
          <button key={d} type="button" className={(d === td ? 'isToday' : '') + (d === selDay ? ' isSel' : '')} aria-pressed={days.includes(d)} aria-current={d === td ? 'date' : undefined} aria-label={`${wk(d)} ${dmy(d)}${d === td ? ', hôm nay' : ''}${list.length ? `, ${list.length} việc` : ''}${over ? ', quá sức' : ''}`} onClick={() => api.setSelDay(d)}>
            <small className={over ? 'over' : undefined}>{wk(d)}</small>
            <b>
              <span>{Number(d.slice(8))}</span>
            </b>
            <i className="mk" aria-hidden="true">
              {list.slice(0, 3).map((e) => <s key={e.id} style={{ ['--c' as string]: labelOf(e.labelId).color }} />)}
            </i>
          </button>
        );
      })}
    </div>
  );
}

function Rail({ L }: { L: Lich }) {
  return (
    <aside className={'lcTray' + (L.tray.length ? '' : ' empty')} data-tray-drop aria-label="Chưa xếp giờ">
      <section className="card">
        <h2>
          {UNSCHEDULED_TITLE} <small>{L.tray.length}</small>
        </h2>
        {L.tray.length > 0 && <p className="quiet">Việc gấp, gần hạn ở trên. Kéo vào khung trống để xếp giờ.</p>}
        <TrayList L={L} />
      </section>
    </aside>
  );
}

/** Trang Lịch dùng chung cho máy tính và điện thoại; khác nhau ở chế độ xem (7 ngày hay 3 ngày), dải 7 ngày và bảng trượt. */
export function LichView() {
  const L = useLich();
  const { view, mobile, api, td, pv, drag, tray, selDay, days } = L;
  const luoi = useRef<HTMLDivElement>(null);
  const swipe = useHorizontalSwipe({ enabled: mobile && !drag, onSwipe: api.step, theo: luoi });
  const dauKy = view === 'm' ? selDay.slice(0, 7) : days[0];
  const huong = useHuong(dauKy);
  const viewCu = useRef(view);
  useTruot(luoi, `${view}:${dauKy}`, viewCu.current === view ? huong : 0);
  useEffect(() => {
    viewCu.current = view;
  }, [view]);
  const scrolled = useRef(false);

  // mở trang hoặc đổi cách xem: cuộn tới vạch "bây giờ"
  useEffect(() => {
    if (view === 'm') return;
    const id = requestAnimationFrame(() => {
      const box = document.querySelector<HTMLElement>('.pg-lich .gScroll');
      const n = document.querySelector<HTMLElement>('.pg-lich .nowLine') ?? document.querySelector<HTMLElement>('.pg-lich .ev:not(.done)');
      if (!box) return;
      // ngày chưa có gì: mở từ khoảng 6 giờ sáng, muốn xem khuya thì vuốt lên
      if (!n) {
        box.scrollTop = box.scrollHeight * (5.75 / 24);
        return;
      }
      box.scrollTop = Math.max(0, n.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - box.clientHeight * 0.3);
    });
    scrolled.current = true;
    return () => cancelAnimationFrame(id);
  }, [view, days[0]]);

  // ?them=1 từ menu tạo nhanh trên thanh bên
  const { sp, setSp } = L;
  useEffect(() => {
    if (sp.get('them') !== '1') return;
    api.openNew();
    const params = new URLSearchParams(sp);
    params.delete('them');
    setSp(params, { replace: true });
  }, [sp, setSp, api]);

  // phím tắt: N thêm việc, E sửa, Delete xóa, Esc đóng
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.defaultPrevented || e.isComposing || !el || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable ||
        e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[aria-modal="true"]') || useAssistant.getState().panelOpen
      )
        return;
      const k = e.key.toLowerCase();
      const id = el.closest<HTMLElement>('.ev[data-id]')?.dataset.id ?? L.selId;
      if (k === 'n') {
        e.preventDefault();
        api.openNew();
      } else if (k === 'e' && el.tagName !== 'BUTTON' && id && L.tasksById.has(id)) {
        e.preventDefault();
        api.setSheet({ k: 'edit', id });
      } else if (e.key === 'Delete' && id && el.tagName !== 'BUTTON' && L.tasksById.has(id)) {
        e.preventDefault();
        api.remove(id);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const viewItems = mobile
    ? ([['d', 'Ngày'], ['3', '3 ngày'], ['m', 'Tháng']] as const)
    : ([['d', 'Ngày'], ['w', '7 ngày'], ['m', 'Tháng']] as const);
  const liftId = drag && 'id' in drag.item ? drag.item.id : null;
  const overDay = pv?.k === 'mo' ? (pv.date ?? null) : null;
  // máy tính: Ngày và 7 ngày mặc định mở khay Chưa xếp giờ (để kéo việc vào lưới); Tháng mặc định đóng. Mỗi kiểu nhớ riêng lựa chọn của người dùng.
  // màn hẹp (≤1180px): 7 ngày cần đủ chỗ cho 7 cột nên khay mặc định đóng
  const narrow = useMedia('(max-width: 1180px)');
  const [monthTray, setMonthTray] = useState(false);
  const [narrowWeekTray, setNarrowWeekTray] = useState(false);
  const weekNarrow = view === 'w' && narrow;
  const trayOpen = !mobile && (view === 'm' ? monthTray : weekNarrow ? narrowWeekTray : L.trayOpen);
  const dayOver = view === 'd' && mobile && dayLoad(L.evsOn(selDay), selDay, td, L.now) > CAP;

  return (
    <div className={'pg-lich v' + view + (mobile ? ' mob' : '')} {...(mobile ? swipe : {})}>
      <header className="calHead">
        <div className="headL">
          <h1>Lịch</h1>
          <p className="range">{rangeText(L)}</p>
          {mobile && L.missed.length > 0 && (
            <button type="button" className="missM" aria-label={`${L.missed.length} việc bị lỡ, dời vào giờ trống`} onClick={api.rescue}>
              Dời {L.missed.length} việc lỡ
            </button>
          )}
        </div>
        <div className="calTools">
          {!mobile && (
            <div className="navPills" role="group" aria-label="Chuyển khoảng ngày">
              <IconButton icon="chevL" round={false} title="Trước" aria-label="Trước" onClick={() => api.step(-1)} />
              <button type="button" className="pillTxt" onClick={api.goToday}>
                Hôm nay
              </button>
              <IconButton icon="chevR" round={false} title="Sau" aria-label="Sau" onClick={() => api.step(1)} />
            </div>
          )}
          <Tabs<View> aria-label="Cách xem" items={viewItems.map(([key, label]) => ({ key, label }))} value={view} onChange={api.setView} />
          <button
            type="button"
            className="pillTxt trayTog"
            aria-expanded={mobile ? undefined : trayOpen}
            aria-label={`${UNSCHEDULED_TITLE}, ${tray.length} việc`}
            data-tour="tray"
            onClick={() => (mobile ? api.setSheet({ k: 'tray' }) : view === 'm' ? setMonthTray((v) => !v) : weekNarrow ? setNarrowWeekTray((v) => !v) : api.setTrayOpen((v) => !v))}
          >
            <Icon name="inbox" />
            <span>{mobile ? 'Chưa xếp' : UNSCHEDULED_TITLE}</span>
            <b>{tray.length}</b>
          </button>
          {mobile && selDay !== td && days[0] !== td && (
            <button type="button" className="pillTxt" onClick={api.goToday}>
              Hôm nay
            </button>
          )}
          <MoreMenu L={L} />
        </div>
      </header>
      {!mobile ? <NowText L={L} /> : view !== 'm' && L.live.length > 1 ? <NowText L={L} /> : null}
      {dayOver && (
        <button type="button" className="nt over" onClick={() => api.setSheet({ k: 'lighten', date: selDay })}>
          Hôm nay quá sức<u> · Nhẹ bớt</u>
        </button>
      )}
      {mobile && view !== 'm' && <Strip7 L={L} />}
      <div className={'calBody' + (trayOpen ? ' withTray' : '')}>
        <div ref={luoi} className={'calGrid' + (view === 'm' ? ' isMonth' : '')}>
          {view === 'm' ? <MonthGrid L={L} liftId={liftId} over={overDay} /> : <TimeGrid L={L} liftId={liftId} />}
        </div>
        {trayOpen && <Rail L={L} />}
      </div>
      {mobile && view !== 'm' && !drag && L.evsOn(selDay).length > 0 && (
        <MeoNho id="lich-keo" noi>
          Chạm một việc rồi kéo để đổi giờ. Vuốt ngang để sang ngày khác.
        </MeoNho>
      )}
      <UndoBar onPush={api.pushDown} />
      <LichSheets L={L} />
      {L.newSlot && (
        <TaskForm
          slot={L.newSlot}
          initial={L.newInit ?? undefined}
          onSlotPreview={L.setDraftPreview}
          onCreated={({ date }) => {
            if (date) {
              api.setSelDay(date);
              if (view === 'm') api.setView('d');
            }
            L.closeDraft();
          }}
          onClose={L.closeDraft}
        />
      )}
      {pv && <Ghost pv={pv} />}
    </div>
  );
}
