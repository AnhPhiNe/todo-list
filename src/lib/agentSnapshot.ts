import { addDays, type IsoDate } from './time';
import { MAX_MEMORIES, type AppData, type Task } from '../store/types';
import type { BusyBlock } from './calendar';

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
}

const WINDOW_DAYS = 14;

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
    if (t.status === 'scheduled' && t.date) return inWindow(t.date) || t.date > to;
    return true; // Hộp việc, Để sau
  });
  // `moves` là số đếm riêng của app để thống kê, không gửi cho Trợ lý
  const forAgent = tasks.map(({ moves: _moves, ...rest }) => rest);
  const habitFrom = addDays(today, -27);
  const memories = d.memories.slice(0, MAX_MEMORIES);
  return {
    version: snapshotVersion(d.tasks, memories, busy, d.taskSeries),
    today,
    nowMinutes,
    labels: d.labels.map((l) => ({ id: l.id, name: l.name })),
    tasks: forAgent,
    habits: d.habits.map((h) => ({ ...h, log: Object.fromEntries(Object.entries(h.log).filter(([k]) => k >= habitFrom && k <= today)) })),
    goals: d.goals,
    focus: d.focus.filter((f) => f.date >= addDays(today, -29) && f.date <= today).map(({ date, start, minutes, title, labelId }) => ({ date, start, minutes, title, labelId })),
    settings: { focusGoalMinutes: d.settings.focusGoalMinutes },
    memories,
    ...(busy.length ? { externalBusy: busy } : {}),
    ...(d.taskSeries?.length ? { taskSeries: d.taskSeries } : {}),
    supportsSeries: true,
  };
}
