import type { Task } from '../store/types';

type Hang = Pick<Task, 'urgent' | 'due' | 'date'>;

/** Thứ tự ưu tiên dùng chung: việc gấp trước, rồi việc tới hạn (hoặc đã hẹn ngày) sớm hơn. */
export const soUuTien = (a: Hang, b: Hang) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || (a.due ?? a.date ?? '9999').localeCompare(b.due ?? b.date ?? '9999');
