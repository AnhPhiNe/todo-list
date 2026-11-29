import { addDays, fmtClock, type IsoDate } from '../../lib/time';
import { ceil15, earliestStart, type Block } from '../../lib/schedule';
import type { BusyBlock } from '../../lib/calendar';
import type { Task } from '../../store/types';

export interface ExampleRow {
  time: string;
  title: string;
}

export interface AssistantExample {
  /** true khi dựng từ việc thật trong Hộp việc; false là ví dụ tĩnh */
  real: boolean;
  headline: string;
  rows: ExampleRow[];
}

const AFTERNOON_FROM = 14 * 60;
const AFTERNOON_TO = 18 * 60;
const MAX_ROWS = 3;

const STATIC_EXAMPLE: AssistantExample = {
  real: false,
  headline: 'Ví dụ: xếp việc trong Hộp việc vào chiều nay',
  rows: [],
};

/**
 * Ví dụ "Trợ lý làm được gì" dựng từ dữ liệu thật, không gọi AI: lấy vài việc trong Hộp việc,
 * đặt vào khung trống đầu tiên của buổi chiều (hôm nay, hoặc ngày mai nếu chiều nay đã qua).
 * Không có việc hoặc không còn chỗ trống thì trả ví dụ tĩnh.
 */
export function buildExample(tasks: readonly Task[], busy: readonly BusyBlock[], today: IsoDate, now: number): AssistantExample {
  const inbox = tasks
    .filter((t) => t.status === 'inbox' && t.duration > 0 && t.duration <= 120)
    .sort((a, b) => Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.duration - b.duration);
  if (!inbox.length) return STATIC_EXAMPLE;

  const afternoonLeft = ceil15(now + 5) < AFTERNOON_TO - 30;
  const date = afternoonLeft ? today : addDays(today, 1);
  const from = afternoonLeft ? Math.max(AFTERNOON_FROM, ceil15(now + 5)) : AFTERNOON_FROM;
  const blocks: Block[] = [
    ...tasks.filter((t) => t.date === date && t.start !== undefined && t.status !== 'inbox' && t.status !== 'done').map((t) => ({ start: t.start as number, duration: t.duration })),
    ...busy.filter((b) => b.date === date).map((b) => ({ start: b.start, duration: b.duration })),
  ];

  const rows: ExampleRow[] = [];
  let first = -1;
  let end = 0;
  for (const t of inbox) {
    if (rows.length >= MAX_ROWS) break;
    const at = earliestStart(blocks, from, t.duration, AFTERNOON_TO);
    if (at === null) continue;
    blocks.push({ start: at, duration: t.duration });
    if (first < 0 || at < first) first = at;
    end = Math.max(end, at + t.duration);
    rows.push({ time: `${fmtClock(at)}–${fmtClock(at + t.duration)}`, title: t.title });
  }
  if (!rows.length) return STATIC_EXAMPLE;
  rows.sort((a, b) => a.time.localeCompare(b.time));
  const when = afternoonLeft ? 'chiều nay' : 'chiều mai';
  const headline =
    rows.length === 1
      ? `Mình có thể xếp 1 việc vào ${fmtClock(first)}–${fmtClock(end)} ${when}`
      : `Mình có thể xếp ${rows.length} việc vào ${fmtClock(first)}–${fmtClock(end)} ${when}`;
  return { real: true, headline, rows };
}
