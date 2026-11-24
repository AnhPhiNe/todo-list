import { GRID_START, eventsOf, overlaps } from './calendar';
import { fromIso, toIso, type IsoDate } from './time';
import type { AgentOp } from './agentClient';
import { MAX_MEMORIES, memoryRuleSchema, type AppData, type Memory, type Task } from '../store/types';

export interface OpResult {
  op: AgentOp;
  ok: boolean;
  reason?: string;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const isDate = (v: unknown): v is IsoDate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && toIso(fromIso(v)) === v;

function slotError(d: AppData, date: IsoDate, start: number, duration: number, today: IsoDate, ignoreId?: string): string | null {
  if (date < today) return 'ngày đã qua';
  if (start < GRID_START || start + duration > 1440) return 'ngoài khung giờ';
  const clash = eventsOf(d.tasks, date).find((e) => e.id !== ignoreId && overlaps(e, { start, duration }));
  return clash ? `trùng giờ với “${clash.title}”` : null;
}

/**
 * Áp các đề xuất đã duyệt lên dữ liệu hiện tại. App là nơi quyết định cuối: dữ liệu có thể đã đổi từ lúc Trợ lý đọc,
 * nên mỗi đề xuất được kiểm lại; cái nào không còn hợp lệ thì bỏ kèm lý do, phần còn lại vẫn áp.
 */
export function applyOps(d: AppData, ops: AgentOp[], today: IsoDate, makeId: () => string): { data: AppData; results: OpResult[] } {
  let tasks = d.tasks;
  let memories = d.memories;
  const results: OpResult[] = [];
  const cur = (): AppData => ({ ...d, tasks, memories });
  for (const op of ops) {
    const a = op.args;
    const fail = (reason: string) => results.push({ op, ok: false, reason });
    if (op.type === 'remember') {
      const text = str(a.text)?.trim().slice(0, 200);
      const rule = a.rule ? memoryRuleSchema.safeParse(a.rule) : null;
      const replaces = str(a.replaces);
      if (!text || (rule && !rule.success)) {
        fail('điều cần nhớ không hợp lệ');
        continue;
      }
      // điều cũ đã bị xóa trước khi duyệt thì việc "thay" coi như xong, vẫn ghi điều mới
      const rest = replaces ? memories.filter((m) => m.id !== replaces) : memories;
      if (rest.some((m) => m.text.toLowerCase() === text.toLowerCase())) {
        fail('đã nhớ điều này rồi');
        continue;
      }
      if (rest.length >= MAX_MEMORIES) {
        fail(`đã nhớ đủ ${MAX_MEMORIES} điều, xóa bớt trong Cài đặt`);
        continue;
      }
      const mem: Memory = {
        id: 'm' + makeId(),
        text,
        kind: rule?.success ? 'rule' : 'pref',
        ...(rule?.success ? { rule: rule.data } : {}),
        createdAt: today,
      };
      memories = [...rest, mem];
      results.push({ op, ok: true });
      continue;
    }
    if (op.type === 'forget') {
      const id = str(a.memory_id);
      if (!memories.some((m) => m.id === id)) {
        fail('điều này không còn trong trí nhớ');
        continue;
      }
      memories = memories.filter((m) => m.id !== id);
      results.push({ op, ok: true });
      continue;
    }
    if (op.type === 'add_task') {
      const title = str(a.title)?.trim().slice(0, 120);
      const duration = a.duration === undefined ? 30 : num(a.duration);
      if (!title || duration === undefined || duration <= 0 || duration > 480) {
        fail('thông tin việc không hợp lệ');
        continue;
      }
      if (a.date !== undefined && a.date !== null && !isDate(a.date)) {
        fail('ngày giờ không hợp lệ');
        continue;
      }
      const date = isDate(a.date) ? a.date : undefined;
      if (a.start !== undefined && a.start !== null && (!date || num(a.start) === undefined)) {
        fail('ngày giờ không hợp lệ');
        continue;
      }
      if (a.due !== undefined && a.due !== null && !isDate(a.due)) {
        fail('hạn chót không hợp lệ');
        continue;
      }
      const start = date ? num(a.start) : undefined;
      if (date && start === undefined && date < today) {
        fail('ngày đã qua');
        continue;
      }
      if (date && start !== undefined) {
        const err = slotError(cur(), date, start, duration, today);
        if (err) {
          fail(err);
          continue;
        }
      }
      const labelId = d.labels.some((l) => l.id === a.label_id) ? (a.label_id as string) : 'canhan';
      const task: Task = {
        id: makeId(),
        title,
        labelId,
        duration,
        status: date ? 'scheduled' : 'inbox',
        createdAt: today,
        ...(date ? { date } : {}),
        ...(start !== undefined ? { start } : {}),
        ...(isDate(a.due) ? { due: a.due } : {}),
      };
      tasks = [task, ...tasks];
      results.push({ op, ok: true });
      continue;
    }
    if (op.type !== 'complete' && op.type !== 'schedule' && op.type !== 'move') {
      fail('loại đề xuất không hợp lệ');
      continue;
    }
    const id = str(a.task_id);
    const t = tasks.find((x) => x.id === id);
    if (!t) {
      fail('việc không còn nữa');
      continue;
    }
    if (t.status === 'done') {
      fail('việc đã xong');
      continue;
    }
    if (op.type === 'complete') {
      tasks = tasks.map((x) => (x.id === t.id ? { ...x, status: 'done' as const } : x));
      results.push({ op, ok: true });
      continue;
    }
    const date = a.date;
    const start = num(a.start);
    if (!isDate(date) || start === undefined) {
      fail('ngày giờ không hợp lệ');
      continue;
    }
    if (op.type === 'schedule' && t.status === 'scheduled' && t.start !== undefined) {
      fail('việc đã được xếp giờ khác');
      continue;
    }
    const err = slotError(cur(), date, start, t.duration, today, t.id);
    if (err) {
      fail(err);
      continue;
    }
    tasks = tasks.map((x) => (x.id === t.id ? { ...x, status: 'scheduled' as const, date, start } : x));
    results.push({ op, ok: true });
  }
  return { data: cur(), results };
}
