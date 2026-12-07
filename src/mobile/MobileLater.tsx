import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { TaskEditor } from '../components/TaskEditor';
import { dueInfo } from '../lib/due';
import { addDays, diffDays, fmtDateLong, fmtDuration } from '../lib/time';
import { TODAY_ACTION, UNSCHEDULED } from '../lib/labels';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import { useHorizontalSwipe } from './useSwipeX';
import './task-archive.css';

const DONE_DAYS = 30;
const DONE_MAX = 200;

/** Ngày một việc được tính là xong: doneAt, không có thì ngày đã xếp, không có nữa thì ngày tạo. */
const doneKey = (t: Task) => t.doneAt ?? t.date ?? t.createdAt;

/** Trang "Để sau & Đã xong" cho điện thoại: việc để sau và việc đã xong trong 30 ngày qua. */
function TaskArchive({ desktop }: { desktop: boolean }) {
  const [params, setParams] = useSearchParams();
  const { today } = useClock();
  const tasks = useStore((s) => s.data.tasks);
  const labels = useStore((s) => s.data.labels);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const paramTab = params.get('tab') === 'done' ? 'done' : 'later';
  const focusId = params.get('id');
  const [tab, setTab] = useState<'later' | 'done'>(paramTab);
  const [editId, setEditId] = useState<string | null>(null);
  const btn = desktop ? 'b sm' : 'm-btn';

  useEffect(() => {
    if (params.get('tab') === 'done') setTab('done');
    else if (params.get('tab') === 'later') setTab('later');
  }, [params]);

  const chooseTab = (next: 'later' | 'done') => {
    setTab(next);
    if (params.get('tab') !== next || focusId) setParams(next === 'done' ? { tab: 'done' } : {}, { replace: true });
  };
  const tabSwipeHandlers = useHorizontalSwipe({
    enabled: !desktop,
    onSwipe: (dir) => {
      if (dir === 1 && tab !== 'done') chooseTab('done');
      else if (dir === -1 && tab !== 'later') chooseTab('later');
    },
  });

  const later = useMemo(() => tasks.filter((t) => t.status === 'later'), [tasks]);
  const doneAll = useMemo(
    () =>
      tasks
        .filter((t) => t.status === 'done' && (t.id === focusId || diffDays(today, doneKey(t)) <= DONE_DAYS))
        .sort((a, b) => (doneKey(a) < doneKey(b) ? 1 : doneKey(a) > doneKey(b) ? -1 : 0)),
    [tasks, today, focusId],
  );
  const done = useMemo(() => {
    const base = doneAll.slice(0, DONE_MAX);
    if (focusId && !base.some((t) => t.id === focusId)) {
      const target = doneAll.find((t) => t.id === focusId);
      if (target) return [target, ...base.slice(0, DONE_MAX - 1)];
    }
    return base;
  }, [doneAll, focusId]);
  const hidden = doneAll.length - done.length;
  const groups = useMemo(() => {
    const out: Array<{ day: string; items: Task[] }> = [];
    for (const t of done) {
      const k = doneKey(t);
      const last = out[out.length - 1];
      if (last && last.day === k) last.items.push(t);
      else out.push({ day: k, items: [t] });
    }
    return out;
  }, [done]);

  const dayLabel = (d: string) => (d === today ? 'Hôm nay' : d === addDays(today, -1) ? 'Hôm qua' : fmtDateLong(d, today));
  const dot = (t: Task) => (
    <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 999, background: labels.find((l) => l.id === t.labelId)?.color ?? '#FF9AC6', flexShrink: 0 }} />
  );
  const tabs = (
    <div className={desktop ? 'seg' : 'm-seg'} role="group" aria-label="Chọn danh sách">
      <button type="button" className={tab === 'later' ? 'on' : ''} aria-pressed={tab === 'later'} onClick={() => chooseTab('later')}>
        <span className="m-num">Để sau ({later.length})</span>
      </button>
      <button type="button" className={tab === 'done' ? 'on' : ''} aria-pressed={tab === 'done'} onClick={() => chooseTab('done')}>
        Đã xong
      </button>
    </div>
  );

  return (
    <div className={desktop ? 'task-archive task-archive--desktop' : 'task-archive'}>
      {desktop ? <PageHeader title="Để sau & Đã xong">{tabs}</PageHeader> : (
        <header className="m-topbar" style={{ flexWrap: 'wrap', gap: 8 }}>
          <h1 className="m-topbar-title">Để sau &amp; Đã xong</h1>
          {tabs}
        </header>
      )}

      <div className="m-scroll-area m-no-sb" style={desktop ? undefined : { touchAction: 'pan-y' }} {...(desktop ? {} : tabSwipeHandlers)}>
        {tab === 'later' &&
          (later.length === 0 ? (
            <div className="m-card">
              <EmptyState art="inbox" title="Chưa có việc để sau" description="Việc bạn chuyển sang Để sau sẽ nằm ở đây." />
            </div>
          ) : (
            <div className="m-glass-list">
              {later.map((t) => {
                const dInfo = dueInfo(t.due, t.dueTime, today);
                return (
                  <div key={t.id} className="m-list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {dot(t)}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>{t.title}</div>
                        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <span className="m-num">{fmtDuration(t.duration)}</span>
                          {dInfo && (
                            <>
                              <span>·</span>
                              <span style={{ color: dInfo.level === 'due0' ? '#FF9C80' : '#FFD27A', fontWeight: 600 }}>{dInfo.text}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="task-archive-actions task-archive-actions--fit">
                      <button
                        type="button"
                        className={btn}
                        style={{ minHeight: 44 }}
                        aria-label={`Sửa: ${t.title}`}
                        onClick={() => setEditId(t.id)}
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        className={btn}
                        style={{ minHeight: 44 }}
                        aria-label={`Đưa về Hộp việc: ${t.title}`}
                        onClick={() => patchTask(t.id, { status: 'inbox', date: undefined, start: undefined }, `Đã đưa “${t.title}” về Hộp việc`)}
                      >
                        Về Hộp việc
                      </button>
                      <button
                        type="button"
                        className={btn}
                        style={{ minHeight: 44 }}
                        aria-label={`${TODAY_ACTION}: ${t.title}`}
                        onClick={() => patchTask(t.id, { status: 'scheduled', date: today, start: undefined }, `Đã đưa “${t.title}” vào hôm nay · ${UNSCHEDULED}`)}
                      >
                        {TODAY_ACTION}
                      </button>
                      <button type="button" className={`${btn} task-archive-delete`} style={{ minHeight: 44 }} aria-label={`Xóa: ${t.title}`} onClick={() => removeTask(t.id)}>
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

        {tab === 'done' &&
          (doneAll.length === 0 ? (
            <div className="m-card">
              <EmptyState art="goal" title="Chưa có việc xong" description={`Việc hoàn thành trong ${DONE_DAYS} ngày qua sẽ hiện ở đây.`} />
            </div>
          ) : (
            <>
              {groups.map((g) => (
                <section key={g.day} aria-label={dayLabel(g.day)} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="m-sheet-kicker">
                    {dayLabel(g.day)} · <span className="m-num">{g.items.length}</span> việc
                  </div>
                  <div className="m-glass-list">
                    {g.items.map((t) => (
                      <div key={t.id} className="m-list-row task-archive-done">
                        {dot(t)}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: 'rgba(255,255,255,0.8)' }}>{t.title}</div>
                          <div className="m-num" style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>{fmtDuration(t.duration)}</div>
                        </div>
                        <div className="task-archive-actions">
                          <button
                            type="button"
                            className={btn}
                            style={{ minHeight: 44 }}
                            aria-label={`Sửa: ${t.title}`}
                            onClick={() => setEditId(t.id)}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className={btn}
                            style={{ minHeight: 44 }}
                            aria-label={`Mở lại: ${t.title}`}
                            onClick={() => {
                              // việc xong từ ngày quá khứ không có giờ mở lại về Hộp việc để không bị lạc khỏi Hôm nay và Lịch
                              const keepOnCalendar = Boolean(t.date && (t.start !== undefined || t.date >= today));
                              patchTask(
                                t.id,
                                keepOnCalendar ? { status: 'scheduled' } : { status: 'inbox', date: undefined, start: undefined },
                                `Đã mở lại “${t.title}”`,
                              );
                            }}
                          >
                            Mở lại
                          </button>
                          <button type="button" className={`${btn} task-archive-delete`} style={{ minHeight: 44 }} aria-label={`Xóa: ${t.title}`} onClick={() => removeTask(t.id)}>
                            Xóa
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              {hidden > 0 && <p style={{ margin: 0, textAlign: 'center', fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>Còn {hidden} việc cũ hơn chưa hiện.</p>}
            </>
          ))}
      </div>
      {editId && <TaskEditor taskId={editId} variant={desktop ? 'dialog' : 'sheet'} onClose={() => setEditId(null)} />}
    </div>
  );
}

export function MobileLater() {
  return <TaskArchive desktop={false} />;
}

export function DesktopLater() {
  return <TaskArchive desktop />;
}
