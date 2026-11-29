import { DAY_CODES, type AppData, type Task } from '../store/types';
import { DAY_END, overlaps, type BusyBlock } from './calendar';
import { ceil15, freeSlots, type Block } from './schedule';
import { weekday } from './time';

export interface DayMove {
  id: string;
  title: string;
  from: number;
  to: number | null;
  duration: number;
  reason: 'missed' | 'google';
}

export function planDayChanges(data: Pick<AppData, 'tasks' | 'memories'>, busy: readonly BusyBlock[], date: string, now: number): DayMove[] {
  const google = busy.filter((block) => block.date === date);
  const scheduled = data.tasks.filter((t): t is Task & { start: number } =>
    t.date === date && t.start !== undefined && (t.status === 'scheduled' || t.status === 'done'));
  // Keep the original slots occupied so any subset of the proposals is valid.
  const occupied: Block[] = [...google, ...scheduled];
  let first = Math.max(8 * 60, ceil15(now));
  let last = DAY_END;
  for (const memory of data.memories) {
    const rule = memory.rule;
    if (!rule || (rule.days?.length && !rule.days.includes(DAY_CODES[weekday(date)]))) continue;
    if (rule.type === 'day_off') last = 0;
    if (rule.type === 'no_before' && rule.start !== undefined) first = Math.max(first, rule.start);
    if (rule.type === 'no_after' && rule.end !== undefined) last = Math.min(last, rule.end);
    if (rule.type === 'busy' && rule.start !== undefined && rule.end !== undefined) {
      occupied.push({ start: rule.start, duration: rule.end - rule.start });
    }
  }
  const moves: DayMove[] = [];
  for (const t of scheduled.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent)
    || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.start - b.start || a.id.localeCompare(b.id))) {
    if (t.status === 'done') continue;
    const conflict = google.some((block) => overlaps(t, block));
    if (!conflict && t.start + t.duration > now) continue;
    const others = occupied.filter((block) => block !== t);
    const latestEnd = t.due === date && t.dueTime !== undefined ? Math.min(last, t.dueTime) : last;
    const suitableSlot = (from: number) => freeSlots(others, from, latestEnd, t.duration)
      .find((s) => ceil15(s.start) + t.duration <= s.end);
    const slot = suitableSlot(Math.max(first, t.start)) ?? suitableSlot(first);
    const to = slot && (!t.due || t.due >= date) ? ceil15(slot.start) : null;
    if (to !== null) occupied.push({ start: to, duration: t.duration });
    moves.push({ id: t.id, title: t.title, duration: t.duration, from: t.start, to, reason: conflict ? 'google' : 'missed' });
  }
  return moves;
}
