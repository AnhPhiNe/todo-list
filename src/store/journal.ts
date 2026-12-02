/**
 * Kho riêng của trang Nhật ký.
 * - Nháp: chữ đang viết, tự lưu trên máy ở khóa riêng (không đi qua kho chính, không có Hoàn tác).
 *   Chỉ khi người dùng bấm lưu, nhật ký mới vào `data.journal` qua `change` (có Hoàn tác).
 * - Đặt việc quan trọng nhất ngày mai vào Lịch.
 */
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { eventsOf, nextFreeStart } from '../lib/calendar';
import { asTaskTitle, draftIsEmpty, removeEntry, upsertEntry, type Draft } from '../lib/journal';
import { addDays, diffDays, fmtClock, type IsoDate } from '../lib/time';
import { makeId } from './seed';
import { useStore } from './store';
import type { JournalEntry, Task } from './types';
import { workspaceKey } from './workspace';

const DRAFT_KEY = 'nhip-journal-drafts';
/** nháp của ngày đã quá lâu thì bỏ, khỏi chất đống */
const DRAFT_KEEP_DAYS = 45;

const draftSchema = z.object({
  mood: z.number().int().min(0).max(4).nullable(),
  answers: z.array(z.string()).length(3),
  free: z.string(),
});
const ISO_KEY = /^\d{4}-\d{2}-\d{2}$/;

export type Drafts = Record<IsoDate, Draft>;

function readDrafts(): Drafts {
  try {
    const raw = localStorage.getItem(workspaceKey(DRAFT_KEY));
    if (!raw) return {};
    // kiểm từng nháp: một nháp hỏng chỉ bỏ riêng nó, không kéo theo các nháp còn tốt
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const out: Drafts = {};
    for (const [k, v] of Object.entries(obj ?? {})) {
      const p = draftSchema.safeParse(v);
      if (ISO_KEY.test(k) && p.success) out[k as IsoDate] = p.data as Draft;
    }
    return out;
  } catch {
    return {};
  }
}

let drafts: Drafts = readDrafts();
const listeners = new Set<() => void>();

function commit(next: Drafts) {
  drafts = next;
  try {
    if (Object.keys(next).length) localStorage.setItem(workspaceKey(DRAFT_KEY), JSON.stringify(next));
    else localStorage.removeItem(workspaceKey(DRAFT_KEY));
  } catch {
    /* hết chỗ lưu thì nháp chỉ còn trong phiên này */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Các nháp hiện có, theo ngày. Tự cập nhật khi nháp đổi. */
export function useDrafts(): Drafts {
  return useSyncExternalStore(subscribe, () => drafts);
}

export function getDrafts(): Drafts {
  return drafts;
}

/** Ghi nháp của một ngày. Nháp trống hẳn thì xóa luôn. */
export function setDraft(date: IsoDate, draft: Draft) {
  if (draftIsEmpty(draft)) {
    clearDraft(date);
    return;
  }
  commit({ ...drafts, [date]: draft });
}

export function clearDraft(date: IsoDate) {
  if (!(date in drafts)) return;
  const next = { ...drafts };
  delete next[date];
  commit(next);
}

/** Đọc lại từ localStorage (dùng khi kiểm thử) và bỏ nháp đã quá cũ. */
export function resetDraftsFromStorage(today?: IsoDate) {
  const all = readDrafts();
  if (today) for (const d of Object.keys(all)) if (diffDays(today, d) > DRAFT_KEEP_DAYS) delete all[d];
  drafts = all;
  listeners.forEach((l) => l());
}

/* ---------- lưu, sửa, xóa nhật ký (đều hoàn tác được) ---------- */

export function saveEntry(entry: JournalEntry, message: string) {
  useStore.getState().change(message, (d) => ({ ...d, journal: upsertEntry(d.journal, entry) }));
}

export function deleteEntry(date: IsoDate, message: string) {
  const removedDraft = drafts[date];
  clearDraft(date);
  useStore.getState().change(message, (d) => ({ ...d, journal: removeEntry(d.journal, date) }), () => {
    // Nếu đã viết nháp mới sau khi xóa, giữ phần vừa nhập.
    if (removedDraft && !drafts[date]) setDraft(date, removedDraft);
  });
}

/* ---------- đặt việc quan trọng nhất vào ngày mai ---------- */

const START_OF_TOMORROW = 480;
const TASK_MINUTES = 60;

/** Giờ trống sớm nhất của ngày mai từ 8:00, hoặc null nếu hết chỗ. */
export function tomorrowStart(tasks: Task[], today: IsoDate): number | null {
  return nextFreeStart(eventsOf(tasks, addDays(today, 1)), START_OF_TOMORROW, TASK_MINUTES);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Việc đã được đặt cho ngày mai từ câu trả lời này (để nút hiện "Đã đặt" và không đặt hai lần). */
export function findTomorrowTask(tasks: Task[], title: string, today: IsoDate): Task | undefined {
  const t = asTaskTitle(title);
  if (!t) return undefined;
  const tomorrow = addDays(today, 1);
  return tasks.find((x) => same(x.title, t) && x.status !== 'done' && (x.date === tomorrow || (x.status === 'inbox' && x.due === tomorrow)));
}

export type PlanResult = 'scheduled' | 'inbox' | 'exists' | 'empty';

/**
 * Đặt câu trả lời thành việc ngày mai vào giờ trống đầu tiên từ 8:00 (không trùng việc nào).
 * Ngày mai kín lịch thì để vào Hộp việc với hạn là ngày mai. Một bước hoàn tác.
 */
export function planForTomorrow(rawTitle: string, today: IsoDate): PlanResult {
  const title = asTaskTitle(rawTitle);
  if (!title) return 'empty';
  const st = useStore.getState();
  if (findTomorrowTask(st.data.tasks, title, today)) return 'exists';
  const tomorrow = addDays(today, 1);
  const start = tomorrowStart(st.data.tasks, today);
  const base = { id: makeId('t'), title, labelId: 'canhan', duration: TASK_MINUTES, createdAt: today };
  if (start === null) {
    const task: Task = { ...base, status: 'inbox', due: tomorrow };
    st.change(`Ngày mai kín lịch, mình để “${title}” vào Hộp việc`, (d) => ({ ...d, tasks: [task, ...d.tasks] }));
    return 'inbox';
  }
  const task: Task = { ...base, status: 'scheduled', date: tomorrow, start };
  st.change(`Đã đặt “${title}” vào ${fmtClock(start)} ngày mai`, (d) => ({ ...d, tasks: [task, ...d.tasks] }));
  return 'scheduled';
}
