import { addDays, type IsoDate } from './time';
import { MAX_MEMORIES, type AppData, type Task } from '../store/types';
import type { BusyBlock } from './calendar';
import { buildViews, type AgentViews } from './agentViews';

/** Ảnh chụp dữ liệu tối thiểu gửi cho Trợ lý Nhịp. Không có Nhật ký. Khớp agent/app/schemas.py. */
export interface AgentSnapshot {
  version: string;
  today: IsoDate;
  nowMinutes: number;
  labels: Array<{ id: string; name: string }>;
  tasks: Task[];
  habits: AppData['habits'];
  goals: AppData['goals'];
  focus: Array<{ date: IsoDate; start: number; minutes: number; title: string; labelId: string }>;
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
  /** các con số app đang hiển thị (khay Chưa xếp giờ, việc bị lỡ, thói quen, mục tiêu): Trợ lý đọc thay vì tự tính */
  views?: AgentViews;
}

const WINDOW_DAYS = 14;
const MAX_AGENT_LABELS = 100;
const MAX_AGENT_TASKS = 500;
const MAX_AGENT_HABITS = 100;
const MAX_AGENT_GOALS = 100;
const MAX_AGENT_FOCUS = 1000;
const MAX_AGENT_BUSY = 500;
const MAX_AGENT_SERIES = 128;

function capTasksForAgent(tasks: Task[]): Task[] {
  if (tasks.length <= MAX_AGENT_TASKS) return tasks;
  const rank = (t: Task) => (t.status === 'scheduled' ? 0 : t.status === 'inbox' ? 1 : t.status === 'later' ? 2 : 3);
  const active = tasks.filter((t) => t.status !== 'done').sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    return (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99');
  });
  if (active.length >= MAX_AGENT_TASKS) return active.slice(0, MAX_AGENT_TASKS);
  const done = tasks
    .filter((t) => t.status === 'done')
    .sort((a, b) => (b.doneAt ?? b.date ?? '').localeCompare(a.doneAt ?? a.date ?? ''));
  return [...active, ...done.slice(0, MAX_AGENT_TASKS - active.length)];
}

/** Dấu vân tay của phần dữ liệu Agent có thể đổi (việc và trí nhớ). Đề xuất dựa trên phiên bản cũ thì phải kiểm lại trước khi áp. */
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

export function buildSnapshot(d: AppData, today: IsoDate, nowMinutes: number, busy: readonly BusyBlock[] = []): AgentSnapshot {
  const from = addDays(today, -WINDOW_DAYS);
  const to = addDays(today, WINDOW_DAYS);
  const inWindow = (x?: IsoDate) => x !== undefined && x >= from && x <= to;
  const tasks = d.tasks.filter((t) => {
    if (t.status === 'done') return inWindow(t.doneAt ?? t.date);
    // việc có ngày mà chưa có giờ luôn gửi, dù ngày đã xa: chúng vẫn nằm trong khay "Chưa xếp giờ"
    if (t.status === 'scheduled' && t.date) return t.start === undefined || inWindow(t.date) || t.date > to;
    return true; // Hộp việc, Để sau
  });
  // `moves` là số đếm riêng của app để thống kê, không gửi cho Trợ lý
  const forAgent = capTasksForAgent(tasks).map(({ moves: _moves, ...rest }) => rest);
  const habitFrom = addDays(today, -27);
  const memories = d.memories.slice(0, MAX_MEMORIES);
  const focus = d.focus
    .filter((f) => f.date >= addDays(today, -29) && f.date <= today)
    .map(({ date, start, minutes, title, labelId }) => ({ date, start, minutes, title, labelId }));
  const cappedFocus = focus.length > MAX_AGENT_FOCUS ? focus.slice(-MAX_AGENT_FOCUS) : focus;
  const cappedBusy = busy.length > MAX_AGENT_BUSY ? busy.slice(0, MAX_AGENT_BUSY) : busy;
  const cappedSeries = d.taskSeries?.length ? d.taskSeries.slice(0, MAX_AGENT_SERIES) : [];
  // tính trên toàn bộ dữ liệu (cả nhật ký thói quen cũ hơn 28 ngày), rồi chỉ giữ id có trong ảnh chụp
  const sent = new Set(forAgent.map((t) => t.id));
  const views = buildViews({ tasks: d.tasks, habits: d.habits.slice(0, MAX_AGENT_HABITS), goals: d.goals.slice(0, MAX_AGENT_GOALS) }, today, nowMinutes);
  views.unscheduledIds = views.unscheduledIds.filter((id) => sent.has(id));
  views.missed = views.missed.filter((m) => sent.has(m.id));
  return {
    version: snapshotVersion(d.tasks, memories, busy, d.taskSeries),
    today,
    nowMinutes,
    labels: d.labels.slice(0, MAX_AGENT_LABELS).map((l) => ({ id: l.id, name: l.name })),
    tasks: forAgent,
    // `goalId` (thói quen gắn mục tiêu) là dữ liệu riêng của app, chưa gửi cho Trợ lý
    habits: d.habits
      .slice(0, MAX_AGENT_HABITS)
      .map(({ goalId: _goalId, ...h }) => ({ ...h, log: Object.fromEntries(Object.entries(h.log).filter(([k]) => k >= habitFrom && k <= today)) })),
    goals: d.goals.slice(0, MAX_AGENT_GOALS),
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
    views,
  };
}
