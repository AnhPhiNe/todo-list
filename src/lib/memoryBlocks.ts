import { DAY_CODES, type Memory } from '../store/types';
import { GRID_HOURS, GRID_START } from './calendar';
import { fmtClock, weekday, type IsoDate } from './time';

export interface MemoryBlock {
  memoryId: string;
  text: string;
  kind: 'busy' | 'day_off' | 'no_before' | 'no_after';
  /** phút từ 0h, nửa mở [start, end), đã cắt theo lưới giờ */
  start: number;
  end: number;
  /** mô tả đọc được cho trình đọc màn hình */
  label: string;
}

const GRID_END = GRID_START + GRID_HOURS * 60;

/** Các vùng Lịch cần vẽ cho những luật Nhịp đã nhớ, trong một ngày. Thuần: không đọc store. */
export function memoryBlocksOn(memories: readonly Memory[], date: IsoDate): MemoryBlock[] {
  const code = DAY_CODES[weekday(date)];
  const out: MemoryBlock[] = [];
  for (const m of memories) {
    if ((m.validFrom && date < m.validFrom) || (m.validUntil && date > m.validUntil) || m.labelId) continue;
    const r = m.kind === 'rule' ? m.rule : undefined;
    if (!r) continue;
    if (r.days && r.days.length > 0 && !r.days.includes(code)) continue;
    const add = (kind: MemoryBlock['kind'], s: number, e: number, label: string) => {
      const start = Math.max(GRID_START, s);
      const end = Math.min(GRID_END, e);
      if (end > start) out.push({ memoryId: m.id, text: m.text, kind, start, end, label });
    };
    if (r.type === 'busy') {
      if (r.start === undefined || r.end === undefined) continue;
      add('busy', r.start, r.end, `Giờ bận cố định Nhịp nhớ: ${m.text} ${fmtClock(r.start)}–${fmtClock(r.end)}`);
    } else if (r.type === 'day_off') {
      add('day_off', GRID_START, GRID_END, `Ngày nghỉ Nhịp nhớ: ${m.text}`);
    } else if (r.type === 'no_before') {
      if (r.start === undefined) continue;
      add('no_before', GRID_START, r.start, `Nhịp nhớ: không xếp việc trước ${fmtClock(r.start)}`);
    } else if (r.type === 'no_after') {
      if (r.end === undefined) continue;
      add('no_after', r.end, GRID_END, `Nhịp nhớ: không xếp việc sau ${fmtClock(r.end)}`);
    }
  }
  return out;
}
