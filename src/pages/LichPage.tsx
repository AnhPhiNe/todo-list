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
  eventsOf,
  GRID_HOURS,
  GRID_START,
  nextFreeStart,
  snap15,
  toEv,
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
  fmtDuration,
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
import { useHint } from '../lib/hint';
import { useClock } from '../lib/useClock';
import { useCalendarDraft } from '../lib/useCalendarDraft';
import { taskLinkDate } from '../lib/taskLink';
import { makeId } from '../store/seed';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import type { Label, RepeatRule, Task } from '../store/types';
import { DayColumn } from './lich/DayColumn';
import { ContextMenu } from './lich/ContextMenu';
import { MonthView, dayProgress } from './lich/MonthView';
import { Plant } from './lich/Plant';
import { TaskEditor } from '../components/TaskEditor';
import { DetailPopover, type PopState } from './lich/Popover';
import { Tray } from './lich/Tray';
import './lich.css';

type View = 'd' | 'w' | 'm';
const HH_WEEK = 64;
const HH_DAY = 72;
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
  for (let h = 6; h <= 24; h++) stops.push(`${mix(skyAt(h * 60)[1], '#31496F', 0.5)} ${(((h - 6) / 18) * 100).toFixed(1)}%`);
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
  const trayHint = useHint('lich-tray');
  const busy = useGoogleBusy();
  const view: View = sp.get('v') === 'd' ? 'd' : sp.get('v') === 'm' ? 'm' : 'w';
  // đổi Ngày / 7 ngày / Tháng: View Transition (crossfade 260ms) nếu trình duyệt hỗ trợ, không thì crossfade CSS
  const canVT = typeof document !== 'undefined' && typeof document.startViewTransition === 'function';
  const vtBusy = useRef(false);
  const wantedView = useRef<View>(view);
  const setView = (v: View) => {
    ctxRef.current = null;
    setCtx(null);
    wantedView.current = v;
    const apply = () =>
      setSp(
        (p) => {
          const n = new URLSearchParams(p);
          n.set('v', wantedView.current);
          return n;
        },
        { replace: true },
      );
    if (!canVT || v === view || vtBusy.current) {
      apply();
      return;
    }
    // BrowserRouter cập nhật trong transition nên chờ giao diện thật sự đổi sang chế độ mới rồi mới chốt ảnh "sau" (dùng timer: khung hình bị giữ lại nên rAF không chạy)
    const vt = document.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          apply();
          const t0 = performance.now();
          const check = () => {
            if (document.querySelector('.pg-cal')?.classList.contains('v' + wantedView.current) || performance.now() - t0 > 400) resolve();
            else setTimeout(check, 16);
          };
          setTimeout(check, 16);
        }),
    );
    // bấm đổi chế độ liên tiếp làm lượt trước bị bỏ qua: không coi đó là lỗi
    const ignore = () => undefined;
    vt.ready.catch(ignore);
    vtBusy.current = true;
    vt.finished.then(ignore, ignore).then(() => {
      vtBusy.current = false;
    });
    vt.updateCallbackDone.catch(ignore);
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
  /** việc đang mở trong trình sửa */
  const [editId, setEditId] = useState<string | null>(null);
  const previewRef = useRef<Preview | null>(null);
  const [preview, setPreviewState] = useState<Preview | null>(null);
  /** Đặt bản xem trước và ghi ngay vào ref để thao tác thả chuột luôn thấy giá trị mới nhất. */
  const setPreview = (p: Preview | null | ((prev: Preview | null) => Preview | null)) => {
    const next = typeof p === 'function' ? p(previewRef.current) : p;
    previewRef.current = next;
    setPreviewState(next);
  };
  const [ghost, setGhost] = useState<{ x: number; y: number; text: string } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; c: string; n: string; t: string; p: number } | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const trayDragged = useRef(false);
  // kéo một khối việc ra khay Chưa xếp giờ để bỏ giờ: 'drag' đang kéo được ra, 'over' đang ở trên khay
  const [outDrop, setOutDrop] = useState<null | 'drag' | 'over'>(null);
  const outRef = useRef(false);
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
    const x = r ? (r.right + 310 > innerWidth ? Math.max(10, r.left - 310) : r.right + 10) : 300;
    const y = r ? Math.max(10, Math.min(innerHeight - 300, r.top)) : 200;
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

  const quickPlace = (t: Task) => {
    const day = view === 'd' ? selDay : td;
    if (day < td) {
      say('Không đặt được vào ngày đã qua');
      return;
    }
    const from = day === td ? Math.max(ceilTo(now + 5, 15), 480) : 480;
    const s = nextFreeStart(blockedOn(day), from, t.duration);
    if (s === null) {
      say(`Ngày này không còn giờ trống đủ ${fmtDuration(t.duration)}`);
      return;
    }
    commitMove(t.id, day, s, t.duration, 'Đã đặt');
  };

  const placeAll = () => {
    if (!trayTasks.length) {
      say('Hộp việc đang trống, không có gì cần xếp');
      return;
    }
    const plan = autoPlan(trayTasks, data.tasks, { today: td, now, busy });
    change(`Nhịp đã xếp: ${plan.today} hôm nay, ${plan.tomorrow} ngày mai, ${plan.later} để sau`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => (plan.patches.has(t.id) ? { ...t, ...plan.patches.get(t.id) } : t)),
    }));
  };

  /** Như placeAll nhưng đọc dữ liệu mới nhất lúc bấm (dùng làm phương án dự phòng của Trợ lý). */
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

  const createTask = (date: IsoDate, start: number, duration: number, title: string, labelId: string, repeat?: RepeatRule) => {
    if (repeat) {
      const id = useStore.getState().addTask({ date, start, duration, title, labelId, status: 'scheduled' }, repeat);
      setSelId(id);
      return;
    }
    const id = makeId('t');
    change(`Đã thêm “${title}” ${when(date, start)}`, (d) => ({
      ...d,
      tasks: [{ id, title, labelId, duration, status: 'scheduled', date, start, createdAt: td }, ...d.tasks],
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
    const overTray = (x: number, y: number) => document.elementsFromPoint(x, y).some((el) => (el as HTMLElement).closest?.('.pg-cal .trdrop, .pg-cal #trayB'));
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
      setTip(null);
      // tên việc trong khay là nút Sửa nhưng vẫn phải nắm kéo được; các nút khác (+ Xếp…) thì không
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
        if (d.k === 'mv' && canUnplace(taskOf(d.id))) setOutDrop('drag');
      }
      const col = colAt(e.clientX, e.clientY);
      if (d.k === 'mv') {
        const task = taskOf(d.id);
        if (!task) return;
        const out = canUnplace(task) && overTray(e.clientX, e.clientY);
        if (out !== outRef.current) {
          outRef.current = out;
          setOutDrop(out ? 'over' : 'drag');
        }
        if (out) {
          setPreview(null);
          setGhost({ x: e.clientX + 14, y: e.clientY - 16, text: 'Thả để bỏ giờ' });
          return;
        }
        if (!col) return;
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
        setGhost({ x: e.clientX, y: e.clientY, text: `${d.task.title} · ${fmtDuration(d.task.duration)}` });
        if (col) {
          const date = col.dataset.day ?? st.current.td;
          setPreview({ id: d.task.id, date, start: clampStart(snap15(minAt(col, e.clientY) - 15), d.task.duration), duration: d.task.duration, fromTray: true });
          setGhost((g) => (g ? { ...g, text: '' } : g));
        } else setPreview(null);
      }
      const next = previewRef.current;
      if (next && d.k !== 'tr') {
        const end = next.start + next.duration;
        setGhost({ x: e.clientX + 14, y: e.clientY - 16, text: `${fmtClock(next.start)} – ${end === 1440 ? '24:00' : fmtClock(end)}` });
      }
    };

    const endOut = () => {
      outRef.current = false;
      setOutDrop(null);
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
        if (d.k === 'mv' && wasOut && task) {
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
    const from = day === td ? Math.max(ceilTo(now + 5, 15), GRID_START) : 9 * 60;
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

  /* cuộn lưới tới gần giờ hiện tại khi mở */
  useEffect(() => {
    const y = Math.max(0, Math.floor((((Math.min(now, 1260) - GRID_START) / 60) * (view === 'd' ? HH_DAY : HH_WEEK) - 160) / HH_WEEK) * HH_WEEK + 20);
    if (view === 'd' && dayTrackRef.current) dayTrackRef.current.scrollTop = y;
    if (view === 'w' && weekBodyRef.current) weekBodyRef.current.scrollTop = y;
    // chỉ khi đổi chế độ xem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const sky = useMemo(skyGradient, []);
  const popEvent = pop?.kind === 'detail' ? allOn(data.tasks.find((t) => t.id === pop.id)?.date ?? td).find((e) => e.id === pop.id) : undefined;
  const repeatId = data.tasks.find((t) => t.id === popEvent?.id)?.repeatSeriesId;
  const activeRepeat = data.taskSeries?.find((series) => series.id === repeatId);

  /* ---------- hiển thị ---------- */
  const hourLabels = (hh: number, nowShown: boolean, every = 1) => {
    const out: React.ReactNode[] = [];
    for (let h = 7; h < 24; h++) {
      if (h % every !== 0) continue;
      if (nowShown && Math.abs(h * 60 - now) < 20) continue;
      out.push(
        <span key={h} className="hr" style={{ top: (h - 6) * hh }}>
          {h}:00
        </span>,
      );
    }
    return out;
  };

  const colProps = (date: IsoDate, hh: number, big: boolean, slots = false) => ({
    date,
    hh,
    big,
    today: td,
    now,
    events: eventsOn(date),
    draftSlot: newSlotPreview?.date === date ? newSlotPreview : undefined,
    previewId: preview?.id ?? null,
    draggingId: preview && preview.id !== NEW_ID ? preview.id : null,
    selectedId: selId,
    freshIds: freshEv,
    settleIds: settleEv,
    labelOf,
    slots: slots ? slotsOn(date) : undefined,
    onFocus: startFocus,
    onToggleDone: toggleDone,
    onOpen: (e: Ev) => openDetail(e.id),
  });

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const stripDays = Array.from({ length: 7 }, (_, i) => addDays(stripStart, i));

  // thanh tổng kết ngày
  const dayEvents = allOn(selDay).filter((e) => e.id !== NEW_ID);
  const total = busyMinutes(dayEvents);
  const freeTotal = slotsOn(selDay).reduce((a, s) => a + s.end - s.start, 0);
  const byLabel = new Map<string, number>();
  dayEvents.forEach((e) => byLabel.set(e.labelId, (byLabel.get(e.labelId) ?? 0) + e.duration));
  const nowRef = selDay === td ? now : -1;
  const nextEv = dayEvents.filter((e) => e.start > nowRef && !e.done).sort((a, b) => a.start - b.start)[0];
  const clashEvents = dayEvents.filter((e) => clashes(e, dayEvents).length > 0);

  const trayProps = { tasks: trayTasks, today: td, labelOf, pendingId: preview?.fromTray ? preview.id : null, onQuickPlace: quickPlace, onEdit: (id: string) => {
      if (!trayDragged.current) setEditId(id);
    } };

  const monthDayEvents = eventsOn(selDay);
  const bloomDays = monthGrid(monthAnchor).days.filter(
    (d) => fromIso(d).getMonth() === fromIso(monthAnchor).getMonth() && d !== td && dayProgress(eventsOf(data.tasks, d, hidden), d, td, now) >= 0.8,
  ).length;

  return (
    <div
      className={'pg-cal v' + view + (trayOpen ? ' trayon' : '') + (canVT ? ' vt' : '') + (outDrop ? ' outdrag' : '') + (outDrop === 'over' ? ' outover' : '')}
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
          {UNSCHEDULED_TITLE}
        </button>
        {view !== 'm' && <span className="cal-slot-hint">Bấm vào giờ trống để thêm việc</span>}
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
              <div className="sec">
                <h2 className="tray-h">
                  {UNSCHEDULED_TITLE}
                  {/* cùng danh sách với Hộp việc: mở đó để xem đủ, sửa, dọn */}
                  <Link to="/hop-viec" className="tray-open">Mở Hộp việc</Link>
                </h2>
                <Tray {...trayProps} />
                {trayHint.open && <div className="trh">Kéo một việc vào ô giờ</div>}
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
              <div className="wb scroll" ref={weekBodyRef}>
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
              <div className="dtrack" ref={dayTrackRef}>
                <div className="dsky" style={{ height: GRID_HOURS * HH_DAY, background: sky }} />
                <span className="dsky-rib" style={{ height: GRID_HOURS * HH_DAY - 8, background: sky }} aria-hidden="true" />
                {hourLabels(HH_DAY, selDay === td && now >= GRID_START)}
                {selDay === td && now >= GRID_START && (
                  <span className="nowt" style={{ top: ((now - GRID_START) / 60) * HH_DAY }}>
                    {fmtClock(now)}
                  </span>
                )}
                <DayColumn {...colProps(selDay, HH_DAY, true, true)} />
              </div>
            </div>
            <aside className="dside scroll">
              <div className="sec big">
                <div className="wd">
                  {selDay === td ? 'Hôm nay · ' : ''}
                  {WEEKDAY_NAME[weekday(selDay)]}
                </div>
                <div className="dt">{fmtDateWords(selDay, td)}</div>
                <div className="freeline">
                  Đã xếp <b>{fmtDuration(total)}</b> · còn trống <b>{fmtDuration(freeTotal)}</b>
                </div>
                <div className="sbar" role="img" aria-label="Thời gian đã xếp theo nhãn">
                  {[...byLabel.entries()]
                    .sort((a, b) => b[1] - a[1])
                    .map(([id, m]) => {
                      const l = labelOf(id);
                      return (
                        <i
                          key={id}
                          style={{ width: `${(Math.min(m, 840) / 840) * 100}%`, background: l.color }}
                          onMouseMove={(e) => {
                            const r = e.currentTarget.getBoundingClientRect();
                            setTip({ x: r.left + r.width / 2, y: r.bottom, c: l.color, n: l.name, t: fmtDuration(m), p: Math.round((m / Math.max(1, total)) * 100) });
                          }}
                          onMouseLeave={() => setTip(null)}
                        />
                      );
                    })}
                </div>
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
                      <small>{selDay === td ? `Tiếp theo · còn ${fmtDuration(nextEv.start - now)}` : 'Việc đầu tiên'}</small>
                      <strong>{nextEv.title}</strong>
                      <span className="nxm">
                        {fmtClock(nextEv.start)} – {fmtClock(nextEv.start + nextEv.duration)}
                      </span>
                    </div>
                    <button className="b sm" type="button" onClick={() => startFocus(nextEv)}>
                      Tập trung
                    </button>
                  </div>
                )}
              </div>
              <div className={'sec trdrop' + (outDrop === 'over' ? ' over' : '')}>
                <h2 className="tray-h">
                  {UNSCHEDULED_TITLE}
                  {/* cùng danh sách với Hộp việc: mở đó để xem đủ, sửa, dọn */}
                  <Link to="/hop-viec" className="tray-open">Mở Hộp việc</Link>
                </h2>
                <Tray {...trayProps} />
                {trayHint.open && <div className="trh">Kéo vào lịch hoặc bấm “+ Xếp”</div>}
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
                  {monthDayEvents.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      draggable
                      className={'agi' + (e.done || selDay < td ? ' done' : '') + (monthDragId === e.id ? ' dragging' : '')}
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
                        {fmtClock(e.start)} – {fmtClock(e.start + e.duration)}
                      </b>
                      <span>{e.title}</span>
                    </button>
                  ))}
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
          all={blockedOn(popEvent.date)}
          label={labelOf(popEvent.labelId)}
          x={pop.x}
          y={pop.y}
          onFocus={() => startFocus(popEvent)}
          onEdit={() => {
            setPop(null);
            setEditId(popEvent.id);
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
      {newSlot && (
        <CalendarQuickAdd
          slot={newSlot}
          labels={labels}
          variant="dialog"
          onSlotPreview={setDraftPreview}
          onSave={({ title, labelId, duration, slot, repeat }) => {
            if (slot) {
              createTask(slot.date, slot.start, duration, title, labelId, repeat);
              setSelDay(slot.date);
              if (slot.date !== newSlot.date) setView('d');
            } else {
              useStore.getState().addTask({ title, labelId, duration });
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
              <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>
                {ghost.text}
              </div>
            )}
          </div>,
          document.body,
        )}
      {tip &&
        createPortal(
          <div className="pg-cal" style={{ display: 'contents' }}>
            <div className="lbtip" style={{ left: tip.x, top: tip.y + 20, opacity: 1, transform: 'translateX(-50%)' }}>
              <i style={{ background: tip.c }} />
              <b>{tip.n}</b>
              <span>
                {tip.t} · {tip.p}%
              </span>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export { toEv };
