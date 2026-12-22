import type { Task } from '../store/types';
import { fromIso, toIso } from './time';

export function taskLinkDate(params: URLSearchParams): string | null {
  const value = params.get('date');
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && toIso(fromIso(value)) === value ? value : null;
}

/** Mở đúng việc và giữ nó trong ngữ cảnh đang nằm. */
export function taskLink(task: Task): string {
  const query = new URLSearchParams({ editTask: task.id });
  if (task.status === 'done' || task.status === 'later') {
    query.set('xem', task.status === 'done' ? 'da-xong' : 'de-sau');
    query.set('id', task.id);
    return `/hop-viec?${query}`;
  }
  if (task.status === 'scheduled' && task.date) {
    query.set('v', 'd');
    query.set('date', task.date);
    return `/lich?${query}`;
  }
  return `/hop-viec?${query}`;
}
