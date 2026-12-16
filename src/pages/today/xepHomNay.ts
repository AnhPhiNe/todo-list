import type { BusyBlock } from '../../lib/calendar';
import { ceil15, earliestStart, type Block } from '../../lib/schedule';
import type { IsoDate } from '../../lib/time';
import type { Task } from '../../store/types';

const DAY_START = 540;
const DAY_END = 1320;
const GAP = 15;

/** Các khối đang chiếm giờ của hôm nay (việc đã xếp giờ + lịch bận), nới mỗi bên một khoảng nghỉ nhỏ. */
function blocksToday(all: readonly Task[], today: IsoDate, busy: readonly BusyBlock[] = []): Block[] {
  return [
    ...all.filter((t) => t.date === today && t.start !== undefined && t.status !== 'inbox' && t.status !== 'later').map((t) => ({ start: t.start as number, duration: t.duration })),
    ...busy.filter((b) => b.date === today).map((b) => ({ start: b.start, duration: b.duration })),
  ].map((b) => ({ start: b.start - GAP, duration: b.duration + GAP * 2 }));
}

/** Giờ sớm nhất còn trống hôm nay cho một việc dài `duration` phút (từ 9:00 hoặc từ bây giờ), hoặc null nếu hết chỗ. */
export function slotToday(all: readonly Task[], today: IsoDate, now: number, duration: number, busy: readonly BusyBlock[] = []): number | null {
  const from = Math.max(DAY_START, ceil15(now + 5));
  const blocks = blocksToday(all, today, busy);
  const at = earliestStart(blocks, from, duration + 0, DAY_END);
  if (at === null) return null;
  const aligned = ceil15(at);
  return aligned + duration <= DAY_END && earliestStart(blocks, aligned, duration, DAY_END) === aligned ? aligned : at;
}

/** Xếp các việc chưa có giờ vào chỗ trống của hôm nay, lần lượt từ việc ngắn; việc nào không còn chỗ thì để nguyên. */
export function planIntoToday(tasks: readonly Task[], all: readonly Task[], today: IsoDate, now: number, busy: readonly BusyBlock[] = []): { patches: Map<string, Partial<Task>>; placed: number; left: number } {
  const patches = new Map<string, Partial<Task>>();
  const pool = [...all];
  const order = [...tasks].sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || a.duration - b.duration);
  for (const t of order) {
    const at = slotToday(pool, today, now, t.duration, busy);
    if (at === null) continue;
    patches.set(t.id, { status: 'scheduled', date: today, start: at });
    pool.push({ ...t, status: 'scheduled', date: today, start: at });
  }
  return { patches, placed: patches.size, left: tasks.length - patches.size };
}
