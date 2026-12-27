import type { AgentOp } from './agentClient';
import { APPLIED_MEANWHILE, MOVED, SUPERSEDED, WITHDRAWN, clashesOf, findTarget, reviewIssue } from './agentOps';
import { matchesApprovedEffect } from './agentVerification';
import { taskNameKey } from './agentSnapshot';
import { foldName } from './fold';
import { storedValue } from './text';
import { addDays, today, type IsoDate } from './time';
import { repeatDates, repeatLookahead, seriesInterval, seriesMonthDay, seriesOccursOn, validRemind } from '../store/repeat';
import type { AppData, TaskSeries } from '../store/types';
import type { Msg, Proposal } from '../store/assistant';

/**
 * Thẻ đang chờ duyệt, nhìn theo lịch lúc này. Người dùng có thể đã tự làm tay vài mục, hay đổi lịch từ lúc thẻ hiện ra. Chỉ tính để
 * hiện và để duyệt, không ghi vào kho: hoàn tác việc vừa làm tay thì mục tự mở lại.
 */

export const ALREADY_DONE = 'đã xong rồi';

const sameDays = (a: unknown, b: unknown) => storedValue([...new Set((a ?? []) as number[])].sort()) === storedValue([...new Set((b ?? []) as number[])].sort());
const nameIs = (title: string, other: unknown) => taskNameKey(title) === taskNameKey(String(other ?? ''));

/** Chuỗi còn buổi nào từ ngày `from` (nhìn hai tháng, đủ cho mẫu cách tuần và hằng tháng). */
const runsFrom = (s: TaskSeries, from: IsoDate): boolean => {
  const start = from < s.firstDate ? s.firstDate : from;
  return repeatDates(s, start, addDays(start, repeatLookahead(s)), 1).length > 0;
};
/** Chuỗi lặp đúng kiểu (thứ, cách tuần hay hằng tháng) đề xuất muốn. */
const sameShape = (s: TaskSeries, a: AgentOp['args']): boolean => (a.monthly === true
  ? seriesMonthDay(s) !== undefined
  : seriesMonthDay(s) === undefined && seriesInterval(s) === (a.every_weeks ?? 1) && sameDays(s.weekdays, a.weekdays));

/** Lịch đã đúng như mục muốn, vì người dùng tự làm. `seen`: reviewContext lúc thẻ hiện ra. */
function alreadyDone(seen: string, data: AppData, op: AgentOp): boolean {
  const a = op.args;
  const all = data.taskSeries ?? [];
  // việc, chuỗi cùng tên có từ trước thì không phải do người dùng vừa thêm
  const before = new Set((JSON.parse(seen) as unknown[])[6] as string[]);
  switch (op.type) {
    case 'add_task':
      return data.tasks.some((t) => !before.has(t.id) && t.status !== 'done' && !t.repeatSeriesId && nameIs(t.title, a.title) && t.duration === (a.duration ?? 30)
        && (t.date ?? null) === (a.date ?? null) && (t.start ?? null) === (a.start ?? null));
    case 'add_series':
      return all.some((s) => !before.has(s.id) && nameIs(s.title, a.title) && s.start === a.start && s.duration === a.duration
        && sameShape(s, a) && runsFrom(s, a.first_date as IsoDate));
    case 'complete':
      return findTarget(data, op)?.status === 'done';
    case 'remember':
      return data.memories.some((m) => foldName(m.text) === foldName(a.text) && (m.labelId ?? null) === (a.label_id ?? null)
        && (m.validFrom ?? null) === (a.valid_from ?? null) && (m.validUntil ?? null) === (a.valid_until ?? null));
    case 'forget':
      return !data.memories.some((m) => m.id === a.memory_id);
    case 'update_series':
      return seriesUpdated(all, data, a);
    case 'reschedule_series':
    case 'move_series': {
      const byDay = op.type === 'move_series';
      const old = all.find((s) => s.id === (a.series_id ?? a.source_series_id));
      const title = old?.title ?? a.source_title ?? a.title;
      const moved = all.find((s) => nameIs(s.title, title) && s.start === a.start
        && (byDay ? seriesOccursOn(s, a.date as IsoDate) : sameShape(s, a) && runsFrom(s, a.first_date as IsoDate)));
      // chuỗi cũ không còn buổi ở chỗ cũ
      const left = old && old.id !== moved?.id
        && (byDay ? seriesOccursOn(old, a.source_date as IsoDate) : runsFrom(old, a.from_date as IsoDate));
      return Boolean(moved && !left);
    }
    default: {
      const task = findTarget(data, op);
      if (a.discard === 'occurrence') {
        // chuỗi đổi giờ thì buổi cũ mất mà hôm đó vẫn có buổi mới: chưa phải là đã bỏ
        const day = String(a.source_date);
        const title = (a.original as { title?: unknown } | undefined)?.title ?? all.find((s) => s.id === a.source_series_id)?.title;
        return !task && !data.tasks.some((t) => t.date === day && t.status !== 'done' && nameIs(t.title, title))
          && !all.some((s) => s.id !== a.source_series_id && nameIs(s.title, title) && seriesOccursOn(s, day));
      }
      if (a.discard === 'task') return !task;
      return Boolean(task && task.status !== 'done') && matchesApprovedEffect(op, data, data, today());
    }
  }
}

/** Dừng, nghỉ hay sửa cả chuỗi: người dùng đã tự làm trong Lịch. */
function seriesUpdated(all: readonly TaskSeries[], data: AppData, a: AgentOp['args']): boolean {
  const source = all.find((s) => s.id === a.series_id);
  const from = a.from_date as IsoDate;
  if (Array.isArray(a.skip_dates)) {
    return (a.skip_dates as string[]).every((range) => {
      const [first, last = first] = range.split('/') as [IsoDate, IsoDate?];
      return !(source && repeatDates(source, first, last, 1).length) && !data.tasks.some((t) => t.repeatSeriesId === a.series_id
        && t.status === 'scheduled' && t.repeatOn && t.repeatOn >= first && t.repeatOn <= last && t.date && t.date >= first && t.date <= last);
    });
  }
  // sửa "từ buổi này về sau" tách ra chuỗi mới cùng tên, cùng mẫu
  const ahead = all.filter((s) => runsFrom(s, from));
  if (a.stop === true) return !ahead.some((s) => s.id === a.series_id || nameIs(s.title, a.source_title));
  const until = a.until === '' ? null : a.until ?? a.source_until ?? null;
  const remind = validRemind(a.remind_before ?? a.source_remind_before) ?? null;
  return ahead.some((s) => nameIs(s.title, a.title ?? a.source_title) && s.duration === (a.duration ?? a.source_duration)
    && s.labelId === (a.label_id ?? a.source_label_id) && (s.until ?? null) === until && (validRemind(s.remindBefore) ?? null) === remind
    && (s.start ?? null) === (a.source_start ?? null) && sameDays(s.weekdays, a.source_weekdays));
}

const norm = (title: unknown) => String(title ?? '').trim().toLowerCase();

/** Bỏ cờ trùng giờ với việc không còn ở chỗ đó, trong lịch lẫn trên thẻ. */
function dropGoneClashes(data: AppData, p: Proposal, op: AgentOp): AgentOp {
  const flagged = op.args.conflicts;
  if (!Array.isArray(flagged) || !flagged.length) return op;
  const still = new Set(clashesOf(data, op).map((c) => norm(c.title)));
  for (const o of p.ops) if (o.id !== op.id) still.add(norm(o.args.title ?? findTarget(data, o)?.title));
  const stays = (c: unknown) => still.has(norm((c as { title?: unknown } | null)?.title));
  if (flagged.every(stays)) return op;
  const { conflicts: _c, conflict_counts: counts, conflicts_all: whole, ...rest } = op.args;
  const kept = flagged.filter(stays);
  return { ...op, args: kept.length
    ? { ...rest, conflicts: kept, ...(whole !== undefined ? { conflicts_all: whole } : {}), ...(Array.isArray(counts) ? { conflict_counts: counts.filter(stays) } : {}) }
    : rest };
}

const cache = new WeakMap<Proposal, { data: AppData; live: Proposal }>();

/** Mục đã xong hay đã khác đi thì nằm trong `superseded` kèm lý do; mục còn lại giữ nguyên. Không có gì đổi thì trả đúng `p`. */
export function liveProposal(data: AppData, p: Proposal): Proposal {
  if (p.state !== 'pending' || !p.contexts) return p;
  const known = cache.get(p);
  if (known?.data === data) return known.live;
  const closed: Record<string, string> = {};
  const ops = p.ops.map((op) => {
    const seen = p.contexts![op.id];
    if (seen === undefined || p.superseded?.[op.id]) return op;
    if (alreadyDone(seen, data, op)) closed[op.id] = ALREADY_DONE;
    else {
      const issue = reviewIssue(seen, data, op);
      // trùng giờ hay ngày bận thêm thì người dùng còn đổi giờ được: để lúc duyệt mới chặn
      if (issue && !issue.slot) closed[op.id] = issue.reason;
    }
    return closed[op.id] ? op : dropGoneClashes(data, p, op);
  });
  const changed = Object.keys(closed).length > 0 || ops.some((o, i) => o !== p.ops[i]);
  const live = changed ? { ...p, ops, superseded: { ...closed, ...p.superseded } } : p;
  cache.set(p, { data, live });
  if (live !== p) cache.set(live, { data, live });
  return live;
}

const messages = new WeakMap<Msg, Msg>();
/** Tin nhắn với thẻ nhìn theo lịch lúc này; giữ nguyên đối tượng khi thẻ không đổi, để danh sách không vẽ lại. */
export function liveMsg(data: AppData, m: Msg): Msg {
  if (!m.proposal) return m;
  const proposal = liveProposal(data, m.proposal);
  if (proposal === m.proposal) return m;
  const known = messages.get(m);
  if (known?.proposal === proposal) return known;
  const live = { ...m, proposal };
  messages.set(m, live);
  return live;
}

const LASTING = new Set([SUPERSEDED, WITHDRAWN, APPLIED_MEANWHILE, MOVED]);
/** Chỉ giữ lý do do thẻ khác hay Trợ lý gây ra; lý do theo lịch thì tính lại. */
export const lastingReasons = (p: Proposal): Proposal['superseded'] =>
  p.superseded && Object.fromEntries(Object.entries(p.superseded).filter(([, reason]) => LASTING.has(reason)));
