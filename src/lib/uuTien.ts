import type { Task } from '../store/types';

/** So hai mốc ngày giờ dạng ISO: so thẳng ký tự là đủ, khỏi nạp bảng chữ cái như localeCompare (lần đầu tốn cả chục phần nghìn giây trên máy yếu). */
export const soMoc = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0);

type Hang = Pick<Task, 'urgent' | 'due' | 'date'>;

/** Thứ tự ưu tiên dùng chung: việc gấp trước, rồi việc tới hạn (hoặc đã hẹn ngày) sớm hơn. */
export const soUuTien = (a: Hang, b: Hang) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || soMoc(a.due ?? a.date ?? '9999', b.due ?? b.date ?? '9999');
