import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { TaskForm } from '../../components/task-form/TaskForm';
import { dayName, doneGroups, laterGroups, matchQuery } from '../../lib/hopViec';
import { ACT_BACK_INBOX, ACT_DELETE, ACT_PLAN, ACT_REOPEN, TODAY_ACTION } from '../../lib/labels';
import { fmtDateShort, fmtDuration } from '../../lib/time';
import { backAllToInbox, backToInbox, doneTask, reopenTask } from '../../store/hopViec';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { HI } from './icons';
import type { Hop } from './useHop';

interface Props {
  h: Hop;
  onPlan: (t: Task) => void;
}

/** Để sau (gom theo độ lâu) và Đã xong (gom theo ngày): cùng hàng phẳng với Hộp việc, mỗi hàng một nút biểu tượng. */
export function Archive({ h, onPlan }: Props) {
  const { xem, today, data, q } = h;
  const focusId = h.sp.get('id');
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const { doneExtra: extra, setDoneExtra: setExtra } = h;
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const label = (t: Task) => data.labels.find((l) => l.id === t.labelId);
  const labelId = h.filter.label;
  const labelName = labelId ? data.labels.find((l) => l.id === labelId)?.name : null;
  const match = (t: Task) => (!labelId || t.labelId === labelId) && matchQuery(t, data.labels, q);

  const later = useMemo(() => laterGroups(data.tasks, today), [data.tasks, today]);
  const done = useMemo(() => doneGroups(data.tasks, today, extra, focusId), [data.tasks, today, extra, focusId]);

  // ?id= : cuộn tới đúng việc
  useEffect(() => {
    if (!focusId) return;
    const el = document.querySelector(`.hv-arch [data-id="${focusId}"]`);
    el?.scrollIntoView({ block: 'center' });
  }, [focusId, xem, data.tasks.length]);

  const act = (t: Task, fn: () => void) => {
    setLeaving(t.id);
    setTimeout(() => {
      setLeaving(null);
      fn();
    }, 200);
  };
  const open = openId ? data.tasks.find((t) => t.id === openId) ?? null : null;

  const row = (t: Task, kind: 'later' | 'done') => (
    <li key={t.id} className={'hv-row hv-arow' + (kind === 'done' ? ' isDone' : '') + (leaving === t.id ? ' leaving' : '') + (focusId === t.id ? ' on' : '')} data-id={t.id} style={{ ['--c' as string]: label(t)?.color ?? '#b9b3c6' }}>
      {kind === 'later' ? (
        <button type="button" className="hv-tick" aria-label={`Hoàn thành ${t.title}`} title="Hoàn thành" onClick={() => act(t, () => doneTask(t))} />
      ) : (
        <button type="button" className="hv-tick fill" aria-label={`Mở lại ${t.title}`} title={ACT_REOPEN} onClick={() => act(t, () => reopenTask(t, today))}>
          <HI name="check" size={14} />
        </button>
      )}
      <div className="hv-body">
        <button type="button" className="hv-name" onClick={() => setOpenId(t.id)}>{t.title}</button>
        <div className="hv-meta">
          <span className="hv-lab"><i style={{ background: label(t)?.color }} />{label(t)?.name ?? 'Chưa có nhãn'}</span>
          {kind === 'later' && <span>tạo {fmtDateShort(t.date ?? t.createdAt, today)}</span>}
        </div>
      </div>
      <span className="hv-adm">{fmtDuration(t.duration)}</span>
      {kind === 'later' ? (
        <button type="button" className="hv-ibtn" aria-label={`${ACT_BACK_INBOX}: ${t.title}`} title={ACT_BACK_INBOX} onClick={() => act(t, () => backToInbox(t))}>
          <HI name="undo" size={20} />
          <span aria-hidden="true">Đưa về</span>
        </button>
      ) : (
        <button type="button" className="hv-ibtn" aria-label={`${ACT_REOPEN}: ${t.title}`} title={ACT_REOPEN} onClick={() => act(t, () => reopenTask(t, today))}>
          <HI name="reopen" size={20} />
          <span aria-hidden="true">Mở lại</span>
        </button>
      )}
    </li>
  );

  let body;
  if (xem === 'de-sau') {
    const groups = later.map((g) => ({ ...g, tasks: g.tasks.filter(match) })).filter((g) => g.tasks.length);
    if (!later.length) body = <p className="hv-none1">Chưa có việc để sau.</p>;
    else if (!groups.length) body = <p className="hv-none1">Không thấy việc nào khớp.</p>;
    else
      body = groups.map((g) => (
        <section key={g.key} className="hv-grp" aria-label={g.name}>
          <div className="hv-gh">
            <h3>{g.name}<small>{g.tasks.length}</small></h3>
            <button type="button" className="hv-gall" onClick={() => backAllToInbox(g.tasks.map((t) => t.id))}>Về Hộp việc hết</button>
          </div>
          <ul>{g.tasks.map((t) => row(t, 'later'))}</ul>
        </section>
      ));
  } else {
    const days = done.days.map((d) => ({ ...d, tasks: d.tasks.filter(match) })).filter((d) => d.tasks.length);
    if (!done.shown && !done.older) body = <p className="hv-none1">Chưa xong việc nào hôm nay.</p>;
    else if (!days.length && (q || labelId)) body = <p className="hv-none1">Không thấy việc nào khớp.</p>;
    else
      body = (
        <>
          {!done.shown && <p className="hv-none1">Chưa xong việc nào hôm nay.</p>}
          {days.map((d) => (
            <section key={d.day} className="hv-grp" aria-label={dayName(d.day, today)}>
              <div className="hv-gh"><h3>{dayName(d.day, today)}<small>{d.tasks.length}</small></h3><span className="hv-atong">{fmtDuration(d.tasks.reduce((s, t) => s + t.duration, 0))}</span></div>
              <ul>{d.tasks.map((t) => row(t, 'done'))}</ul>
            </section>
          ))}
          {done.older > 0 && (
            <div className="hv-more-wrap">
              <Button variant="text" onClick={() => setExtra((n) => n + 1)}>Xem cũ hơn</Button>
            </div>
          )}
        </>
      );
  }

  return (
    <div className="hv-arch" aria-live="polite">
      {labelName && (
        <p className="hv-fline hv-afline" role="status">
          <span>Nhãn {labelName}</span>
          <button type="button" onClick={() => h.patchFilter({ label: null })}>Bỏ lọc</button>
        </p>
      )}
      {body}
      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open?.status === 'later' ? 'Việc để sau' : 'Việc đã xong'}>
        {open && (
          <div className="ts">
            <p className="ts-for"><b>{open.title}</b></p>
            <p className="ts-q">{label(open)?.name ?? 'Chưa có nhãn'} · {fmtDuration(open.duration)}</p>
            <div className="ts-acts one">
              {open.status === 'later' ? (
                <>
                  <button type="button" onClick={() => { setOpenId(null); patchTask(open.id, { status: 'scheduled', date: today, start: undefined }, `Đã đưa “${open.title}” vào hôm nay`); }}><HI name="sun" /><span>{TODAY_ACTION}</span></button>
                  <button type="button" onClick={() => { setOpenId(null); onPlan(open); }}><HI name="cal" /><span>{ACT_PLAN}</span></button>
                </>
              ) : (
                <button type="button" onClick={() => { setOpenId(null); reopenTask(open, today); }}><HI name="reopen" /><span>{ACT_REOPEN}</span></button>
              )}
              <button type="button" onClick={() => { setOpenId(null); setEditId(open.id); }}><HI name="more" /><span>Sửa</span></button>
              <button type="button" className="bad" onClick={() => { setOpenId(null); removeTask(open.id); }}><HI name="trash" /><span>{ACT_DELETE}</span></button>
            </div>
          </div>
        )}
      </Sheet>
      {editId && <TaskForm key={editId} taskId={editId} onClose={() => setEditId(null)} />}
    </div>
  );
}
