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
  undo?: () => void;
}

interface State {
  data: AppData;
  toast: Toast | null;

  /** Chạy một thay đổi, lưu bản trước đó để hoàn tác và hiện thông báo. */
  change: (message: string, mutate: (d: AppData) => AppData) => void;
  say: (message: string) => void;
  dismissToast: () => void;
  resetDemo: () => void;

  addTask: (input: Pick<Task, 'title'> & Partial<Task>) => string;
  updateTask: (id: string, patch: Partial<Task>) => void;
  removeTask: (id: string) => void;
  toggleHabit: (habitId: string, date: string) => void;
  addLabel: (name: string, color: string) => string;
}

let toastSeq = 0;

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      data: seedData(today()),
      toast: null,

      change: (message, mutate) => {
        const before = get().data;
        const after = mutate(before);
        const id = ++toastSeq;
        set({
          data: after,
          toast: { id, message, undo: () => set({ data: before, toast: null }) },
        });
      },
      say: (message) => set({ toast: { id: ++toastSeq, message } }),
      dismissToast: () => set({ toast: null }),
      resetDemo: () => set({ data: seedData(today()), toast: null }),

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
