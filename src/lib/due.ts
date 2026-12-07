import { diffDays, fmtClock, fmtDate, WEEKDAY_NAME, weekday, type IsoDate } from './time';

export interface DueInfo {
  text: string;
  /** due0: gấp, due1: sắp tới, due2: còn xa */
  level: 'due0' | 'due1' | 'due2';
}

/** Hạn chót chỉ đáng hiện trên dòng việc khi sắp tới (≤ 3 ngày) hoặc đã trễ; xa hơn thì để trong tooltip. */
export const DUE_SOON_DAYS = 3;
export function dueIsSoon(due: IsoDate | undefined, today: IsoDate): boolean {
  return !!due && diffDays(due, today) <= DUE_SOON_DAYS;
}

/** "hạn hôm nay", "quá hạn 2 ngày", "hạn Thứ Ba (2 ngày)" */
export function dueInfo(due: IsoDate | undefined, dueTime: number | undefined, today: IsoDate): DueInfo | null {
  if (!due) return null;
  const left = diffDays(due, today);
  const time = dueTime !== undefined ? ` lúc ${fmtClock(dueTime)}` : '';
  if (left < 0) return { text: `quá hạn ${-left} ngày`, level: 'due0' };
  if (left === 0) return { text: `hạn hôm nay${time}`, level: 'due0' };
  if (left === 1) return { text: `hạn ngày mai${time}`, level: 'due1' };
  // trong tuần tới gọi theo thứ ("Thứ Sáu"), xa hơn ghi ngày ("14/4", có năm khi khác năm)
  const name = left <= 6 ? WEEKDAY_NAME[weekday(due)] : fmtDate(due, today);
  return { text: `hạn ${name} (${left} ngày)${time}`, level: left <= 2 ? 'due1' : 'due2' };
}
