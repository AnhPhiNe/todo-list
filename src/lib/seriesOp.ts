import type { AgentOp } from './agentClient';
import type { IsoDate } from './time';
import { extendRepeatingTasks, repeatDates } from '../store/repeat';
import type { AppData } from '../store/types';

/** Các buổi của một chuỗi lặp mới còn nằm trên thẻ đề xuất (chưa áp). */

const int = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const isIso = (v: unknown): v is IsoDate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const MAX_SESSIONS = 512;

/** Ngày của từng buổi, kể cả các buổi định bỏ vì trùng (args.skipped); rỗng nếu thiếu thông tin. Dừng ở MAX_SESSIONS buổi. */
export function newSeriesDates(a: AgentOp['args']): IsoDate[] {
  const { first_date: firstDate, until, weekdays } = a;
  if (!isIso(firstDate) || !isIso(until) || !Array.isArray(weekdays)) return [];
  const shape = a.monthly === true ? { monthDay: int(a.month_day) ?? Number(firstDate.slice(8)) } : { interval: int(a.every_weeks) ?? 1 };
  return repeatDates({ cadence: 'weekly', firstDate, until, weekdays: weekdays as number[], skipped: [], ...shape }, firstDate, until, MAX_SESSIONS);
}

/** Trong các buổi bị bỏ (args.skipped), những buổi nghỉ vì người dùng nói (lễ, Tết: args.skip_dates), khác buổi bỏ vì trùng giờ. */
export function plannedOff(a: AgentOp['args']): IsoDate[] {
  if (!Array.isArray(a.skipped) || !Array.isArray(a.skip_dates)) return [];
  const ranges = a.skip_dates.filter((x): x is string => typeof x === 'string').map((x) => x.split('/'));
  return a.skipped.filter((d): d is IsoDate => isIso(d) && ranges.some((r) => d >= r[0]! && d <= r.at(-1)!));
}

export interface Block {
  start: number;
  end: number;
}
/** Các khối có giờ trên lịch ở những ngày này (việc và buổi lặp), theo ngày. */
export function blocksOn(data: AppData, dates: readonly IsoDate[]): Map<IsoDate, Block[]> {
  const out = new Map<IsoDate, Block[]>(dates.map((d) => [d, []]));
  if (!dates.length) return out;
  for (const t of extendRepeatingTasks(data, dates[0]!, dates.at(-1)!).tasks) {
    if (t.start === undefined || !t.date || (t.status !== 'scheduled' && t.status !== 'done')) continue;
    out.get(t.date)?.push({ start: t.start, end: t.start + t.duration });
  }
  return out;
}
