/**
 * Các con số app đang hiển thị, tính một lần ở đây rồi gửi kèm ảnh chụp cho Trợ lý (`views`).
 * Trợ lý đọc đúng các số này thay vì tự tính lại bằng Python, nên app hiện gì thì Trợ lý nói đúng như vậy.
 * Khay "Chưa xếp giờ" của Lịch và mục "bị lỡ" của Thống kê cũng dùng chung các hàm ở đây.
 */
import { addDays, today as todayNow, type IsoDate } from './time';
import type { Goal, Habit, Task } from '../store/types';
import { currentMilestone, goalTaskDone, indexTasks, milestoneDone, nextTask, pace, progress, type TaskIndex } from './goals';
import { rate30, restLeft, streak, weekCount } from './habits';

/** Số ngày nhìn lại cho danh sách việc bị lỡ gửi Trợ lý (get_missed nhận tối đa 14 ngày). */
const MISSED_VIEW_DAYS = 14;
const MAX_IDS = 500;

/** Mỗi chuỗi lặp chỉ giữ một buổi: buổi gần nhất từ hôm nay, không có thì buổi đã qua gần đây nhất. `dated` xếp theo ngày. */
function oneOfSeries(dated: Task[], today: IsoDate): Task[] {
  const keep = new Map<string, Task>();
  for (const t of dated) {
    if (!t.repeatSeriesId) continue;
    const cur = keep.get(t.repeatSeriesId);
    if (!cur || (cur.date ?? '') < today) keep.set(t.repeatSeriesId, t);
  }
  return dated.filter((t) => !t.repeatSeriesId || keep.get(t.repeatSeriesId) === t);
}

/**
 * Khay "Chưa xếp giờ": việc có ngày mà chưa có giờ (ngày sớm trước), rồi việc trong Hộp việc.
 * "Uống nước mỗi ngày" là một dòng chứ không phải tám dòng giống nhau.
 */
export function unscheduledTasks(tasks: readonly Task[], today: IsoDate = todayNow()): Task[] {
  const dated = oneOfSeries(tasks
    .filter((t) => t.status === 'scheduled' && t.start === undefined)
    .sort((a, b) => (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99')), today);
  return [...dated, ...tasks.filter((t) => t.status === 'inbox')];
}

/**
 * Việc bị lỡ từ ngày `from` đến hôm nay: đã xếp lịch mà quá giờ (hoặc qua ngày, kể cả việc chưa từng có giờ) chưa xong.
 * Khối nhắc thói quen không tính, vì thói quen có biểu đồ riêng. Mới nhất trước.
 */
export function missedSince(tasks: readonly Task[], from: IsoDate, today: IsoDate, now: number): Task[] {
  return tasks
    .filter((t) => {
      if (t.status !== 'scheduled' || t.habitId || !t.date || t.date < from || t.date > today) return false;
      return t.date < today || (t.start !== undefined && t.start + t.duration <= now);
    })
    .sort((a, b) => (a.date! < b.date! ? 1 : a.date! > b.date! ? -1 : (b.start ?? 0) - (a.start ?? 0)));
}

interface HabitView {
  id: string;
  perWeek: number;
  doneToday: boolean;
  /** số buổi đã làm từ thứ hai tới hôm nay */
  thisWeek: number;
  /** số ngày còn được nghỉ tuần này mà không mất chuỗi */
  restLeft: number;
  streak: number;
  /** tỉ lệ đạt 30 ngày so với mục tiêu buổi mỗi tuần, 0–100 */
  rate30: number;
}

interface GoalView {
  id: string;
  progressPct: number;
  tasksDone: number;
  tasksTotal: number;
  stagesDone: number;
  stagesTotal: number;
  emptyStages: number;
  /** chặng đang làm, đếm từ 1; null khi đã xong hết hoặc mục tiêu đã hoàn thành */
  currentStage: number | null;
  nextTask: string | null;
  /** "Nhanh hơn dự kiến", "Đúng nhịp", "Chậm khoảng N tuần", "Đã hoàn thành" */
  pace: string;
}

export interface AgentViews {
  unscheduledIds: string[];
  missed: Array<{ id: string; date: IsoDate }>;
  habits: HabitView[];
  goals: GoalView[];
}

function habitView(h: Pick<Habit, 'id' | 'perWeek' | 'log'>, today: IsoDate): HabitView {
  return {
    id: h.id,
    perWeek: h.perWeek,
    doneToday: !!h.log[today],
    thisWeek: weekCount(h, today),
    restLeft: restLeft(h, today),
    streak: streak(h, today),
    rate30: rate30(h, today),
  };
}

function goalView(g: Goal, idx: TaskIndex, today: IsoDate): GoalView {
  const reals = g.milestones.map((m) => m.tasks.filter((t) => !t.suggested));
  const cur = currentMilestone(g, idx);
  return {
    id: g.id,
    progressPct: Math.round(progress(g, idx) * 100),
    tasksDone: reals.reduce((n, r) => n + r.filter((t) => goalTaskDone(t, idx)).length, 0),
    tasksTotal: reals.reduce((n, r) => n + r.length, 0),
    stagesDone: g.milestones.filter((m) => milestoneDone(m, idx)).length,
    stagesTotal: g.milestones.length,
    emptyStages: reals.filter((r) => r.length === 0).length,
    currentStage: g.done || cur >= g.milestones.length ? null : cur + 1,
    nextTask: nextTask(g, idx)?.task.title ?? null,
    pace: pace(g, idx, today).text,
  };
}

export function buildViews(d: { tasks: Task[]; habits: Habit[]; goals: Goal[] }, today: IsoDate, now: number): AgentViews {
  const idx = indexTasks(d.tasks);
  return {
    unscheduledIds: unscheduledTasks(d.tasks, today).slice(0, MAX_IDS).map((t) => t.id),
    missed: missedSince(d.tasks, addDays(today, -(MISSED_VIEW_DAYS - 1)), today, now)
      .slice(0, MAX_IDS)
      .map((t) => ({ id: t.id, date: t.date! })),
    habits: d.habits.map((h) => habitView(h, today)),
    goals: d.goals.map((g) => goalView(g, idx, today)),
  };
}
