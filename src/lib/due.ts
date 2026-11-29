import { diffDays, fmtClock, fmtDayMonth, WEEKDAY_LONG, weekday, type IsoDate } from './time';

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

/** "hạn hôm nay", "quá hạn 2 ngày", "hạn Thứ ba (2 ngày)" */
export function dueInfo(due: IsoDate | undefined, dueTime: number | undefined, today: IsoDate): DueInfo | null {
  if (!due) return null;
  const left = diffDays(due, today);
  const time = dueTime !== undefined ? ` lúc ${fmtClock(dueTime)}` : '';
  if (left < 0) return { text: `quá hạn ${-left} ngày`, level: 'due0' };
  if (left === 0) return { text: `hạn hôm nay${time}`, level: 'due0' };
  if (left === 1) return { text: `hạn ngày mai${time}`, level: 'due1' };
  const wd = WEEKDAY_LONG[weekday(due)];
  const name = left <= 6 ? wd.replace('Thứ hai', 'Thứ 2').replace('Thứ ba', 'Thứ 3').replace('Thứ tư', 'Thứ 4').replace('Thứ năm', 'Thứ 5').replace('Thứ sáu', 'Thứ 6').replace('Thứ bảy', 'Thứ 7') : fmtDayMonth(due);
  return { text: `hạn ${name} (${left} ngày)${time}`, level: left <= 2 ? 'due1' : 'due2' };
}
