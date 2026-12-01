import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleBusyNotice } from '../components/GoogleBusyNotice';
import { MemoryBlocks } from '../components/MemoryBlocks';
import { MoveRepeatEditor, RepeatPicker, validRepeat } from '../components/RepeatPicker';
import { TaskEditor } from '../components/TaskEditor';
import { askAgent } from '../lib/agentActions';
import { isRealEnter } from '../lib/keys';
import {
  DAY_END,
  GRID_HOURS,
  GRID_START,
  addMonths,
  busyEventsOn,
  clashes,
  eventsOf,
  layoutLanes,
  monthGrid,
  nextFreeStart,
  weekFrom,
  type Ev,
} from '../lib/calendar';
import { flyToToday, useFreshKeys } from '../lib/feedback';
import { useGoogleBusy } from '../lib/googleCalendar';
import { freeSlots } from '../lib/schedule';
import {
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  addDays,
  fmtClock,
  fmtDayMonth,
  fmtDuration,
  fromIso,
  parseClock,
  startOfWeek,
  weekday,
  type IsoDate,
} from '../lib/time';
import { useClock } from '../lib/useClock';
import { FLOWERS, Plant, TodayPlant } from '../pages/lich/Plant';
import { useStore } from '../store/store';
import type { RepeatRule } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';
import {
  GRID_END,
  MAX_RESIZE_DURATION,
  MIN_RESIZE_DURATION,
  calcResizedDuration,
  fmtEndClock,
  laneBox,
  useHorizontalSwipe,
  useTouchSchedule,
} from './calendar/useTouchSchedule';

const PX_DAY = 84;
const PX_3D = 68;
const NEW_DUR_CHIPS = [15, 30, 45, 60, 90, 120] as const;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function untimedDateLabel(date: IsoDate | undefined, todayIso: IsoDate): string {
  if (!date) return 'Chưa có giờ';
  if (date === todayIso) return 'Hôm nay · chưa có giờ';
  const d = fromIso(date);
  return `${WEEKDAY_SHORT[weekday(date)]} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} · chưa có giờ`;
}

export function MobileCalendar() {
  const navigate = useNavigate();
  const { today, now } = useClock();
  const busy = useGoogleBusy();

  const data = useStore((s) => s.data);
  const addTask = useStore((s) => s.addTask);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);

  const [view, setView] = useState<'d' | 'w' | 'm'>('d');
  const [selDate, setSelDate] = useState<IsoDate>(today);
  const [trayOpen, setTrayOpen] = useState(false);
  const [trayEditId, setTrayEditId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const defaultStart = Math.min(GRID_END - 45, Math.max(GRID_START, Math.ceil((now + 15) / 15) * 15));
  const [newTime, setNewTime] = useState(() => fmtClock(defaultStart));
  const [newDurText, setNewDurText] = useState('45');
  const [newTitle, setNewTitle] = useState('');
  const [newLabelId, setNewLabelId] = useState(data.labels[0]?.id ?? 'viec');
  const [repeat, setRepeat] = useState<RepeatRule>();

  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const newTitleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (view === 'm') return;
    const pxH = view === 'd' ? PX_DAY : PX_3D;
    const el = scrollRef.current;
    if (el) el.scrollTop = Math.max(0, ((now - GRID_START - 120) / 60) * pxH);
  }, [view]);

  const labelsById = useMemo(() => new Map(data.labels.map((l) => [l.id, l])), [data.labels]);

  /** Khay Chưa xếp: ưu tiên việc đã có ngày nhưng chưa có giờ lên trước, rồi tới Hộp việc. */
  const trayTasks = useMemo(() => {
    const dated = data.tasks
      .filter((t) => t.status === 'scheduled' && t.start === undefined)
      .sort((a, b) => (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99'));
    const inbox = data.tasks.filter((t) => t.status === 'inbox');
    return [...dated, ...inbox];
  }, [data.tasks]);

  // việc vừa vào lịch mọc lên rồi highlight vàng nhạt
  const freshIds = useFreshKeys(data.tasks.filter((t) => t.status === 'scheduled' && t.start !== undefined).map((t) => t.id));
  const stripDates = useMemo(() => weekFrom(startOfWeek(selDate)), [selDate]);

  const dObj = fromIso(selDate);
  const todayObj = fromIso(today);
  const sameYear = dObj.getFullYear() === todayObj.getFullYear();
  const monthTitle = sameYear ? `Thg ${dObj.getMonth() + 1}` : `Thg ${dObj.getMonth() + 1}/${dObj.getFullYear()}`;
  const isOffToday = selDate !== today;

  const hours = useMemo(() => Array.from({ length: GRID_HOURS + 1 }, (_, i) => 6 + i), []);

  const dayEvs = useMemo(() => eventsOf(data.tasks, selDate), [data.tasks, selDate]);
  const dayUntimed = useMemo(
    () => data.tasks.filter((t) => t.date === selDate && (t.status === 'scheduled' || t.status === 'done') && t.start === undefined),
    [data.tasks, selDate],
  );
  const dayBlocks = useMemo(() => [...dayEvs, ...busyEventsOn(busy, selDate)], [dayEvs, busy, selDate]);
  const dayLaid = useMemo(() => layoutLanes(dayEvs, 30), [dayEvs]);
  const dayFreeSlots = useMemo(
    () => freeSlots(dayBlocks, selDate === today ? Math.max(GRID_START, Math.ceil(now / 15) * 15) : GRID_START, DAY_END, 45).slice(0, 3),
    [dayBlocks, now, selDate, today],
  );

  const colDates = useMemo(() => [addDays(selDate, -1), selDate, addDays(selDate, 1)], [selDate]);

  const grid = useMemo(() => monthGrid(selDate), [selDate]);
  const visibleStart = view === 'm' ? grid.days[0] : view === 'w' ? colDates[0] : selDate;
  const visibleEnd = view === 'm' ? grid.days[grid.days.length - 1] : view === 'w' ? colDates[2] : selDate;
  useEffect(() => {
    if (visibleEnd >= today) useStore.getState().refreshRepeats(visibleStart < today ? today : visibleStart, visibleEnd);
  }, [visibleStart, visibleEnd, today, data.taskSeries]);

  const detailEv = data.tasks.find((t) => t.id === detailId) ?? null;
  const detailSeries = data.taskSeries?.find((s) => s.id === detailEv?.repeatSeriesId);

  useEffect(() => {
    setEditing(false);
  }, [detailId]);

  useEffect(() => {
    if (!detailEv) setEditing(false);
  }, [detailEv]);

  const commitMove = useCallback(
    (ev: Ev, nextDate: IsoDate, nextStart: number) => {
      const latestTasks = useStore.getState().data.tasks;
      const probe: Ev = { ...ev, date: nextDate, start: nextStart };
      const cf = clashes(probe, [...eventsOf(latestTasks, nextDate), ...busyEventsOn(busy, nextDate)]);
      const when = `${WEEKDAY_SHORT[weekday(nextDate)]} ${fmtClock(nextStart)} – ${fmtEndClock(nextStart + ev.duration)}`;
      const clashNote = cf.length ? ` · trùng với “${cf[0].title}”` : '';
      patchTask(
        ev.id,
        { status: ev.done ? 'done' : 'scheduled', date: nextDate, start: nextStart },
        `Đã dời “${ev.title}” sang ${when}${clashNote}`,
      );
    },
    [busy, patchTask],
  );

  const commitResize = useCallback(
    (ev: Ev, nextDuration: number) => {
      const latestTasks = useStore.getState().data.tasks;
      const probe: Ev = { ...ev, duration: nextDuration };
      const cf = clashes(probe, [...eventsOf(latestTasks, ev.date), ...busyEventsOn(busy, ev.date)]);
      const clashNote = cf.length ? ` · trùng với “${cf[0].title}”` : '';
      patchTask(
        ev.id,
        { duration: nextDuration },
        `Đã đổi thời lượng “${ev.title}” thành ${fmtDuration(nextDuration)}${clashNote}`,
      );
    },
    [busy, patchTask],
  );

  const touch = useTouchSchedule({
    pxPerHour: view === 'w' ? PX_3D : PX_DAY,
    allowDayChange: view === 'w',
    scrollRef,
    gridRef,
    onCommitMove: commitMove,
    onCommitResize: commitResize,
  });

  const stepDate = useCallback(
    (dir: -1 | 1) => {
      touch.cancel();
      setSelDate((prev) => {
        if (view === 'd') return addDays(prev, dir);
        if (view === 'w') return addDays(prev, dir * 3);
        return addMonths(prev, dir);
      });
    },
    [touch, view],
  );

  const swipeHandlers = useHorizontalSwipe({
    enabled: !touch.isActive,
    onSwipe: stepDate,
  });

  const toggleEvDone = (ev: Ev, from?: Element | null) => {
    if (!ev.done) flyToToday(from);
    const next = ev.done ? 'scheduled' : 'done';
    patchTask(ev.id, { status: next }, next === 'done' ? 'Một bông hoa vừa nở!' : 'Đã mở lại việc');
  };

  const openNewAt = (startMin: number, dur = 45) => {
    const safeDur = Math.max(5, Math.min(MAX_RESIZE_DURATION, dur));
    const safeStart = Math.min(GRID_END - safeDur, Math.max(GRID_START, startMin));
    setNewTime(fmtClock(safeStart));
    setNewDurText(String(safeDur));
    setNewTitle('');
    setRepeat(undefined);
    setNewOpen(true);
  };

  const newForm = useMemo(() => {
    const parsedStart = parseClock(newTime);
    const trimmedDur = newDurText.trim();
    const parsedDur = Number(trimmedDur);
    let timeErr: string | null = null;
    let durErr: string | null = null;

    if (parsedStart === null) timeErr = 'Chọn giờ bắt đầu hợp lệ (06:00 – 23:55).';
    else if (parsedStart < GRID_START) timeErr = 'Giờ bắt đầu từ 06:00.';
    else if (parsedStart > 1435) timeErr = 'Giờ bắt đầu muộn nhất là 23:55.';

    if (!trimmedDur || !Number.isInteger(parsedDur)) durErr = 'Nhập số phút, ví dụ 45.';
    else if (parsedDur < 5 || parsedDur > MAX_RESIZE_DURATION) durErr = `Thời lượng từ 5 đến ${MAX_RESIZE_DURATION} phút.`;

    if (!timeErr && !durErr && parsedStart !== null && parsedStart + parsedDur > GRID_END) {
      timeErr = 'Việc phải kết thúc chậm nhất lúc 24:00.';
    }

    const validStart = !timeErr && parsedStart !== null ? parsedStart : null;
    const validDur = !durErr ? parsedDur : null;
    return {
      parsedStart,
      parsedDur: Number.isInteger(parsedDur) ? parsedDur : null,
      validStart,
      validDur,
      timeErr,
      durErr,
      canSave: validStart !== null && validDur !== null && validRepeat(repeat, selDate),
    };
  }, [newDurText, newTime, repeat, selDate]);

  const nudgeNewTime = (delta: number) => {
    const cur = parseClock(newTime) ?? GRID_START;
    const dur = newForm.parsedDur && newForm.parsedDur >= 5 ? newForm.parsedDur : 15;
    const maxStart = Math.min(1435, Math.max(GRID_START, GRID_END - dur));
    const next = Math.max(GRID_START, Math.min(maxStart, cur + delta));
    setNewTime(fmtClock(next));
  };

  const saveNew = () => {
    if (!newForm.canSave || newForm.validStart === null || newForm.validDur === null) return;
    const resolvedLabel = data.labels.some((l) => l.id === newLabelId) ? newLabelId : (data.labels[0]?.id ?? 'viec');
    addTask(
      {
        title: newTitle.trim() || 'Việc mới',
        labelId: resolvedLabel,
        duration: newForm.validDur,
        status: 'scheduled',
        date: selDate,
        start: newForm.validStart,
      },
      repeat || undefined,
    );
    setNewOpen(false);
    setNewTitle('');
  };

  const onResizeKeyDown = (e: ReactKeyboardEvent<HTMLElement>, ev: Ev) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 15 : -15;
    const nextDur = calcResizedDuration(ev.start, ev.duration, (step / 60) * PX_DAY, 0, PX_DAY);
    if (nextDur !== ev.duration) commitResize(ev, nextDur);
  };

  const detailMeta = useMemo(() => {
    if (!detailEv) return '';
    const lbName = labelsById.get(detailEv.labelId)?.name ?? 'Cá nhân';
    if (detailEv.start !== undefined) {
      return `${fmtClock(detailEv.start)} – ${fmtEndClock(detailEv.start + detailEv.duration)} · ${lbName}`;
    }
    return `${untimedDateLabel(detailEv.date, today)} · ${lbName}`;
  }, [detailEv, labelsById, today]);

  const monthListCount = dayEvs.length + dayUntimed.length;

  return (
    <>
      <header className="m-topbar m-topbar--cal">
        <div className="m-cal-nav">
          <button type="button" className="m-cal-nav-btn" aria-label="Lùi" onClick={() => stepDate(-1)}>
            <MIcon name="chevL" size={17} />
          </button>
          <button
            type="button"
            className={`m-cal-title m-num${sameYear ? '' : ' m-cal-title--yr'}`}
            aria-label={isOffToday ? `${monthTitle}, về hôm nay` : monthTitle}
            onClick={() => {
              if (isOffToday) {
                touch.cancel();
                setSelDate(today);
              }
            }}
          >
            {monthTitle}
          </button>
          <button type="button" className="m-cal-nav-btn" aria-label="Tới" onClick={() => stepDate(1)}>
            <MIcon name="chevR" size={17} />
          </button>
        </div>

        <div className="m-seg m-cal-seg">
          {([['d', 'Ngày'], ['w', '3N'], ['m', 'Tháng']] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={view === k ? 'on' : ''}
              aria-pressed={view === k}
              onClick={() => {
                touch.cancel();
                setView(k);
              }}
            >
              {lbl}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="m-icon-btn m-icon-btn--ai"
          onClick={() => askAgent('Xem giúp lịch hôm nay và đề xuất giờ phù hợp cho các việc còn trống nhé.')}
          aria-label="Nhịp xếp giúp"
        >
          <MIcon name="spark" size={17} />
        </button>
      </header>
      <GoogleBusyNotice date={selDate} blocks={busy} />

      <div
        key={view}
        role="region"
        aria-label={view === 'd' ? 'Lịch ngày' : view === 'w' ? 'Lịch 3 ngày' : 'Lịch tháng'}
        className={`m-view-anim m-cal-swipe-area${touch.isActive ? ' m-cal-dragging' : ''}`}
        {...swipeHandlers}
      >
        {view === 'd' && (
          <>
            <div className="m-cal-subbar">
              <div className="m-cal-subdate-wrap">
                <span className="m-cal-subdate m-num">
                  {WEEKDAY_LONG[weekday(selDate)]}, {dObj.getDate()}/{dObj.getMonth() + 1}
                </span>
                {isOffToday && (
                  <button
                    type="button"
                    className="m-cal-today-btn"
                    onClick={() => {
                      touch.cancel();
                      setSelDate(today);
                    }}
                  >
                    <span>Hôm nay</span>
                  </button>
                )}
              </div>
              <div className="m-cal-wk-nav">
                <button
                  type="button"
                  className="m-cal-wk-btn"
                  aria-label="Tuần trước"
                  onClick={() => {
                    touch.cancel();
                    setSelDate((d) => addDays(d, -7));
                  }}
                >
                  <MIcon name="chevL" size={15} />
                </button>
                <button
                  type="button"
                  className="m-cal-wk-btn"
                  aria-label="Tuần sau"
                  onClick={() => {
                    touch.cancel();
                    setSelDate((d) => addDays(d, 7));
                  }}
                >
                  <MIcon name="chevR" size={15} />
                </button>
              </div>
            </div>

            <div className="m-cal-strip">
              {stripDates.map((iso) => {
                const dt = fromIso(iso);
                const evs = eventsOf(data.tasks, iso);
                const active = iso === selDate;
                const isTd = iso === today;
                return (
                  <button
                    key={iso}
                    type="button"
                    aria-pressed={active}
                    aria-current={isTd ? 'date' : undefined}
                    onClick={() => setSelDate(iso)}
                    className={`m-cal-strip-day${active ? ' on' : ''}`}
                  >
                    <span className="m-cal-strip-wd" style={{ color: active ? '#5B6A60' : isTd ? '#FFD27A' : 'rgba(255,255,255,0.68)' }}>
                      {isTd ? 'Nay' : WEEKDAY_SHORT[weekday(iso)]}
                    </span>
                    <span className="m-num m-cal-strip-num">{dt.getDate()}</span>
                    <span className="m-cal-strip-dots">
                      {evs.slice(0, 4).map((e) => (
                        <i key={e.id} style={{ background: labelsById.get(e.labelId)?.color ?? '#FF9AC6' }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>

            <div ref={scrollRef} className="m-no-sb m-scroll-fade-b" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px 140px' }}>
              <div style={{ position: 'relative', marginLeft: 48, paddingLeft: 10, height: GRID_HOURS * PX_DAY + 24 }}>
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 4,
                    bottom: 8,
                    width: 4,
                    borderRadius: 999,
                    opacity: 0.9,
                    background: 'linear-gradient(180deg, #5C9CE0 0%, #9A88A8 45%, #3A4A7C 75%, #142144 100%)',
                  }}
                />

                {hours.map((h, idx) => {
                  const hideTxt = selDate === today && Math.abs(h * 60 - now) <= 16;
                  return (
                    <div key={h} style={{ position: 'absolute', left: 8, right: 0, top: idx * PX_DAY + 10, borderTop: '1px solid rgba(255,255,255,0.09)' }}>
                      {/* chỉ ghi giờ chẵn; đường kẻ mỗi giờ vẫn đủ */}
                      {h % 2 === 0 && (
                        <span className="m-num" style={{ position: 'absolute', left: -56, top: -9, fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.72)', opacity: hideTxt ? 0 : 1 }}>
                          {h}:00
                        </span>
                      )}
                    </div>
                  );
                })}

                {selDate === today && now >= GRID_START && now <= GRID_END && (
                  <>
                    <div style={{ position: 'absolute', left: 0, right: 0, top: ((now - GRID_START) / 60) * PX_DAY + 10, height: 1.5, background: 'rgba(255, 210, 122, 0.82)', zIndex: 2, pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', left: 0, top: ((now - GRID_START) / 60) * PX_DAY + 10, zIndex: 12, pointerEvents: 'none' }}>
                      <span className="m-num" style={{ position: 'absolute', left: -48, top: -10, padding: '2px 6px', borderRadius: 999, background: '#FFD27A', color: '#3A2A08', fontSize: 11.5, fontWeight: 800 }}>
                        {fmtClock(now)}
                      </span>
                    </div>
                  </>
                )}

                <MemoryBlocks date={selDate} hh={PX_DAY} top0={10} left={8} />

                <div ref={gridRef} className="m-cal-col" data-day={selDate} style={{ position: 'absolute', left: 12, right: 0, top: 10, height: GRID_HOURS * PX_DAY }}>
                  {dayLaid.map((ev) => {
                    const col = labelsById.get(ev.labelId)?.color ?? '#FFB45C';
                    const isMoving = touch.preview?.kind === 'move' && touch.preview.id === ev.id;
                    const isResizing = touch.preview?.kind === 'resize' && touch.preview.id === ev.id;
                    const shownDur = isResizing ? touch.preview!.duration : ev.duration;
                    const top = ((ev.start - GRID_START) / 60) * PX_DAY;
                    const h = Math.max(46, (shownDur / 60) * PX_DAY - 4);
                    const box = laneBox(ev.lane, ev.lanes);
                    const timeSpan = `${fmtClock(ev.start)} – ${fmtEndClock(ev.start + shownDur)}`;
                    return (
                      <div
                        key={ev.id}
                        data-ev-id={ev.id}
                        className={`m-cal-ev${freshIds.has(ev.id) ? ' m-fresh' : ''}${isMoving ? ' m-cal-ev--ghost' : ''}${isResizing ? ' m-cal-ev--active' : ''}`}
                        style={{
                          top,
                          height: h,
                          left: box.left,
                          width: box.width,
                          ['--ev-col' as string]: col,
                        } as CSSProperties}
                      >
                        {isResizing && (
                          <div className="m-cal-live-pill m-num" aria-live="polite">
                            {timeSpan} · {fmtDuration(shownDur)}
                          </div>
                        )}
                        <button
                          type="button"
                          className="m-cal-ev-main"
                          title={`${ev.title} · ${timeSpan}`}
                          aria-label={`${ev.title}, ${timeSpan}${ev.done ? ', đã xong' : ''}`}
                          onPointerDown={(e) => touch.onEventPointerDown(e, ev)}
                          onContextMenu={(e) => {
                            if (touch.isActive) e.preventDefault();
                          }}
                          onClick={() => {
                            if (touch.consumeSuppressClick(ev.id)) return;
                            setDetailId(ev.id);
                          }}
                        >
                          <span className={`m-trunc m-cal-ev-title${ev.done ? ' m-trunc--done' : ''}`} style={{ textDecoration: ev.done ? 'line-through' : 'none' }}>
                            {ev.title}
                          </span>
                          {(shownDur > 60 || isResizing) && (
                            <span className="m-num m-cal-ev-time">{timeSpan}</span>
                          )}
                        </button>
                        <button
                          type="button"
                          className="m-icon-btn m-cal-ev-chk"
                          aria-label={`${ev.done ? 'Mở lại' : 'Xong'}: ${ev.title}`}
                          aria-pressed={ev.done}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleEvDone(ev, e.currentTarget);
                          }}
                        >
                          <span className={`m-cal-ev-chk-dot${ev.done ? ' on' : ''}`}>
                            <MIcon name="check" size={14} />
                          </span>
                        </button>
                        {!isMoving && (
                          <div
                            className="m-cal-rz"
                            role="slider"
                            tabIndex={0}
                            aria-label="Kéo để đổi thời lượng"
                            aria-valuemin={MIN_RESIZE_DURATION}
                            aria-valuemax={Math.min(MAX_RESIZE_DURATION, GRID_END - ev.start)}
                            aria-valuenow={shownDur}
                            aria-valuetext={fmtDuration(shownDur)}
                            title={`Đổi thời lượng: ${ev.title}`}
                            onPointerDown={(e) => touch.onResizePointerDown(e, ev)}
                            onKeyDown={(e) => onResizeKeyDown(e, ev)}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="m-cal-rz-bar" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {touch.preview?.kind === 'move' && touch.preview.date === selDate && (() => {
                    const pv = touch.preview;
                    const col = labelsById.get(pv.labelId)?.color ?? '#FFB45C';
                    const top = ((pv.start - GRID_START) / 60) * PX_DAY;
                    const h = Math.max(46, (pv.duration / 60) * PX_DAY - 4);
                    const timeSpan = `${fmtClock(pv.start)} – ${fmtEndClock(pv.start + pv.duration)}`;
                    return (
                      <div
                        className="m-cal-preview"
                        aria-live="polite"
                        style={{ top, height: h, left: 1, right: 1, ['--ev-col' as string]: col } as CSSProperties}
                      >
                        <div className="m-cal-live-pill m-num">{timeSpan}</div>
                        <span className="m-trunc m-cal-ev-title">{pv.title}</span>
                        <span className="m-num m-cal-ev-time">{timeSpan}</span>
                      </div>
                    );
                  })()}

                  {selDate === today &&
                    dayFreeSlots.map((sl) => {
                      const dur = Math.min(60, sl.end - sl.start);
                      return (
                        <button
                          key={sl.start}
                          type="button"
                          className="m-cal-free-slot"
                          onClick={() => openNewAt(sl.start, dur)}
                          style={{
                            top: ((sl.start - GRID_START) / 60) * PX_DAY + 2,
                            height: Math.max(46, (dur / 60) * PX_DAY - 8),
                          }}
                        >
                          <span>+ Trống {fmtDuration(sl.end - sl.start)}</span>
                          <span className="m-num">{fmtClock(sl.start)} – {fmtEndClock(sl.end)}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          </>
        )}

        {view === 'w' && (
          <>
            {isOffToday && (
              <div className="m-cal-subbar">
                <span className="m-cal-subdate m-num">
                  {fmtDayMonth(colDates[0])} – {fmtDayMonth(colDates[2])}
                </span>
                <button
                  type="button"
                  className="m-cal-today-btn"
                  onClick={() => {
                    touch.cancel();
                    setSelDate(today);
                  }}
                >
                  <span>Hôm nay</span>
                </button>
              </div>
            )}
            <div style={{ padding: '0 12px 8px', display: 'grid', gridTemplateColumns: '44px 1fr 1fr 1fr', gap: 4, textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', flexShrink: 0 }}>
              <div />
              {colDates.map((iso) => {
                const dt = fromIso(iso);
                const isTd = iso === today;
                const isSel = iso === selDate;
                return (
                  <button
                    key={iso}
                    type="button"
                    aria-current={isTd ? 'date' : undefined}
                    onClick={() => setSelDate(iso)}
                    className={isTd ? 'm-today-cell' : isSel ? 'm-cal-3d-sel' : undefined}
                    style={{ borderRadius: 12, padding: '6px 2px', minHeight: 44 }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: isTd ? '#FFD27A' : 'rgba(255,255,255,0.72)' }}>{WEEKDAY_SHORT[weekday(iso)]}</div>
                    <div className="m-num" style={{ fontSize: 14, fontWeight: 800, color: isTd ? '#FFD27A' : '#fff' }}>{dt.getDate()}</div>
                  </button>
                );
              })}
            </div>
            <div ref={scrollRef} className="m-no-sb m-scroll-fade-b" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px 140px' }}>
              <div ref={gridRef} style={{ position: 'relative', display: 'grid', gridTemplateColumns: '44px 1fr 1fr 1fr', gap: 4, marginTop: 4, height: GRID_HOURS * PX_3D + 16 }}>
                {hours.map((h, idx) => (
                  <div key={h} style={{ position: 'absolute', left: 44, right: 0, top: idx * PX_3D + 6, borderTop: '1px solid rgba(255,255,255,0.09)', pointerEvents: 'none' }} />
                ))}
                <div className="m-num" style={{ position: 'relative', fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.72)' }}>
                  {hours.map((h, idx) => (h % 2 === 0 ? <span key={h} style={{ position: 'absolute', left: 0, top: idx * PX_3D - 1 }}>{h}:00</span> : null))}
                </div>
                {colDates.map((iso) => {
                  const evs = eventsOf(data.tasks, iso);
                  const laid = layoutLanes(evs, 30);
                  const isTd = iso === today;
                  return (
                    <div
                      key={iso}
                      data-day={iso}
                      className="m-cal-3d-col"
                      style={{ position: 'relative', borderLeft: '1px solid rgba(255,255,255,0.1)', background: isTd ? 'rgba(255,210,122,0.04)' : undefined }}
                    >
                      {isTd && now >= GRID_START && now <= GRID_END && (
                        <div style={{ position: 'absolute', left: 0, right: 0, top: ((now - GRID_START) / 60) * PX_3D + 6, height: 1.5, background: 'rgba(255, 210, 122, 0.82)', zIndex: 2, pointerEvents: 'none' }}>
                          <span style={{ position: 'absolute', left: -3, top: -2.25, width: 6, height: 6, borderRadius: 999, background: '#FFD27A' }} />
                        </div>
                      )}
                      <MemoryBlocks date={iso} hh={PX_3D} top0={6} />
                      {laid.map((ev) => {
                        const col = labelsById.get(ev.labelId)?.color ?? '#FFB45C';
                        const isMoving = touch.preview?.kind === 'move' && touch.preview.id === ev.id;
                        const top = ((ev.start - GRID_START) / 60) * PX_3D + 6;
                        const h = Math.max(38, (ev.duration / 60) * PX_3D - 4);
                        const box = laneBox(ev.lane, ev.lanes);
                        const timeSpan = `${fmtClock(ev.start)} – ${fmtEndClock(ev.start + ev.duration)}`;
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            data-ev-id={ev.id}
                            className={`m-cal-ev-3d${freshIds.has(ev.id) ? ' m-fresh' : ''}${isMoving ? ' m-cal-ev--ghost' : ''}`}
                            aria-label={`${ev.title}, ${timeSpan}${ev.done ? ', đã xong' : ''}`}
                            onPointerDown={(e) => touch.onEventPointerDown(e, ev)}
                            onContextMenu={(e) => {
                              if (touch.isActive) e.preventDefault();
                            }}
                            onClick={() => {
                              if (touch.consumeSuppressClick(ev.id)) return;
                              setDetailId(ev.id);
                            }}
                            style={{
                              top,
                              height: h,
                              left: box.left,
                              width: box.width,
                              ['--ev-col' as string]: col,
                            } as CSSProperties}
                          >
                            <b className={`m-trunc${ev.done ? ' m-trunc--done' : ''}`} style={{ display: 'block', fontSize: 11.5, textDecoration: ev.done ? 'line-through' : 'none' }}>
                              {ev.title}
                            </b>
                            {ev.duration > 60 && <span className="m-num" style={{ fontSize: 11, color: 'rgba(255,255,255,0.78)' }}>{fmtClock(ev.start)}</span>}
                          </button>
                        );
                      })}

                      {touch.preview?.kind === 'move' && touch.preview.date === iso && (() => {
                        const pv = touch.preview;
                        const col = labelsById.get(pv.labelId)?.color ?? '#FFB45C';
                        const top = ((pv.start - GRID_START) / 60) * PX_3D + 6;
                        const h = Math.max(38, (pv.duration / 60) * PX_3D - 4);
                        return (
                          <div
                            className="m-cal-preview m-cal-preview--3d"
                            aria-live="polite"
                            style={{ top, height: h, left: 2, right: 2, ['--ev-col' as string]: col } as CSSProperties}
                          >
                            <div className="m-cal-live-pill m-num">{fmtClock(pv.start)}</div>
                            <b className="m-trunc" style={{ display: 'block', fontSize: 11.5 }}>{pv.title}</b>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {view === 'm' && (
          <div className="m-scroll-area m-no-sb" style={{ paddingBottom: 140 }}>
            {isOffToday && (
              <div className="m-cal-subbar m-cal-subbar--flush">
                <span className="m-cal-subdate m-num">
                  Tháng {dObj.getMonth() + 1}, {dObj.getFullYear()}
                </span>
                <button
                  type="button"
                  className="m-cal-today-btn"
                  onClick={() => setSelDate(today)}
                >
                  <span>Hôm nay</span>
                </button>
              </div>
            )}

            <div className="m-card" style={{ padding: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', textAlign: 'center', fontSize: 11.5, fontWeight: 700, color: 'rgba(255,255,255,0.72)', paddingBottom: 6 }}>
                {WEEKDAY_SHORT.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
                {grid.days.map((iso, idx) => {
                  const dt = fromIso(iso);
                  const inMonth = dt.getMonth() + 1 === grid.month;
                  const evs = eventsOf(data.tasks, iso);
                  const doneRatio = evs.length ? evs.filter((e) => e.done).length / evs.length : -1;
                  const isTd = iso === today;
                  const isSel = iso === selDate;
                  return (
                    <button
                      key={iso}
                      type="button"
                      aria-current={isTd ? 'date' : undefined}
                      aria-pressed={isSel}
                      onClick={() => setSelDate(iso)}
                      className={`m-cal-plant${isTd || isSel ? ' m-today-cell' : ''}`}
                      style={{ height: 52, borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: inMonth ? 1 : 0.35 }}
                    >
                      <span className="m-num" style={{ fontSize: 11.5, fontWeight: 700, color: isTd ? '#FFD27A' : '#fff' }}>{dt.getDate()}</span>
                      {isTd ? <TodayPlant /> : <Plant p={doneRatio} flower={FLOWERS[idx % FLOWERS.length]} />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <h3 className="m-num" style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                  {dObj.getDate()} tháng {dObj.getMonth() + 1} · {monthListCount} việc
                </h3>
                <button type="button" className="m-btn" style={{ color: '#FFD27A' }} onClick={() => setView('d')}>
                  Mở ngày <MIcon name="chevR" size={14} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {monthListCount === 0 ? (
                  <div className="m-card" style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.68)' }}>Chưa có việc nào trong ngày này.</div>
                ) : (
                  <div className="m-glass-list">
                    {dayEvs.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        className={'m-list-row' + (freshIds.has(ev.id) ? ' m-fresh' : '')}
                        style={{ minHeight: 46, padding: '10px 14px', fontSize: 12.5 }}
                        onClick={() => setDetailId(ev.id)}
                      >
                        <span style={{ width: 9, height: 9, borderRadius: 999, background: labelsById.get(ev.labelId)?.color ?? '#FF9AC6', flexShrink: 0 }} />
                        <span className="m-num" style={{ fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>{fmtClock(ev.start)}</span>
                        <span className={`m-trunc${ev.done ? ' m-trunc--done' : ''}`} style={{ flex: 1, fontWeight: 600, textDecoration: ev.done ? 'line-through' : 'none' }}>
                          {ev.title}
                        </span>
                        <span className="m-num" style={{ color: 'rgba(255,255,255,0.72)' }}>{ev.duration}p</span>
                      </button>
                    ))}
                    {dayUntimed.map((t) => {
                      const done = t.status === 'done';
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className="m-list-row"
                          style={{ minHeight: 46, padding: '10px 14px', fontSize: 12.5 }}
                          onClick={() => setDetailId(t.id)}
                        >
                          <span style={{ width: 9, height: 9, borderRadius: 999, background: labelsById.get(t.labelId)?.color ?? '#FF9AC6', flexShrink: 0 }} />
                          <span style={{ fontWeight: 700, color: '#FFD27A' }}>Chưa giờ</span>
                          <span className={`m-trunc${done ? ' m-trunc--done' : ''}`} style={{ flex: 1, fontWeight: 600, textDecoration: done ? 'line-through' : 'none' }}>
                            {t.title}
                          </span>
                          <span className="m-num" style={{ color: 'rgba(255,255,255,0.72)' }}>{t.duration}p</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Thumb Controls */}
      <div style={{ position: 'fixed', left: 16, right: 16, bottom: 'calc(max(10px, env(safe-area-inset-bottom)) + 72px)', zIndex: 25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', pointerEvents: 'none' }}>
        {view !== 'm' ? (
          <button
            type="button"
            className="m-btn"
            style={{ pointerEvents: 'auto', background: 'rgba(14, 22, 42, 0.72)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)', border: '1px solid rgba(255,255,255,0.2)', boxShadow: '0 12px 28px rgba(0,0,0,0.42)' }}
            onClick={() => {
              setTrayEditId(null);
              setTrayOpen(true);
            }}
          >
            <MIcon name="inbox" size={15} />
            <span>Chưa xếp</span>
            <span className="m-num" style={{ padding: '1px 6px', borderRadius: 999, background: '#C83E25', color: '#fff', fontSize: 11.5, fontWeight: 800 }}>
              {trayTasks.length}
            </span>
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => openNewAt(Math.min(GRID_END - 45, Math.max(GRID_START, Math.ceil((now + 15) / 15) * 15)))}
          aria-label="Thêm lịch"
          style={{ pointerEvents: 'auto', width: 48, height: 48, borderRadius: 999, background: '#fff', color: '#13221A', boxShadow: '0 14px 32px rgba(0,0,0,0.48)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <MIcon name="plus" size={22} />
        </button>
      </div>

      {/* Tray Bottom Sheet */}
      <BottomSheet
        open={trayOpen}
        onClose={() => {
          setTrayOpen(false);
          setTrayEditId(null);
        }}
        label={trayEditId ? 'Sửa việc' : 'Chưa xếp lịch'}
        tall={Boolean(trayEditId)}
      >
        {trayEditId ? (
          <TaskEditor
            taskId={trayEditId}
            variant="sheet"
            embedded
            onClose={() => setTrayEditId(null)}
            onSaved={() => {
              setTrayEditId(null);
              setTrayOpen(false);
            }}
          />
        ) : (
          <div className="m-sheet-body" style={{ maxHeight: '65dvh' }}>
            <div className="m-sheet-head">
              <h3>Chưa xếp lịch ({trayTasks.length})</h3>
              <button type="button" className="m-icon-btn" onClick={() => setTrayOpen(false)} aria-label="Đóng">
                <MIcon name="x" size={17} />
              </button>
            </div>
            {trayTasks.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.68)' }}>Mọi việc đã có giờ trên lịch.</p>
            ) : (
              trayTasks.map((t) => {
                const isUntimed = t.status === 'scheduled' && t.start === undefined;
                const at = nextFreeStart(dayBlocks, selDate === today ? Math.max(GRID_START, Math.ceil((now + 10) / 15) * 15) : GRID_START, t.duration);
                const dateBadge = isUntimed ? untimedDateLabel(t.date, today) : null;
                return (
                  <div key={t.id} className="m-card m-tray-row">
                    <button
                      type="button"
                      className="m-tray-main"
                      aria-label={`Sửa ${t.title}`}
                      onClick={() => setTrayEditId(t.id)}
                    >
                      <span className="m-cal-dot" style={{ background: labelsById.get(t.labelId)?.color ?? '#FF9AC6' }} aria-hidden="true" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="m-trunc" style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</div>
                        <div className="m-num" style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 2 }}>
                          {dateBadge && <span className="m-tray-tag">{dateBadge}</span>}
                          {dateBadge ? ' · ' : ''}
                          {fmtDuration(t.duration)}
                          {at !== null ? ` · trống ${fmtClock(at)}` : ''}
                        </div>
                      </div>
                      <MIcon name="chevR" size={15} style={{ color: 'rgba(255,255,255,0.45)' }} />
                    </button>
                    <button
                      type="button"
                      className="m-btn m-btn--primary"
                      disabled={at === null}
                      onClick={() => {
                        if (at === null) return;
                        patchTask(t.id, { status: 'scheduled', date: selDate, start: at }, `Đã xếp lúc ${fmtClock(at)}`);
                        setTrayOpen(false);
                      }}
                    >
                      + Xếp
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </BottomSheet>

      {/* New Calendar Event Sheet */}
      <BottomSheet open={newOpen} onClose={() => setNewOpen(false)} label="Thêm lịch mới" initialFocus={newTitleRef}>
        <div className="m-sheet-body m-cal-form">
          <div className="m-sheet-head" style={{ alignItems: 'center' }}>
            <div>
              <h3>Thêm lịch mới</h3>
              <div className="m-num" style={{ fontSize: 12.5, fontWeight: 700, color: '#FFD27A', marginTop: 2 }}>
                {WEEKDAY_SHORT[weekday(selDate)]} {dObj.getDate()}/{dObj.getMonth() + 1}
                {newForm.validStart !== null && newForm.validDur !== null
                  ? ` · ${fmtClock(newForm.validStart)} – ${fmtEndClock(newForm.validStart + newForm.validDur)}`
                  : ''}
              </div>
            </div>
            <button type="button" className="m-icon-btn" onClick={() => setNewOpen(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>

          <input
            ref={newTitleRef}
            className="m-input m-cal-input"
            value={newTitle}
            maxLength={300}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (!isRealEnter(e)) return;
              e.preventDefault();
              saveNew();
            }}
            placeholder="Tên việc mới..."
            aria-label="Tên việc mới"
          />

          <div className="m-cal-field">
            <label htmlFor="m-cal-new-time" className="m-cal-field-lbl">Giờ bắt đầu</label>
            <div className="m-cal-time-row">
              <input
                id="m-cal-new-time"
                type="time"
                step={300}
                min="06:00"
                max="23:55"
                className="m-input m-cal-input m-num"
                value={newTime}
                aria-invalid={Boolean(newForm.timeErr)}
                onChange={(e) => setNewTime(e.target.value)}
              />
              <button type="button" className="m-btn m-num" onClick={() => nudgeNewTime(-15)}>-15p</button>
              <button type="button" className="m-btn m-num" onClick={() => nudgeNewTime(15)}>+15p</button>
            </div>
            {newForm.timeErr && <p className="m-cal-err" role="alert">{newForm.timeErr}</p>}
          </div>

          <div className="m-cal-field">
            <span className="m-cal-field-lbl">Thời lượng</span>
            <div className="m-cal-dur-chips">
              {NEW_DUR_CHIPS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`m-btn m-num${newDurText.trim() === String(d) ? ' m-btn--primary' : ''}`}
                  aria-pressed={newDurText.trim() === String(d)}
                  style={{ padding: 0 }}
                  onClick={() => setNewDurText(String(d))}
                >
                  {d}p
                </button>
              ))}
            </div>
            <div className="m-cal-dur-inline">
              <input
                type="number"
                inputMode="numeric"
                min={5}
                max={MAX_RESIZE_DURATION}
                step={5}
                className="m-input m-cal-input m-num"
                value={newDurText}
                aria-label="Thời lượng (phút)"
                aria-invalid={Boolean(newForm.durErr)}
                onChange={(e) => setNewDurText(e.target.value)}
              />
              <span className="m-cal-dur-unit">phút</span>
            </div>
            {newForm.durErr && <p className="m-cal-err" role="alert">{newForm.durErr}</p>}
          </div>

          <RepeatPicker
            date={selDate}
            start={newForm.validStart ?? GRID_START}
            duration={newForm.validDur ?? 45}
            rule={repeat}
            onChange={setRepeat}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {data.labels.map((l) => (
              <button key={l.id} type="button" className={`m-btn${newLabelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setNewLabelId(l.id)}>
                <i style={{ width: 8, height: 8, borderRadius: 999, background: l.color }} /> {l.name}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setNewOpen(false)}>Hủy</button>
            <button type="button" className="m-btn m-btn--primary" style={{ flex: 2 }} disabled={!newForm.canSave} onClick={saveNew}>
              Lưu lên Lịch
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Event Detail Sheet */}
      <BottomSheet
        open={Boolean(detailEv)}
        onClose={() => {
          setDetailId(null);
          setEditing(false);
        }}
        label={editing ? 'Sửa việc' : 'Chi tiết việc'}
        tall={editing}
      >
        {detailEv && editing && (
          <TaskEditor
            taskId={detailEv.id}
            variant="sheet"
            embedded
            onClose={() => setEditing(false)}
            onSaved={() => setDetailId(null)}
          />
        )}
        {detailEv && !editing && (
          <div className="m-sheet-body">
            <div className="m-sheet-head">
              <div style={{ minWidth: 0 }}>
                <h3>{detailEv.title}</h3>
                <div className="m-num m-cal-detail-meta">
                  <span className="m-cal-dot" style={{ background: labelsById.get(detailEv.labelId)?.color ?? '#FF9AC6' }} aria-hidden="true" />
                  <span>{detailMeta}</span>
                </div>
              </div>
              <button
                type="button"
                className="m-icon-btn"
                onClick={() => {
                  setDetailId(null);
                  setEditing(false);
                }}
                aria-label="Đóng"
              >
                <MIcon name="x" size={17} />
              </button>
            </div>
            <button
              type="button"
              className="m-btn m-btn--primary"
              onClick={() => {
                setDetailId(null);
                navigate(`/tap-trung?task=${encodeURIComponent(detailEv.title)}&min=${detailEv.duration}&p=${encodeURIComponent(detailEv.labelId)}`);
              }}
            >
              <MIcon name="play" size={12} /> Bắt đầu tập trung
            </button>
            <button
              type="button"
              className="m-btn"
              style={{ borderRadius: 14, height: 48 }}
              onClick={() => setEditing(true)}
            >
              Sửa tên, ngày, giờ, hạn chót
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: detailSeries ? '1fr' : '1fr 1fr', gap: 8 }}>
              {!detailSeries && (
                <button
                  type="button"
                  className="m-btn"
                  onClick={() => {
                    patchTask(detailEv.id, { status: 'inbox', date: undefined, start: undefined }, 'Đã đưa về Hộp việc');
                    setDetailId(null);
                  }}
                >
                  Bỏ giờ (về Hộp việc)
                </button>
              )}
              <button
                type="button"
                className="m-btn m-btn--coral"
                onClick={() => {
                  removeTask(detailEv.id);
                  setDetailId(null);
                }}
              >
                {detailSeries && detailEv.status !== 'done' ? 'Bỏ qua kỳ này' : 'Xóa việc'}
              </button>
            </div>
            {detailSeries && <MoveRepeatEditor key={detailEv.id} taskId={detailEv.id} onDone={() => setDetailId(null)} />}
            {detailSeries && (
              <button
                type="button"
                className="m-btn"
                onClick={() => {
                  useStore.getState().stopRepeat(detailSeries.id);
                  setDetailId(null);
                }}
              >
                Dừng lặp
              </button>
            )}
          </div>
        )}
      </BottomSheet>
    </>
  );
}
