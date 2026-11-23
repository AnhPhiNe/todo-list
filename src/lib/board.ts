import { addDays, type IsoDate } from './time';
import type { Task } from '../store/types';

export type Column = 'inbox' | 'today' | 'week' | 'later';

export const COLUMNS: Array<{ id: Column; title: string }> = [
  { id: 'inbox', title: 'Hộp việc' },
  { id: 'today', title: 'Hôm nay' },
  { id: 'week', title: 'Tuần này' },
  { id: 'later', title: 'Để sau' },
];

/** Việc nằm ở cột nào của bảng; việc đã xong từ trước hôm nay không hiện. */
export function columnOf(t: Task, today: IsoDate): Column | null {
  if (t.status === 'inbox') return 'inbox';
  if (t.status === 'later') return 'later';
  if (t.status === 'scheduled' || t.status === 'done') {
    if (!t.date) return t.status === 'scheduled' ? 'today' : null;
    if (t.date === today) return 'today';
    if (t.date > today && t.status === 'scheduled') return 'week';
  }
  return null;
}

/** Thay đổi cần áp dụng khi kéo một việc sang cột khác. */
export function dropPatch(t: Task, to: Column, today: IsoDate): Partial<Task> {
  switch (to) {
    case 'inbox':
      return { status: 'inbox', date: undefined, start: undefined };
    case 'later':
      return { status: 'later', date: undefined, start: undefined };
    case 'today':
      return t.date === today ? { status: t.status === 'done' ? 'done' : 'scheduled' } : { status: 'scheduled', date: today, start: undefined };
    case 'week': {
      const keep = t.date !== undefined && t.date > today;
      return { status: 'scheduled', date: keep ? t.date : addDays(today, 1), start: keep ? t.start : undefined };
    }
  }
}
