import { addDays, type IsoDate } from './time';
import { ceil15, freeSlots } from './schedule';
import type { Task } from '../store/types';

export interface PlanResult {
  /** thay đổi cho từng việc, theo id */
  patches: Map<string, Partial<Task>>;
  today: number;
  tomorrow: number;
  later: number;
}

const DAY_START = 540;
const DAY_END = 1320;

/** Tìm giờ sớm nhất còn trống đủ chỗ cho `duration` phút, trả về null nếu hết chỗ. */
function earliest(blocks: Array<{ start: number; duration: number }>, from: number, duration: number): number | null {
  const slots = freeSlots(blocks, from, DAY_END, 15);
  const s = slots.find((x) => x.end - x.start >= duration);
  return s ? s.start : null;
}

/**
 * Nhịp tự xếp việc trong Hộp việc:
 * - việc để quá lâu (7 ngày trở lên) chuyển sang "Để sau"
 * - việc gấp, hạn hôm nay hoặc rất ngắn xếp vào khoảng trống sớm nhất hôm nay
 * - còn lại xếp vào ngày mai từ 9 giờ, mỗi việc cách nhau 10 phút
 */
export function autoPlan(inbox: Task[], all: Task[], ctx: { today: IsoDate; now: number; dryDays?: number }): PlanResult {
  const dry = ctx.dryDays ?? 7;
  const tomorrowIso = addDays(ctx.today, 1);
  const blocksOn = (date: IsoDate) =>
    all.filter((t) => t.date === date && t.start !== undefined && t.status !== 'inbox').map((t) => ({ start: t.start as number, duration: t.duration }));
  const todayBlocks = blocksOn(ctx.today);
  const tomorrowBlocks = blocksOn(tomorrowIso);
  const out: PlanResult = { patches: new Map(), today: 0, tomorrow: 0, later: 0 };
  const ageOf = (t: Task) => Math.round((new Date(ctx.today).getTime() - new Date(t.createdAt).getTime()) / 86400000);

  const order = [...inbox].sort((a, b) => {
    const ua = a.urgent ? 0 : 1;
    const ub = b.urgent ? 0 : 1;
    if (ua !== ub) return ua - ub;
    return (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.duration - b.duration;
  });

  for (const t of order) {
    if (ageOf(t) >= dry) {
      out.patches.set(t.id, { status: 'later' });
      out.later++;
      continue;
    }
    const wantsToday = t.urgent || t.due === ctx.today || t.duration <= 15;
    if (wantsToday) {
      const at = earliest(todayBlocks, Math.max(ceil15(ctx.now + 5), DAY_START), t.duration);
      if (at !== null) {
        todayBlocks.push({ start: at, duration: t.duration });
        out.patches.set(t.id, { status: 'scheduled', date: ctx.today, start: at });
        out.today++;
        continue;
      }
    }
    const at = earliest(tomorrowBlocks, DAY_START, t.duration + 10);
    if (at !== null) {
      tomorrowBlocks.push({ start: at, duration: t.duration + 10 });
      out.patches.set(t.id, { status: 'scheduled', date: tomorrowIso, start: at });
      out.tomorrow++;
    } else {
      out.patches.set(t.id, { status: 'later' });
      out.later++;
    }
  }
  return out;
}
