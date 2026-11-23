import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { today } from '../lib/time';
import { makeId, seedData } from './seed';
import { appDataSchema, type AppData, type Task, type Label } from './types';

const STORAGE_KEY = 'nhip-v2';
const VERSION = 1;

interface Toast {
  id: number;
  message: string;
  /** thông báo này có nút Hoàn tác */
  undoable?: boolean;
}

const HISTORY_LIMIT = 30;

interface State {
  data: AppData;
  toast: Toast | null;
  /** các bản dữ liệu trước mỗi thay đổi, để hoàn tác nhiều bước (không lưu lại khi tải trang) */
  history: AppData[];

  /** Chạy một thay đổi, lưu bản trước đó để hoàn tác và hiện thông báo. */
  change: (message: string, mutate: (d: AppData) => AppData) => void;
  /** Hoàn tác thay đổi gần nhất, dùng được cả khi thông báo đã tắt. */
  undo: () => void;
  say: (message: string) => void;
  dismissToast: () => void;
  resetDemo: () => void;

  addTask: (input: Pick<Task, 'title'> & Partial<Task>) => string;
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

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      data: seedData(today()),
      toast: null,
      history: [],

      change: (message, mutate) => {
        const before = get().data;
        const after = mutate(before);
        const id = ++toastSeq;
        set((s) => ({
          data: after,
          history: [...s.history, before].slice(-HISTORY_LIMIT),
          toast: { id, message, undoable: true },
        }));
      },
      undo: () => {
        const { history } = get();
        if (!history.length) {
          set({ toast: { id: ++toastSeq, message: 'Không còn gì để hoàn tác' } });
          return;
        }
        set({ data: history[history.length - 1], history: history.slice(0, -1), toast: { id: ++toastSeq, message: 'Đã hoàn tác' } });
      },
      say: (message) => set({ toast: { id: ++toastSeq, message } }),
      dismissToast: () => set({ toast: null }),
      resetDemo: () => set({ data: seedData(today()), toast: null, history: [] }),

      addTask: (input) => {
        const id = makeId('t');
        const task: Task = {
          id,
          labelId: 'canhan',
          duration: 30,
          status: 'inbox',
          createdAt: today(),
          ...input,
        };
        get().change(`Đã thêm “${task.title}”`, (d) => ({ ...d, tasks: [task, ...d.tasks] }));
        return id;
      },
      updateTask: (id, patch) =>
        set((s) => ({ data: { ...s.data, tasks: s.data.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) } })),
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
        }));
      },
      removeTask: (id) => {
        const t = get().data.tasks.find((x) => x.id === id);
        if (!t) return;
        get().change(`Đã xóa “${t.title}”`, (d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== id) }));
      },
      toggleHabit: (habitId, date) =>
        set((s) => ({
          data: {
            ...s.data,
            habits: s.data.habits.map((h) => {
              if (h.id !== habitId) return h;
              const log = { ...h.log };
              if (log[date]) delete log[date];
              else log[date] = true;
              return { ...h, log };
            }),
          },
        })),
      addLabel: (name, color) => {
        const label: Label = { id: makeId('l'), name, color };
        get().change(`Đã thêm nhãn “${name}”`, (d) => ({ ...d, labels: [...d.labels, label] }));
        return label.id;
      },
    }),
    {
      name: STORAGE_KEY,
      version: VERSION,
      partialize: (s) => ({ data: s.data }),
      /** Dữ liệu lưu không hợp lệ thì quay về dữ liệu mẫu thay vì làm hỏng app. */
      merge: (persisted, current) => {
        const parsed = appDataSchema.safeParse((persisted as { data?: unknown } | undefined)?.data);
        return parsed.success ? { ...current, data: parsed.data } : current;
      },
      migrate: (state) => state as State,
    },
  ),
);

/** Cho bản chụp ảnh và kiểm thử: ?reset=1 đặt lại dữ liệu mẫu. */
export function applyResetParam(search: string = location.search) {
  if (new URLSearchParams(search).has('reset')) useStore.getState().resetDemo();
}
