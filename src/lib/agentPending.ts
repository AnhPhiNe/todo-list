import type { BusyBlock } from './calendar';
import { findTarget } from './agentOps';
import { liveProposal } from './proposalLive';
import { newSeriesDates } from './seriesOp';
import { cutText } from './text';
import { addDays, type IsoDate } from './time';
import type { Msg } from '../store/assistant';
import type { AppData } from '../store/types';

/** Giờ mà một mục trên thẻ chưa duyệt đang giữ. Khớp PendingBlock ở agent/app/schemas.py. */
export interface PendingBlock extends BusyBlock {
  /** mã mục như trong ghi chú gửi Trợ lý: "<tin nhắn>.<mục>" */
  key: string;
  title: string;
  taskId?: string;
}

const MAX_BLOCKS = 500;
/** Chuỗi lặp chỉ cần giữ chỗ trong khoảng Trợ lý hay xếp. */
const SERIES_DAYS = 28;
const DAY_MINUTES = 1440;

/**
 * Giờ các mục trên thẻ cũ chưa duyệt đang giữ, gửi kèm câu hỏi: Trợ lý tự chọn giờ cho việc mới thì né, để người dùng duyệt cả hai
 * thẻ mà không bị trùng. Mục đã bị thay, đã rút hay đã làm tay thì không giữ chỗ.
 */
export function pendingBlocks(data: AppData, msgs: readonly Msg[], today: IsoDate): PendingBlock[] {
  const out: PendingBlock[] = [];
  for (const m of msgs) {
    if (m.proposal?.state !== 'pending') continue;
    const p = liveProposal(data, m.proposal);
    for (const op of p.ops) {
      if (p.superseded?.[op.id]) continue;
      const a = op.args;
      const start = Number(a.start ?? NaN);
      const duration = Number(a.set_duration ?? a.duration ?? NaN);
      if (!Number.isInteger(start) || !Number.isInteger(duration) || start < 0 || duration < 5 || start + duration > DAY_MINUTES) continue;
      let dates: IsoDate[];
      if (op.type === 'add_series') {
        const skipped = Array.isArray(a.skipped) ? a.skipped : [];
        dates = newSeriesDates(a).filter((d) => !skipped.includes(d) && d <= addDays(today, SERIES_DAYS));
      } else if (['add_task', 'schedule', 'move'].includes(op.type) && typeof a.date === 'string') dates = [a.date];
      else continue;
      const title = cutText(String(a.title ?? findTarget(data, op)?.title ?? ''), 300);
      const taskId = typeof a.task_id === 'string' ? { taskId: a.task_id } : {};
      for (const date of dates) if (date >= today) out.push({ key: `${m.id}.${op.id}`, title, ...taskId, date, start, duration });
    }
  }
  return out.slice(0, MAX_BLOCKS);
}
