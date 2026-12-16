import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { askAgent } from '../../lib/agentActions';
import { autoPlan } from '../../lib/autoplan';
import {
  GRID_START,
  addMonths,
  busyEventsOn,
  eventsOf,
  monthGrid,
  snap15,
  type BusyBlock,
  type CalendarSlot,
  type Ev,
} from '../../lib/calendar';
import { flyToToday } from '../../lib/feedback';
import { currentGoogleBusy, useGoogleBusy } from '../../lib/googleCalendar';
import { QUICK_PLAN_LABEL, SCHEDULE_LABEL } from '../../lib/labels';
import {
  FREE_MIN,
  freeAt,
  freeGaps,
  hitsAt,
  isLiveEv,
  isMissed,
  lightenPlan,
  lightenSlots,
  missedList,
  nextFreeIn,
  pushDownAt,
  rescuePlan,
} from '../../lib/lichModel';
import { nextUp } from '../../lib/nextUp';
import { taskLinkDate } from '../../lib/taskLink';
import { useCalendarDraft } from '../../lib/useCalendarDraft';
import type { QuickAddResult } from '../../lib/quickadd';
import { useClock } from '../../lib/useClock';
import { haptic, moveByKey, snapMinutes, useDragMove, type DragPoint } from '../../lib/useDragMove';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { addDays, ceilTo, fmtClock, fmtDuration, nowMinutes, today as todayFn, weekday, WEEKDAY_SHORT, type IsoDate } from '../../lib/time';
import { moveSeriesFrom, moveSeriesIssue, stopSeriesFrom, updateSeriesFrom } from '../../store/repeat';
import { makeId } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { setBarExtra } from './UndoBar';

export type LichView = 'd' | 'w' | '3' | 'm';
export type Scope = 'one' | 'future';
/** Điền sẵn cho biểu mẫu "Thêm lịch mới" khi mở từ bảng Thêm việc. */
export interface DraftInit {
  title: string;
  labelId?: string;
  urgent?: boolean;
  due?: IsoDate;
}

export type LichSheet =
  | { k: 'detail'; id: string }
  | { k: 'move'; id: string }
  | { k: 'free'; date: IsoDate; s: number; e: number }
  | { k: 'place'; id: string }
  | { k: 'tray' }
  | { k: 'clash'; id: string; date: IsoDate; start: number; hit: Ev[] }
  | { k: 'scope'; id: string; what: string; run: (s: Scope) => void }
  | { k: 'lighten'; date: IsoDate }
  /** bảng Thêm việc: một ô gõ câu; `duration` là thời lượng của khoảng đã kéo (câu không ghi thời lượng thì dùng nó) */
  | { k: 'add'; date: IsoDate; start: number; duration?: number }
  | { k: 'edit'; id: string; schedule?: IsoDate }
  | null;

/** Đang kéo cái gì. */
export type DragItem =
  | { k: 'mv'; id: string; grab: number }
  | { k: 'rz'; id: string }
  | { k: 'tr'; id: string }
  | { k: 'new'; date: IsoDate; s0: number }
  | { k: 'mo'; id: string };

/** Chỗ sẽ thả, tính lại mỗi lần con trỏ nhúc nhích: dùng vẽ bóng khối và báo trùng giờ TRƯỚC khi thả. */
export interface Pv {
  k: DragItem['k'];
  /** tên việc hiện trên bóng */
  title: string;
  color: string;
  point: DragPoint;
  /** chưa trúng lưới */
  off?: 'tray' | 'inbox' | 'none';
  date?: IsoDate;
  start?: number;
  duration?: number;
  hit: Ev[];
  rect?: { left: number; width: number; top: number; height: number };
  canOut?: boolean;
  /** lý do không đưa ra ngoài lưới được (việc lặp, thói quen) */
  why?: string;
}

export const PPM = { d: 1.4, w: 1.25, '3': 1.15, dm: 1.3 };
export const ppmOf = (view: LichView, mobile: boolean) => (mobile ? (view === '3' ? 1.15 : 1.3) : view === 'd' ? 1.4 : 1.25);

const viewOf = (raw: string | null, mobile: boolean): LichView => {
  if (raw === 'd' || raw === 'm') return raw;
  if (mobile) return raw === '3' || raw === 'w' ? '3' : 'd';
  return 'w';
};

/** Dữ liệu mới nhất trong kho. Hành động nối tiếp ngay sau một thay đổi phải đọc ở đây, không đọc bản của lần vẽ trước (L.current). */
const fresh = () => useStore.getState().data;

/** Lý do một khối không đưa ra ngoài lưới được, hoặc null nếu đưa được. */
const noOutReason = (t: Task | undefined, ids: ReadonlySet<string>): string | null => {
  if (!t) return null;
  if (isActiveRepeat(t, ids)) return 'Việc lặp luôn có giờ, kéo vào lưới để dời';
  if (t.habitId) return 'Thói quen luôn có giờ, kéo vào lưới để dời';
  return null;
};

/** Việc lặp còn chuỗi (không phải việc đơn đã tách khỏi chuỗi). */
const isActiveRepeat = (t: Task | undefined, ids: ReadonlySet<string>) => Boolean(t && t.repeatSeriesId && ids.has(t.repeatSeriesId) && t.repeatOn);

export function useLich() {
  const mobile = useMedia(MOBILE_Q);
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const data = useStore((s) => s.data);
  const { today: td, now } = useClock();
  const busy = useGoogleBusy();
  const view = viewOf(sp.get('v'), mobile);

  const linkedDay = taskLinkDate(sp);
  const [selDay, setSelDay] = useState<IsoDate>(linkedDay ?? td);
  const linkedTask = sp.get('editTask');
  useEffect(() => {
    if (linkedDay) setSelDay(linkedDay);
  }, [linkedDay, linkedTask]);
  const [early, setEarly] = useState(false);
  const [late, setLate] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [sheet, setSheetState] = useState<LichSheet>(null);
  const { slot: newSlot, preview: newPreview, open: openDraft, close: closeDraftBase, setPreview: setDraftPreview } = useCalendarDraft();
  /** chữ đã gõ ở bảng Thêm việc, chuyển sang biểu mẫu đầy đủ ("Thêm chi tiết…") */
  const [newInit, setNewInit] = useState<DraftInit | null>(null);
  const closeDraft = useCallback(() => {
    closeDraftBase();
    setNewInit(null);
  }, [closeDraftBase]);
  const [pv, setPvState] = useState<Pv | null>(null);
  const pvRef = useRef<Pv | null>(null);
  const setPv = (p: Pv | null) => {
    pvRef.current = p;
    setPvState(p);
  };
  const movedRef = useRef(false);

  const setView = useCallback(
    (v: LichView) => {
      setSheetState(null);
      setSp(
        (p) => {
          const n = new URLSearchParams(p);
          n.set('v', v);
          return n;
        },
        { replace: true },
      );
    },
    [setSp],
  );

  /* ---------- dữ liệu theo ngày, nhớ theo dữ liệu ---------- */
  const seriesIds = useMemo(() => new Set((data.taskSeries ?? []).map((s) => s.id)), [data.taskSeries]);
  const tasksById = useMemo(() => new Map(data.tasks.map((t) => [t.id, t])), [data.tasks]);
  const evCache = useMemo(() => new Map<IsoDate, Ev[]>(), [data.tasks]);
  const evsOn = useCallback(
    (date: IsoDate): Ev[] => {
      let r = evCache.get(date);
      if (!r) {
        r = eventsOf(data.tasks, date);
        evCache.set(date, r);
      }
      return r;
    },
    [evCache, data.tasks],
  );
  const blockedCache = useMemo(() => new Map<IsoDate, Ev[]>(), [data.tasks, busy]);
  const blockedOn = useCallback(
    (date: IsoDate): Ev[] => {
      let r = blockedCache.get(date);
      if (!r) {
        r = [...evsOn(date), ...busyEventsOn(busy as BusyBlock[], date)];
        blockedCache.set(date, r);
      }
      return r;
    },
    [blockedCache, evsOn, busy],
  );
  const labelOf = useCallback((id: string) => data.labels.find((l) => l.id === id) ?? data.labels[data.labels.length - 1], [data.labels]);
  const tray = useMemo(
    () => {
      const dated = data.tasks.filter((t) => t.status === 'scheduled' && t.start === undefined).sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
      return [...dated, ...data.tasks.filter((t) => t.status === 'inbox')];
    },
    [data.tasks],
  );

  /* ---------- khoảng đang xem ---------- */
  const days = useMemo<IsoDate[]>(() => {
    if (view === 'd') return [selDay];
    if (view === '3') return [selDay, addDays(selDay, 1), addDays(selDay, 2)];
    if (view === 'w') {
      // như mockup: từ hôm qua của ngày đang chọn, ngày chọn đứng cột thứ 2
      return Array.from({ length: 7 }, (_, i) => addDays(selDay, i - 1));
    }
    return [selDay];
  }, [view, selDay]);
  const monthDays = useMemo(() => (view === 'm' ? monthGrid(selDay) : null), [view, selDay]);
  const visStart = monthDays ? monthDays.days[0] : days[0];
  const visEnd = monthDays ? monthDays.days[monthDays.days.length - 1] : days[days.length - 1];
  useEffect(() => {
    if (visEnd >= td) useStore.getState().refreshRepeats(visStart < td ? td : visStart, visEnd);
  }, [visStart, visEnd, td, data.taskSeries]);

  const step = useCallback(
    (dir: -1 | 1) => {
      setSheetState(null);
      setSelDay((d) => (view === 'm' ? addMonths(d, dir) : addDays(d, dir * (view === 'w' ? 7 : view === '3' ? 3 : 1))));
    },
    [view],
  );

  /* ---------- đồng hồ, việc đang làm và việc bị lỡ ---------- */
  const todayEvs = evsOn(td);
  const live = useMemo(() => todayEvs.filter((e) => isLiveEv(e, td, now)), [todayEvs, td, now]);
  const next = useMemo(() => {
    const nu = nextUp(data, td, now);
    if (nu && !nu.live) return nu.task;
    return todayEvs.find((e) => !e.done && e.start > now) ? data.tasks.find((t) => t.id === todayEvs.find((e) => !e.done && e.start > now)!.id) : undefined;
  }, [data, td, now, todayEvs]);
  const missed = useMemo(() => missedList(data.tasks, td, now), [data.tasks, td, now]);

  /* ---------- thay đổi ---------- */
  const act = useRef<(typeof actions) | null>(null);
  const L = useRef({ data, td, now, busy, view, selDay, mobile, days, early, late });
  L.current = { data, td, now, busy, view, selDay, mobile, days, early, late };

  const setSheet = useCallback((s: LichSheet) => setSheetState(s), []);
  const whenText = (date: IsoDate, start: number) => `${date === todayFn() ? 'hôm nay' : WEEKDAY_SHORT[weekday(date)] + ' ' + Number(date.slice(8)) + '/' + Number(date.slice(5, 7))} ${fmtClock(start)}`;

  const actions = {
    selectTask: (id: string | null) => setSelId(id),
    openDetail: (id: string) => {
      setSelId(id);
      setSheetState({ k: 'detail', id });
    },
    ask: (id: string, what: string, run: (s: Scope) => void) => setSheetState({ k: 'scope', id, what, run }),

    /** Dời một việc (kèm đổi thời lượng nếu có). Việc lặp thì hỏi phạm vi; trùng giờ thì báo ngay trên thanh Hoàn tác. */
    moveTo: (id: string, date: IsoDate, start: number, o: { duration?: number; scope?: Scope; verb?: string; focus?: boolean } = {}) => {
      const d = fresh();
      const t = d.tasks.find((x) => x.id === id);
      if (!t) return;
      const duration = o.duration ?? t.duration;
      const active = t.status === 'scheduled' && isActiveRepeat(t, seriesIds);
      const resize = o.duration !== undefined && o.duration !== t.duration;
      const what = resize ? `Đổi thời lượng thành ${fmtDuration(duration)}` : `Dời sang ${whenText(date, start)}`;
      if (active && !o.scope) {
        actions.ask(id, what, (scope) => actions.moveTo(id, date, start, { ...o, scope }));
        return;
      }
      const others = blockedOnLatest(date).filter((e) => e.id !== id);
      const hit = hitsAt(others, { id, date, start, duration });
      const end = fmtClock(start + duration === 1440 ? 1440 : start + duration);
      const msg = resize ? `Đã đổi thời lượng “${t.title}” thành ${fmtDuration(duration)}` : `${o.verb ?? 'Đã dời'} “${t.title}” sang ${whenText(date, start)}–${end}`;
      setBarExtra(hit.length ? { warn: `Đang trùng với “${hit[0].title}”`, fixId: id } : null);
      if (active && o.scope === 'future') {
        if (resize) {
          useStore.getState().change(msg + ' từ buổi này', (dd) => updateSeriesFrom(dd, t.repeatSeriesId!, t.repeatOn!, { duration }, makeId('repeat')));
        } else {
          const issue = moveSeriesIssue(d, id, date, start);
          if (issue) {
            useStore.getState().say(issue);
            return;
          }
          useStore.getState().change('Đã dời các buổi trong chuỗi', (dd) => moveSeriesFrom(dd, id, date, start, makeId('repeat')));
        }
      } else {
        useStore.getState().patchTask(id, { date, start, duration, status: t.status === 'inbox' ? 'scheduled' : t.status }, msg);
      }
      setSelId(id);
      haptic(10);
      if (o.focus) requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`.pg-lich .ev[data-id="${id}"]`)?.focus()));
    },

    toggleDone: (id: string, from?: Element | null) => {
      const t = fresh().tasks.find((x) => x.id === id);
      if (!t) return;
      const done = t.status === 'done';
      if (!done) flyToToday(from);
      setBarExtra(null);
      useStore.getState().patchTask(id, { status: done ? (t.date ? 'scheduled' : 'inbox') : 'done' }, done ? `Đã mở lại “${t.title}”` : `Đã xong “${t.title}”`);
    },

    /** Đổi nhãn nhanh. Việc lặp đang hoạt động thì hỏi phạm vi (chỉ buổi này, hay đổi nhãn của chuỗi từ buổi này trở đi). */
    setLabel: (id: string, labelId: string) => {
      const t = fresh().tasks.find((x) => x.id === id);
      const lb = fresh().labels.find((l) => l.id === labelId);
      if (!t || !lb || t.labelId === labelId) return;
      const msg = `Đã đổi nhãn “${t.title}” sang ${lb.name}`;
      if (t.status === 'scheduled' && isActiveRepeat(t, seriesIds)) {
        actions.ask(id, `Đổi nhãn sang ${lb.name}`, (scope) => {
          setBarExtra(null);
          if (scope === 'one') useStore.getState().patchTask(id, { labelId }, msg + ', chỉ buổi này');
          else useStore.getState().change(msg + ' từ buổi này', (dd) => updateSeriesFrom(dd, t.repeatSeriesId!, t.repeatOn!, { labelId }, makeId('repeat')));
        });
        return;
      }
      setBarExtra(null);
      useStore.getState().patchTask(id, { labelId }, msg);
    },

    /** Việc lặp, thói quen và việc đã xong không đưa về chưa xếp giờ được: nói lý do thay vì im lặng. */
    unplace: (id: string, keepDay = false) => {
      const t = fresh().tasks.find((x) => x.id === id);
      if (!t) return false;
      const why = noOutReason(t, seriesIds);
      if (why) {
        useStore.getState().say(why);
        return false;
      }
      if (t.status === 'done') {
        useStore.getState().say('Việc đã xong không còn trong khay chưa xếp giờ.');
        return false;
      }
      setBarExtra(null);
      if (keepDay) useStore.getState().patchTask(id, { start: undefined }, `Đã bỏ giờ “${t.title}”, vẫn giữ ngày làm`);
      else
        useStore.getState().patchTask(id, { status: 'inbox', date: undefined, start: undefined }, `Đã đưa “${t.title}” về chưa xếp giờ${t.due ? ', vẫn giữ hạn' : ''}`);
      return true;
    },

    remove: (id: string) => {
      const t = fresh().tasks.find((x) => x.id === id);
      if (!t) return;
      setBarExtra(null);
      if (t.status === 'scheduled' && isActiveRepeat(t, seriesIds)) {
        actions.ask(id, 'Xóa', (scope) => {
          if (scope === 'one') useStore.getState().removeTask(id);
          else useStore.getState().change(`Đã xóa các buổi “${t.title}” từ ${t.repeatOn}`, (dd) => stopSeriesFrom(dd, t.repeatSeriesId!, t.repeatOn!));
          setSelId(null);
        });
        return;
      }
      useStore.getState().removeTask(id);
      setSelId(null);
    },

    duplicate: (id: string) => {
      const src = fresh().tasks.find((t) => t.id === id);
      if (!src?.date) return;
      const nextDate = addDays(src.date, 1);
      const { repeatSeriesId: _r, repeatOn: _o, doneAt: _d, ...rest } = src;
      setBarExtra(null);
      useStore.getState().change(`Đã nhân bản sang ${WEEKDAY_SHORT[weekday(nextDate)]}`, (dd) => ({
        ...dd,
        tasks: [{ ...rest, id: makeId('t'), status: 'scheduled', date: nextDate }, ...dd.tasks],
      }));
    },

    toggleSubtask: (taskId: string, subId: string) => {
      const task = fresh().tasks.find((t) => t.id === taskId);
      if (!task?.subtasks?.length) return;
      const subs = task.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
      const target = subs.find((s) => s.id === subId);
      const all = subs.every((s) => s.done);
      const st = useStore.getState();
      setBarExtra(null);
      if (all && task.status !== 'done') st.patchTask(taskId, { subtasks: subs, status: 'done' }, `Đã xong tất cả bước nhỏ, hoàn thành “${task.title}”`);
      else if (!all && task.status === 'done') st.patchTask(taskId, { subtasks: subs, status: task.date ? 'scheduled' : 'inbox' }, `Đã mở lại bước nhỏ và “${task.title}”`);
      else st.patchTask(taskId, { subtasks: subs }, target?.done ? `Đã xong bước “${target.title}”` : `Đã mở lại bước “${target?.title ?? ''}”`);
    },

    /** Dời hết việc lỡ vào giờ trống đầu tiên, hết chỗ thì sang mai. Một bước hoàn tác. */
    rescue: () => {
      const { td: t0, now: n0, busy: b0 } = L.current;
      const d = fresh();
      const plan = rescuePlan(d.tasks, b0, t0, n0);
      if (!plan.length) {
        useStore.getState().say('Không có việc bị lỡ nào cần dời');
        return;
      }
      const by = new Map(plan.map((p) => [p.id, p]));
      setBarExtra(null);
      useStore.getState().change(`Đã dời ${plan.length} việc bị lỡ`, (dd) => ({
        ...dd,
        tasks: dd.tasks.map((t) => (by.has(t.id) ? { ...t, date: by.get(t.id)!.date, start: by.get(t.id)!.start } : t)),
      }));
    },
    /** Dời một việc lỡ vào giờ trống hôm nay (hết chỗ thì mai). */
    rescueOne: (id: string) => {
      const { td: t0, now: n0, busy: b0 } = L.current;
      const d = fresh();
      const t = d.tasks.find((x) => x.id === id);
      if (!t) return;
      for (let i = 0; i < 7; i++) {
        const date = addDays(t0, i);
        const blocks = [...eventsOf(d.tasks.filter((x) => x.id !== id), date), ...busyEventsOn(b0 as BusyBlock[], date)];
        const s = nextFreeIn(blocks, date, t0, n0, t.duration);
        if (s !== null) {
          actions.moveTo(id, date, s);
          return;
        }
      }
      useStore.getState().say(`Một tuần tới không còn giờ trống đủ ${fmtDuration(t.duration)}`);
    },

    /** Đẩy các việc phía sau việc `id` xuống ngay sau nó. Đọc dữ liệu mới nhất trong kho (không phải bản của lần vẽ trước). */
    pushDown: (id: string) => {
      const d = fresh();
      const t = d.tasks.find((x) => x.id === id);
      if (!t?.date || t.start === undefined) return;
      const plan = pushDownAt(d.tasks, { id, date: t.date, start: t.start, duration: t.duration });
      if (!plan.size) return;
      setBarExtra(null);
      useStore.getState().change(`Đã đẩy ${plan.size} việc phía sau “${t.title}” xuống`, (dd) => ({
        ...dd,
        tasks: dd.tasks.map((x) => (plan.has(x.id) ? { ...x, start: plan.get(x.id) } : x)),
      }));
    },

    /**
     * Bảng Trùng giờ, "Đẩy việc sau xuống": đặt việc vào (date, start) rồi đẩy việc phía sau, trong MỘT bước hoàn tác.
     * Dùng cho cả việc kéo từ khay (chưa có giờ) lẫn việc đã có giờ; việc lặp không qua đây (luôn hỏi phạm vi trước).
     */
    placeAndPush: (id: string, date: IsoDate, start: number) => {
      const d = fresh();
      const t = d.tasks.find((x) => x.id === id);
      if (!t) return;
      const plan = pushDownAt(d.tasks, { id, date, start, duration: t.duration });
      setBarExtra(null);
      useStore.getState().change(
        `Đã ${t.start === undefined ? 'xếp' : 'dời'} “${t.title}” sang ${whenText(date, start)}${plan.size ? `, đẩy ${plan.size} việc phía sau xuống` : ''}`,
        (dd) => ({
          ...dd,
          tasks: dd.tasks.map((x) => (x.id === id ? { ...x, date, start, status: 'scheduled' as const } : plan.has(x.id) ? { ...x, start: plan.get(x.id) } : x)),
        }),
      );
      setSelId(id);
      haptic(10);
    },

    /** Xếp một việc chưa xếp giờ vào (date, start). */
    place: (id: string, date: IsoDate, start: number) => {
      const t = fresh().tasks.find((x) => x.id === id);
      if (!t) return;
      const hit = hitsAt(blockedOnLatest(date), { id, date, start, duration: t.duration });
      setBarExtra(hit.length ? { warn: `Đang trùng với “${hit[0].title}”`, fixId: id } : null);
      useStore.getState().patchTask(id, { status: 'scheduled', date, start }, `Đã xếp “${t.title}” vào ${whenText(date, start)}`);
      setSelId(id);
    },

    lighten: (ids: string[], to: IsoDate) => {
      const { td: t0, now: n0, busy: b0 } = L.current;
      const patch = lightenSlots(ids, fresh().tasks, b0 as BusyBlock[], to, t0, n0);
      if (!patch.size) return;
      setBarExtra(null);
      useStore.getState().change(`Đã dời ${patch.size} việc sang ${whenText(to, 0).split(' ').slice(0, -1).join(' ')}`, (dd) => ({
        ...dd,
        tasks: dd.tasks.map((x) => (patch.has(x.id) ? { ...x, date: to, start: patch.get(x.id) } : x)),
      }));
    },

    /** Nhịp xếp giúp, hoặc xếp nhanh không cần Trợ lý. */
    askPlan: () =>
      askAgent('Xếp các việc chưa có giờ vào lịch mấy ngày tới giúp mình', { fallback: { label: QUICK_PLAN_LABEL, run: () => actions.quickPlan() } }),
    quickPlan: () => {
      const fresh = useStore.getState().data.tasks;
      const list = fresh.filter((t) => t.status === 'inbox' || (t.status === 'scheduled' && t.date !== undefined && t.start === undefined));
      if (!list.length) {
        useStore.getState().say('Mọi việc đã có giờ, không có gì cần xếp');
        return;
      }
      const plan = autoPlan(list, fresh, { today: todayFn(), now: nowMinutes(), busy: currentGoogleBusy() });
      setBarExtra(null);
      useStore.getState().change(`Nhịp đã xếp: ${plan.today} hôm nay, ${plan.tomorrow} ngày mai, ${plan.later} để sau`, (dd) => ({
        ...dd,
        tasks: dd.tasks.map((t) => (plan.patches.has(t.id) ? { ...t, ...plan.patches.get(t.id) } : t)),
      }));
    },
    focus: (t: { title: string; duration: number; labelId: string }) => nav(`/tap-trung?task=${encodeURIComponent(t.title)}&min=${t.duration}&p=${t.labelId}`),

    /** Bảng Thêm việc ở (date, start); `duration` là thời lượng của khoảng đã kéo. */
    openAdd: (date: IsoDate, start: number, duration?: number) => {
      closeDraft();
      setSheetState({ k: 'add', date, start, ...(duration ? { duration } : {}) });
    },
    /** Bảng Thêm việc ở giờ trống đầu tiên của một ngày (Tháng: "Chưa có việc · Thêm việc"). */
    openAddFree: (date: IsoDate) => {
      const { td: t0, now: n0 } = L.current;
      actions.openAdd(date, nextFreeIn(blockedOnLatest(date), date, t0, n0, 30) ?? 540);
    },
    /** Thêm việc ở giờ trống kế tiếp hôm nay đủ 30 phút, hết chỗ thì 20:00 (phím N, menu ⋯, ?them=1). */
    openNew: () => {
      const { td: t0, now: n0 } = L.current;
      const from = Math.max(ceilTo(n0 + 5, 15), 480);
      const start = nextFreeIn(blockedOnLatest(t0), t0, t0, n0, 30, from) ?? 1200;
      actions.openAdd(t0, start);
    },
    /** Thêm việc từ một câu đã hiểu (cùng đường với ô thêm nhanh: store.addQuickTask, việc lặp tạo chuỗi). Một bước hoàn tác. `keepFocus`: không chuyển focus sang khối vừa thêm. */
    addQuick: (parsed: QuickAddResult, date: IsoDate, start: number, duration: number, keepFocus = false): boolean => {
      const { td: t0, view: v, days: ds } = L.current;
      const hit = parsed.repeat ? [] : hitsAt(blockedOnLatest(date), { id: '', date, start, duration });
      const res = useStore.getState().addQuickTask({ ...parsed, duration }, date, start);
      if (!res) return false;
      const when = date === t0 ? '' : `${WEEKDAY_SHORT[weekday(date)]} ${Number(date.slice(8))}/${Number(date.slice(5, 7))} `;
      if (parsed.repeat) {
        setBarExtra(null);
      } else {
        // thanh trạng thái báo "Đã thêm …" (store báo "Đã xếp …"); vẫn là cùng một mục hoàn tác
        useStore.setState((s) => (s.toast ? { toast: { ...s.toast, message: `Đã thêm “${parsed.title}” ${when}lúc ${fmtClock(start)}` } } : {}));
        setBarExtra(hit.length ? { warn: `Đang trùng với “${hit[0].title}”`, fixId: res } : null);
        setSelId(res);
      }
      if (v === 'm') {
        setSelDay(date);
        setView('d');
      } else if (!ds.includes(date)) setSelDay(date);
      // keepFocus: bảng Thêm việc trên điện thoại còn mở để thêm tiếp, không giật focus khỏi ô gõ (bàn phím không tụt)
      if (!parsed.repeat && !keepFocus) requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`.pg-lich .ev[data-id="${res}"]`)?.focus()));
      return true;
    },
    /** Mở biểu mẫu đầy đủ "Thêm lịch mới" (lặp, ghi chú, bước nhỏ, nhắc…), có thể điền sẵn từ câu đã gõ. */
    openDraftAt: (slot: CalendarSlot, previewFirst = false, init?: DraftInit) => {
      setSheetState(null);
      setNewInit(init ?? null);
      openDraft(slot, previewFirst);
    },
    setSheet,
    setView,
    step,
    goToday: () => {
      setSheetState(null);
      setSelDay(L.current.td);
    },
    goDay: (d: IsoDate, v: LichView = 'd') => {
      setSelDay(d);
      setView(v);
    },
    setSelDay,
    toggleFold: (k: 'early' | 'late') => (k === 'early' ? setEarly((v) => !v) : setLate((v) => !v)),
    setTrayOpen,
    closeDraft,
    setDraftPreview,
  };
  act.current = actions;
  const blockedOnLatest = (date: IsoDate): Ev[] => {
    const { busy: b0 } = L.current;
    return [...eventsOf(fresh().tasks, date), ...busyEventsOn(b0 as BusyBlock[], date)];
  };
  // bản ổn định: các hàm bên trong luôn đọc dữ liệu mới nhất qua L.current, nên khối lưới không phải vẽ lại khi kéo
  const api = useMemo(
    () =>
      new Proxy({} as typeof actions, {
        get: (_t, key: string) => (...args: unknown[]) => (act.current as unknown as Record<string, (...a: unknown[]) => unknown>)[key](...args),
      }),
    [],
  );

  /* ---------- kéo thả ---------- */
  const scrollEl = useCallback(() => document.querySelector<HTMLElement>('.pg-lich .gScroll, .pg-lich .gm'), []);
  const compute = (item: DragItem, p: DragPoint): Pv | null => {
    const { data: d, view: v, mobile: mb, early: er } = L.current;
    const els = document.elementsFromPoint(p.x, p.y);
    const col = els.find((e) => (e as HTMLElement).classList?.contains('col')) as HTMLElement | undefined;
    const task = 'id' in item ? d.tasks.find((t) => t.id === item.id) : undefined;
    const title = item.k === 'new' ? 'Việc mới' : (task?.title ?? '');
    const color = item.k === 'new' ? '#ffd2a1' : labelOf(task?.labelId ?? 'canhan').color;
    const base = { k: item.k, title, color, point: p, hit: [] as Ev[] };
    const minAt = (c: HTMLElement) => +(c.dataset.from ?? 360) + (p.y - c.getBoundingClientRect().top) / +(c.dataset.ppm ?? 1.25);
    const rectOf = (c: HTMLElement, start: number, duration: number) => {
      const r = c.getBoundingClientRect();
      const ppm = +(c.dataset.ppm ?? 1.25);
      const from = +(c.dataset.from ?? 360);
      return { left: r.left + 3, width: r.width - 6, top: r.top + (start - from) * ppm, height: Math.max(20, duration * ppm - 3) };
    };
    if (item.k === 'mv' || item.k === 'tr') {
      if (!task) return null;
      const canOut = item.k === 'mv' && task.status !== 'done' && !task.repeatSeriesId && !task.habitId;
      const why = item.k === 'mv' && !canOut ? (noOutReason(task, seriesIds) ?? undefined) : undefined;
      if (canOut && els.some((e) => (e as HTMLElement).closest?.('.rail a[href="/hop-viec"]'))) return { ...base, off: 'inbox', canOut };
      if (canOut && els.some((e) => (e as HTMLElement).closest?.('[data-tray-drop]'))) return { ...base, off: 'tray', canOut };
      if (!col) return { ...base, off: 'none', canOut, why };
      const grab = item.k === 'mv' ? item.grab : 15;
      const date = col.dataset.day as IsoDate;
      const start = Math.max(0, Math.min(1440 - task.duration, snapMinutes(minAt(col) - grab)));
      const hit = hitsAt(blockedOnLatest(date), { id: task.id, date, start, duration: task.duration });
      return { ...base, date, start, duration: task.duration, hit, rect: rectOf(col, start, task.duration), canOut };
    }
    if (item.k === 'rz') {
      if (!task?.date || task.start === undefined) return null;
      const c = document.querySelector<HTMLElement>(`.pg-lich .col[data-day="${task.date}"]`);
      if (!c) return null;
      const duration = Math.max(15, Math.min(1440 - task.start, snapMinutes(minAt(c)) - task.start));
      const hit = hitsAt(blockedOnLatest(task.date), { id: task.id, date: task.date, start: task.start, duration });
      return { ...base, date: task.date, start: task.start, duration, hit, rect: rectOf(c, task.start, duration) };
    }
    if (item.k === 'new') {
      const c = document.querySelector<HTMLElement>(`.pg-lich .col[data-day="${item.date}"]`);
      if (!c) return null;
      const duration = Math.max(15, Math.min(1440 - item.s0, snapMinutes(minAt(c)) - item.s0));
      const hit = hitsAt(blockedOnLatest(item.date), { id: '', date: item.date, start: item.s0, duration });
      return { ...base, date: item.date, start: item.s0, duration, hit, rect: rectOf(c, item.s0, duration) };
    }
    // tháng: ô ngày dưới con trỏ
    const cell = els.find((e) => (e as HTMLElement).dataset?.goday) as HTMLElement | undefined;
    void v;
    void mb;
    void er;
    return { ...base, date: cell?.dataset.goday as IsoDate | undefined, start: task?.start, duration: task?.duration, hit: [] };
  };

  const { drag, begin } = useDragMove<DragItem>({
    scrollEl,
    onStart: () => {
      movedRef.current = true;
      document.body.classList.add('calDragging');
      setSheetState(null);
    },
    onMove: (item, p) => setPv(compute(item, p)),
    onDrop: (item, p) => {
      const g = compute(item, p) ?? pvRef.current;
      finish();
      if (!g) return;
      const { data: d } = L.current;
      const task = 'id' in item ? d.tasks.find((t) => t.id === item.id) : undefined;
      if (item.k === 'new') {
        if (g.date && g.start !== undefined && g.duration) setSheetState({ k: 'add', date: g.date, start: g.start, duration: g.duration });
        return;
      }
      if (!task) return;
      if (item.k === 'mo') {
        if (g.date && g.date !== task.date && task.start !== undefined) actions.moveTo(task.id, g.date, task.start, { verb: 'Đã dời' });
        return;
      }
      if (g.off === 'none' && g.why) {
        useStore.getState().say(g.why);
        return;
      }
      if (g.off === 'inbox') {
        actions.unplace(task.id);
        return;
      }
      if (g.off === 'tray') {
        actions.unplace(task.id, true);
        return;
      }
      if (g.date === undefined || g.start === undefined) return;
      if (item.k === 'rz') {
        if (g.duration !== task.duration) actions.moveTo(task.id, task.date!, task.start!, { duration: g.duration, verb: 'Đã đổi' });
        return;
      }
      if (g.date === task.date && g.start === task.start) return;
      if (g.hit.length && !isActiveRepeat(task, seriesIds)) {
        setSheetState({ k: 'clash', id: task.id, date: g.date, start: g.start, hit: g.hit });
        return;
      }
      if (item.k === 'tr') actions.place(task.id, g.date, g.start);
      else actions.moveTo(task.id, g.date, g.start);
    },
    onCancel: () => finish(),
  });
  function finish() {
    document.body.classList.remove('calDragging');
    setPv(null);
    window.setTimeout(() => (movedRef.current = false), 0);
  }
  // đang kéo trên cảm ứng: chặn cuộn trang, nếu không trình duyệt sẽ nuốt cử chỉ
  useEffect(() => {
    if (!drag) return;
    const stop = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchmove', stop, { passive: false });
    return () => window.removeEventListener('touchmove', stop);
  }, [drag]);
  useEffect(() => () => document.body.classList.remove('calDragging'), []);

  /** Dời bằng phím mũi tên khi khối đang focus: ↑↓ 15 phút, ←→ một ngày, Shift+↑↓ đổi thời lượng. */
  const keyMove = useCallback(
    (e: { key: string; shiftKey?: boolean }, id: string): boolean => {
      const t = fresh().tasks.find((x) => x.id === id);
      if (!t?.date || t.start === undefined) return false;
      const r = moveByKey(e, { minute: t.start, duration: t.duration, day: 1 }, { days: 3 });
      if (!r) return false;
      if (r.duration !== t.duration) actions.moveTo(id, t.date, t.start, { duration: r.duration, focus: true });
      else actions.moveTo(id, addDays(t.date, r.day - 1), r.minute, { focus: true });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return {
    mobile, view, days, monthDays, selDay, td, now, data, early, late, trayOpen, selId, sheet, tray, missed, live, next,
    busyBlocks: busy as BusyBlock[], pv, drag, begin, movedRef, newSlot, newInit, newPreview, closeDraft, setDraftPreview,
    evsOn, blockedOn, labelOf, tasksById, seriesIds, api, keyMove, linkedTask, sp, setSp,
    isRepeat: (t: Task | undefined) => isActiveRepeat(t, seriesIds),
    isMissedEv: (e: Ev) => isMissed(e, td, now),
    isLive: (e: Ev) => isLiveEv(e, td, now),
    freeGapsOn: (date: IsoDate) => freeGaps(blockedOn(date), date, td, now),
    freeAtOn: (date: IsoDate, minute: number) => freeAt(blockedOn(date), date, td, now, minute),
    lightenFor: (date: IsoDate) => lightenPlan(date, data.tasks, td, now),
    FREE_MIN,
    snap15,
    GRID_START,
  };
}

export type Lich = ReturnType<typeof useLich>;
