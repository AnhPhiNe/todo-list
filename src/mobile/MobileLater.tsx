import { useMemo, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { dueInfo } from '../lib/due';
import { addDays, diffDays, fmtDayMonth, fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';

const DONE_DAYS = 30;
const DONE_MAX = 200;

/** Ngày một việc được tính là xong: doneAt, không có thì ngày đã xếp, không có nữa thì ngày tạo. */
const doneKey = (t: Task) => t.doneAt ?? t.date ?? t.createdAt;

/** Trang "Để sau & Đã xong" cho điện thoại: việc để sau và việc đã xong trong 30 ngày qua. */
export function MobileLater() {
  const { today } = useClock();
  const tasks = useStore((s) => s.data.tasks);
  const labels = useStore((s) => s.data.labels);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const [tab, setTab] = useState<'later' | 'done'>('later');

  const later = useMemo(() => tasks.filter((t) => t.status === 'later'), [tasks]);
  const doneAll = useMemo(
    () =>
      tasks
        .filter((t) => t.status === 'done' && diffDays(today, doneKey(t)) <= DONE_DAYS)
        .sort((a, b) => (doneKey(a) < doneKey(b) ? 1 : doneKey(a) > doneKey(b) ? -1 : 0)),
    [tasks, today],
  );
  const done = doneAll.slice(0, DONE_MAX);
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

  const dayLabel = (d: string) => (d === today ? 'Hôm nay' : d === addDays(today, -1) ? 'Hôm qua' : fmtDayMonth(d));
  const dot = (t: Task) => (
    <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 999, background: labels.find((l) => l.id === t.labelId)?.color ?? '#FF9AC6', flexShrink: 0 }} />
  );

  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">Để sau &amp; Đã xong</h1>
        <div className="m-seg" role="group" aria-label="Chọn danh sách">
          <button type="button" className={tab === 'later' ? 'on' : ''} aria-pressed={tab === 'later'} onClick={() => setTab('later')}>
            Để sau ({later.length})
          </button>
          <button type="button" className={tab === 'done' ? 'on' : ''} aria-pressed={tab === 'done'} onClick={() => setTab('done')}>
            Đã xong
          </button>
        </div>
      </header>

      <div className="m-scroll-area m-no-sb">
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
                          <span>{fmtDuration(t.duration)}</span>
                          {dInfo && (
                            <>
                              <span>·</span>
                              <span style={{ color: dInfo.level === 'due0' ? '#FF9C80' : '#FFD27A', fontWeight: 600 }}>{dInfo.text}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        type="button"
                        className="m-btn m-glass-soft"
                        style={{ minHeight: 44 }}
                        aria-label={`Đưa về Hộp việc: ${t.title}`}
                        onClick={() => patchTask(t.id, { status: 'inbox', date: undefined, start: undefined }, `Đã đưa “${t.title}” về Hộp việc`)}
                      >
                        Đưa về Hộp việc
                      </button>
                      <button
                        type="button"
                        className="m-btn m-glass-soft"
                        style={{ minHeight: 44 }}
                        aria-label={`Hôm nay: ${t.title}`}
                        onClick={() => patchTask(t.id, { status: 'scheduled', date: today, start: undefined }, `Đã xếp “${t.title}” vào hôm nay`)}
                      >
                        Hôm nay
                      </button>
                      <button type="button" className="m-btn m-glass-soft" style={{ minHeight: 44 }} aria-label={`Xóa: ${t.title}`} onClick={() => removeTask(t.id)}>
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
                    {dayLabel(g.day)} · {g.items.length} việc
                  </div>
                  <div className="m-glass-list">
                    {g.items.map((t) => (
                      <div key={t.id} className="m-list-row">
                        {dot(t)}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: 'rgba(255,255,255,0.8)' }}>{t.title}</div>
                          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>{fmtDuration(t.duration)}</div>
                        </div>
                        <button
                          type="button"
                          className="m-btn m-glass-soft"
                          style={{ minHeight: 44 }}
                          aria-label={`Mở lại: ${t.title}`}
                          onClick={() => patchTask(t.id, { status: t.date ? 'scheduled' : 'inbox' }, `Đã mở lại “${t.title}”`)}
                        >
                          Mở lại
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              {hidden > 0 && <p style={{ margin: 0, textAlign: 'center', fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>Còn {hidden} việc cũ hơn chưa hiện.</p>}
            </>
          ))}
      </div>
    </>
  );
}
