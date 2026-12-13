import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { CalendarQuickAdd } from '../components/CalendarQuickAdd';
import { GoogleBusyNotice } from '../components/GoogleBusyNotice';
import { PageHeader } from '../components/PageHeader';
import { autoPlan } from '../lib/autoplan';
import { askAgent } from '../lib/agentActions';
import {
  addMonths,
  monthGrid,
  busyEventsOn,
  busyMinutes,
  clampStart,
  clashes,
  DAY_PREF_START,
  eventsOf,
  GRID_HOURS,
  GRID_START,
  nextFreeStart,
  snap15,
  toEv,
  untimedOf,
  type Ev,
} from '../lib/calendar';
import { freeSlots } from '../lib/schedule';
import { currentGoogleBusy, useGoogleBusy } from '../lib/googleCalendar';
import { flyToToday, useFreshKeys } from '../lib/feedback';
import { skyAt, mix } from '../lib/sky';
import {
  addDays,
  ceilTo,
  diffDays,
  fmtClock,
  fmtEndClock,
  fmtDuration,
  fmtDurationShort,
  fromIso,
  nowMinutes,
  startOfWeek,
  today,
  weekday,
  WEEKDAY_NAME,
  WEEKDAY_SHORT,
  fmtDateLong,
  fmtDateWords,
  fmtMonthYear,
  type IsoDate,
} from '../lib/time';
import { QUICK_PLAN_LABEL, SCHEDULE_LABEL, UNSCHEDULED, UNSCHEDULED_TITLE } from '../lib/labels';
import { unscheduledTasks } from '../lib/agentViews';
import { useClock } from '../lib/useClock';
import { useCalendarDraft } from '../lib/useCalendarDraft';
import { taskLinkDate } from '../lib/taskLink';
import { repeatSummary } from '../store/repeat';
import { makeId } from '../store/seed';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import type { Label, RepeatRule, Subtask, Task, TaskLink } from '../store/types';
import { DayColumn } from './lich/DayColumn';
import { ContextMenu } from './lich/ContextMenu';
import { MonthView, dayProgress } from './lich/MonthView';
import { Plant } from './lich/Plant';
import { TaskEditor } from '../components/TaskEditor';
import { DetailPopover, type PopState } from './lich/Popover';
import { Tray } from './lich/Tray';
import './lich.css';

type View = 'd' | 'w' | 'm';
const HH_WEEK = 72;
const HH_DAY = 84;
const NEW_ID = '__new';

interface Preview {
  id: string;
  date: IsoDate;
  start: number;
  duration: number;
  title?: string;
  labelId?: string;
  fromTray?: boolean;
}

interface CtxState {
  id: string;
  x: number;
  y: number;
  anchor: HTMLElement | null;
}

type Drag =
  | { k: 'mv' | 'rz'; id: string; sx: number; sy: number; off: number; orig: { date: IsoDate; start: number; duration: number }; moved: boolean }
  | { k: 'new'; date: IsoDate; s0: number; sx: number; sy: number; moved: boolean }
  | { k: 'tr'; task: Task; sx: number; sy: number; moved: boolean };

function skyGradient(): string {
  const stops: string[] = [];
  for (let h = 0; h <= 24; h++) stops.push(`${mix(skyAt(h * 60)[1], '#31496F', 0.5)} ${((h / 24) * 100).toFixed(1)}%`);
  return `linear-gradient(180deg,${stops.join(',')})`;
}

export function LichPage() {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const say = useStore((s) => s.say);
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();

  const { today: td, now } = useClock();
  const busy = useGoogleBusy();
  const view: View = sp.get('v') === 'd' ? 'd' : sp.get('v') === 'm' ? 'm' : 'w';
  // chuyển Ngày / 7 ngày / Tháng mượt bằng fade nhẹ nội dung lưới, tránh chồng chữ toàn trang
  const setView = (v: View) => {
    ctxRef.current = null;
    setCtx(null);
    setPop(null);
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('v', v);
        return n;
      },
      { replace: true },
    );
  };
  // việc vừa vào lịch mọc lên rồi highlight; việc vừa xong thu lại 180ms
  const freshEv = useFreshKeys(data.tasks.filter((t) => t.status === 'scheduled' && t.start !== undefined).map((t) => t.id));
  const settleEv = useFreshKeys(data.tasks.filter((t) => t.status === 'done' && t.start !== undefined).map((t) => t.id), 500);

  const linkedDay = taskLinkDate(sp);
  const linkedTask = sp.get('editTask');
  const [selDay, setSelDay] = useState<IsoDate>(linkedDay ?? td);
  useEffect(() => {
    if (linkedDay) setSelDay(linkedDay);
  }, [linkedDay, linkedTask]);
  const [off, setOff] = useState(0);
  const [mOff, setMOff] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [trayOpen, setTrayOpen] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [pop, setPop] = useState<PopState>(null);
  const { slot: newSlot, preview: newSlotPreview, open: openDraft, close: closeDraft, setPreview: setDraftPreview } = useCalendarDraft();
  const [ctx, setCtx] = useState<CtxState | null>(null);
  const ctxRef = useRef<CtxState | null>(null);
  const [monthDragId, setMonthDragId] = useState<string | null>(null);
  const monthDragRef = useRef<string | null>(null);
  /** việc đang mở trong trình sửa (hoặc mở ở chế độ Lên lịch chọn giờ) */
  const [editId, setEditId] = useState<string | null>(null);
  const [scheduleEdit, setScheduleEdit] = useState<{ id: string; date: IsoDate } | null>(null);
  const previewRef = useRef<Preview | null>(null);
  const [preview, setPreviewState] = useState<Preview | null>(null);
  /** Đặt bản xem trước và ghi ngay vào ref để thao tác thả chuột luôn thấy giá trị mới nhất. */
  const setPreview = (p: Preview | null | ((prev: Preview | null) => Preview | null)) => {
    const next = typeof p === 'function' ? p(previewRef.current) : p;
    previewRef.current = next;
    setPreviewState(next);
  };
  const [ghost, setGhost] = useState<{ x: number; y: number; text: string; kind?: 'mv' | 'rz' | 'tr' | 'new' } | null>(null);
  const [dragKind, setDragKind] = useState<null | 'mv' | 'rz' | 'tr' | 'new'>(null);
  const [evTip, setEvTip] = useState<{ ev: Ev; x: number; y: number; above: boolean; clash: boolean } | null>(null);
  const evTipTimer = useRef<number | null>(null);
  const clearEvTip = () => {
    if (evTipTimer.current !== null) {
      window.clearTimeout(evTipTimer.current);
      evTipTimer.current = null;
    }
    setEvTip(null);
  };
  useEffect(() => clearEvTip, [view, pop, ctx, editId, scheduleEdit, dragKind]);
  const dragRef = useRef<Drag | null>(null);
  const trayDragged = useRef(false);
  // kéo một khối việc ra khay Chưa xếp giờ hoặc Hộp việc trên thanh bên
  const [outDrop, setOutDrop] = useState<null | 'drag' | 'over' | 'inbox'>(null);
  const outRef = useRef<'none' | 'tray' | 'inbox'>('none');
  const dayTrackRef = useRef<HTMLDivElement>(null);
  const weekBodyRef = useRef<HTMLDivElement>(null);

  const labels = data.labels;
  const labelOf = (id: string): Label => labels.find((l) => l.id === id) ?? labels[labels.length - 1];
  /** Việc chờ xếp giờ: trong Hộp việc, hoặc đã có ngày (đưa vào Hôm nay) nhưng chưa có giờ. */
  // cùng định nghĩa với dữ liệu gửi Trợ lý (agentViews), để Trợ lý thấy đúng các việc trong khay này
  const trayTasks = useMemo(() => unscheduledTasks(data.tasks), [data.tasks]);

  /* ---------- dữ liệu theo ngày (có áp dụng bản xem trước khi kéo) ---------- */
  const eventsOn = (date: IsoDate, withHidden = true): Ev[] => {
    const base = eventsOf(data.tasks, date, withHidden ? hidden : new Set()).filter((e) => e.id !== preview?.id);
    if (preview && preview.date === date) {
      const t = data.tasks.find((x) => x.id === preview.id);
      base.push({
        id: preview.id,
        title: preview.title ?? t?.title ?? 'Việc mới',
        labelId: preview.labelId ?? t?.labelId ?? 'canhan',
        date,
        start: preview.start,
        duration: preview.duration,
        done: false,
      });
    }
    return base.sort((a, b) => a.start - b.start || b.duration - a.duration);
  };
  const allOn = (date: IsoDate) => eventsOn(date, false);
  const blockedOn = (date: IsoDate) => [...allOn(date), ...busyEventsOn(busy, date)];

  const slotsOn = (date: IsoDate) => {
    if (date < td) return [];
    const from = date === td ? Math.max(ceilTo(now + 5, 15), 480) : 480;
    return freeSlots(blockedOn(date), from, 1320, 30);
  };

  /* ---------- điều hướng ---------- */
  // tuần T2 – CN như mọi nơi khác trong app (Tháng, Thói quen, Nhật ký, Lịch điện thoại)
  const weekStart = addDays(startOfWeek(td), off * 7);
  const monthAnchor = addMonths(td, mOff);
  const visibleStart = view === 'm' ? monthGrid(monthAnchor).days[0] : view === 'w' ? weekStart : selDay;
  const visibleEnd = addDays(visibleStart, view === 'm' ? monthGrid(monthAnchor).days.length - 1 : view === 'w' ? 6 : 0);
  useEffect(() => {
    if (visibleEnd >= td) useStore.getState().refreshRepeats(visibleStart < td ? td : visibleStart, visibleEnd);
  }, [visibleStart, visibleEnd, td, data.taskSeries]);
  const stripStart = (() => {
    const inWeek = diffDays(selDay, weekStart);
    if (inWeek >= 0 && inWeek < 7) return weekStart;
    return startOfWeek(selDay);
  })();
  const go = (dir: -1 | 1) => {
    setPop(null);
    ctxRef.current = null;
    setCtx(null);
    setPreview(null);
    if (view === 'd') setSelDay((d) => addDays(d, dir));
    else if (view === 'w') setOff((o) => o + dir);
    else setMOff((m) => m + dir);
  };
  const goToday = () => {
    ctxRef.current = null;
    setCtx(null);
    setSelDay(td);
    setOff(0);
    setMOff(0);
  };
  /** Hôm nay có nằm trong khoảng đang xem không (tuần T2 – CN chứa hôm nay khi off = 0, tháng hiện tại khi mOff = 0). */
  const todayInView = view === 'd' ? selDay === td : view === 'w' ? off === 0 : mOff === 0;
  const rangeLabel = (() => {
    if (view === 'm') return fmtMonthYear(monthAnchor);
    if (view === 'd') return fmtDateLong(selDay, td);
    const a = fromIso(weekStart);
    const b = fromIso(addDays(weekStart, 6));
    return `${a.getDate()}${a.getMonth() !== b.getMonth() ? ` tháng ${a.getMonth() + 1}` : ''} – ${b.getDate()} tháng ${b.getMonth() + 1}`;
  })();

  /* ---------- thao tác ---------- */
  const when = (date: IsoDate, start: number) => `${WEEKDAY_SHORT[weekday(date)]} ${fmtClock(start)}`;

  const commitMove = (id: string, date: IsoDate, start: number, duration: number, verb: string) => {
    const t = data.tasks.find((x) => x.id === id);
    if (!t) return;
    if (t.status === 'scheduled' && t.duration === duration && (t.date !== date || t.start !== start)
        && data.taskSeries?.some((series) => series.id === t.repeatSeriesId)) {
      openDetail(id, { date, start });
      return;
    }
    const end = start + duration === 1440 ? '24:00' : fmtClock(start + duration);
    patchTask(id, { date, start, duration, status: t.status === 'inbox' ? 'scheduled' : t.status }, `${verb} “${t.title}” ${when(date, start)} – ${end}`);
  };

  const openDetail = (id: string, moveTo?: { date: string; start: number }) => {
    ctxRef.current = null;
    setCtx(null);
    setSelId(id);
    const el = document.querySelector<HTMLElement>(`.pg-cal .ev[data-id="${id}"], .pg-cal .mev[data-id="${id}"]`);
    const r = el?.getBoundingClientRect();
    const x = r ? (r.right + 354 > innerWidth ? Math.max(10, r.left - 354) : r.right + 10) : 300;
    const y = r ? Math.max(10, Math.min(innerHeight - 360, r.top)) : 200;
    setPop({ kind: 'detail', id, x, y, moveTo });
  };

  const openContext = (id: string, x: number, y: number, anchor: HTMLElement | null) => {
    if (id === NEW_ID) return;
    const task = data.tasks.find((t) => t.id === id);
    if (!task || !toEv(task)) return;
    setPop(null);
    setPreview((p) => (p?.id === NEW_ID ? null : p));
    setSelId(id);
    const next: CtxState = { id, x, y, anchor };
    ctxRef.current = next;
    setCtx(next);
  };

  const closeContext = (restoreFocus = false) => {
    const cur = ctxRef.current;
    ctxRef.current = null;
    setCtx(null);
    if (restoreFocus && cur) {
      const target =
        cur.anchor && cur.anchor.isConnected
          ? cur.anchor
          : document.querySelector<HTMLElement>(`.pg-cal .ev[data-id="${cur.id}"], .pg-cal .mev[data-id="${cur.id}"]`);
      target?.focus({ preventScroll: true });
    }
  };

  const setMonthDrag = (id: string | null) => {
    monthDragRef.current = id;
    setMonthDragId(id);
  };

  const moveTaskToDay = (rawId: string, targetDate: IsoDate) => {
    const taskId = rawId || monthDragRef.current || '';
    setMonthDrag(null);
    if (!taskId) return;
    const task = data.tasks.find((x) => x.id === taskId);
    if (!task || task.date === undefined || task.start === undefined || task.date === targetDate) return;
    const isActiveSeries =
      task.status === 'scheduled' && Boolean(data.taskSeries?.some((series) => series.id === task.repeatSeriesId));
    commitMove(task.id, targetDate, task.start, task.duration, 'Đã dời');
    if (!isActiveSeries) setSelDay(targetDate);
    setSelId(task.id);
  };

  /** Dời nhanh 1 chạm sang ngày mai (giữ nguyên khung giờ; việc lặp mở chọn phạm vi dời). */
  const moveTomorrow = (e: Ev) => {
    const nextDate = addDays(e.date, 1);
    commitMove(e.id, nextDate, e.start, e.duration, 'Đã dời');
  };

  const toggleSubtask = (taskId: string, subtaskId: string) => {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task?.subtasks?.length) return;
    const nextSubs = task.subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s));
    const target = nextSubs.find((s) => s.id === subtaskId);
    const allDone = nextSubs.every((s) => s.done);
    if (allDone && task.status !== 'done') {
      patchTask(taskId, { subtasks: nextSubs, status: 'done' }, `Đã xong tất cả bước nhỏ — hoàn thành “${task.title}”!`);
      return;
    }
    if (!allDone && task.status === 'done') {
      patchTask(taskId, { subtasks: nextSubs, status: task.date ? 'scheduled' : 'inbox' }, `Đã mở lại bước nhỏ & “${task.title}”`);
      return;
    }
    patchTask(taskId, { subtasks: nextSubs }, target?.done ? `Đã xong bước “${target.title}”` : `Đã mở lại bước “${target?.title ?? ''}”`);
  };

  const placeAllFresh = () => {
    const fresh = useStore.getState().data.tasks;
    const tray = fresh.filter((t) => t.status === 'inbox' || (t.status === 'scheduled' && t.date !== undefined && t.start === undefined));
    if (!tray.length) {
      say('Hộp việc đang trống, không có gì cần xếp');
      return;
    }
    const plan = autoPlan(tray, fresh, { today: today(), now: nowMinutes(), busy: currentGoogleBusy() });
    useStore.getState().change(`Nhịp đã xếp: ${plan.today} hôm nay, ${plan.tomorrow} ngày mai, ${plan.later} để sau`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => (plan.patches.has(t.id) ? { ...t, ...plan.patches.get(t.id) } : t)),
    }));
  };

  const createTask = (
    date: IsoDate,
    start: number,
    duration: number,
    title: string,
    labelId: string,
    repeat?: RepeatRule,
    extras?: { note?: string; links?: TaskLink[]; subtasks?: Subtask[]; due?: IsoDate; dueTime?: number; urgent?: boolean; remind?: number },
  ) => {
    const extraFields = {
      ...(extras?.note ? { note: extras.note } : {}),
      ...(extras?.links?.length ? { links: extras.links } : {}),
      ...(extras?.subtasks?.length ? { subtasks: extras.subtasks } : {}),
      ...(extras?.due ? { due: extras.due } : {}),
      ...(extras?.due && extras?.dueTime !== undefined ? { dueTime: extras.dueTime } : {}),
      ...(extras?.urgent ? { urgent: true } : {}),
      ...(extras?.remind !== undefined ? { remind: extras.remind } : {}),
    };
    if (repeat) {
      const id = useStore.getState().addTask({ date, start, duration, title, labelId, status: 'scheduled', ...extraFields }, repeat);
      setSelId(id);
      return;
    }
    const id = makeId('t');
    change(`Đã thêm “${title}” ${when(date, start)}`, (d) => ({
      ...d,
      tasks: [{ id, title, labelId, duration, status: 'scheduled', date, start, createdAt: td, ...extraFields }, ...d.tasks],
    }));
    setSelId(id);
  };

  const toggleDone = (e: Ev) => {
    if (!e.done) flyToToday(document.querySelector(`.pg-cal .ev[data-id="${e.id}"], .pg-cal .mev[data-id="${e.id}"]`));
    patchTask(e.id, { status: e.done ? 'scheduled' : 'done' }, e.done ? `Đã bỏ dấu xong “${e.title}”` : `Đã xong “${e.title}”`);
  };
  const startFocus = (e: Ev) => nav(`/tap-trung?task=${encodeURIComponent(e.title)}&min=${e.duration}&p=${e.labelId}`);
  const duplicateTask = (e: Ev) => {
    const src = data.tasks.find((t) => t.id === e.id);
    if (!src) return;
    const id = makeId('t');
    const nextDate = addDays(e.date, 1);
    const { repeatSeriesId: _r, repeatOn: _o, doneAt: _d, ...rest } = src;
    change(`Đã nhân bản sang ${WEEKDAY_SHORT[weekday(nextDate)]}`, (d) => ({
      ...d,
      tasks: [{ ...rest, id, status: 'scheduled', date: nextDate }, ...d.tasks],
    }));
  };
  const unscheduleTask = (e: Ev) => {
    patchTask(e.id, { status: 'inbox', date: undefined, start: undefined }, `Đã đưa “${e.title}” về Hộp việc`);
  };

  /* ---------- kéo thả ---------- */
  const commitRef = useRef(commitMove);
  commitRef.current = commitMove;
  const st = useRef({ data, view, hidden, td, now });
  st.current = { data, view, hidden, td, now };

  useEffect(() => {
    const colAt = (x: number, y: number): HTMLElement | null => {
      for (const el of document.elementsFromPoint(x, y)) if ((el as HTMLElement).classList?.contains('dcol')) return el as HTMLElement;
      return null;
    };
    const overInbox = (x: number, y: number) =>
      document.elementsFromPoint(x, y).some((el) => (el as HTMLElement).closest?.('.rail a[href="/hop-viec"], .pg-cal .tray-open'));
    const overTray = (x: number, y: number) => document.elementsFromPoint(x, y).some((el) => (el as HTMLElement).closest?.('.pg-cal .trdrop, .pg-cal #trayB'));
    const clearDragBody = () => {
      document.body.classList.remove('cal-drag-mv', 'cal-drag-rz', 'cal-drag-out', 'cal-drag-inbox');
      setDragKind(null);
    };
    // việc lặp lại và việc của thói quen giữ giờ theo chuỗi; việc đã xong không nằm trong khay: không bỏ giờ bằng kéo thả
    const canUnplace = (task: Task | undefined) => Boolean(task && task.status !== 'done' && !task.repeatSeriesId && !task.habitId);
    const minAt = (col: HTMLElement, y: number) => GRID_START + ((y - col.getBoundingClientRect().top) / +(col.dataset.hh ?? 64)) * 60;
    const colOf = (date: string) => document.querySelector<HTMLElement>(`.pg-cal .dcol[data-day="${date}"]`);
    const taskOf = (id: string) => st.current.data.tasks.find((t) => t.id === id);

    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (!t.closest('.pop') && !t.closest('.ctx-menu')) {
        setPop((p) => {
          if (p) setPreview((pv) => (pv?.id === NEW_ID ? null : pv));
          return null;
        });
      }
      clearEvTip();
      // tên việc trong khay là nút Sửa nhưng vẫn phải nắm kéo được; các nút khác (Xếp giờ…) thì không
      const trayName = t.closest('.tri .tt');
      if (e.button !== 0 || (t.closest('button') && !trayName) || t.closest('.pop') || t.closest('.ctx-menu') || !t.closest('.pg-cal')) return;
      const evEl = t.closest<HTMLElement>('.ev');
      const tri = t.closest<HTMLElement>('.tri');
      const col = t.closest<HTMLElement>('.dcol');
      if (evEl && col) {
        const task = taskOf(evEl.dataset.id ?? '');
        if (!task || task.date === undefined || task.start === undefined) return;
        dragRef.current = {
          k: t.classList.contains('rz') ? 'rz' : 'mv',
          id: task.id,
          sx: e.clientX,
          sy: e.clientY,
          off: minAt(col, e.clientY) - task.start,
          orig: { date: task.date, start: task.start, duration: task.duration },
          moved: false,
        };
        e.preventDefault();
      } else if (tri) {
        const task = st.current.data.tasks.find((x) => x.id === tri.dataset.tid);
        if (task) {
          dragRef.current = { k: 'tr', task, sx: e.clientX, sy: e.clientY, moved: false };
          e.preventDefault();
        }
      } else if (col && !t.closest('.mblk')) {
        dragRef.current = { k: 'new', date: col.dataset.day ?? '', s0: clampStart(snap15(minAt(col, e.clientY) - 7), 15), sx: e.clientX, sy: e.clientY, moved: false };
        e.preventDefault();
      }
    };

    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
        d.moved = true;
        setDragKind(d.k);
        if (d.k === 'mv' || d.k === 'tr') document.body.classList.add('cal-drag-mv');
        else if (d.k === 'rz') document.body.classList.add('cal-drag-rz');
        if (d.k === 'mv' && canUnplace(taskOf(d.id))) {
          document.body.classList.add('cal-drag-out');
          setOutDrop('drag');
        }
      }
      const col = colAt(e.clientX, e.clientY);
      if (d.k === 'mv') {
        const task = taskOf(d.id);
        if (!task) return;
        const allowOut = canUnplace(task);
        const toInbox = allowOut && overInbox(e.clientX, e.clientY);
        const toTray = !toInbox && allowOut && overTray(e.clientX, e.clientY);
        const nextOut: 'none' | 'tray' | 'inbox' = toInbox ? 'inbox' : toTray ? 'tray' : 'none';
        if (nextOut !== outRef.current) {
          outRef.current = nextOut;
          document.body.classList.toggle('cal-drag-inbox', nextOut === 'inbox');
          setOutDrop(nextOut === 'inbox' ? 'inbox' : nextOut === 'tray' ? 'over' : allowOut ? 'drag' : null);
        }
        if (nextOut === 'inbox') {
          setPreview(null);
          setGhost({ x: e.clientX, y: e.clientY, text: 'Thả để đưa về Hộp việc', kind: 'mv' });
          return;
        }
        if (nextOut === 'tray') {
          setPreview(null);
          setGhost({ x: e.clientX, y: e.clientY, text: 'Thả để bỏ giờ · giữ ngày', kind: 'mv' });
          return;
        }
        if (!col) {
          setPreview(null);
          setGhost({ x: e.clientX, y: e.clientY, text: task.title, kind: 'mv' });
          return;
        }
        const date = col.dataset.day ?? d.orig.date;
        setPreview({ id: d.id, date, start: clampStart(snap15(minAt(col, e.clientY) - d.off), d.orig.duration), duration: d.orig.duration });
      } else if (d.k === 'rz') {
        const c = colOf(d.orig.date);
        if (!c) return;
        setPreview({ id: d.id, date: d.orig.date, start: d.orig.start, duration: Math.max(15, Math.min(1440 - d.orig.start, snap15(minAt(c, e.clientY)) - d.orig.start)) });
      } else if (d.k === 'new') {
        const c = colOf(d.date);
        if (!c) return;
        setPreview({ id: NEW_ID, date: d.date, start: d.s0, duration: Math.max(15, Math.min(1440 - d.s0, snap15(minAt(c, e.clientY)) - d.s0)), title: 'Việc mới' });
      } else if (d.k === 'tr') {
        setGhost({ x: e.clientX, y: e.clientY, text: `${d.task.title} · ${fmtDuration(d.task.duration)}`, kind: 'tr' });
        if (col) {
          const date = col.dataset.day ?? st.current.td;
          setPreview({ id: d.task.id, date, start: clampStart(snap15(minAt(col, e.clientY) - 15), d.task.duration), duration: d.task.duration, fromTray: true });
          setGhost((g) => (g ? { ...g, text: '' } : g));
        } else setPreview(null);
      }
      const next = previewRef.current;
      if (next && d.k !== 'tr') {
        const end = next.start + next.duration;
        const range = `${fmtClock(next.start)} – ${end === 1440 ? '24:00' : fmtClock(end)}`;
        setGhost({
          x: e.clientX,
          y: e.clientY,
          text: d.k === 'rz' ? `${range} · ${fmtDuration(next.duration)}` : range,
          kind: d.k,
        });
      }
    };

    const endOut = () => {
      outRef.current = 'none';
      setOutDrop(null);
      clearDragBody();
    };

    const onCancel = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      endOut();
      setGhost(null);
      setPreview(null);
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      setGhost(null);
      if (!d) return;
      const pv = previewRef.current;
      const wasOut = outRef.current;
      endOut();
      if (d.k === 'mv' || d.k === 'rz') {
        if (!d.moved) {
          openDetail(d.id);
          return;
        }
        setPreview(null);
        const task = taskOf(d.id);
        if (d.k === 'mv' && wasOut === 'inbox' && task) {
          patchTask(d.id, { status: 'inbox', date: undefined, start: undefined }, `Đã đưa “${task.title}” về Hộp việc`);
          return;
        }
        if (d.k === 'mv' && wasOut === 'tray' && task) {
          patchTask(d.id, { start: undefined }, `Đã bỏ giờ “${task.title}”, vẫn giữ ngày làm`);
          return;
        }
        if (pv && pv.id === d.id) commitRef.current(d.id, pv.date, pv.start, pv.duration, d.k === 'mv' ? 'Đã dời' : 'Đã đổi thời lượng');
      } else if (d.k === 'new') {
        setPreview(null);
        if (d.moved && pv?.id === NEW_ID) {
          openDraft({ date: pv.date, start: pv.start, duration: pv.duration });
        } else if (!d.moved && (e.target as HTMLElement).closest<HTMLElement>('.dcol')?.dataset.day === d.date) {
          openDraft({ date: d.date, start: d.s0, duration: Math.min(30, 1440 - d.s0) }, true);
        }
      } else if (d.k === 'tr') {
        setPreview(null);
        if (d.moved) {
          // vừa kéo xong: bỏ qua cú click mà trình duyệt có thể bắn vào nút tên việc
          trayDragged.current = true;
          window.setTimeout(() => (trayDragged.current = false), 0);
          if (pv && pv.id === d.task.id) commitRef.current(d.task.id, pv.date, pv.start, pv.duration, 'Đã đặt');
        } else if ((e.target as HTMLElement)?.closest('.tri .nm') && !(e.target as HTMLElement).closest('button')) setEditId(d.task.id);
      }
    };

    const onDbl = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.rz') || t.closest('.ctx-menu')) return;
      // bấm đúp vào khối việc: mở trình sửa (hai lần bấm đơn trước đó đã mở chi tiết, đóng đi)
      const evEl = t.closest<HTMLElement>('.ev[data-id]');
      if (evEl && t.closest('.pg-cal') && !t.closest('.pop') && !t.closest('button') && !document.querySelector('[aria-modal="true"]')) {
        const id = evEl.dataset.id ?? '';
        if (taskOf(id)) {
          setPop(null);
          setSelId(id);
          setEditId(id);
        }
        return;
      }
    };

    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    document.addEventListener('dblclick', onDbl);
    return () => {
      document.body.classList.remove('cal-drag-mv', 'cal-drag-rz', 'cal-drag-out', 'cal-drag-inbox');
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('dblclick', onDbl);
    };
    // các hàm commitMove và say đọc dữ liệu mới nhất qua st.current
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ctxTask = ctx ? data.tasks.find((t) => t.id === ctx.id) : undefined;
  const ctxEvent = ctxTask ? toEv(ctxTask) : null;
  const ctxActiveRepeat = Boolean(ctxTask?.repeatSeriesId && data.taskSeries?.some((series) => series.id === ctxTask.repeatSeriesId));
  useEffect(() => {
    if (ctx && !ctxEvent) {
      ctxRef.current = null;
      setCtx(null);
    }
  }, [ctx, ctxEvent]);

  /* phím tắt: N thêm việc mới ở giờ trống tiếp theo, Delete xóa việc đang chọn */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !el ||
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.isContentEditable ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        Boolean(ctx && ctxEvent) ||
        Boolean(document.querySelector('[aria-modal="true"]')) ||
        useAssistant.getState().panelOpen
      )
        return;
      if (e.key === 'Escape') {
        if (pop || preview?.id === NEW_ID) e.preventDefault();
        setPop(null);
        setPreview((p) => (p?.id === NEW_ID ? null : p));
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openNew();
      } else if (e.key.toLowerCase() === 'e' && el.tagName !== 'BUTTON') {
        const id = el.closest<HTMLElement>('.ev[data-id], .mev[data-id]')?.dataset.id ?? selId;
        if (id && data.tasks.some((t) => t.id === id)) {
          e.preventDefault();
          setPop(null);
          setSelId(id);
          setEditId(id);
        }
      } else if (e.key === 'Delete' && selId && el.tagName !== 'BUTTON') {
        e.preventDefault();
        removeTask(selId);
        setSelId(null);
        setPop(null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const openNew = () => {
    const day = view === 'w' && !weekDays.includes(selDay) ? weekStart : selDay;
    const from = day === td ? Math.max(ceilTo(now + 5, 15), DAY_PREF_START) : 9 * 60;
    const start = nextFreeStart(blockedOn(day), from, 30) ?? clampStart(from, 30);
    setPop(null);
    openDraft({ date: day, start, duration: 30 });
  };

  const openNewRef = useRef(openNew);
  openNewRef.current = openNew;
  useEffect(() => {
    if (sp.get('them') !== '1') return;
    openNewRef.current();
    const params = new URLSearchParams(sp);
    params.delete('them');
    setSp(params, { replace: true });
  }, [sp, setSp]);

  /* cuộn lưới thông minh: ban ngày cuộn gần giờ hiện tại; sau nửa đêm (0h–7h) ưu tiên cuộn tới 07:30 để màn sáng gọn */
  useEffect(() => {
    const hh = view === 'd' ? HH_DAY : HH_WEEK;
    const focusMin = now >= 420 ? Math.min(now, 1260) : 540;
    const y = Math.max(0, Math.floor((((focusMin - GRID_START) / 60) * hh - 150) / hh) * hh + 12);
    if (view === 'd' && dayTrackRef.current) dayTrackRef.current.scrollTop = y;
    if (view === 'w' && weekBodyRef.current) weekBodyRef.current.scrollTop = y;
    // chỉ khi đổi chế độ xem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const sky = useMemo(skyGradient, []);
  const tasksById = useMemo(() => new Map(data.tasks.map((t) => [t.id, t])), [data.tasks]);
  const popTask = pop?.kind === 'detail' ? tasksById.get(pop.id) : undefined;
  const popEvent = pop?.kind === 'detail' ? allOn(popTask?.date ?? td).find((e) => e.id === pop.id) : undefined;
  const repeatId = popTask?.repeatSeriesId;
  const activeRepeat = data.taskSeries?.find((series) => series.id === repeatId);

  /* ---------- hiển thị ---------- */
  const hourLabels = (hh: number, nowShown: boolean, every = 1) => {
    const out: React.ReactNode[] = [];
    for (let h = 1; h < GRID_HOURS; h++) {
      if (h % every !== 0) continue;
      if (nowShown && Math.abs(h * 60 - now) < 20) continue;
      out.push(
        <span key={h} className="hr" style={{ top: ((h * 60 - GRID_START) / 60) * hh }}>
          {String(h).padStart(2, '0')}:00
        </span>,
      );
    }
    return out;
  };

  const onEventHover = (big: boolean) => (ev: Ev | null, el?: HTMLElement, clash = false) => {
    if (evTipTimer.current !== null) {
      window.clearTimeout(evTipTimer.current);
      evTipTimer.current = null;
    }
    if (!ev || !el || dragRef.current || pop || ctx || editId) {
      setEvTip(null);
      return;
    }
    if (big) {
      const tx = el.querySelector<HTMLElement>('.tnm, .et-tx');
      const truncated = Boolean(tx && (tx.scrollWidth > tx.clientWidth + 1 || tx.scrollHeight > tx.clientHeight + 1));
      const task = tasksById.get(ev.id);
      const hasHiddenMeta = Boolean(task?.note?.trim() || task?.links?.length || task?.subtasks?.length);
      if (!truncated && !hasHiddenMeta) {
        setEvTip(null);
        return;
      }
    }
    const r = el.getBoundingClientRect();
    const above = r.top >= 112;
    const x = Math.max(182, Math.min(window.innerWidth - 182, r.left + r.width / 2));
    const y = above ? r.top - 8 : r.bottom + 8;
    evTipTimer.current = window.setTimeout(() => {
      evTipTimer.current = null;
      if (dragRef.current) return;
      setEvTip({ ev, x, y, above, clash });
    }, 220);
  };

  const colProps = (date: IsoDate, hh: number, big: boolean) => ({
    date,
    hh,
    big,
    today: td,
    now,
    events: eventsOn(date),
    tasksById,
    draftSlot: newSlotPreview?.date === date ? newSlotPreview : undefined,
    previewId: preview?.id ?? null,
    draggingId: preview && preview.id !== NEW_ID ? preview.id : null,
    selectedId: selId,
    freshIds: freshEv,
    settleIds: settleEv,
    labelOf,
    onFocus: startFocus,
    onToggleDone: toggleDone,
    onOpen: (e: Ev) => openDetail(e.id),
    onHover: onEventHover(big),
  });

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const stripDays = Array.from({ length: 7 }, (_, i) => addDays(stripStart, i));
  const weekUntimed = weekDays.map((d) => untimedOf(data.tasks, d, hidden));
  const hasWeekUntimed = weekUntimed.some((list) => list.length > 0);
  const dayUntimed = untimedOf(data.tasks, selDay, hidden);

  // thanh tổng kết ngày (thanh tỷ lệ phủ đủ 100% + chú thích tối đa 4 nhãn, phần dư gộp "+N khác")
  const dayEvents = allOn(selDay).filter((e) => e.id !== NEW_ID);
  const total = busyMinutes(dayEvents);
  const byLabel = new Map<string, number>();
  dayEvents.forEach((e) => byLabel.set(e.labelId, (byLabel.get(e.labelId) ?? 0) + e.duration));
  const labelBreakdown = [...byLabel.entries()].sort((a, b) => b[1] - a[1]);
  const labelTotal = labelBreakdown.reduce((sum, [, m]) => sum + m, 0);
  const visibleLabels = labelBreakdown.slice(0, 4);
  const extraLabels = labelBreakdown.slice(4);
  const extraLabelMinutes = extraLabels.reduce((sum, [, m]) => sum + m, 0);
  const nowRef = selDay === td ? now : -1;
  const nextEv = dayEvents.filter((e) => e.start > nowRef && !e.done).sort((a, b) => a.start - b.start)[0];
  const clashEvents = dayEvents.filter((e) => clashes(e, dayEvents).length > 0);

  const preferredTrayDate: IsoDate =
    view === 'd' ? (selDay >= td ? selDay : td) : weekDays.includes(td) ? td : weekStart >= td ? weekStart : td;

  const trayProps = {
    tasks: trayTasks,
    today: td,
    preferredDate: preferredTrayDate,
    labelOf,
    pendingId: preview?.fromTray ? preview.id : null,
    onSchedule: (t: Task, date: IsoDate) => {
      if (!trayDragged.current) setScheduleEdit({ id: t.id, date });
    },
    onEdit: (id: string) => {
      if (!trayDragged.current) setEditId(id);
    },
  };

  const monthDayEvents = eventsOn(selDay);
  const bloomDays = monthGrid(monthAnchor).days.filter(
    (d) => fromIso(d).getMonth() === fromIso(monthAnchor).getMonth() && d !== td && dayProgress(eventsOf(data.tasks, d, hidden), d, td, now) >= 0.8,
  ).length;

  return (
    <div
      className={
        'pg-cal v' +
        view +
        (trayOpen ? ' trayon' : '') +
        (outDrop ? ' outdrag' : '') +
        (outDrop === 'over' ? ' outover' : '') +
        (dragKind ? ' dragging-' + dragKind : '')
      }
      style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
      onContextMenu={(e) => {
        const t = e.target as HTMLElement;
        if (t.closest('.pop') || t.closest('.ctx-menu') || document.querySelector('[aria-modal="true"]')) return;
        const evEl = t.closest<HTMLElement>('.ev[data-id]');
        if (evEl) {
          const id = evEl.dataset.id ?? '';
          if (id && id !== NEW_ID) {
            e.preventDefault();
            openContext(id, e.clientX, e.clientY, evEl);
          }
        }
      }}
    >
      <PageHeader title="Lịch">
        {/* hai mũi tên đứng liền nhau, rồi tới khoảng đang xem; "Về hôm nay" chỉ hiện khi hôm nay nằm ngoài khoảng đó,
            để nút không đứng giữa như một nhãn bị đọc nhầm là "khoảng này là hôm nay" */}
        <div className="navb" style={{ marginRight: 'auto' }}>
          <button className="b ic" type="button" aria-label="Trước" onClick={() => go(-1)}>
            <Icon name="chevL" />
          </button>
          <button className="b ic" type="button" aria-label="Sau" onClick={() => go(1)}>
            <Icon name="chevR" />
          </button>
          <span className="rg">{rangeLabel}</span>
          {!todayInView && (
            <button className="b today-jump" type="button" onClick={goToday}>
              Về hôm nay
            </button>
          )}
        </div>
        <div className="seg" role="tablist" aria-label="Kiểu xem">
          {(
            [
              ['d', 'Ngày'],
              ['w', '7 ngày'],
              ['m', 'Tháng'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {label}
            </button>
          ))}
        </div>
        <button className="b w cal-add" type="button" onClick={openNew} title="Thêm việc (N)">
          <Icon name="plus" /> Thêm việc
        </button>
        <button
          className="b ai"
          type="button"
          onClick={() =>
            askAgent('Xếp các việc chưa có giờ vào lịch mấy ngày tới giúp mình', {
              fallback: { label: QUICK_PLAN_LABEL, run: placeAllFresh },
            })
          }
        >
          <Icon name="firefly" />
          {SCHEDULE_LABEL}
        </button>
      </PageHeader>
      <GoogleBusyNotice date={selDay} blocks={busy} />

      <div className="subb">
        <button className="lc trb" type="button" aria-expanded={trayOpen} id="trayB" data-tour="tray" onClick={() => setTrayOpen((v) => !v)}>
          <Icon name="inbox" />
          <span>{UNSCHEDULED_TITLE}</span>
          {trayTasks.length > 0 && <span className="tcnt">{trayTasks.length}</span>}
        </button>
        <span className="vsep" aria-hidden="true" />
        <div className="lchips" role="group" aria-label="Lọc theo nhãn">
          {labels.map((l) => {
            const off = hidden.has(l.id);
            return (
              <button
                key={l.id}
                type="button"
                className={'lc' + (off ? ' off' : '')}
                style={{ ['--c' as string]: l.color }}
                title={off ? 'Đang ẩn · bấm để hiện' : 'Bấm để ẩn'}
                aria-pressed={!off}
                onClick={() =>
                  setHidden((h) => {
                    const n = new Set(h);
                    if (n.has(l.id)) n.delete(l.id);
                    else n.add(l.id);
                    return n;
                  })
                }
              >
                <i />
                {l.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="body">
        {/* 7 NGÀY */}
        {view === 'w' && (
          <section className="view w" aria-label="7 ngày">
            <aside className={'tray scroll trdrop' + (outDrop === 'over' ? ' over' : '')} aria-label={`Việc ${UNSCHEDULED}`}>
              <div className="sec tray-card">
                <h2 className="tray-h">
                  <span>{UNSCHEDULED_TITLE}</span>
                  {trayTasks.length > 0 && <span className="tcnt">{trayTasks.length}</span>}
                  <Link to="/hop-viec" className="tray-open">Hộp việc →</Link>
                </h2>
                <Tray {...trayProps} />
              </div>
            </aside>
            <div className="wk">
              <div className="wh">
                <div />
                {weekDays.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={'dh' + (d === td ? ' td' : '')}
                    aria-label={`Xem ngày ${fmtDateLong(d, td)}${d === td ? ', hôm nay' : ''}`}
                    aria-current={d === td ? 'date' : undefined}
                    onClick={() => {
                      setSelDay(d);
                      setView('d');
                    }}
                  >
                    <span className="dhw">
                      <span className="wn">{WEEKDAY_SHORT[weekday(d)]}</span> <span className="dn">{fromIso(d).getDate()}</span>
                    </span>
                  </button>
                ))}
              </div>
              {hasWeekUntimed && (
                <div className="allday-row" role="region" aria-label="Việc hẹn ngày chưa xếp giờ">
                  <div className="allday-lbl">Chưa<br />có giờ</div>
                  {weekUntimed.map((list, idx) => (
                    <div key={weekDays[idx]} className="allday-cell">
                      {list.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className="ut-chip"
                          style={{ ['--c' as string]: labelOf(t.labelId).color }}
                          title={`${t.title} · ${fmtDuration(t.duration)} · Bấm để chọn giờ`}
                          onClick={() => setEditId(t.id)}
                        >
                          <i aria-hidden="true" />
                          <span>{t.title}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              <div className="wb scroll" ref={weekBodyRef} onScroll={clearEvTip}>
                <div className="wg">
                  <div className="gut" style={{ height: GRID_HOURS * HH_WEEK }}>
                    <span className="skyb" style={{ background: sky }} />
                    {/* lưới 7 ngày chỉ ghi các giờ chẵn; đường kẻ mỗi giờ vẫn đủ */}
                    {hourLabels(HH_WEEK, weekDays.includes(td) && now >= GRID_START, 2)}
                    {weekDays.includes(td) && now >= GRID_START && (
                      <span className="nowt" style={{ top: ((now - GRID_START) / 60) * HH_WEEK }}>
                        {fmtClock(now)}
                      </span>
                    )}
                  </div>
                  {weekDays.map((d) => (
                    <DayColumn key={d} {...colProps(d, HH_WEEK, false)} />
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* NGÀY */}
        {view === 'd' && (
          <section className="view d" aria-label="Ngày">
            <div className="dmain">
              <div className="strip">
                {stripDays.map((d) => (
                  <button key={d} type="button" className={(d === selDay ? 'on ' : '') + (d === td ? 'td' : '')} title={`${fmtDuration(busyMinutes(allOn(d)))} · ${allOn(d).length} việc`} onClick={() => setSelDay(d)}>
                    <span className="w">{d === td ? 'Hôm nay' : WEEKDAY_SHORT[weekday(d)]}</span>
                    <span className="n">{fromIso(d).getDate()}</span>
                    <span className="sdots">
                      {allOn(d)
                        .slice(0, 5)
                        .map((e) => (
                          <i key={e.id} style={{ background: labelOf(e.labelId).color }} />
                        ))}
                    </span>
                  </button>
                ))}
              </div>
              {dayUntimed.length > 0 && (
                <div className="day-ut-bar" role="region" aria-label="Việc chưa xếp giờ trong ngày">
                  <span className="day-ut-lbl">Chưa có giờ:</span>
                  {dayUntimed.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="ut-chip"
                      style={{ ['--c' as string]: labelOf(t.labelId).color }}
                      onClick={() => setEditId(t.id)}
                    >
                      <i aria-hidden="true" />
                      <span>{t.title}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="dtrack" ref={dayTrackRef} onScroll={clearEvTip}>
                <div className="dsky" style={{ height: GRID_HOURS * HH_DAY, background: sky }} />
                <span className="dsky-rib" style={{ height: GRID_HOURS * HH_DAY - 8, background: sky }} aria-hidden="true" />
                {hourLabels(HH_DAY, selDay === td && now >= GRID_START)}
                {selDay === td && now >= GRID_START && (
                  <span className="nowt" style={{ top: ((now - GRID_START) / 60) * HH_DAY }}>
                    {fmtClock(now)}
                  </span>
                )}
                <DayColumn {...colProps(selDay, HH_DAY, true)} />
              </div>
            </div>
            <aside className="dside">
              <div className="dsum-card">
                <div className="dsum-top">
                  <h2>{selDay === td ? 'Nhịp hôm nay' : WEEKDAY_NAME[weekday(selDay)]}</h2>
                  <span className="dsum-stat">
                    {dayEvents.length > 0 ? (
                      <>
                        <b>{fmtDuration(total)}</b> · {dayEvents.length} việc
                      </>
                    ) : (
                      'Chưa xếp việc'
                    )}
                  </span>
                </div>
                <div className="sbar" role="img" aria-label="Phân bổ thời gian trong ngày theo nhãn">
                  {labelTotal > 0 &&
                    visibleLabels.map(([id, m]) => {
                      const l = labelOf(id);
                      return <i key={id} style={{ width: `${(m / labelTotal) * 100}%`, background: l.color }} />;
                    })}
                  {labelTotal > 0 && extraLabelMinutes > 0 && (
                    <i style={{ width: `${(extraLabelMinutes / labelTotal) * 100}%`, background: 'rgba(255,255,255,.38)' }} />
                  )}
                </div>
                {visibleLabels.length > 0 && (
                  <div className="sleg">
                    {visibleLabels.map(([id, m]) => {
                      const l = labelOf(id);
                      return (
                        <span key={id} className="sleg-it" title={`${l.name} · ${fmtDuration(m)}`}>
                          <i style={{ background: l.color }} aria-hidden="true" />
                          <span className="sleg-n">{l.name}</span>
                          <b>{fmtDurationShort(m)}</b>
                        </span>
                      );
                    })}
                    {extraLabels.length > 0 && (
                      <span
                        className="sleg-it sleg-more"
                        title={extraLabels.map(([id, m]) => `${labelOf(id).name} (${fmtDurationShort(m)})`).join(', ')}
                      >
                        <i style={{ background: 'rgba(255,255,255,.45)' }} aria-hidden="true" />
                        <span className="sleg-n">+{extraLabels.length} khác</span>
                        <b>{fmtDurationShort(extraLabelMinutes)}</b>
                      </span>
                    )}
                  </div>
                )}
                {clashEvents.length > 0 && (
                  <button
                    type="button"
                    className="cf-note"
                    onClick={() => {
                      const target = clashEvents[0];
                      document.querySelector(`.pg-cal .ev[data-id="${target.id}"]`)?.scrollIntoView({ block: 'center' });
                      requestAnimationFrame(() => openDetail(target.id));
                    }}
                  >
                    <i aria-hidden="true">!</i>
                    <span>Có {clashEvents.length} việc trùng giờ</span>
                    <em>Xem &amp; dời</em>
                  </button>
                )}
                {nextEv && (
                  <div className="nxt" style={{ ['--c' as string]: labelOf(nextEv.labelId).color }}>
                    <div className="nxl">
                      <small>{selDay === td ? `Tiếp theo · ${fmtClock(nextEv.start)}` : `Đầu ngày · ${fmtClock(nextEv.start)}`}</small>
                      <strong>{nextEv.title}</strong>
                    </div>
                    <button className="b sm" type="button" onClick={() => startFocus(nextEv)}>
                      Tập trung
                    </button>
                  </div>
                )}
              </div>
              <div className={'dtray-card scroll trdrop' + (outDrop === 'over' ? ' over' : '')}>
                <h2 className="tray-h">
                  <span>{UNSCHEDULED_TITLE}</span>
                  {trayTasks.length > 0 && <span className="tcnt">{trayTasks.length}</span>}
                  <Link to="/hop-viec" className="tray-open">Hộp việc →</Link>
                </h2>
                <Tray {...trayProps} />
              </div>
            </aside>
          </section>
        )}

        {/* THÁNG */}
        {view === 'm' && (
          <section className="view m" aria-label="Tháng">
            <MonthView
              anchor={monthAnchor}
              today={td}
              now={now}
              selDay={selDay}
              selTaskId={selId}
              dragTaskId={monthDragId}
              eventsOn={(d) => eventsOf(data.tasks, d, hidden)}
              labelOf={labelOf}
              onSelect={setSelDay}
              onOpenDay={(d) => {
                setSelDay(d);
                setView('d');
              }}
              onEditTask={(id) => {
                setSelId(id);
                setEditId(id);
              }}
              onContextTask={(id, x, y, anchorEl) => openContext(id, x, y, anchorEl)}
              onMoveDay={moveTaskToDay}
              onDragTaskChange={setMonthDrag}
            />
            <aside className="dside scroll">
              <div className="sec big">
                <div className="wd">
                  {selDay === td ? 'Hôm nay · ' : ''}
                  {WEEKDAY_NAME[weekday(selDay)]}
                </div>
                <div className="dt">{fmtDateWords(selDay, td)}</div>
                <div className="stats" id="ags" style={{ display: 'block' }}>
                  Đã xếp <b>{fmtDuration(busyMinutes(monthDayEvents))}</b> · còn trống <b>{fmtDuration(slotsOn(selDay).reduce((a, s) => a + s.end - s.start, 0))}</b>
                </div>
                <button className="b sm" type="button" style={{ marginTop: 14 }} onClick={() => setView('d')}>
                  Mở ngày này
                </button>
              </div>
              <div className="sec">
                <h3>
                  Lịch trong ngày <span>{monthDayEvents.length ? `${monthDayEvents.length} việc` : ''}</span>
                </h3>
                <div className="agl">
                  {monthDayEvents.map((e) => {
                    const missed = !e.done && (selDay < td || (selDay === td && e.start + e.duration <= now));
                    return (
                      <button
                        key={e.id}
                        type="button"
                        draggable
                        className={'agi' + (e.done ? ' done' : '') + (monthDragId === e.id ? ' dragging' : '')}
                        style={{ ['--c' as string]: labelOf(e.labelId).color }}
                        title={`Sửa “${e.title}” · kéo sang ô ngày để dời`}
                        onClick={() => setEditId(e.id)}
                        onContextMenu={(ev) => {
                          ev.preventDefault();
                          ev.stopPropagation();
                          openContext(e.id, ev.clientX, ev.clientY, ev.currentTarget);
                        }}
                        onDragStart={(ev) => {
                          if (ev.dataTransfer) {
                            ev.dataTransfer.effectAllowed = 'move';
                            ev.dataTransfer.setData('text/plain', e.id);
                          }
                          setMonthDrag(e.id);
                        }}
                        onDragEnd={() => setMonthDrag(null)}
                      >
                        <b>
                          {fmtClock(e.start)} – {fmtEndClock(e.start + e.duration)}
                        </b>
                        <span>{e.title}</span>
                        {missed && <em className="agi-miss">Chưa xong</em>}
                      </button>
                    );
                  })}
                  {!monthDayEvents.length && <p style={{ fontSize: 13, color: 'var(--tx2)' }}>Ngày trống. Mở ngày này để kéo việc vào.</p>}
                </div>
              </div>
              <div className="sec">
                <h3>
                  Khu vườn tháng này <span>{bloomDays} ngày nở hoa</span>
                </h3>
                <div className="mleg">
                  <div>
                    <Plant p={0.9} flower="#FF9AC6" />
                    <span>Hoa: xong từ 80% việc</span>
                  </div>
                  <div>
                    <Plant p={0.6} />
                    <span>Chồi: xong 40–80%</span>
                  </div>
                  <div>
                    <Plant p={0.2} />
                    <span>Hạt: còn dang dở</span>
                  </div>
                </div>
              </div>
            </aside>
          </section>
        )}
      </div>

      {pop?.kind === 'detail' && popEvent && (
        <DetailPopover
          ev={popEvent}
          task={popTask}
          all={blockedOn(popEvent.date)}
          label={labelOf(popEvent.labelId)}
          labels={labels}
          repeatLabel={activeRepeat ? repeatSummary(activeRepeat, popEvent.date) : undefined}
          x={pop.x}
          y={pop.y}
          onClose={() => setPop(null)}
          onToggleDone={() => toggleDone(popEvent)}
          onToggleSubtask={(subId) => toggleSubtask(popEvent.id, subId)}
          onQuickPatch={(patch, message) => patchTask(popEvent.id, patch, message)}
          onFocus={() => startFocus(popEvent)}
          onEdit={() => {
            setPop(null);
            setEditId(popEvent.id);
          }}
          onMoveTomorrow={() => {
            setPop(null);
            moveTomorrow(popEvent);
          }}
          onMoveFree={() => {
            const others = blockedOn(popEvent.date).filter((o) => o.id !== popEvent.id);
            const cl = clashes(popEvent, others);
            const after = Math.max(popEvent.start + popEvent.duration, ...cl.map((c) => c.start + c.duration));
            const s = nextFreeStart(others, after, popEvent.duration);
            setPop(null);
            if (s === null) say(`Hôm đó không còn giờ trống đủ ${fmtDuration(popEvent.duration)}`);
            else commitMove(popEvent.id, popEvent.date, s, popEvent.duration, 'Nhịp đã dời');
          }}
          onDuplicate={() => {
            setPop(null);
            duplicateTask(popEvent);
          }}
          onClearTime={() => {
            setPop(null);
            patchTask(popEvent.id, { start: undefined }, 'Đã bỏ giờ, vẫn giữ ngày làm');
          }}
          onUnschedule={activeRepeat ? undefined : () => {
            setPop(null);
            unscheduleTask(popEvent);
          }}
          onReschedule={
            !popEvent.done && popEvent.date < td
              ? () => {
                  const s0 = nextFreeStart(blockedOn(td).filter((o) => o.id !== popEvent.id), Math.max(ceilTo(now + 5, 15), 480), popEvent.duration);
                  setPop(null);
                  if (s0 === null) say(`Hôm nay không còn giờ trống đủ ${fmtDuration(popEvent.duration)}`);
                  else commitMove(popEvent.id, td, s0, popEvent.duration, 'Đã dời');
                }
              : undefined
          }
          onDelete={() => {
            setPop(null);
            setSelId(null);
            removeTask(popEvent.id);
          }}
          onMoved={() => setPop(null)}
          moveTo={pop.moveTo}
          onStopRepeat={activeRepeat ? () => {
            setPop(null);
            useStore.getState().stopRepeat(activeRepeat.id);
          } : undefined}
        />
      )}
      {ctx && ctxEvent && (
        <ContextMenu
          ev={ctxEvent}
          label={labelOf(ctxEvent.labelId)}
          x={ctx.x}
          y={ctx.y}
          isActiveRepeat={ctxActiveRepeat}
          onClose={closeContext}
          onEdit={() => setEditId(ctxEvent.id)}
          onToggleDone={() => toggleDone(ctxEvent)}
          onFocus={() => startFocus(ctxEvent)}
          onMoveTomorrow={() => moveTomorrow(ctxEvent)}
          onDuplicate={() => duplicateTask(ctxEvent)}
          onUnschedule={ctxActiveRepeat ? undefined : () => unscheduleTask(ctxEvent)}
          onClearTime={() => patchTask(ctxEvent.id, { start: undefined }, 'Đã bỏ giờ, vẫn giữ ngày làm')}
          onDelete={() => {
            if (selId === ctxEvent.id) setSelId(null);
            removeTask(ctxEvent.id);
          }}
        />
      )}
      {editId && <TaskEditor key={editId} taskId={editId} variant="dialog" onClose={() => setEditId(null)} />}
      {scheduleEdit && (
        <TaskEditor
          key={`sched-${scheduleEdit.id}`}
          taskId={scheduleEdit.id}
          variant="dialog"
          schedule={{ date: scheduleEdit.date }}
          focusSchedule
          onClose={() => setScheduleEdit(null)}
        />
      )}
      {newSlot && (
        <CalendarQuickAdd
          slot={newSlot}
          labels={labels}
          variant="dialog"
          onSlotPreview={setDraftPreview}
          onSave={({ title, labelId, duration, slot, repeat, note, links, subtasks, due, dueTime, urgent, remind }) => {
            if (slot) {
              createTask(slot.date, slot.start, duration, title, labelId, repeat, { note, links, subtasks, due, dueTime, urgent, remind });
              setSelDay(slot.date);
              if (slot.date !== newSlot.date) setView('d');
            } else {
              useStore.getState().addTask({
                title,
                labelId,
                duration,
                ...(note ? { note } : {}),
                ...(links?.length ? { links } : {}),
                ...(subtasks?.length ? { subtasks } : {}),
                ...(due ? { due } : {}),
                ...(due && dueTime !== undefined ? { dueTime } : {}),
                ...(urgent ? { urgent: true } : {}),
                ...(remind !== undefined ? { remind } : {}),
              });
            }
            closeDraft();
          }}
          onClose={closeDraft}
        />
      )}
      {ghost &&
        createPortal(
          <div className="pg-cal" style={{ display: 'contents' }}>
            {ghost.text && (
              <div className={'ghost' + (ghost.kind === 'rz' ? ' rz-ghost' : '')} style={{ left: ghost.x, top: ghost.y }}>
                {ghost.text}
              </div>
            )}
          </div>,
          document.body,
        )}
      {evTip &&
        !dragKind &&
        !pop &&
        !ctx &&
        (() => {
          const lb = labelOf(evTip.ev.labelId);
          const task = tasksById.get(evTip.ev.id);
          const subs = task?.subtasks ?? [];
          const subDone = subs.filter((s) => s.done).length;
          const linkCount = task?.links?.length ?? 0;
          const noteSnippet = task?.note?.trim();
          const end = evTip.ev.start + evTip.ev.duration;
          const metaParts: string[] = [];
          if (subs.length > 0) metaParts.push(`☑ ${subDone}/${subs.length} bước`);
          if (linkCount > 0) metaParts.push(`${linkCount} liên kết`);
          return createPortal(
            <div className="pg-cal" style={{ display: 'contents' }}>
              <div
                className={'evtip' + (evTip.above ? ' above' : ' below')}
                role="tooltip"
                style={{ left: evTip.x, top: evTip.y }}
              >
                <div className="evtip-hd">
                  <i style={{ background: lb.color }} aria-hidden="true" />
                  <b>{evTip.ev.title}</b>
                </div>
                <div className="evtip-tm">
                  {fmtClock(evTip.ev.start)} – {end === 1440 ? '24:00' : fmtClock(end)} · {fmtDuration(evTip.ev.duration)}
                  {evTip.clash && <span className="evtip-cf"> · Trùng giờ</span>}
                </div>
                {(metaParts.length > 0 || noteSnippet) && (
                  <div className="evtip-sub">
                    {metaParts.length > 0 && <span>{metaParts.join(' · ')}</span>}
                    {noteSnippet && <p>{noteSnippet}</p>}
                  </div>
                )}
              </div>
            </div>,
            document.body,
          );
        })()}
    </div>
  );
}

export { toEv };
