import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { askAgent } from '../lib/agentActions';
import { autoPlan } from '../lib/autoplan';
import { GRID_START, busyEventsOn, eventsOf, nextFreeStart } from '../lib/calendar';
import { useGoogleBusy } from '../lib/googleCalendar';
import { dueInfo, dueIsSoon } from '../lib/due';
import { useHint } from '../lib/hint';
import { flyToToday, useFreshKeys } from '../lib/feedback';
import { addDays, ceilTo, diffDays, fmtClock, fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { EmptyState } from '../components/EmptyState';
import { TaskEditor } from '../components/TaskEditor';
import { MIcon } from './MobileIcons';
import { MobileQuickTaskSheet } from './MobileQuickTaskSheet';

export function MobileInbox() {
  const navigate = useNavigate();
  const { today, now } = useClock();
  const busy = useGoogleBusy();

  const data = useStore((s) => s.data);
  const historyLen = useStore((s) => s.history.length);
  const undo = useStore((s) => s.undo);
  const patchTask = useStore((s) => s.patchTask);
  const patchTasks = useStore((s) => s.patchTasks);
  const removeTask = useStore((s) => s.removeTask);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);

  const [mode, setMode] = useState<'list' | 'cards'>('list');
  const [filter, setFilter] = useState<string>('all');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  /** đang sửa việc trong cùng bảng thao tác (không chồng hai bảng) */
  const [editing, setEditing] = useState(false);
  /** việc đang mở bảng sửa từ chế độ Từng việc */
  const [cardEdit, setCardEdit] = useState<{ id: string; schedule?: { date: string; start?: number } } | null>(null);
  const cardsHint = useHint('m-inbox-cards');

  const inboxAll = useMemo(() => data.tasks.filter((t) => t.status === 'inbox'), [data.tasks]);
  const freshIds = useFreshKeys(inboxAll.map((t) => t.id));

  const filtered = filter === 'all' ? inboxAll : inboxAll.filter((t) => t.labelId === filter);
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));
  const todayEvs = useMemo(() => [...eventsOf(data.tasks, today), ...busyEventsOn(busy, today)], [data.tasks, busy, today]);
  const fromNow = ceilTo(now + 10, 15);

  const shortBatch = inboxAll.filter((t) => t.duration <= 25).slice(0, 2);
  const batchDur = shortBatch.reduce((s, t) => s + t.duration, 0);
  const batchSlot = shortBatch.length ? nextFreeStart(todayEvs, fromNow, Math.max(15, batchDur)) : null;

  const runFallbackAutoPlan = () => {
    const res = autoPlan(inboxAll, data.tasks, { today, now, busy });
    if (!res.patches.size) {
      say('Hộp việc đã gọn gàng rồi.');
      return;
    }
    change(`Đã xếp ${res.today} việc hôm nay, ${res.tomorrow} việc ngày mai`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => (res.patches.has(t.id) ? { ...t, ...res.patches.get(t.id) } : t)),
    }));
  };

  const askAutoPlan = () => {
    askAgent('Xếp giúp mình các việc trong Hộp việc vào lịch trống hợp lý nhất hôm nay và ngày mai nhé.', {
      fallback: { label: 'Dùng Nhịp tự xếp ngay', run: runFallbackAutoPlan },
    });
  };

  // Giữ form đang sửa nếu đồng bộ đã chuyển việc khỏi Hộp việc.
  const selectedTask = (editing ? data.tasks : inboxAll).find((t) => t.id === activeId) ?? null;

  useEffect(() => {
    if (!selectedTask) {
      setEditing(false);
      setActiveId(null);
    }
  }, [selectedTask]);

  const slot1 = selectedTask ? nextFreeStart(todayEvs, fromNow, selectedTask.duration) : null;
  const slot2 = selectedTask && slot1 !== null ? nextFreeStart(todayEvs, slot1 + selectedTask.duration + 15, selectedTask.duration) : null;

  const ageOf = (t: Task) => Math.max(0, diffDays(today, t.createdAt));
  const topCard = filtered[0];
  const todayStart = topCard ? nextFreeStart(todayEvs, fromNow, topCard.duration) : null;

  const cardAct = (act: 'today' | 'later' | 'sched' | 'gone', from?: Element | null) => {
    const top = filtered[0];
    if (!top) return;
    if (act === 'gone') {
      removeTask(top.id);
      return;
    }
    if (act === 'later') {
      patchTask(top.id, { status: 'later' }, `Đã chuyển “${top.title}” sang Để sau`);
      return;
    }
    if (act === 'sched') {
      const date = todayStart === null ? addDays(today, 1) : today;
      const start = todayStart ?? nextFreeStart(
        [...eventsOf(data.tasks, date), ...busyEventsOn(busy, date)],
        GRID_START,
        top.duration,
      );
      setCardEdit({ id: top.id, schedule: { date, ...(start === null ? {} : { start }) } });
      return;
    }
    flyToToday(from);
    patchTask(
      top.id,
      { status: 'scheduled', date: today, start: todayStart ?? undefined },
      todayStart === null ? `Đã đưa “${top.title}” vào Hôm nay · chưa có giờ` : `Đã xếp lúc ${fmtClock(todayStart)}`,
    );
  };

  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">
          Hộp việc <span className="m-topbar-sub m-num">{inboxAll.length}</span>
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {mode === 'cards' && historyLen > 0 && (
            <button type="button" className="m-btn" style={{ height: 44, padding: '0 12px', color: '#FFD27A' }} onClick={undo}>
              <MIcon name="undo" size={14} /> Hoàn tác
            </button>
          )}
          <div className="m-seg">
            <button type="button" className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>Danh sách</button>
            <button type="button" className={mode === 'cards' ? 'on' : ''} onClick={() => setMode('cards')}>Từng việc</button>
          </div>
          {mode === 'list' && (
            <button type="button" className="m-icon-btn m-icon-btn--ai" onClick={askAutoPlan} aria-label="Nhịp tự xếp">
              <MIcon name="spark" size={17} />
            </button>
          )}
        </div>
      </header>

      <div key={mode} className="m-view-anim">
        {mode === 'list' ? (
          <>
            {/* Filter chips */}
            <div className="m-no-sb m-scroll-fade-r" style={{ padding: '4px 32px 6px 16px', display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 }}>
              <button
                type="button"
                className={`m-btn m-num${filter === 'all' ? ' m-btn--primary' : ''}`}
                onClick={() => setFilter('all')}
              >
                Tất cả <b style={{ opacity: 0.8 }}>{inboxAll.length}</b>
              </button>
              {data.labels.map((l) => {
                const cnt = inboxAll.filter((t) => t.labelId === l.id).length;
                const on = filter === l.id;
                // nhãn không có việc nào thì không hiện chip (trừ khi đang được chọn)
                if (cnt === 0 && !on) return null;
                return (
                  <button key={l.id} type="button" className={`m-btn m-num${on ? ' m-btn--primary' : ''}`} aria-pressed={on} onClick={() => setFilter(l.id)}>
                    <i style={{ width: 8, height: 8, borderRadius: 999, background: l.color }} />
                    {l.name}
                    {cnt > 0 && <b style={{ opacity: 0.8 }}>{cnt}</b>}
                  </button>
                );
              })}
            </div>

            <div className="m-scroll-area m-no-sb" style={{ paddingBottom: 144, gap: 8 }}>
              {batchSlot !== null && shortBatch.length > 0 && (
                <div className="m-ai-card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                  <MIcon name="spark" size={15} style={{ color: '#D4CAFF' }} />
                  <span style={{ flex: 1, color: 'rgba(255,255,255,0.92)' }}>
                    <b>{shortBatch.length} việc ngắn</b> vừa khít <b>{fmtClock(batchSlot)}</b> hôm nay.
                  </span>
                  <button
                    type="button"
                    className="m-btn m-btn--primary"
                    style={{ padding: '0 14px' }}
                    onClick={() => {
                      let cur = batchSlot;
                      change(`Đã xếp ${shortBatch.length} việc ngắn lúc ${fmtClock(batchSlot)}`, (d) => ({
                        ...d,
                        tasks: d.tasks.map((t) => {
                          const idx = shortBatch.findIndex((s) => s.id === t.id);
                          if (idx < 0) return t;
                          const sAt = cur;
                          cur += t.duration;
                          return { ...t, status: 'scheduled', date: today, start: sAt };
                        }),
                      }));
                    }}
                  >
                    Xếp vào
                  </button>
                </div>
              )}

              {filtered.length === 0 ? (
                <div className="m-card">
                  <EmptyState art="inbox" title="Hộp việc trống trơn" description="Chạm nút + bên dưới để ghi nhanh việc mới." />
                </div>
              ) : (
                <div className="m-glass-list">
                  {filtered.map((t) => {
                    const lb = labelsById.get(t.labelId);
                    const dInfo = dueInfo(t.due, t.dueTime, today);
                    const age = ageOf(t);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={'m-list-row' + (freshIds.has(t.id) ? ' m-fresh' : '')}
                        aria-label={[t.title, t.urgent ? 'gấp' : '', lb?.name ?? 'Cá nhân', fmtDuration(t.duration), dInfo?.text, age >= 7 ? `để ${age} ngày` : ''].filter(Boolean).join(', ')}
                        onClick={() => {
                          setEditing(false);
                          setActiveId(t.id);
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 999,
                            background: age >= 7 ? 'transparent' : lb?.color ?? '#FF9AC6',
                            border: age >= 7 ? '2px dashed #9C8466' : 'none',
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: age >= 7 ? 'rgba(255,255,255,0.75)' : '#fff' }}>
                            {t.title}
                            {t.urgent && <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 800, color: '#FF9C80' }}>Gấp</span>}
                          </div>
                          {/* nhãn là chấm màu bên trái; hạn chót chỉ hiện khi ≤ 3 ngày hoặc đã trễ (đủ chữ trong tên đọc của dòng) */}
                          <div title={[lb?.name ?? 'Cá nhân', dInfo?.text].filter(Boolean).join(' · ')} style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            <span>{fmtDuration(t.duration)}</span>
                            {dInfo && dueIsSoon(t.due, today) && (
                              <>
                                <span>·</span>
                                <span style={{ color: dInfo.level === 'due0' ? '#FF9C80' : '#FFD27A', fontWeight: 600 }}>{dInfo.text}</span>
                              </>
                            )}
                            {age >= 7 && (
                              <>
                                <span>·</span>
                                <span style={{ color: '#FFD27A' }}>để {age} ngày</span>
                              </>
                            )}
                          </div>
                        </div>
                        <MIcon name="chevR" size={16} style={{ color: 'rgba(255,255,255,0.4)' }} />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Từng việc mode */
          <div style={{ flex: 1, minHeight: 0, padding: '4px 16px calc(max(10px, env(safe-area-inset-bottom)) + 74px)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div className="m-num" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'rgba(255,255,255,0.6)', flexShrink: 0 }}>
              <span>{filtered.length} việc chờ xếp{filter !== 'all' ? ` · ${labelsById.get(filter)?.name ?? 'Nhãn đã chọn'}` : ''}</span>
            </div>

            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '12px 0' }}>
              <div style={{ position: 'relative', flex: 1, maxHeight: 390 }}>
                {filtered[2] && <div style={{ position: 'absolute', inset: 0, transform: 'translateY(24px) scale(0.9)', opacity: 0.3, borderRadius: 28, background: '#1F3154', border: '1px solid rgba(255,255,255,0.15)' }} />}
                {filtered[1] && <div style={{ position: 'absolute', inset: 0, transform: 'translateY(12px) scale(0.95)', opacity: 0.6, borderRadius: 28, background: '#283E68', border: '1px solid rgba(255,255,255,0.2)' }} />}
                {filtered[0] ? (() => {
                  const top = filtered[0];
                  const lb = labelsById.get(top.labelId);
                  const dInfo = dueInfo(top.due, top.dueTime, today);
                  const age = ageOf(top);
                  const freeAt = nextFreeStart(todayEvs, fromNow, top.duration);
                  return (
                    <div style={{ position: 'relative', height: '100%', borderRadius: 28, padding: 20, background: 'linear-gradient(135deg, #334D7A, #203254)', border: '1px solid rgba(255,255,255,0.25)', boxShadow: '0 22px 44px rgba(0,0,0,0.45)', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.8)' }}>
                        <span style={{ width: 10, height: 10, borderRadius: 999, background: lb?.color ?? '#FF9AC6', flexShrink: 0 }} />
                        <span className="m-trunc">{lb?.name ?? 'Cá nhân'}</span>
                        {top.urgent ? (
                          <span className="m-slot-coral" style={{ padding: '2px 10px', borderRadius: 999, color: '#FFB4A4', fontWeight: 700, flexShrink: 0 }}>Gấp</span>
                        ) : age >= 7 ? (
                          <span className="m-num" style={{ color: '#FFD27A', flexShrink: 0 }}>để {age} ngày</span>
                        ) : null}
                        <button
                          type="button"
                          className="m-btn"
                          style={{ marginLeft: 'auto', padding: '0 14px' }}
                          onClick={() => setCardEdit({ id: top.id })}
                        >
                          Sửa
                        </button>
                      </div>
                      <h2 style={{ margin: '16px 0 0', fontSize: 24, fontWeight: 800, lineHeight: 1.25 }}>{top.title}</h2>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, fontSize: 12 }}>
                        <span className="m-num" style={{ padding: '4px 12px', borderRadius: 999, background: 'rgba(255,255,255,0.1)', fontWeight: 600 }}>{fmtDuration(top.duration)}</span>
                        {dInfo && <span className="m-slot-coral" style={{ padding: '4px 12px', borderRadius: 999, color: '#FFB4A4', fontWeight: 700 }}>{dInfo.text}</span>}
                      </div>
                      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="m-ai-card" style={{ padding: 12, fontSize: 12, color: 'rgba(255,255,255,0.92)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                          <MIcon name="spark" size={15} style={{ color: '#D4CAFF', marginTop: 2 }} />
                          <span>
                            {freeAt !== null
                              ? <>Khung <b>{fmtClock(freeAt)} – {fmtClock(freeAt + top.duration)}</b> hôm nay đang trống, xếp vào rất vừa vặn.</>
                              : 'Hôm nay không còn giờ đủ dài. Chọn Lên lịch để kiểm tra ngày mai.'}
                          </span>
                        </div>
                        {cardsHint.open && <div style={{ textAlign: 'center', fontSize: 11.5, color: 'rgba(255,255,255,0.75)' }}>Chọn 1 hành động bên dưới để dọn gọn thẻ này</div>}
                      </div>
                    </div>
                  );
                })() : (
                  <div className="m-card" style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 24 }}>
                    <EmptyState art="inbox" title="Hộp việc trống trơn" description="Đầu óc nhẹ hẳn rồi." />
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 8, flexShrink: 0 }}>
              <button type="button" className="m-btn m-btn--primary m-btn--tall" style={{ whiteSpace: 'normal' }} onClick={(e) => cardAct('today', e.currentTarget)} disabled={!filtered.length}><MIcon name="sun" size={16} /> {todayStart === null && topCard ? 'Hôm nay · chưa có giờ' : 'Hôm nay'}</button>
              <button type="button" className="m-btn m-btn--tall" onClick={() => cardAct('later')} disabled={!filtered.length}><MIcon name="moon" size={16} /> Để sau</button>
              <button type="button" className="m-btn m-btn--tall" onClick={(e) => cardAct('sched', e.currentTarget)} disabled={!filtered.length}><MIcon name="cal" size={16} /> Lên lịch</button>
              <button type="button" className="m-btn m-btn--coral m-btn--tall" onClick={() => cardAct('gone')} disabled={!filtered.length}><MIcon name="trash" size={16} /> Bỏ</button>
            </div>
          </div>
        )}
      </div>

      {mode === 'list' && (
        <button type="button" className="m-fab" onClick={() => setQuickOpen(true)} aria-label="Thêm việc">
          <MIcon name="plus" size={22} />
        </button>
      )}

      {/* Task Action Bottom Sheet */}
      <BottomSheet open={Boolean(selectedTask)} onClose={() => { setActiveId(null); setEditing(false); }} label={editing ? 'Sửa việc' : 'Thao tác việc'} tall={editing}>
        {selectedTask && editing && (
          <TaskEditor taskId={selectedTask.id} variant="sheet" embedded onClose={() => setEditing(false)} onSaved={() => setActiveId(null)} />
        )}
        {selectedTask && !editing && (
          <div className="m-sheet-body">
            <div className="m-sheet-head">
              <div>
                <div className="m-sheet-kicker">{labelsById.get(selectedTask.labelId)?.name ?? 'Cá nhân'} · {fmtDuration(selectedTask.duration)}</div>
                <h3 style={{ marginTop: 4 }}>{selectedTask.title}</h3>
              </div>
              <button type="button" className="m-icon-btn" onClick={() => setActiveId(null)} aria-label="Đóng">
                <MIcon name="x" size={17} />
              </button>
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.6)', marginBottom: 8 }}>Xếp nhanh vào giờ trống hôm nay</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {slot1 !== null ? (
                  <button
                    type="button"
                    className="m-btn m-slot-mint m-num"
                    style={{ color: '#CFFCE4', borderRadius: 14 }}
                    onClick={(e) => {
                      flyToToday(e.currentTarget);
                      patchTask(selectedTask.id, { status: 'scheduled', date: today, start: slot1 }, `Đã xếp lúc ${fmtClock(slot1)}`);
                      setActiveId(null);
                    }}
                  >
                    <MIcon name="spark" size={13} /> Hôm nay · {fmtClock(slot1)}
                  </button>
                ) : (
                  <button type="button" className="m-btn" style={{ borderRadius: 14 }} onClick={() => { setActiveId(null); navigate('/lich'); }}>
                    Mở Lịch xếp giờ
                  </button>
                )}
                {slot2 !== null && (
                  <button
                    type="button"
                    className="m-btn m-num"
                    style={{ borderRadius: 14 }}
                    onClick={(e) => {
                      flyToToday(e.currentTarget);
                      patchTask(selectedTask.id, { status: 'scheduled', date: today, start: slot2 }, `Đã xếp lúc ${fmtClock(slot2)}`);
                      setActiveId(null);
                    }}
                  >
                    Hôm nay · {fmtClock(slot2)}
                  </button>
                )}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.6)', marginBottom: 8 }}>Đổi nhãn nhanh</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {data.labels.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className={`m-btn${selectedTask.labelId === l.id ? ' m-btn--primary' : ''}`}
                    onClick={() => patchTasks([selectedTask.id], { labelId: l.id }, `Đã đổi nhãn thành ${l.name}`)}
                  >
                    <i style={{ width: 8, height: 8, borderRadius: 999, background: l.color }} />
                    {l.name}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="m-btn" style={{ borderRadius: 14, height: 48 }} onClick={() => setEditing(true)}>
              Sửa tên, ngày, giờ, hạn chót
            </button>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="m-btn m-btn--primary"
                style={{ borderRadius: 14, height: 48 }}
                onClick={(e) => {
                  flyToToday(e.currentTarget);
                  patchTask(selectedTask.id, { status: 'scheduled', date: today, ...(slot1 !== null ? { start: slot1 } : {}) }, 'Đã đưa vào Hôm nay');
                  setActiveId(null);
                }}
              >
                <MIcon name="sun" size={14} /> Hôm nay
              </button>
              <button
                type="button"
                className="m-btn"
                style={{ borderRadius: 14, height: 48 }}
                onClick={() => {
                  patchTask(selectedTask.id, { status: 'later' }, 'Đã chuyển sang Để sau');
                  setActiveId(null);
                }}
              >
                <MIcon name="moon" size={14} /> Để sau
              </button>
              <button
                type="button"
                className="m-btn m-btn--coral"
                style={{ borderRadius: 14, height: 48 }}
                onClick={() => {
                  removeTask(selectedTask.id);
                  setActiveId(null);
                }}
              >
                <MIcon name="trash" size={14} /> Bỏ
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {cardEdit && <TaskEditor taskId={cardEdit.id} variant="sheet" schedule={cardEdit.schedule} onClose={() => setCardEdit(null)} />}
      {quickOpen && <MobileQuickTaskSheet today={today} onClose={() => setQuickOpen(false)} />}
    </>
  );
}
