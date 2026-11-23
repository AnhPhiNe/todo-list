export interface Block {
  start: number;
  duration: number;
}

export interface Slot {
  start: number;
  end: number;
}

/**
 * Các khoảng trống trong ngày, không tính phần đã qua.
 * @param blocks các khối đã có trong ngày
 * @param from   mốc bắt đầu (phút), thường là giờ hiện tại làm tròn lên
 * @param to     mốc kết thúc của ngày làm việc
 * @param minLen khoảng trống ngắn hơn mức này bị bỏ qua
 */
export function freeSlots(blocks: Block[], from: number, to: number, minLen = 30): Slot[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  const slots: Slot[] = [];
  let cursor = from;
  for (const b of sorted) {
    if (b.start - cursor >= minLen && cursor < to) slots.push({ start: cursor, end: Math.min(b.start, to) });
    cursor = Math.max(cursor, b.start + b.duration);
  }
  if (to - cursor >= minLen) slots.push({ start: cursor, end: to });
  return slots;
}

/** Khoảng trống vừa khít nhất cho một việc (nhỏ nhất mà vẫn đủ chỗ). */
export function bestSlot(slots: Slot[], duration: number): Slot | null {
  let best: Slot | null = null;
  for (const s of slots) {
    const len = s.end - s.start;
    if (len < duration) continue;
    if (!best || len < best.end - best.start) best = s;
  }
  return best;
}

/** Làm tròn lên bội số của 15 phút. */
export function ceil15(min: number): number {
  return Math.ceil(min / 15) * 15;
}

/** Giờ sớm nhất còn trống đủ `duration` phút trong [from, to], hoặc null nếu hết chỗ. */
export function earliestStart(blocks: Block[], from: number, duration: number, to = 1320): number | null {
  const slot = freeSlots(blocks, from, to, 15).find((x) => x.end - x.start >= duration);
  return slot ? slot.start : null;
}
