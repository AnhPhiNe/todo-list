import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarQuickAdd } from '../components/CalendarQuickAdd';
import { CalendarSlotDraft } from '../components/CalendarSlotDraft';
import { GoogleBusyNotice } from '../components/GoogleBusyNotice';
import { MemoryBlocks } from '../components/MemoryBlocks';
import { MoveRepeatEditor } from '../components/RepeatPicker';
import { TaskEditor } from '../components/TaskEditor';
import { askAgent } from '../lib/agentActions';
import { taskLinkDate } from '../lib/taskLink';
import {
  GRID_HOURS,
  GRID_START,
  addMonths,
  busyEventsOn,
  clashes,
  eventsOf,
  layoutLanes,
  monthGrid,
  snap15,
  weekFrom,
  type Ev,
} from '../lib/calendar';
import { displayLinkTitle } from '../lib/taskLinks';
import { makeId } from '../store/seed';
import { flyToToday, useFreshKeys } from '../lib/feedback';
import { useGoogleBusy } from '../lib/googleCalendar';
import {
  WEEKDAY_SHORT,
  addDays,
  fmtClock,
  fmtDateLong,
  fmtDateShort,
  fmtDateWords,
  fmtDuration,
  fmtDurationShort,
  fmtMonthYear,
  fromIso,
  startOfWeek,
  weekday,
  type IsoDate,
} from '../lib/time';
import { useClock } from '../lib/useClock';
import { useCalendarDraft } from '../lib/useCalendarDraft';
import { FLOWERS, Plant, TodayPlant } from '../pages/lich/Plant';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { AiScheduleButton } from './AiScheduleButton';
import { UNSCHEDULED, UNSCHEDULED_TITLE } from '../lib/labels';
import { unscheduledTasks } from '../lib/agentViews';
import { MIcon } from './MobileIcons';
import {
  GRID_END,
  MAX_RESIZE_DURATION,
  MIN_RESIZE_DURATION,
  calcResizedDuration,
  fmtEndClock,
  laneBox,
  useTouchSchedule,
} from './calendar/useTouchSchedule';
import { useHorizontalSwipe } from './useSwipeX';

const PX_DAY = 84;
const PX_3D = 68;

function untimedDateLabel(date: IsoDate | undefined, todayIso: IsoDate): string {
  if (!date) return UNSCHEDULED_TITLE;
  if (date === todayIso) return `Hôm nay · ${UNSCHEDULED}`;
  return `${fmtDateShort(date, todayIso)} · ${UNSCHEDULED}`;
}

/**
 * Nút quay về hôm nay, chỉ hiện khi hôm nay nằm ngoài khoảng đang xem. Có chữ "Về" và biểu tượng quay lại, màu trung tính,
 * đặt ở góc phải: không đứng sát ngày đang xem như một nhãn, để khỏi bị đọc nhầm là "ngày này là hôm nay".
 */
function TodayJump({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="m-cal-today-btn" onClick={onClick} aria-label="Về hôm nay">
      <span>
        <MIcon name="undo" size={13} />
        Hôm nay
      </span>
    </button>
  );
}

export function MobileCalendar() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { today, now } = useClock();
  const busy = useGoogleBusy();

  const data = useStore((s) => s.data);
  const addTask = useStore((s) => s.addTask);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);

  const [view, setView] = useState<'d' | 'w' | 'm'>('d');
  const linkedDay = taskLinkDate(params);
  const linkedTask = params.get('editTask');
  const [selDate, setSelDate] = useState<IsoDate>(linkedDay ?? today);
  useEffect(() => {
    if (linkedDay) {
      setSelDate(linkedDay);
      setView('d');
    }
  }, [linkedDay, linkedTask]);
  const [trayOpen, setTrayOpen] = useState(false);
  const [trayEdit, setTrayEdit] = useState<{ id: string; scheduleDate?: IsoDate } | null>(null);
  const { slot: newSlot, preview: newSlotPreview, open: openDraft, close: closeDraft, setPreview: setDraftPreview } = useCalendarDraft();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState<false | 'time' | 'all'>(false);
  const [detailTray, setDetailTray] = useState<null | 'label' | 'dur'>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const blankPress = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (view === 'm') return;
    const pxH = view === 'd' ? PX_DAY : PX_3D;
    const el = scrollRef.current;
    const focusMin = now >= 420 ? Math.min(now, 1260) : 540;
    if (el) el.scrollTop = Math.max(0, ((focusMin - GRID_START - 120) / 60) * pxH);
  }, [view]);

  const labelsById = useMemo(() => new Map(data.labels.map((l) => [l.id, l])), [data.labels]);
  const tasksById = useMemo(() => new Map(data.tasks.map((t) => [t.id, t])), [data.tasks]);

  /** Khay Chưa xếp: ưu tiên việc đã có ngày nhưng chưa có giờ lên trước, rồi tới Hộp việc. */
  const trayTasks = useMemo(() => unscheduledTasks(data.tasks), [data.tasks]);

  // việc vừa vào lịch mọc lên rồi highlight vàng nhạt
  const freshIds = useFreshKeys(data.tasks.filter((t) => t.status === 'scheduled' && t.start !== undefined).map((t) => t.id));
  const stripDates = useMemo(() => weekFrom(startOfWeek(selDate)), [selDate]);

  const dObj = fromIso(selDate);
  const todayObj = fromIso(today);
  const sameYear = dObj.getFullYear() === todayObj.getFullYear();
  const monthTitle = sameYear ? `Thg ${dObj.getMonth() + 1}` : `Thg ${dObj.getMonth() + 1}/${dObj.getFullYear()}`;
  const isOffToday = selDate !== today;

  const hours = useMemo(() => Array.from({ length: GRID_HOURS + 1 }, (_, i) => i), []);

  const dayEvs = useMemo(() => eventsOf(data.tasks, selDate), [data.tasks, selDate]);
  const dayUntimed = useMemo(
    () => data.tasks.filter((t) => t.date === selDate && (t.status === 'scheduled' || t.status === 'done') && t.start === undefined),
    [data.tasks, selDate],
  );
  const dayLaid = useMemo(() => layoutLanes(dayEvs, 36), [dayEvs]);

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
    setDetailTray(null);
  }, [detailId]);

  useEffect(() => {
    if (!detailEv) {
      setEditing(false);
      setDetailTray(null);
    }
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

  const stepWeek = useCallback(
    (dir: -1 | 1) => {
      touch.cancel();
      setSelDate((prev) => addDays(prev, dir * 7));
    },
    [touch],
  );
  const stripSwipeHandlers = useHorizontalSwipe({
    enabled: !touch.isActive,
    onSwipe: stepWeek,
    stopPropagation: true,
  });

  const swipeHandlers = useHorizontalSwipe({
    enabled: !touch.isActive,
    onSwipe: stepDate,
  });

  const toggleEvDone = (ev: Ev, from?: Element | null) => {
    if (!ev.done) flyToToday(from);
    const next = ev.done ? 'scheduled' : 'done';
    patchTask(ev.id, { status: next }, next === 'done' ? 'Một bông hoa vừa nở!' : 'Đã mở lại việc');
  };

  const openNewAt = (start: number, duration = 30, date = selDate, previewFirst = false) => {
    const safeStart = Math.min(GRID_END - 15, Math.max(GRID_START, start));
    openDraft({ date, start: safeStart, duration: Math.min(duration, GRID_END - safeStart) }, previewFirst);
  };

  const blankSlotHandlers = (date: IsoDate, pixelsPerHour: number, top = 0) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      blankPress.current = e.target === e.currentTarget ? { x: e.clientX, y: e.clientY, moved: false } : null;
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const press = blankPress.current;
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press.moved = true;
    },
    onPointerCancel: () => { blankPress.current = null; },
    onClick: (e: MouseEvent<HTMLDivElement>) => {
      const press = blankPress.current;
      blankPress.current = null;
      if (e.target !== e.currentTarget || touch.isActive || press?.moved) return;
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) return;
      const y = e.clientY - e.currentTarget.getBoundingClientRect().top - top;
      // Mở bảng ngay trong lượt chạm: focus nằm trong cử chỉ người dùng nên iOS
      // Safari cũng bật bàn phím, khung giờ vẫn được tô cùng lúc trên lưới.
      if (y >= 0) openNewAt(snap15(GRID_START + y * 60 / pixelsPerHour - 7), 30, date);
    },
  });

  const onResizeKeyDown = (e: ReactKeyboardEvent<HTMLElement>, ev: Ev) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 15 : -15;
    const nextDur = calcResizedDuration(ev.start, ev.duration, (step / 60) * PX_DAY, 0, PX_DAY);
    if (nextDur !== ev.duration) commitResize(ev, nextDur);
  };

  const detailMeta = useMemo(() => {
    if (!detailEv) return '';
    if (detailEv.start !== undefined) {
      const dayPrefix = detailEv.date ? `${fmtDateShort(detailEv.date, today)} · ` : '';
      return `${dayPrefix}${fmtClock(detailEv.start)} – ${fmtEndClock(detailEv.start + detailEv.duration)}`;
    }
    return untimedDateLabel(detailEv.date, today);
  }, [detailEv, today]);

  const monthListCount = dayEvs.length + dayUntimed.length;

  const trayTrigger = (
    <button
      type="button"
      className="m-cal-tray-pill"
      data-tour="tray"
      aria-label={`Chưa xếp giờ${trayTasks.length ? ` (${trayTasks.length})` : ''}`}
      onClick={() => {
        setTrayEdit(null);
        setTrayOpen(true);
      }}
    >
      <span className="m-cal-tray-pill-in">
        <MIcon name="inbox" size={14} />
        <span>Chưa xếp</span>
        {trayTasks.length > 0 && <span className="m-cal-tcnt m-num">{trayTasks.length}</span>}
      </span>
    </button>
  );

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
          {([['d', 'Ngày'], ['w', '3 ngày'], ['m', 'Tháng']] as const).map(([k, lbl]) => (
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

        <AiScheduleButton dismissKey={view} onClick={() => askAgent('Xem giúp lịch hôm nay và đề xuất giờ phù hợp cho các việc còn trống nhé.')} />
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
                  {selDate === today ? (
                    <>
                      <b className="m-cal-subdate-td">Hôm nay</b> · {WEEKDAY_SHORT[weekday(selDate)]}, {dObj.getDate()}/{dObj.getMonth() + 1}
                    </>
                  ) : (
                    `${WEEKDAY_SHORT[weekday(selDate)]}, ${dObj.getDate()}/${dObj.getMonth() + 1}`
                  )}
                </span>
              </div>
              <div className="m-cal-sub-right">
                {isOffToday && (
                  <TodayJump
                    onClick={() => {
                      touch.cancel();
                      setSelDate(today);
                    }}
                  />
                )}
                {trayTrigger}
              </div>
            </div>

            <div
              className="m-cal-strip"
              role="group"
              aria-label="Chọn ngày trong tuần"
              {...stripSwipeHandlers}
            >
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
                    aria-label={`${isTd ? 'Hôm nay, ' : ''}${fmtDateLong(iso, today)}`}
                    onClick={() => setSelDate(iso)}
                    className={`m-cal-strip-day${isTd ? ' td' : ''}${active ? ' on' : ''}`}
                  >
                    <span className="m-cal-strip-wd">{WEEKDAY_SHORT[weekday(iso)]}</span>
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

            {dayUntimed.length > 0 && (
              <div className="m-cal-ut-bar" role="region" aria-label="Việc chưa có giờ hôm nay">
                <span className="m-cal-ut-lbl">Chưa có giờ</span>
                <div className="m-cal-ut-chips">
                  {dayUntimed.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="m-cal-ut-chip"
                      style={{ ['--c' as string]: labelsById.get(t.labelId)?.color ?? '#FF9AC6' }}
                      onClick={() => setDetailId(t.id)}
                    >
                      <i aria-hidden="true" />
                      <span>{t.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={scrollRef} className="m-cal-scroll m-no-sb m-scroll-fade-b" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px 140px' }}>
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
                          {String(h).padStart(2, '0')}:00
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

                <div ref={gridRef} className="m-cal-col" data-day={selDate} {...blankSlotHandlers(selDate, PX_DAY)} style={{ position: 'absolute', left: 12, right: 0, top: 10, height: GRID_HOURS * PX_DAY }}>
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
                          <span className="m-num m-cal-ev-time">
                            {fmtClock(ev.start)}<span className="m-cal-ev-end"> – {fmtEndClock(ev.start + shownDur)}</span>
                            {(() => {
                              const full = tasksById.get(ev.id);
                              const subs = full?.subtasks ?? [];
                              const hasLink = Boolean(full?.links?.length);
                              const isRep = Boolean(full?.repeatSeriesId);
                              if (!subs.length && !hasLink && !isRep) return null;
                              const doneCount = subs.filter((s) => s.done).length;
                              return (
                                <span className="m-cal-ev-meta" aria-hidden="true">
                                  {subs.length > 0 && ` · ☑ ${doneCount}/${subs.length}`}
                                  {hasLink && ' · 🔗'}
                                  {isRep && ' · ↻'}
                                </span>
                              );
                            })()}
                          </span>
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

                  {newSlotPreview?.date === selDate && <CalendarSlotDraft slot={newSlotPreview} pixelsPerHour={PX_DAY} />}
                </div>
              </div>
            </div>
          </>
        )}

        {view === 'w' && (
          <>
            <div className="m-cal-subbar">
              <span className="m-cal-subdate m-num">
                {fmtDateShort(colDates[0], today)} – {fmtDateShort(colDates[2], today)}
              </span>
              <div className="m-cal-sub-right">
                {!colDates.includes(today) && (
                  <TodayJump
                    onClick={() => {
                      touch.cancel();
                      setSelDate(today);
                    }}
                  />
                )}
                {trayTrigger}
              </div>
            </div>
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
            {dayUntimed.length > 0 && (
              <div className="m-cal-ut-bar" role="region" aria-label="Việc chưa có giờ hôm nay">
                <span className="m-cal-ut-lbl">Chưa có giờ</span>
                <div className="m-cal-ut-chips">
                  {dayUntimed.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="m-cal-ut-chip"
                      style={{ ['--c' as string]: labelsById.get(t.labelId)?.color ?? '#FF9AC6' }}
                      onClick={() => setDetailId(t.id)}
                    >
                      <i aria-hidden="true" />
                      <span>{t.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={scrollRef} className="m-cal-scroll m-no-sb m-scroll-fade-b" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px 140px' }}>
              <div ref={gridRef} style={{ position: 'relative', display: 'grid', gridTemplateColumns: '44px 1fr 1fr 1fr', gap: 4, marginTop: 4, height: GRID_HOURS * PX_3D + 16 }}>
                {hours.map((h, idx) => (
                  <div key={h} style={{ position: 'absolute', left: 44, right: 0, top: idx * PX_3D + 6, borderTop: '1px solid rgba(255,255,255,0.09)', pointerEvents: 'none' }} />
                ))}
                <div className="m-num" style={{ position: 'relative', fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.72)' }}>
                  {hours.map((h, idx) => (h % 2 === 0 ? <span key={h} style={{ position: 'absolute', left: 0, top: idx * PX_3D - 1 }}>{String(h).padStart(2, '0')}:00</span> : null))}
                </div>
                {colDates.map((iso) => {
                  const evs = eventsOf(data.tasks, iso);
                  const laid = layoutLanes(evs, 37);
                  const isTd = iso === today;
                  return (
                    <div
                      key={iso}
                      data-day={iso}
                      className="m-cal-3d-col"
                      {...blankSlotHandlers(iso, PX_3D, 6)}
                      style={{ position: 'relative', borderLeft: '1px solid rgba(255,255,255,0.1)', background: isTd ? 'rgba(255,210,122,0.04)' : undefined }}
                    >
                      {isTd && now >= GRID_START && now <= GRID_END && (
                        <div style={{ position: 'absolute', left: 0, right: 0, top: ((now - GRID_START) / 60) * PX_3D + 6, height: 1.5, background: 'rgba(255, 210, 122, 0.82)', zIndex: 2, pointerEvents: 'none' }}>
                          <span style={{ position: 'absolute', left: -3, top: -2.25, width: 6, height: 6, borderRadius: 999, background: '#FFD27A' }} />
                        </div>
                      )}
                      <MemoryBlocks date={iso} hh={PX_3D} top0={6} />
                      {newSlotPreview?.date === iso && <CalendarSlotDraft slot={newSlotPreview} pixelsPerHour={PX_3D} offset={6} />}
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
                            <span className="m-num m-cal-ev-3d-t">{fmtClock(ev.start)}</span>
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
            {selDate.slice(0, 7) !== today.slice(0, 7) && (
              <div className="m-cal-subbar m-cal-subbar--flush">
                <span className="m-cal-subdate m-num">{fmtMonthYear(selDate)}</span>
                <TodayJump onClick={() => setSelDate(today)} />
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
                  {fmtDateWords(selDate, today)} · {monthListCount} việc
                </h3>
                {/* Tháng: nút Thêm việc nằm ở đây thay cho nút nổi, để không đè lên danh sách */}
                <span style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="m-btn" onClick={() => openNewAt(selDate === today ? Math.ceil((now + 15) / 15) * 15 : 9 * 60)}>
                    <MIcon name="plus" size={14} /> Thêm việc
                  </button>
                  <button type="button" className="m-btn" style={{ color: '#FFD27A' }} onClick={() => setView('d')}>
                    Mở ngày <MIcon name="chevR" size={14} />
                  </button>
                </span>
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
                        <span className="m-num" style={{ color: 'rgba(255,255,255,0.72)' }}>{fmtDuration(ev.duration)}</span>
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
                          <span style={{ fontWeight: 700, color: '#FFD27A' }}>{UNSCHEDULED_TITLE}</span>
                          <span className={`m-trunc${done ? ' m-trunc--done' : ''}`} style={{ flex: 1, fontWeight: 600, textDecoration: done ? 'line-through' : 'none' }}>
                            {t.title}
                          </span>
                          <span className="m-num" style={{ color: 'rgba(255,255,255,0.72)' }}>{fmtDuration(t.duration)}</span>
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

      {/* Nút FAB tròn duy nhất góc phải (Chưa xếp đã chuyển lên thanh phụ để không che lưới lịch) */}
      {view !== 'm' && (
        <div className="m-cal-thumb-controls">
          <button
            type="button"
            aria-label="Thêm việc"
            onClick={() => openNewAt(selDate === today ? Math.ceil((now + 15) / 15) * 15 : 9 * 60)}
            className="m-cal-fab"
          >
            <MIcon name="plus" size={24} />
          </button>
        </div>
      )}

      {/* Tray Bottom Sheet */}
      <BottomSheet
        open={trayOpen}
        onClose={() => {
          setTrayOpen(false);
          setTrayEdit(null);
        }}
        label={trayEdit ? (trayEdit.scheduleDate ? 'Lên lịch' : 'Sửa việc') : UNSCHEDULED_TITLE}
      >
        {trayEdit ? (
          <TaskEditor
            taskId={trayEdit.id}
            variant="sheet"
            embedded
            schedule={trayEdit.scheduleDate ? { date: trayEdit.scheduleDate } : undefined}
            focusSchedule={Boolean(trayEdit.scheduleDate)}
            onClose={() => setTrayEdit(null)}
            onSaved={() => {
              setTrayEdit(null);
              setTrayOpen(false);
            }}
          />
        ) : (
          <div className="m-sheet-body" style={{ maxHeight: '65dvh' }}>
            <div className="m-sheet-head">
              <h3>{UNSCHEDULED_TITLE} ({trayTasks.length})</h3>
              <button type="button" className="m-btn" style={{ marginLeft: 'auto', marginRight: 8, height: 36, padding: '0 12px', fontSize: 13 }} onClick={() => { setTrayOpen(false); navigate('/hop-viec'); }}>
                Mở Hộp việc
              </button>
              <button type="button" className="m-icon-btn" onClick={() => setTrayOpen(false)} aria-label="Đóng">
                <MIcon name="x" size={17} />
              </button>
            </div>
            {trayTasks.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.68)' }}>Mọi việc đã có giờ trên lịch.</p>
            ) : (
              trayTasks.map((t) => {
                const isUntimed = t.status === 'scheduled' && t.start === undefined;
                const dateBadge = isUntimed ? untimedDateLabel(t.date, today) : null;
                const target: IsoDate = isUntimed && t.date && t.date >= today ? t.date : selDate >= today ? selDate : today;
                return (
                  <div key={t.id} className="m-tray-item">
                    <div className="m-card m-tray-row">
                      <button
                        type="button"
                        className="m-tray-main"
                        aria-label={`Sửa ${t.title}`}
                        onClick={() => setTrayEdit({ id: t.id })}
                      >
                        <span className="m-cal-dot" style={{ background: labelsById.get(t.labelId)?.color ?? '#FF9AC6' }} aria-hidden="true" />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="m-trunc" style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</div>
                          <div className="m-num" style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 2 }}>
                            {dateBadge && <span className="m-tray-tag">{dateBadge}</span>}
                            {dateBadge ? ' · ' : ''}
                            {fmtDuration(t.duration)}
                          </div>
                        </div>
                        <MIcon name="chevR" size={15} style={{ color: 'rgba(255,255,255,0.45)' }} />
                      </button>
                      <button
                        type="button"
                        className="m-btn m-btn--primary"
                        aria-label={`Xếp giờ cho ${t.title}`}
                        onClick={() => setTrayEdit({ id: t.id, scheduleDate: target })}
                      >
                        Xếp giờ
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </BottomSheet>

      {newSlot && (
        <CalendarQuickAdd
          slot={newSlot}
          labels={data.labels}
          variant="sheet"
          onSlotPreview={setDraftPreview}
          onSave={({ title, labelId, duration, slot, repeat, note, links, subtasks, due, dueTime, urgent, remind }) => {
            addTask(
              {
                title,
                labelId,
                duration,
                ...(slot ? { date: slot.date, start: slot.start, status: 'scheduled' } : {}),
                ...(note ? { note } : {}),
                ...(links?.length ? { links } : {}),
                ...(subtasks?.length ? { subtasks } : {}),
                ...(due ? { due } : {}),
                ...(due && dueTime !== undefined ? { dueTime } : {}),
                ...(urgent ? { urgent: true } : {}),
                ...(remind !== undefined ? { remind } : {}),
              },
              repeat,
            );
            if (slot) {
              setSelDate(slot.date);
              if (slot.date !== newSlot.date) setView('d');
            }
            closeDraft();
          }}
          onClose={closeDraft}
        />
      )}

      {/* Event Detail Sheet */}
      <BottomSheet
        open={Boolean(detailEv)}
        onClose={() => {
          setDetailId(null);
          setEditing(false);
          setDetailTray(null);
        }}
        label={editing ? 'Sửa việc' : 'Chi tiết việc'}
      >
        {detailEv && editing && (
          <TaskEditor
            taskId={detailEv.id}
            variant="sheet"
            embedded
            focusSchedule={editing === 'time'}
            onClose={() => setEditing(false)}
            onSaved={() => setDetailId(null)}
          />
        )}
        {detailEv && !editing && (() => {
          const detailLabel = labelsById.get(detailEv.labelId) ?? data.labels[0];
          const maxDur = detailEv.start !== undefined ? GRID_END - detailEv.start : MAX_RESIZE_DURATION;
          const quickDurs = [15, 30, 45, 60, 90, 120].filter((m) => m <= maxDur);
          const detailSubs = detailEv.subtasks ?? [];
          const detailSubDone = detailSubs.filter((s) => s.done).length;
          const detailSubPct = detailSubs.length ? Math.round((detailSubDone / detailSubs.length) * 100) : 0;
          const detailSubsFull = detailSubs.length > 0 && detailSubDone === detailSubs.length;
          return (
            <div className="m-sheet-body m-cal-detail-sheet" style={{ ['--c' as string]: detailLabel?.color ?? '#FF9AC6' } as CSSProperties}>
              <div className="m-sheet-head m-cal-detail-hd">
                <button
                  type="button"
                  className={`m-cal-done-ring${detailEv.status === 'done' ? ' on' : ''}`}
                  aria-pressed={detailEv.status === 'done'}
                  aria-label={detailEv.status === 'done' ? 'Đánh dấu chưa xong' : 'Đánh dấu đã xong'}
                  onClick={() => {
                    const nextStatus = detailEv.status === 'done' ? (detailEv.date ? 'scheduled' : 'inbox') : 'done';
                    patchTask(detailEv.id, { status: nextStatus }, nextStatus === 'done' ? 'Một bông hoa vừa nở!' : 'Đã mở lại việc');
                  }}
                >
                  <span className="m-cal-done-dot" aria-hidden="true">
                    {detailEv.status === 'done' && <MIcon name="check" size={13} />}
                  </span>
                </button>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3 className={`m-cal-detail-title${detailEv.status === 'done' ? ' done' : ''}`}>{detailEv.title}</h3>
                  <div className="m-num m-cal-detail-meta">
                    <span>{detailMeta}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="m-icon-btn"
                  onClick={() => {
                    setDetailId(null);
                    setEditing(false);
                    setDetailTray(null);
                  }}
                  aria-label="Đóng"
                >
                  <MIcon name="x" size={17} />
                </button>
              </div>

              <div className="m-cal-detail-chips">
                <button
                  type="button"
                  className={`m-cal-ichip${detailTray === 'label' ? ' open' : ''}`}
                  aria-expanded={detailTray === 'label'}
                  aria-label={`Đổi nhãn (hiện tại: ${detailLabel?.name ?? 'Cá nhân'})`}
                  onClick={() => setDetailTray((cur) => (cur === 'label' ? null : 'label'))}
                >
                  <span className="m-cal-dot" style={{ background: detailLabel?.color ?? '#FF9AC6' }} aria-hidden="true" />
                  <span>{detailLabel?.name ?? 'Cá nhân'}</span>
                  <span aria-hidden="true">▾</span>
                </button>
                <button
                  type="button"
                  className={`m-cal-ichip m-num${detailTray === 'dur' ? ' open' : ''}`}
                  aria-expanded={detailTray === 'dur'}
                  aria-label={`Đổi thời lượng (hiện tại: ${fmtDuration(detailEv.duration)})`}
                  onClick={() => setDetailTray((cur) => (cur === 'dur' ? null : 'dur'))}
                >
                  <span>{fmtDuration(detailEv.duration)}</span>
                  <span aria-hidden="true">▾</span>
                </button>
              </div>

              {detailTray === 'label' && (
                <div className="m-cal-inline-tray m-cal-inline-tray--lbl" role="group" aria-label="Chọn nhãn nhanh">
                  {data.labels.map((lb) => (
                    <button
                      key={lb.id}
                      type="button"
                      className={`m-cal-mini-pill${lb.id === detailEv.labelId ? ' on' : ''}`}
                      aria-pressed={lb.id === detailEv.labelId}
                      onClick={() => {
                        if (lb.id !== detailEv.labelId) {
                          patchTask(detailEv.id, { labelId: lb.id }, `Đã đổi nhãn “${detailEv.title}” sang ${lb.name}`);
                        }
                        setDetailTray(null);
                      }}
                    >
                      <span className="m-cal-dot" style={{ background: lb.color }} aria-hidden="true" />
                      <span>{lb.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {detailTray === 'dur' && (
                <div className="m-cal-inline-tray m-cal-inline-tray--dur" role="group" aria-label="Chọn thời lượng nhanh">
                  {quickDurs.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`m-cal-mini-pill m-num${m === detailEv.duration ? ' on' : ''}`}
                      aria-pressed={m === detailEv.duration}
                      onClick={() => {
                        if (m !== detailEv.duration) {
                          patchTask(detailEv.id, { duration: m }, `Đã đổi thời lượng “${detailEv.title}” thành ${fmtDuration(m)}`);
                        }
                        setDetailTray(null);
                      }}
                    >
                      <span>{fmtDurationShort(m)}</span>
                    </button>
                  ))}
                </div>
              )}

              {detailEv.note && <div className="m-cal-detail-note">{detailEv.note}</div>}

              {detailEv.links && detailEv.links.length > 0 && (
                <div className="m-cal-detail-links">
                  {detailEv.links.map((lk, idx) => (
                    <a key={`${lk.url}-${idx}`} className="m-cal-detail-link" href={lk.url} target="_blank" rel="noopener noreferrer">
                      <MIcon name="link" size={14} />
                      <span className="m-cal-detail-link-t">{displayLinkTitle(lk)}</span>
                      <span className="m-cal-detail-link-x" aria-hidden="true">↗</span>
                    </a>
                  ))}
                </div>
              )}

              {detailSubs.length > 0 && (
                <div className="m-cal-detail-subs">
                  <div className="m-cal-detail-subs-h m-num">
                    <span>Các bước nhỏ</span>
                    <span className={detailSubsFull ? 'm-cal-subs-cnt--full' : undefined}>
                      {detailSubDone}/{detailSubs.length}
                    </span>
                  </div>
                  <div
                    className="m-cal-subs-bar"
                    role="progressbar"
                    aria-label="Tiến độ các bước nhỏ"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={detailSubPct}
                  >
                    <div className={`m-cal-subs-fill${detailSubsFull ? ' full' : ''}`} style={{ width: `${detailSubPct}%` }} />
                  </div>
                  {detailSubs.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      role="checkbox"
                      aria-checked={s.done}
                      className={`m-cal-sub-row${s.done ? ' done' : ''}`}
                      onClick={() => {
                        const nextSubs = detailSubs.map((item) => (item.id === s.id ? { ...item, done: !item.done } : item));
                        const allDone = nextSubs.every((item) => item.done);
                        if (allDone && detailEv.status !== 'done') {
                          patchTask(detailEv.id, { subtasks: nextSubs, status: 'done' }, `Đã xong tất cả bước nhỏ — hoàn thành “${detailEv.title}”!`);
                          return;
                        }
                        if (!allDone && detailEv.status === 'done') {
                          patchTask(detailEv.id, { subtasks: nextSubs, status: detailEv.date ? 'scheduled' : 'inbox' }, `Đã mở lại bước nhỏ & “${detailEv.title}”`);
                          return;
                        }
                        patchTask(detailEv.id, { subtasks: nextSubs }, !s.done ? `Đã xong bước “${s.title}”` : `Đã mở lại bước “${s.title}”`);
                      }}
                    >
                      <span className="m-cal-sub-chk" aria-hidden="true">{s.done ? '✓' : ''}</span>
                      <span className="m-cal-sub-tx">{s.title}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="m-cal-detail-bar">
                <button
                  type="button"
                  className="m-btn m-btn--primary m-cal-detail-focus"
                  onClick={() => {
                    setDetailId(null);
                    navigate(`/tap-trung?task=${encodeURIComponent(detailEv.title)}&min=${detailEv.duration}&p=${encodeURIComponent(detailEv.labelId)}`);
                  }}
                >
                  <MIcon name="play" size={12} /> Tập trung
                </button>
                {detailEv.date && !detailSeries && (
                  <button
                    type="button"
                    className="m-btn"
                    aria-label="Dời ngày mai"
                    onClick={() => {
                      const nextDate = addDays(detailEv.date!, 1);
                      patchTask(detailEv.id, { date: nextDate }, `Đã dời “${detailEv.title}” sang ${WEEKDAY_SHORT[weekday(nextDate)]}`);
                      setDetailId(null);
                    }}
                  >
                    Dời mai
                  </button>
                )}
                <button type="button" className="m-btn" onClick={() => setEditing('all')}>
                  Sửa việc
                </button>
              </div>

              <details className="te-disclosure">
                <summary>Thao tác khác</summary>
                <div className="te-disclosure-body m-cal-detail-options">
                  {detailEv.date && (
                    <button type="button" className="m-btn" onClick={() => setEditing('time')}>
                      {detailEv.start === undefined ? 'Chọn giờ' : 'Đổi giờ'}
                    </button>
                  )}
                  {detailEv.date && (
                    <button
                      type="button"
                      className="m-btn"
                      onClick={() => {
                        const nextDate = addDays(detailEv.date!, 1);
                        const { id: _id, repeatSeriesId: _r, repeatOn: _o, doneAt: _d, ...rest } = detailEv;
                        useStore.getState().change(`Đã nhân bản sang ${WEEKDAY_SHORT[weekday(nextDate)]}`, (d) => ({
                          ...d,
                          tasks: [{ ...rest, id: makeId('t'), status: 'scheduled', date: nextDate }, ...d.tasks],
                        }));
                        setDetailId(null);
                      }}
                    >
                      Nhân bản sang ngày mai
                    </button>
                  )}
                  {detailEv.start !== undefined && (
                    <button type="button" className="m-btn" onClick={() => {
                      patchTask(detailEv.id, { start: undefined }, 'Đã bỏ giờ, vẫn giữ ngày làm');
                      setDetailId(null);
                    }}>Bỏ giờ, giữ ngày</button>
                  )}
                  {!detailSeries && (
                    <button type="button" className="m-btn" onClick={() => {
                      patchTask(detailEv.id, { status: 'inbox', date: undefined, start: undefined }, 'Đã đưa về Hộp việc');
                      setDetailId(null);
                    }}>Đưa về Hộp việc</button>
                  )}
                  {detailSeries && <MoveRepeatEditor key={detailEv.id} taskId={detailEv.id} onDone={() => setDetailId(null)} />}
                  {detailSeries && (
                    <button type="button" className="m-btn" onClick={() => {
                      useStore.getState().stopRepeat(detailSeries.id);
                      setDetailId(null);
                    }}>Dừng lặp</button>
                  )}
                  <button type="button" className="m-btn m-btn--coral" onClick={() => {
                    removeTask(detailEv.id);
                    setDetailId(null);
                  }}>
                    {detailSeries && detailEv.status !== 'done' ? 'Bỏ qua kỳ này' : 'Xóa việc'}
                  </button>
                </div>
              </details>
            </div>
          );
        })()}
      </BottomSheet>
    </>
  );
}
