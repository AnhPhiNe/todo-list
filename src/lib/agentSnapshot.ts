import { addDays, type IsoDate } from './time';
import { MAX_MEMORIES, type AppData, type Memory, type PreferredPeriod, type Task } from '../store/types';
import { seriesOccursOn } from '../store/repeat';
import type { BusyBlock } from './calendar';
import { buildViews, type AgentViews } from './agentViews';

/** Ảnh chụp dữ liệu tối thiểu gửi cho Trợ lý Nhịp. Không có Nhật ký. Khớp agent/app/schemas.py. */
export interface AgentSnapshot {
  version: string;
  today: IsoDate;
  nowMinutes: number;
  labels: Array<{ id: string; name: string }>;
  tasks: Task[];
  habits: Array<Pick<AppData['habits'][number], 'id' | 'name' | 'labelId' | 'perWeek' | 'at' | 'log'>>;
  goals: Array<Pick<AppData['goals'][number], 'id' | 'title' | 'labelId' | 'due' | 'done'> & {
    milestones: Array<{ id: string; title: string }>;
  }>;
  focus: Array<Pick<AppData['focus'][number], 'date' | 'start' | 'minutes' | 'labelId'>>;
  settings: { focusGoalMinutes: number };
  /** điều người dùng đã duyệt cho Trợ lý nhớ */
  memories: AppData['memories'];
  externalBusy?: readonly BusyBlock[];
  taskSeries?: AppData['taskSeries'];
  supportsSeries?: boolean;
  supportsTaskRemovalActions?: boolean;
  /** app hiểu chuỗi lặp cách tuần (every_weeks) và hằng tháng (monthly): Trợ lý chỉ đề xuất các mẫu này khi có cờ */
  supportsRepeatEvery?: boolean;
  /** app áp được nhắc riêng (remind_before); việc và chuỗi trong ảnh chụp mang remindBefore nếu có */
  supportsRemindBefore?: boolean;
  /** app áp được update_series (sửa tên, thời lượng, nhãn, ngày kết thúc, nhắc hay dừng cả chuỗi từ một ngày) */
  supportsSeriesUpdate?: boolean;
  /** app áp được update_series với skip_dates (nghỉ mọi buổi của chuỗi trong các ngày người dùng nói: lễ, Tết, tuần nghỉ) */
  supportsSeriesSkip?: boolean;
  /** app tạo được nhãn mới (new_label) khi áp đề xuất thêm việc / chuỗi */
  supportsNewLabel?: boolean;
  /** app lưu đúng phạm vi ghi nhớ (thời hạn, nhãn) và biệt danh: máy chủ chỉ đề xuất các trường này khi có cờ */
  supportsMemoryScope?: boolean;
  /** các con số app đang hiển thị (khay Chưa xếp giờ, việc bị lỡ, thói quen, mục tiêu): Trợ lý đọc thay vì tự tính */
  views?: AgentViews;
  omitted?: Record<string, number>;
  incompleteCalendarDates?: IsoDate[];
  incompleteCalendar?: boolean;
  coveredDates?: IsoDate[];
  additionalBusy?: BusyBlock[];
}

const WINDOW_DAYS = 14;
const MAX_AGENT_LABELS = 100;
const MAX_AGENT_TASKS = 500;
const MAX_AGENT_HABITS = 100;
const MAX_AGENT_GOALS = 100;
const MAX_AGENT_FOCUS = 1000;
const MAX_AGENT_BUSY = 500;
const MAX_AGENT_SERIES = 128;

/** Khóa so tên việc: bỏ dấu, chữ thường, dấu câu thành khoảng trắng. Không gộp từ đồng nghĩa (khớp máy chủ: tools._norm). */
export function taskNameKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function capTasksForAgent(tasks: Task[], days: ReadonlySet<IsoDate>, today: IsoDate, message: string, memories: AppData['memories']): Task[] {
  if (tasks.length <= MAX_AGENT_TASKS) return tasks;
  const rank = (t: Task) => (t.status === 'scheduled' ? 0 : t.status === 'inbox' ? 1 : t.status === 'later' ? 2 : 3);
  const active = tasks.filter((t) => t.status !== 'done').sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (a.date && b.date && (a.date < today) !== (b.date < today)) return a.date < today ? 1 : -1;
    return (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99');
  });

  const done = tasks
    .filter((t) => t.status === 'done')
    .sort((a, b) => (b.doneAt ?? b.date ?? '').localeCompare(a.doneAt ?? a.date ?? ''));
  const ranked = [...active, ...done];
  const query = ' ' + taskNameKey(message) + ' ';
  const bound = new Set(memories.filter(m => m.alias && query.includes(' ' + taskNameKey(m.alias) + ' ')).map(m => m.taskId));
  const priority = ranked.map(task => {
    const title = taskNameKey(task.title);
    const score = bound.has(task.id) ? 4 : title && query.includes(' ' + title + ' ') ? 3
      : task.date && days.has(task.date) ? 2
      : title.split(' ').some(word => word.length >= 4 && query.includes(' ' + word + ' ')) ? 1 : 0;
    return { task, score };
  });
  return priority.sort((a,b) => b.score - a.score).slice(0, MAX_AGENT_TASKS).map(r => r.task);
}

/** Dấu vân tay của phần dữ liệu Agent có thể đổi (việc và trí nhớ). Đề xuất dựa trên phiên bản cũ thì phải kiểm lại trước khi áp. */
/** Sở thích buổi lưu trước khi có trường period (app tự ghi đúng ba câu này): gắn period để Trợ lý chỉ đọc trường có cấu trúc. */
const LEGACY_PERIOD_TEXT: Record<string, PreferredPeriod> = {
  'Ưu tiên xếp việc vào buổi sáng': 'sang', 'Ưu tiên xếp việc vào buổi chiều': 'chieu', 'Ưu tiên xếp việc vào buổi tối': 'toi',
};
const withPeriod = (m: Memory): Memory =>
  m.source === 'schedule_feedback' && !m.period && LEGACY_PERIOD_TEXT[m.text] ? { ...m, period: LEGACY_PERIOD_TEXT[m.text] } : m;

export function snapshotVersion(tasks: Task[], memories: AppData['memories'] = [], busy: readonly BusyBlock[] = [], series: AppData['taskSeries'] = []): string {
  let h = 5381;
  const taskStr = tasks
    .map((t) => `${t.id}|${t.status}|${t.date ?? ''}|${t.start ?? ''}|${t.duration}`)
    .sort()
    .join(';');
  // Chỉ nối thêm trí nhớ khi có dữ liệu để giữ nguyên dấu vân tay gốc của seed-snapshot (memories rỗng)
  const memStr = memories.length ? '||' + memories.map((m) => `${m.id}|${m.text}`).sort().join(';') : '';
  const busyStr = busy.length ? '||' + busy.map((block) => `${block.date}|${block.start}|${block.duration}`).sort().join(';') : '';
  const seriesStr = series.length ? '||' + JSON.stringify([...series].sort((a, b) => a.id.localeCompare(b.id))) : '';
  const s = taskStr + memStr + busyStr + seriesStr;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function buildSnapshot(d: AppData, today: IsoDate, nowMinutes: number, busy: readonly BusyBlock[] = [], message = ''): AgentSnapshot {
  const days = new Set<IsoDate>();
  for (const match of message.matchAll(/\b(\d{4}-\d{2}-\d{2})\b|\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) {
    days.add(match[1] ?? `${match[4]}-${match[3].padStart(2, '0')}-${match[2].padStart(2, '0')}`);
  }
  // Keep historical rows too. When capped, omitted counts and incomplete days must
  // be computed against the full store so a missing historical day is never reported empty.
  const tasks = d.tasks;
  // `moves` là số đếm riêng của app để thống kê, không gửi cho Trợ lý
  const forAgent = capTasksForAgent(tasks, days, today, message, d.memories).map(({ moves: _moves, ...rest }) => rest);
  const habitFrom = addDays(today, -27);
  const memories = d.memories.slice(0, MAX_MEMORIES).map(withPeriod);
  const focusFrom = addDays(today, -29);
  const focus = d.focus.filter((f) => f.date >= focusFrom && f.date <= today);
  const cappedFocus = focus.slice(-MAX_AGENT_FOCUS).map(({ date, start, minutes, labelId }) => ({ date, start, minutes, labelId }));
  const cappedBusy = busy.length > MAX_AGENT_BUSY ? busy.slice(0, MAX_AGENT_BUSY) : busy;
  const cappedSeries = d.taskSeries?.length ? d.taskSeries.slice(0, MAX_AGENT_SERIES) : [];
  // tính trên toàn bộ dữ liệu (cả nhật ký thói quen cũ hơn 28 ngày), rồi chỉ giữ id có trong ảnh chụp
  const sent = new Set(forAgent.map((t) => t.id));
  const habits = d.habits.slice(0, MAX_AGENT_HABITS);
  const goals = d.goals.slice(0, MAX_AGENT_GOALS);
  const views = buildViews({ tasks: d.tasks, habits, goals }, today, nowMinutes);
  const omitted = Object.fromEntries(Object.entries({
    tasks: tasks.length - forAgent.length, externalBusy: busy.length - cappedBusy.length,
    series: (d.taskSeries?.length ?? 0) - cappedSeries.length, focus: focus.length - cappedFocus.length,
    habits: Math.max(0, d.habits.length - MAX_AGENT_HABITS), goals: Math.max(0, d.goals.length - MAX_AGENT_GOALS),
    labels: Math.max(0, d.labels.length - MAX_AGENT_LABELS),
  }).filter(([, count]) => count > 0));
  const missingDays = new Set<IsoDate>();
  for (const t of tasks) if (!sent.has(t.id) && t.date && t.start !== undefined) missingDays.add(t.date);
  for (const block of busy.slice(cappedBusy.length)) missingDays.add(block.date);
  const incompleteCalendar = Boolean(omitted.series) || missingDays.size > 128;
  // When rows were dropped, still supply occupied intervals for nearby days. Never mark a
  // day covered unless all of its extra blocks fit, including virtual recurring events.
  const coveredDates: IsoDate[] = [];
  const additionalBusy: BusyBlock[] = [];
  if (incompleteCalendar || missingDays.size) {
    const omittedTasks = tasks.filter(t => !sent.has(t.id) && t.start !== undefined && (t.status === 'scheduled' || t.status === 'done'));
    const overflowSeries = (d.taskSeries ?? []).slice(MAX_AGENT_SERIES);
    const materialized = new Set(d.tasks.filter(t => t.repeatSeriesId).map(t => t.repeatSeriesId + '/' + t.repeatOn));
    const overflowBusy = busy.slice(cappedBusy.length);
    const coverage = new Set([...days, ...Array.from({ length: WINDOW_DAYS + 1 }, (_, offset) => addDays(today, offset))]);
    for (const date of [...coverage].slice(0, WINDOW_DAYS + 1)) {
      if (addDays(date, 0) !== date) continue;
      const blocks = [
        ...overflowBusy.filter(b => b.date === date),
        ...omittedTasks.filter(t => t.date === date).map(t => ({ date, start: t.start!, duration: t.duration })),
        ...overflowSeries.filter(s => s.start !== undefined && !materialized.has(s.id + '/' + date) && seriesOccursOn(s, date))
          .map(s => ({ date, start: s.start!, duration: s.duration })),
      ].sort((a,b) => a.start - b.start);
      const merged: BusyBlock[] = [];
      for (const block of blocks) {
        const last = merged.at(-1);
        if (last && block.start <= last.start + last.duration) {
          last.duration = Math.max(last.duration, block.start + block.duration - last.start);
        } else merged.push({ ...block });
      }
      if (additionalBusy.length + merged.length <= MAX_AGENT_BUSY) {
        additionalBusy.push(...merged);
        coveredDates.push(date);
      }
    }
  }
  views.unscheduledIds = views.unscheduledIds.filter((id) => sent.has(id));
  views.missed = views.missed.filter((m) => sent.has(m.id));
  return {
    version: snapshotVersion(d.tasks, memories, busy, d.taskSeries),
    ...(coveredDates.length ? { coveredDates, additionalBusy } : {}),
    ...(Object.keys(omitted).length ? { omitted } : {}),
    ...(incompleteCalendar ? { incompleteCalendar: true } : missingDays.size ? { incompleteCalendarDates: [...missingDays].sort() } : {}),
    today,
    nowMinutes,
    labels: d.labels.slice(0, MAX_AGENT_LABELS).map((l) => ({ id: l.id, name: l.name })),
    tasks: forAgent,
    habits: habits.map(({ id, name, labelId, perWeek, at, log }) => ({
      id, name, labelId, perWeek, at,
      log: Object.fromEntries(Object.entries(log).filter(([k]) => k >= habitFrom && k <= today)),
    })),
    // views.goals đã tính tiến độ và việc tiếp theo từ đầy đủ dữ liệu trên máy.
    goals: goals.map(({ id, title, labelId, due, done, milestones }) => ({
      id, title, labelId, due, done,
      milestones: milestones.map(({ id, title }) => ({ id, title })),
    })),
    focus: cappedFocus,
    settings: { focusGoalMinutes: d.settings.focusGoalMinutes },
    memories,
    ...(cappedBusy.length ? { externalBusy: cappedBusy } : {}),
    ...(cappedSeries.length ? { taskSeries: cappedSeries } : {}),
    supportsSeries: true,
    supportsTaskRemovalActions: true,
    supportsRepeatEvery: true,
    supportsRemindBefore: true,
    supportsSeriesUpdate: true,
    supportsSeriesSkip: true,
    supportsNewLabel: true,
    supportsMemoryScope: true,
    views,
  };
}
