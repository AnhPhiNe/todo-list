import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { addDays, fmtClock, fmtDayMonth, today } from '../lib/time';
import { emptyData, makeId, seedData } from './seed';
import { setWorkspaceAccount, workspaceAccount, workspaceKey } from './workspace';
import { fold, quickTaskSchedule, type QuickAddResult } from '../lib/quickadd';
import { appDataSchema, MAX_SERIES_TITLE, type AppData, type Task, type Label, type RepeatCadence, type RepeatRule, type TaskSeries } from './types';
import { createSeries, dayOfMonth, extendRepeatingTasks, firstRepeatDate, seriesMonthDay, validRemind } from './repeat';
import { stampMoves } from '../lib/insights';

import { LABEL_SWATCHES, migrateCoreLabelColors } from './labelColors';
import { useSaveHealth } from './saveHealth';

export { LABEL_SWATCHES };

const STORAGE_KEY = 'nhip-v2';
const VERSION = 1;

/** Bọc localStorage trong try/catch để trình duyệt đầy dung lượng hoặc chế độ riêng tư không làm rơi lỗi khi gọi say()/change(). */
const safeLocalStorage: StateStorage = {
  getItem: (name) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
      useSaveHealth.getState().markSaved();
    } catch {
      /* hết chỗ lưu hoặc bị chặn lưu trữ: vẫn giữ trạng thái trong bộ nhớ phiên hiện tại và báo cho người dùng */
      useSaveHealth.getState().markFailed(name, value);
    }
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {
      /* bỏ qua */
    }
  },
};

interface Toast {
  id: number;
  message: string;
  /** thông báo này có nút Hoàn tác */
  undoable?: boolean;
  /** nút phụ thay cho Hoàn tác, ví dụ "Xem" ở thông báo Nhịp vừa cập nhật */
  action?: { label: string; run: () => void };
}

const HISTORY_LIMIT = 30;

interface HistoryEntry {
  data: AppData;
  onUndo?: () => void;
}

interface State {
  data: AppData;
  cloudVersion: number | null;
  cloudPending: boolean;
  /** Bản đã đọc trước khi bắt đầu sửa cục bộ, lưu cùng phiên bản để còn so sau khi đóng app. */
  cloudBase: AppData | null;
  toast: Toast | null;
  /** các bản dữ liệu trước mỗi thay đổi, để hoàn tác nhiều bước (không lưu lại khi tải trang) */
  history: HistoryEntry[];

  /** Chạy một thay đổi, lưu bản trước đó để hoàn tác và hiện thông báo. */
  change: (message: string, mutate: (d: AppData) => AppData, onUndo?: () => void) => void;
  /** Hoàn tác thay đổi gần nhất, dùng được cả khi thông báo đã tắt. */
  undo: () => void;
  say: (message: string, action?: { label: string; run: () => void }) => void;
  dismissToast: () => void;
  resetDemo: () => void;
  /** Đặt lại dữ liệu mẫu nhưng cho phép hoàn tác. Dùng cho nút trong Cài đặt. */
  resetDemoUndoable: () => void;
  /** Thêm việc từ một câu gõ nhanh đã phân tích; tạo luôn nhãn mới nếu cần, chỉ một bước hoàn tác. */
  /** scheduledDate: xếp thẳng vào lịch ngày đó; start (kèm scheduledDate): giờ bắt đầu, phút từ 0h. */
  addQuickTask: (parsed: QuickAddResult, scheduledDate?: string, start?: number) => string | null;

  addTask: (input: Pick<Task, 'title'> & Partial<Task>, rule?: RepeatCadence | RepeatRule) => string;
  refreshRepeats: (day: string, last?: string) => void;
  stopRepeat: (seriesId: string) => void;
  updateTask: (id: string, patch: Partial<Task>) => void;
  /** Sửa một việc và cho phép hoàn tác kèm thông báo. */
  patchTask: (id: string, patch: Partial<Task>, message: string) => void;
  patchTasks: (ids: string[], patch: Partial<Task>, message: string) => void;
  /** Chuyển việc sang trạng thái mới và đặt trước một việc khác (kéo thả giữa các cột). */
  placeTask: (id: string, patch: Partial<Task>, beforeId: string | null, message: string) => void;
  removeTask: (id: string) => void;
  updateLabel: (id: string, patch: Partial<Pick<Label, 'name' | 'color'>>) => void;
  /** Xóa nhãn: việc, thói quen, mục tiêu mang nhãn này chuyển về "Cá nhân". Nhãn gốc không xóa được. */
  removeLabel: (id: string) => void;
  toggleHabit: (habitId: string, date: string) => void;
  addLabel: (name: string, color: string) => string;
}

let toastSeq = 0;
/** Bằng giới hạn tên việc của máy chủ Trợ lý. */
const MAX_QUICK_TITLE = 300;

/** Việc vừa chuyển sang xong thì ghi ngày xong; bỏ xong thì xóa ngày đó. Để thống kê đếm đúng ngày làm xong. */
function stampDone(before: AppData, after: AppData): AppData {
  if (before.tasks === after.tasks) return after;
  const was = new Map(before.tasks.map((t) => [t.id, t]));
  let changed = false;
  const tasks = after.tasks.map((t) => {
    if (t.status === 'done' && !t.doneAt && was.get(t.id)?.status !== 'done') {
      changed = true;
      return { ...t, doneAt: today() };
    }
    if (t.status !== 'done' && t.doneAt) {
      changed = true;
      const { doneAt: _drop, ...rest } = t;
      return rest;
    }
    return t;
  });
  return changed ? { ...after, tasks } : after;
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      data: seedData(today()),
      cloudVersion: null,
      cloudPending: false,
      cloudBase: null,
      toast: null,
      history: [],

      change: (message, mutate, onUndo) => {
        const before = get().data;
        // stampMoves ở chung một chỗ nên mọi đường đổi lịch (kéo thả, sửa, Xếp lại, Trợ lý) đều được đếm
        const after = stampMoves(before, stampDone(before, mutate(before)));
        const id = ++toastSeq;
        set((s) => ({
          data: after,
          history: [...s.history, { data: before, onUndo }].slice(-HISTORY_LIMIT),
          toast: { id, message, undoable: true },
        }));
      },
      undo: () => {
        const { history } = get();
        const entry = history.at(-1);
        if (!entry) {
          set({ toast: { id: ++toastSeq, message: 'Không còn gì để hoàn tác' } });
          return;
        }
        // hạng đã xem cảnh Lên hạng thì giữ, kẻo hoàn tác một việc khác lại chiếu cảnh lần nữa
        const { hang } = get().data.settings;
        const data = hang ? { ...entry.data, settings: { ...entry.data.settings, hang } } : entry.data;
        set({ data, history: history.slice(0, -1), toast: { id: ++toastSeq, message: 'Đã hoàn tác' } });
        entry.onUndo?.();
      },
      say: (message, action) => set({ toast: { id: ++toastSeq, message, ...(action ? { action } : {}) } }),
      dismissToast: () => set({ toast: null }),
      resetDemo: () => set({ data: seedData(today()), toast: null, history: [] }),
      // điều Trợ lý đã nhớ là của người dùng, không phải dữ liệu mẫu: giữ lại
      resetDemoUndoable: () => get().change('Đã đặt lại dữ liệu mẫu', (d) => ({ ...seedData(today()), memories: d.memories })),
      addQuickTask: (input, scheduledDate, start) => {
        if (!input.title) return null;
        const parsed = { ...input, title: input.title.slice(0, MAX_QUICK_TITLE) };
        const { date: targetDate, start: targetStart, duration, issue } = quickTaskSchedule(parsed, scheduledDate, start);
        if (issue) {
          get().say(issue);
          return null;
        }
        const dueTime =
          parsed.dueTime !== undefined ? Math.max(0, Math.min(1439, Math.round(parsed.dueTime))) : undefined;
        const resolveLabel = (existingLabels: Label[]) => {
          let labelId = parsed.labelId ?? 'canhan';
          let labels = existingLabels;
          if (!parsed.labelId && parsed.newLabel) {
            const name = parsed.newLabel.charAt(0).toUpperCase() + parsed.newLabel.slice(1);
            const existing = labels.find((l) => fold(l.name) === fold(name));
            if (existing) labelId = existing.id;
            else {
              labelId = makeId('l');
              labels = [...labels, { id: labelId, name, color: LABEL_SWATCHES[(labels.length - 4 + LABEL_SWATCHES.length) % LABEL_SWATCHES.length] }];
            }
          }
          return { labelId, labels };
        };

        const remind = validRemind(parsed.remindBefore);
        if (parsed.repeat && targetDate) {
          const seriesId = makeId('repeat');
          const weekdays = parsed.repeat.weekdays?.length ? parsed.repeat.weekdays : undefined;
          const extra = {
            ...(parsed.repeat.interval && parsed.repeat.interval > 1 ? { interval: parsed.repeat.interval } : {}),
            // hằng tháng: ngày trong tháng người dùng nói (31 vẫn là 31 dù buổi đầu rơi vào ngày cuối của tháng ngắn hơn)
            ...(parsed.repeat.monthDay !== undefined ? { monthDay: seriesMonthDay(parsed.repeat) ?? dayOfMonth(targetDate) } : {}),
          };
          const first = firstRepeatDate({ cadence: parsed.repeat.cadence, ...(weekdays ? { weekdays } : {}), ...extra, firstDate: targetDate, skipped: [] });
          if (first) {
            get().change(`Đã tạo việc lặp “${parsed.title}”`, (d) => {
              const { labelId, labels } = resolveLabel(d.labels);
              const series: TaskSeries = {
                id: seriesId,
                title: parsed.title.slice(0, MAX_SERIES_TITLE),
                labelId,
                duration,
                ...(targetStart !== undefined ? { start: targetStart } : {}),
                firstDate: targetDate,
                cadence: parsed.repeat!.cadence,
                ...(weekdays ? { weekdays } : {}),
                ...extra,
                skipped: [],
                ...(remind !== undefined ? { remindBefore: remind } : {}),
              };
              return createSeries({ ...d, labels }, series);
            });
            return `${seriesId}:${first}`;
          }
        }

        const id = makeId('t');
        const td = today();
        const dayText =
          targetDate === td
            ? 'Hôm nay'
            : targetDate === addDays(td, 1)
              ? 'Ngày mai'
              : targetDate
                ? fmtDayMonth(targetDate)
                : '';
        const toastMsg = targetDate
          ? targetStart !== undefined
            ? `Đã xếp “${parsed.title}” vào ${dayText} lúc ${fmtClock(targetStart)}`
            : `Đã xếp “${parsed.title}” vào ${dayText}`
          : `Đã thêm “${parsed.title}”`;
        get().change(toastMsg, (d) => {
          const { labelId, labels } = resolveLabel(d.labels);
          const task: Task = {
            id,
            title: parsed.title,
            labelId,
            duration,
            status: targetDate ? 'scheduled' : 'inbox',
            ...(targetDate ? { date: targetDate } : {}),
            ...(targetStart !== undefined ? { start: targetStart } : {}),
            createdAt: td,
            ...(parsed.due ? { due: parsed.due } : {}),
            ...(dueTime !== undefined ? { dueTime } : {}),
            ...(parsed.urgent ? { urgent: true } : {}),
            ...(remind !== undefined ? { remindBefore: remind } : {}),
          };
          return { ...d, labels, tasks: [task, ...d.tasks] };
        });
        return id;
      },

      addTask: (input, rule) => {
        const id = makeId('t');
        const task: Task = {
          id,
          labelId: 'canhan',
          duration: 30,
          status: 'inbox',
          createdAt: today(),
          ...input,
        };
        if (rule && task.date && task.status === 'scheduled') {
          const remind = validRemind(task.remindBefore);
          const shape = typeof rule === 'string' ? { cadence: rule } : rule;
          const series: TaskSeries = {
            id: makeId('repeat'),
            title: task.title.slice(0, MAX_SERIES_TITLE),
            labelId: task.labelId,
            duration: task.duration,
            start: task.start,
            firstDate: task.date,
            ...shape,
            // hằng tháng: ngày trong tháng luôn theo ngày đầu tiên (ngày có thể đã đổi sau khi chọn mẫu lặp)
            ...(seriesMonthDay(shape) !== undefined ? { monthDay: dayOfMonth(task.date) } : {}),
            skipped: [],
            ...(remind !== undefined ? { remindBefore: remind } : {}),
          };
          const first = firstRepeatDate(series);
          if (!first) return '';
          const firstId = `${series.id}:${first}`;
          get().change(`Đã tạo việc lặp “${task.title}”`, (d) => {
            const withSeries = createSeries(d, series);
            if (!task.note && !task.links?.length && !task.subtasks?.length) return withSeries;
            return {
              ...withSeries,
              tasks: withSeries.tasks.map((t) =>
                t.id === firstId
                  ? {
                      ...t,
                      ...(task.note ? { note: task.note } : {}),
                      ...(task.links?.length ? { links: task.links } : {}),
                      ...(task.subtasks?.length ? { subtasks: task.subtasks } : {}),
                    }
                  : t,
              ),
            };
          });
          return firstId;
        }
        get().change(`Đã thêm “${task.title}”`, (d) => ({ ...d, tasks: [task, ...d.tasks] }));
        return id;
      },
      refreshRepeats: (day, last) => {
        const data = get().data;
        const next = extendRepeatingTasks(data, day, last);
        if (next !== data) set({ data: next });
      },
      stopRepeat: (seriesId) => {
        const series = get().data.taskSeries?.find((item) => item.id === seriesId);
        if (!series) return;
        get().change(`Đã dừng lặp “${series.title}”`, (d) => ({
          ...d,
          taskSeries: d.taskSeries?.filter((item) => item.id !== seriesId),
          tasks: d.tasks.filter((t) =>
            t.repeatSeriesId !== seriesId || t.status === 'done' || (t.repeatOn ?? '') <= today(),
          ),
        }));
      },
      updateTask: (id, patch) =>
        set((s) => ({ data: stampMoves(s.data, stampDone(s.data, { ...s.data, tasks: s.data.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })) })),
      patchTask: (id, patch, message) => {
        get().change(message, (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
      },
      patchTasks: (ids, patch, message) => {
        get().change(message, (d) => ({ ...d, tasks: d.tasks.map((t) => (ids.includes(t.id) ? { ...t, ...patch } : t)) }));
      },
      placeTask: (id, patch, beforeId, message) => {
        get().change(message, (d) => {
          const cur = d.tasks.find((t) => t.id === id);
          if (!cur) return d;
          const next: Task = { ...cur, ...patch };
          const rest = d.tasks.filter((t) => t.id !== id);
          const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
          if (at < 0) rest.push(next);
          else rest.splice(at, 0, next);
          return { ...d, tasks: rest };
        });
      },
      updateLabel: (id, patch) => {
        get().change(patch.name ? `Đã đổi tên nhãn thành “${patch.name}”` : 'Đã đổi màu nhãn', (d) => ({
          ...d,
          labels: d.labels.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        }));
      },
      removeLabel: (id) => {
        const label = get().data.labels.find((l) => l.id === id);
        if (!label || label.core) return;
        const moved = get().data.tasks.filter((t) => t.labelId === id).length;
        const to = <T extends { labelId: string }>(x: T): T => (x.labelId === id ? { ...x, labelId: 'canhan' } : x);
        get().change(`Đã xóa nhãn “${label.name}”${moved ? `, ${moved} việc chuyển về Cá nhân` : ''}`, (d) => ({
          ...d,
          labels: d.labels.filter((l) => l.id !== id),
          tasks: d.tasks.map(to),
          habits: d.habits.map(to),
          goals: d.goals.map(to),
          focus: d.focus.map(to),
          taskSeries: d.taskSeries?.map(to),
        }));
      },
      removeTask: (id) => {
        const t = get().data.tasks.find((x) => x.id === id);
        if (!t) return;
        const repeatOn = t.repeatOn;
        if (repeatOn && get().data.taskSeries?.some((series) => series.id === t.repeatSeriesId)) {
          get().change(`Đã bỏ qua kỳ “${t.title}”`, (d) => ({
            ...d,
            tasks: d.tasks.filter((x) => x.id !== id),
            taskSeries: d.taskSeries?.map((series) =>
              series.id === t.repeatSeriesId ? { ...series, skipped: [...new Set([...series.skipped, repeatOn])] } : series,
            ),
          }));
          return;
        }
        get().change(`Đã xóa “${t.title}”`, (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== id) }));
      },
      toggleHabit: (habitId, date) =>
        set((s) => {
          const on = !s.data.habits.find((h) => h.id === habitId)?.log[date];
          const mark = (d: AppData): AppData => ({
            ...d,
            habits: d.habits.map((h) => {
              if (h.id !== habitId) return h;
              const { [date]: _was, ...log } = h.log;
              return { ...h, log: on ? { ...log, [date]: true } : log };
            }),
          });
          // ghi cả vào các bản để Hoàn tác, để hoàn tác một việc khác không làm mất dấu thói quen vừa đánh
          return { data: mark(s.data), history: s.history.map((entry) => ({ ...entry, data: mark(entry.data) })) };
        }),
      addLabel: (name, color) => {
        const existing = get().data.labels.find((l) => fold(l.name) === fold(name));
        if (existing) {
          get().say(`Đã có nhãn “${existing.name}”`);
          return existing.id;
        }
        const label: Label = { id: makeId('l'), name, color };
        get().change(`Đã thêm nhãn “${name}”`, (d) => ({ ...d, labels: [...d.labels, label] }));
        return label.id;
      },
    }),
    {
      name: STORAGE_KEY,
      version: VERSION,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (s) => ({ data: s.data, cloudVersion: s.cloudVersion, cloudPending: s.cloudPending, ...(s.cloudPending && s.cloudBase ? { cloudBase: s.cloudBase } : {}) }),
      /**
       * Dữ liệu lưu không hợp lệ thì dùng dữ liệu mẫu để app vẫn mở được, nhưng trước đó chép bản cũ sang
       * một khóa dự phòng và báo cho người dùng, để không mất dữ liệu trong im lặng.
       */
      merge: (persisted, current) => {
        const saved = persisted as { data?: unknown; cloudVersion?: unknown; cloudPending?: unknown; cloudBase?: unknown } | undefined;
        const raw = saved?.data;
        const version = saved?.cloudVersion;
        const base = {
          ...current,
          data: workspaceAccount() ? emptyData() : seedData(today()),
          history: [],
          toast: null,
          cloudVersion: null,
          cloudPending: false,
          cloudBase: null,
        };
        if (raw === undefined) return base;
        const parsed = appDataSchema.safeParse(raw);
        if (parsed.success) {
          const baseline = saved?.cloudPending === true ? appDataSchema.safeParse(saved.cloudBase) : null;
          return {
            ...base,
            data: { ...parsed.data, labels: migrateCoreLabelColors(parsed.data.labels) },
            cloudVersion: typeof version === 'number' && Number.isSafeInteger(version) && version >= 0 ? version : null,
            cloudPending: saved?.cloudPending === true,
            cloudBase: baseline?.success ? baseline.data : null,
          };
        }
        try {
          localStorage.setItem(`${workspaceKey(STORAGE_KEY)}-hong-${Date.now()}`, JSON.stringify(raw));
        } catch {
          /* hết chỗ lưu thì thôi */
        }
        return { ...base, toast: { id: ++toastSeq, message: 'Dữ liệu đã lưu không đọc được. Nhịp đã giữ một bản sao trên máy.' } };
      },
      migrate: (state) => state as State,
    },
  ),
);

/** Tách dữ liệu khách khỏi từng tài khoản, kể cả dữ liệu chưa kịp đồng bộ. */
export function switchWorkspace(userId: string | null) {
  if (workspaceAccount() === userId) return;
  setWorkspaceAccount(userId);
  if (!useStore.persist) {
    useStore.setState({ data: userId ? emptyData() : seedData(today()), history: [], toast: null, cloudVersion: null, cloudPending: false, cloudBase: null });
    return;
  }
  useStore.persist.setOptions({ name: workspaceKey(STORAGE_KEY) });
  void useStore.persist.rehydrate();
}

export function readGuestData(): AppData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = appDataSchema.safeParse(JSON.parse(raw)?.state?.data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Hai tab cùng mở: tab này ghi thì tab kia nạp lại, để lần ghi kế tiếp ở tab kia không đè mất thay đổi vừa rồi.
 * Lịch sử hoàn tác của tab nạp lại bị bỏ vì nó thuộc về dữ liệu cũ.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== workspaceKey(STORAGE_KEY) || !e.newValue) return;
    void Promise.resolve(useStore.persist.rehydrate()).then(() => useStore.setState({ history: [] }));
  });
}

/** Cho bản chụp ảnh và kiểm thử: ?reset=1 đặt lại dữ liệu mẫu. */
export function applyResetParam(search: string = location.search) {
  if (import.meta.env.DEV && new URLSearchParams(search).has('reset')) {
    useStore.getState().resetDemo();
    // bản dựng thử và chụp ảnh không cần màn chào; dùng ?welcome=1 để xem nó
    try {
      if (new URLSearchParams(search).has('welcome')) localStorage.removeItem('nhip-welcomed');
      else localStorage.setItem('nhip-welcomed', '1');
    } catch {
      /* bỏ qua */
    }
  }
}
