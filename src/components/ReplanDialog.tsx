import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { currentGoogleBusy, refreshConnectedCalendar, useGoogleCalendar } from '../lib/googleCalendar';
import { planDayChanges, suggestNextDay, type DayMove } from '../lib/replan';
import { fmtClock, nowMinutes, today } from '../lib/time';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { workspaceAccount } from '../store/workspace';
import { useDialogFocus } from './useDialogFocus';
import { isMobileNow } from '../lib/useMedia';
import { TaskEditor } from './TaskEditor';
import { BottomSheet } from '../mobile/BottomSheet';
import './replan.css';

const GOOGLE_WARNING = 'Không đọc được Google Calendar, Nhịp xếp lại không tính giờ bận Google.';

/** Google lỗi thì vẫn xếp lại được, chỉ là không biết giờ bận Google (busy rỗng). */
function plan(date: string, ignoreGoogle: boolean) {
  return planDayChanges(useStore.getState().data, ignoreGoogle ? [] : currentGoogleBusy(), date, date === today() ? nowMinutes() : 0);
}

function calendarFailure(owner: string | null) {
  const calendar = useGoogleCalendar.getState();
  return owner && calendar.ownerId === owner && calendar.status !== 'ready'
    ? calendar.error ?? 'Chưa cập nhật được lịch Google.' : null;
}

function matches(a: DayMove, b?: DayMove) {
  return b && a.id === b.id && a.from === b.from && a.to === b.to && a.duration === b.duration && a.title === b.title && a.reason === b.reason;
}

export function ReplanDialog({ date, onClose }: { date: string; onClose: () => void }) {
  const [manual, setManual] = useState<{ id: string; date: string; start?: number } | null>(null);
  const owner = useAuth((s) => s.user?.id ?? null);
  const updatedAt = useGoogleCalendar((s) => owner && owner === s.ownerId ? s.updatedAt : null);
  const initialOwner = useRef(owner).current;
  const editing = owner === initialOwner ? manual : null;
  const mobile = isMobileNow();
  const dialog = useDialogFocus(!editing && !mobile, onClose);
  const mounted = useRef(false);
  const [moves, setMoves] = useState<DayMove[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [degraded, setDegraded] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    setBusy(true);
    setError('');
    void refreshConnectedCalendar().then(() => {
      if (!current || initialOwner !== (useAuth.getState().user?.id ?? null)) return;
      const problem = calendarFailure(initialOwner);
      setDegraded(Boolean(problem));
      const next = plan(date, Boolean(problem));
      setMoves(next);
      setSelected(new Set(next.filter((m) => m.to !== null).map((m) => m.id)));
      setBusy(false);
    });
    return () => { mounted.current = false; current = false; };
  }, [attempt, date, initialOwner]);

  const apply = async () => {
    setBusy(true);
    await refreshConnectedCalendar();
    if (!mounted.current) return;
    if (initialOwner !== (useAuth.getState().user?.id ?? null) || workspaceAccount() !== initialOwner || date < today()) {
      setError('Ngày hoặc tài khoản đã thay đổi. Hãy mở lại lịch.');
      setBusy(false);
      return;
    }
    const problem = calendarFailure(owner);
    setDegraded(Boolean(problem));
    const next = plan(date, Boolean(problem));
    const chosen = moves.filter((m) => selected.has(m.id) && m.to !== null);
    if (!chosen.every((m) => matches(m, next.find((item) => item.id === m.id)))) {
      setNotice('Lịch vừa thay đổi. Hãy xem lại các giờ được đề xuất.');
      setMoves(next);
      setSelected(new Set(next.filter((m) => selected.has(m.id) && m.to !== null).map((m) => m.id)));
      setBusy(false);
      return;
    }
    const starts = new Map(chosen.map((m) => [m.id, m.to!]));
    useStore.getState().change(`Đã dời ${starts.size} việc`, (data) => ({
      ...data, tasks: data.tasks.map((t) => starts.has(t.id) ? { ...t, start: starts.get(t.id)! } : t),
    }));
    onClose();
  };

  const ready = moves.filter((move): move is DayMove & { to: number } => move.to !== null);
  const unplaced = moves.filter((move) => move.to === null);
  const range = (start: number, duration: number) => `${fmtClock(start)}–${fmtClock(start + duration)}`;
  const nextDay = !degraded && date === today()
    ? suggestNextDay(useStore.getState().data, currentGoogleBusy(), date, nowMinutes(), new Set(unplaced.map((m) => m.id)))
    : null;
  if (editing) {
    return <TaskEditor taskId={editing.id} variant={mobile ? 'sheet' : 'dialog'}
      schedule={{ date: editing.date, start: editing.start }} onClose={onClose} />;
  }

  const content = <>
        <header><h2>{date === today() ? 'Xếp lại hôm nay' : 'Xếp lại lịch'}</h2><button type="button" onClick={onClose} aria-label="Đóng">×</button></header>
        {updatedAt && owner === initialOwner && <p className="day-replan-updated">Lịch Google cập nhật {new Date(updatedAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>}
        {owner !== initialOwner ? <p role="alert">Tài khoản đã thay đổi. Hãy mở lại lịch.</p>
        : busy ? <p role="status">Đang kiểm tra lịch…</p>
        : error ? <><p role="alert">{error}</p><button type="button" onClick={() => setAttempt((n) => n + 1)}>Thử lại</button></>
        : <>
          {degraded && <div className="day-replan-warning" role="alert">
            <p>{GOOGLE_WARNING}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>Thử đọc lại Google</button>
          </div>}
          {notice && <p role="status">{notice}</p>}
          {!moves.length && <p>{degraded ? 'Không có việc đã lỡ trong ngày này.' : 'Không có việc đã lỡ hoặc trùng giờ bận trong ngày này.'}</p>}
          {ready.length > 0 && <section aria-labelledby="replan-ready">
            <h3 id="replan-ready">Trong ngày</h3>
            {ready.map((m) => <label key={m.id} className="day-replan-row">
              <input type="checkbox" checked={selected.has(m.id)} onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(m.id); else next.delete(m.id);
                setSelected(next);
              }} />
              <span><strong>{m.title}</strong>
                <small>{range(m.from, m.duration)} → <b>{range(m.to, m.duration)}</b></small>
              </span>
            </label>)}
            <button type="button" className="day-replan-apply" disabled={!selected.size} onClick={() => void apply()}>
              {selected.size ? `Dời ${selected.size} việc` : 'Chọn việc cần dời'}
            </button>
          </section>}
          {unplaced.length > 0 && <details className="day-replan-later" open={ready.length === 0 || undefined}>
            <summary>Cần xếp lại · {unplaced.length}</summary>
            {unplaced.map((m) => {
              const next = nextDay?.get(m.id);
              return <div key={m.id} className="day-replan-row day-replan-unplaced">
                <span><strong>{m.title}</strong>
                  {next && <small>Mai · <b>{range(next.start, m.duration)}</b></small>}
                </span>
                <button type="button" aria-label={`Chỉnh lịch ${m.title}`} onClick={() => setManual({ id: m.id, ...(next ?? { date }) })}>
                  Chỉnh
                </button>
              </div>;
            })}
          </details>}
        </>}
  </>;
  if (mobile) {
    return <BottomSheet open label="Xếp lại lịch" onClose={onClose}>
      <div className="m-sheet-body day-replan-content">{content}</div>
    </BottomSheet>;
  }
  return createPortal(
    <div className="day-replan-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="day-replan-dialog day-replan-content" role="dialog" aria-modal="true" aria-label="Xếp lại lịch" ref={dialog} tabIndex={-1}>{content}</div>
    </div>, document.body);
}

/** `short`: nhãn gọn "Xếp lại" cho chỗ hẹp (hàng dưới lời chào trên mobile); tên đầy đủ vẫn có qua aria-label. */
export function ReplanButton({ date = today(), short = false }: { date?: string; short?: boolean }) {
  const [open, setOpen] = useState(false);
  const full = date === today() ? 'Xếp lại hôm nay' : 'Xếp lại ngày này';
  return <><button type="button" className="day-replan-trigger" aria-label={short ? full : undefined} onClick={() => setOpen(true)}>
    {short ? 'Xếp lại' : full}
  </button>{open && <ReplanDialog date={date} onClose={() => setOpen(false)} />}</>;
}
