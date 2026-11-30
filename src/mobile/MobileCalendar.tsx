import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MoveRepeatEditor, RepeatPicker, validRepeat } from '../components/RepeatPicker';
import { GoogleBusyNotice } from '../components/GoogleBusyNotice';
import { askAgent } from '../lib/agentActions';
import { MemoryBlocks } from '../components/MemoryBlocks';
import { DAY_END, GRID_HOURS, GRID_START, addMonths, busyEventsOn, eventsOf, layoutLanes, monthGrid, nextFreeStart, weekFrom, type Ev } from '../lib/calendar';
import { flyToToday, useFreshKeys } from '../lib/feedback';
import { useGoogleBusy } from '../lib/googleCalendar';
import { freeSlots } from '../lib/schedule';
import { WEEKDAY_SHORT, addDays, fmtClock, fmtDuration, fromIso, startOfWeek, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { FLOWERS, Plant, TodayPlant } from '../pages/lich/Plant';
import { useStore } from '../store/store';
import type { RepeatRule } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';

const PX_DAY = 84;
const PX_3D = 68;

export function MobileCalendar() {
  const navigate = useNavigate();
  const { today, now } = useClock();
  const busy = useGoogleBusy();

  const data = useStore((s) => s.data);
  const addTask = useStore((s) => s.addTask);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);

  const [view, setView] = useState<'d' | 'w' | 'm'>('d');
  const [selDate, setSelDate] = useState(today);
  const [trayOpen, setTrayOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const [newStart, setNewStart] = useState(() => Math.min(DAY_END - 60, Math.max(GRID_START, Math.ceil((now + 15) / 15) * 15)));
  const [newDur, setNewDur] = useState(45);
  const [newTitle, setNewTitle] = useState('');
  const [newLabelId, setNewLabelId] = useState(data.labels[0]?.id ?? 'viec');
  const [repeat, setRepeat] = useState<RepeatRule>();

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (view === 'm') return;
    const pxH = view === 'd' ? PX_DAY : PX_3D;
    const el = scrollRef.current;
    if (el) el.scrollTop = Math.max(0, ((now - GRID_START - 120) / 60) * pxH);
  }, [view]);

  const labelsById = new Map(data.labels.map((l) => [l.id, l]));
  const inbox = useMemo(() => data.tasks.filter((t) => t.status === 'inbox'), [data.tasks]);
  // việc vừa vào lịch mọc lên rồi highlight vàng nhạt
  const freshIds = useFreshKeys(data.tasks.filter((t) => t.status === 'scheduled' && t.start !== undefined).map((t) => t.id));
  const stripDates = useMemo(() => weekFrom(startOfWeek(selDate)), [selDate]);

  const dObj = fromIso(selDate);
  const hours = Array.from({ length: GRID_HOURS + 1 }, (_, i) => 6 + i);

  const dayEvs = useMemo(() => eventsOf(data.tasks, selDate), [data.tasks, selDate]);
  const dayBlocks = useMemo(() => [...dayEvs, ...busyEventsOn(busy, selDate)], [dayEvs, busy, selDate]);
  const dayLaid = useMemo(() => layoutLanes(dayEvs, 30), [dayEvs]);
  const dayFreeSlots = useMemo(() => freeSlots(dayBlocks, selDate === today ? Math.max(GRID_START, Math.ceil(now / 15) * 15) : GRID_START, DAY_END, 45).slice(0, 3), [dayBlocks, now, selDate, today]);

  const colDates = useMemo(() => [addDays(selDate, -1), selDate, addDays(selDate, 1)], [selDate]);

  const grid = useMemo(() => monthGrid(selDate), [selDate]);
  const visibleStart = view === 'm' ? grid.days[0] : view === 'w' ? colDates[0] : selDate;
  const visibleEnd = view === 'm' ? grid.days[grid.days.length - 1] : view === 'w' ? colDates[2] : selDate;
  useEffect(() => {
    if (visibleEnd >= today) useStore.getState().refreshRepeats(visibleStart < today ? today : visibleStart, visibleEnd);
  }, [visibleStart, visibleEnd, today, data.taskSeries]);
  const detailEv = data.tasks.find((t) => t.id === detailId) ?? null;
  const detailSeries = data.taskSeries?.find((s) => s.id === detailEv?.repeatSeriesId);

  const toggleEvDone = (ev: Ev, from?: Element | null) => {
    if (!ev.done) flyToToday(from);
    const next = ev.done ? 'scheduled' : 'done';
    patchTask(ev.id, { status: next }, next === 'done' ? 'Một bông hoa vừa nở!' : 'Đã mở lại việc');
  };

  const openNewAt = (startMin: number, dur = 45) => {
    setNewStart(startMin);
    setNewDur(dur);
    setNewTitle('');
    setRepeat(undefined);
    setNewOpen(true);
  };

  const saveNew = () => {
    addTask({
      title: newTitle.trim() || 'Việc mới',
      labelId: newLabelId,
      duration: newDur,
      status: 'scheduled',
      date: selDate,
      start: Math.min(newStart, DAY_END - newDur),
    }, repeat || undefined);
    setNewOpen(false);
    setNewTitle('');
  };

  return (
    <>
      <header className="m-topbar">
        <button
          type="button"
          className="m-btn"
          style={{ background: 'transparent', padding: '0 6px', fontSize: 18, fontWeight: 800 }}
          onClick={() => setSelDate(view === 'm' ? addMonths(selDate, 1) : today)}
        >
          Thg {dObj.getMonth() + 1} <MIcon name="chevD" size={15} style={{ color: 'rgba(255,255,255,0.6)' }} />
        </button>

        <div className="m-seg">
          {([['d', 'Ngày'], ['w', '3N'], ['m', 'Tháng']] as const).map(([k, lbl]) => (
            <button key={k} type="button" className={view === k ? 'on' : ''} aria-pressed={view === k} onClick={() => setView(k)}>{lbl}</button>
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

      <div key={view} className="m-view-anim">
        {view === 'd' && (
        <>
          <div style={{ padding: '0 12px 8px', display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, flexShrink: 0 }}>
            {stripDates.map((iso) => {
              const dt = fromIso(iso);
              const evs = eventsOf(data.tasks, iso);
              const active = iso === selDate;
              const isTd = iso === today;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelDate(iso)}
                  style={{
                    minHeight: 54,
                    borderRadius: 20,
                    padding: '6px 2px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    border: active ? '1px solid rgba(255,255,255,0.85)' : '1px solid transparent',
                    background: active ? '#fff' : 'rgba(255,255,255,0.06)',
                    color: active ? '#13221A' : '#fff',
                    transition: 'transform 0.35s var(--spring), background-color 0.2s',
                  }}
                >
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: active ? '#5B6A60' : isTd ? '#FFD27A' : 'rgba(255,255,255,0.68)' }}>
                    {isTd ? 'Nay' : WEEKDAY_SHORT[weekday(iso)]}
                  </span>
                  <span className="m-num" style={{ fontSize: 14, fontWeight: 800 }}>{dt.getDate()}</span>
                  <span style={{ display: 'flex', gap: 2, height: 5, alignItems: 'center' }}>
                    {evs.slice(0, 4).map((e) => (
                      <i key={e.id} style={{ width: 4, height: 4, borderRadius: 999, background: labelsById.get(e.labelId)?.color ?? '#FF9AC6' }} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <div ref={scrollRef} className="m-no-sb m-scroll-fade-b" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px 140px' }}>
            <div style={{ position: 'relative', marginLeft: 48, paddingLeft: 10, height: GRID_HOURS * PX_DAY + 24 }}>
              <span style={{ position: 'absolute', left: 0, top: 4, bottom: 8, width: 4, borderRadius: 999, opacity: 0.9, background: 'linear-gradient(180deg, #5C9CE0 0%, #9A88A8 45%, #3A4A7C 75%, #142144 100%)' }} />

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

              {selDate === today && now >= GRID_START && now <= GRID_START + GRID_HOURS * 60 && (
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

              {dayLaid.map((ev) => {
                const col = labelsById.get(ev.labelId)?.color ?? '#FFB45C';
                const top = ((ev.start - GRID_START) / 60) * PX_DAY + 10;
                const h = Math.max(42, (ev.duration / 60) * PX_DAY - 4);
                const wPct = 100 / ev.lanes;
                const lPct = ev.lane * wPct;
                return (
                  <div
                    key={ev.id}
                    className={freshIds.has(ev.id) ? 'm-fresh' : undefined}
                    title={`${ev.title} · ${fmtClock(ev.start)} – ${fmtClock(ev.start + ev.duration)}`}
                    onClick={() => setDetailId(ev.id)}
                    style={{
                      position: 'absolute',
                      zIndex: 8,
                      top,
                      height: h,
                      left: `calc(12px + ${lPct}% * 0.96)`,
                      width: `calc(${wPct}% - 14px)`,
                      borderRadius: 14,
                      padding: '6px 8px 6px 12px',
                      border: `1px solid color-mix(in srgb, ${col} 46%, rgba(255,255,255,0.12))`,
                      background: `color-mix(in srgb, ${col} 22%, #111D35)`,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className={`m-trunc${ev.done ? ' m-trunc--done' : ''}`} style={{ fontSize: 13, fontWeight: 700, textDecoration: ev.done ? 'line-through' : 'none' }}>{ev.title}</div>
                      {/* khối từ 1 giờ trở xuống: giờ đã nằm trên trục giờ, chạm vào xem chi tiết */}
                      {ev.duration > 60 && <div className="m-num" style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>{fmtClock(ev.start)} – {fmtClock(ev.start + ev.duration)}</div>}
                    </div>
                    <button
                      type="button"
                      className="m-icon-btn"
                      style={{ background: 'transparent' }}
                      aria-label={`${ev.done ? 'Mở lại' : 'Xong'}: ${ev.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleEvDone(ev, e.currentTarget);
                      }}
                    >
                      <span style={{ width: 32, height: 32, borderRadius: 999, border: '1px solid rgba(255,255,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: ev.done ? '#fff' : 'rgba(255,255,255,0.1)', color: ev.done ? '#13221A' : '#fff' }}>
                        <MIcon name="check" size={14} />
                      </span>
                    </button>
                  </div>
                );
              })}

              {selDate === today &&
                dayFreeSlots.map((sl) => {
                  const dur = Math.min(60, sl.end - sl.start);
                  return (
                    <button
                      key={sl.start}
                      type="button"
                      onClick={() => openNewAt(sl.start, dur)}
                      style={{
                        position: 'absolute',
                        left: 12,
                        right: 0,
                        top: ((sl.start - GRID_START) / 60) * PX_DAY + 12,
                        height: Math.max(46, (dur / 60) * PX_DAY - 8),
                        borderRadius: 14,
                        border: '1px dashed rgba(255,255,255,0.22)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0 12px',
                        fontSize: 12,
                        color: 'rgba(255,255,255,0.7)',
                      }}
                    >
                      <span>+ Trống {fmtDuration(sl.end - sl.start)}</span>
                      <span className="m-num">{fmtClock(sl.start)} – {fmtClock(sl.end)}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </>
      )}

      {view === 'w' && (
        <>
          <div style={{ padding: '0 12px 8px', display: 'grid', gridTemplateColumns: '44px 1fr 1fr 1fr', gap: 4, textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', flexShrink: 0 }}>
            <div />
            {colDates.map((iso) => {
              const dt = fromIso(iso);
              const isTd = iso === today;
              return (
                <button key={iso} type="button" onClick={() => setSelDate(iso)} className={isTd ? 'm-today-cell' : undefined} style={{ borderRadius: 12, padding: '6px 2px' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: isTd ? '#FFD27A' : 'rgba(255,255,255,0.72)' }}>{WEEKDAY_SHORT[weekday(iso)]}</div>
                  <div className="m-num" style={{ fontSize: 14, fontWeight: 800, color: isTd ? '#FFD27A' : '#fff' }}>{dt.getDate()}</div>
                </button>
              );
            })}
          </div>
          <div ref={scrollRef} className="m-no-sb m-scroll-fade-b" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px 140px' }}>
            <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: '44px 1fr 1fr 1fr', gap: 4, marginTop: 4, height: GRID_HOURS * PX_3D + 16 }}>
              {hours.map((h, idx) => (
                <div key={h} style={{ position: 'absolute', left: 44, right: 0, top: idx * PX_3D + 6, borderTop: '1px solid rgba(255,255,255,0.09)', pointerEvents: 'none' }} />
              ))}
              <div className="m-num" style={{ position: 'relative', fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.72)' }}>
                {hours.map((h, idx) => (
                  h % 2 === 0 ? <span key={h} style={{ position: 'absolute', left: 0, top: idx * PX_3D - 1 }}>{h}:00</span> : null
                ))}
              </div>
              {colDates.map((iso) => {
                const evs = eventsOf(data.tasks, iso);
                const isTd = iso === today;
                return (
                  <div key={iso} style={{ position: 'relative', borderLeft: '1px solid rgba(255,255,255,0.1)', background: isTd ? 'rgba(255,210,122,0.04)' : undefined }}>
                    {isTd && now >= GRID_START && now <= GRID_START + GRID_HOURS * 60 && (
                      <div style={{ position: 'absolute', left: 0, right: 0, top: ((now - GRID_START) / 60) * PX_3D + 6, height: 1.5, background: 'rgba(255, 210, 122, 0.82)', zIndex: 2, pointerEvents: 'none' }}>
                        <span style={{ position: 'absolute', left: -3, top: -2.25, width: 6, height: 6, borderRadius: 999, background: '#FFD27A' }} />
                      </div>
                    )}
                    <MemoryBlocks date={iso} hh={PX_3D} top0={6} />
                    {evs.map((ev) => {
                      const col = labelsById.get(ev.labelId)?.color ?? '#FFB45C';
                      const top = ((ev.start - GRID_START) / 60) * PX_3D + 6;
                      const h = Math.max(38, (ev.duration / 60) * PX_3D - 4);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          className={freshIds.has(ev.id) ? 'm-fresh' : undefined}
                          aria-label={`${ev.title}, ${fmtClock(ev.start)} – ${fmtClock(ev.start + ev.duration)}`}
                          onClick={() => setDetailId(ev.id)}
                          style={{
                            position: 'absolute',
                            zIndex: 3,
                            left: 3,
                            right: 3,
                            top,
                            height: h,
                            borderRadius: 10,
                            padding: '4px 7px',
                            textAlign: 'left',
                            border: `1px solid color-mix(in srgb, ${col} 44%, rgba(255,255,255,0.1))`,
                            background: `color-mix(in srgb, ${col} 22%, #111D35)`,
                            overflow: 'hidden',
                          }}
                        >
                          <b className={`m-trunc${ev.done ? ' m-trunc--done' : ''}`} style={{ display: 'block', fontSize: 11.5, textDecoration: ev.done ? 'line-through' : 'none' }}>{ev.title}</b>
                          {ev.duration > 60 && <span className="m-num" style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>{fmtClock(ev.start)}</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {view === 'm' && (
        <div className="m-scroll-area m-no-sb" style={{ paddingBottom: 140 }}>
          <div className="m-card" style={{ padding: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', textAlign: 'center', fontSize: 11.5, fontWeight: 700, color: 'rgba(255,255,255,0.72)', paddingBottom: 6 }}>
              {WEEKDAY_SHORT.map((w) => <span key={w}>{w}</span>)}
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
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{dObj.getDate()} tháng {dObj.getMonth() + 1} · {dayEvs.length} việc đã xếp</h3>
              <button type="button" className="m-btn" style={{ color: '#FFD27A' }} onClick={() => setView('d')}>Mở ngày ›</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {dayEvs.length === 0 ? (
                <div className="m-card" style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.6)' }}>Chưa có việc nào trong ngày này.</div>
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
                      <span className="m-num" style={{ fontWeight: 700, color: 'rgba(255,255,255,0.75)' }}>{fmtClock(ev.start)}</span>
                      <span className={`m-trunc${ev.done ? ' m-trunc--done' : ''}`} style={{ flex: 1, fontWeight: 600, textDecoration: ev.done ? 'line-through' : 'none' }}>{ev.title}</span>
                      <span className="m-num" style={{ color: 'rgba(255,255,255,0.72)' }}>{ev.duration}p</span>
                    </button>
                  ))}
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
            onClick={() => setTrayOpen(true)}
          >
            <MIcon name="inbox" size={15} />
            <span>Chưa xếp</span>
            <span className="m-num" style={{ padding: '1px 6px', borderRadius: 999, background: '#C83E25', color: '#fff', fontSize: 11.5, fontWeight: 800 }}>{inbox.length}</span>
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => openNewAt(Math.min(DAY_END - 60, Math.max(GRID_START, Math.ceil((now + 15) / 15) * 15)))}
          aria-label="Thêm lịch"
          style={{ pointerEvents: 'auto', width: 48, height: 48, borderRadius: 999, background: '#fff', color: '#13221A', boxShadow: '0 14px 32px rgba(0,0,0,0.48)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <MIcon name="plus" size={22} />
        </button>
      </div>

      {/* Tray Bottom Sheet */}
      <BottomSheet open={trayOpen} onClose={() => setTrayOpen(false)} label="Chưa xếp lịch">
        <div className="m-sheet-body" style={{ maxHeight: '65dvh' }}>
          <div className="m-sheet-head">
            <h3>Chưa xếp lịch ({inbox.length})</h3>
            <button type="button" className="m-icon-btn" onClick={() => setTrayOpen(false)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
          </div>
          {inbox.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.65)' }}>Hộp việc đã trống.</p>
          ) : (
            inbox.map((t) => {
              const at = nextFreeStart(dayBlocks, selDate === today ? Math.max(GRID_START, Math.ceil((now + 10) / 15) * 15) : GRID_START, t.duration);
              return (
                <div key={t.id} className="m-card" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 999, background: labelsById.get(t.labelId)?.color ?? '#FF9AC6', flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="m-trunc" style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</div>
                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>{fmtDuration(t.duration)}{at !== null ? ` · trống ${fmtClock(at)}` : ''}</div>
                  </div>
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
      </BottomSheet>

      {/* New Calendar Event Sheet */}
      <BottomSheet open={newOpen} onClose={() => setNewOpen(false)} label="Thêm lịch mới">
        <div className="m-sheet-body">
          <div className="m-sheet-head" style={{ alignItems: 'center' }}>
            <span className="m-num" style={{ fontSize: 12.5, fontWeight: 700, color: '#FFD27A' }}>
              {WEEKDAY_SHORT[weekday(selDate)]} {dObj.getDate()}/{dObj.getMonth() + 1} · {fmtClock(Math.min(newStart, DAY_END - newDur))} – {fmtClock(Math.min(newStart + newDur, DAY_END))}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="m-btn m-num" onClick={() => setNewStart((s) => Math.max(GRID_START, s - 15))}>-15p</button>
              <button type="button" className="m-btn m-num" onClick={() => setNewStart((s) => Math.min(DAY_END - newDur, s + 15))}>+15p</button>
              <button type="button" className="m-icon-btn" onClick={() => setNewOpen(false)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
            </div>
          </div>
          <input autoFocus className="m-input" value={newTitle} maxLength={300} onChange={(e) => setNewTitle(e.target.value)} placeholder="Tên việc mới..." aria-label="Tên việc mới" />
          <RepeatPicker date={selDate} start={Math.min(newStart, DAY_END - newDur)} duration={newDur} rule={repeat} onChange={setRepeat} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
            {[15, 30, 45, 60, 90].map((d) => (
              <button key={d} type="button" className={`m-btn m-num${newDur === d ? ' m-btn--primary' : ''}`} style={{ padding: 0 }} onClick={() => {
                setNewDur(d);
                setNewStart((s) => Math.min(s, DAY_END - d));
              }}>{d}p</button>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {data.labels.map((l) => (
              <button key={l.id} type="button" className={`m-btn${newLabelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setNewLabelId(l.id)}>
                <i style={{ width: 8, height: 8, borderRadius: 999, background: l.color }} /> {l.name}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setNewOpen(false)}>Hủy</button>
            <button type="button" className="m-btn m-btn--primary" style={{ flex: 2 }} disabled={!validRepeat(repeat, selDate)} onClick={saveNew}>Lưu lên Lịch</button>
          </div>
        </div>
      </BottomSheet>

      {/* Event Detail Sheet */}
      <BottomSheet open={Boolean(detailEv)} onClose={() => setDetailId(null)} label="Chi tiết việc">
        {detailEv && (
          <div className="m-sheet-body">
            <div className="m-sheet-head">
              <div>
                <div className="m-num" style={{ fontSize: 12, fontWeight: 700, color: '#FFD27A' }}>
                  {detailEv.start !== undefined ? `${fmtClock(detailEv.start)} – ${fmtClock(detailEv.start + detailEv.duration)}` : 'Hôm nay'} · {labelsById.get(detailEv.labelId)?.name ?? 'Cá nhân'}
                </div>
                <h3 style={{ marginTop: 4 }}>{detailEv.title}</h3>
              </div>
              <button type="button" className="m-icon-btn" onClick={() => setDetailId(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
            </div>
            <button
              type="button"
              className="m-btn m-btn--primary"
              onClick={() => {
                setDetailId(null);
                navigate(`/tap-trung?task=${encodeURIComponent(detailEv.title)}&p=${encodeURIComponent(detailEv.labelId)}`);
              }}
            >
              <MIcon name="play" size={12} /> Bắt đầu tập trung
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
              <button type="button" className="m-btn" onClick={() => {
                useStore.getState().stopRepeat(detailSeries.id);
                setDetailId(null);
              }}>Dừng lặp</button>
            )}
          </div>
        )}
      </BottomSheet>
    </>
  );
}
