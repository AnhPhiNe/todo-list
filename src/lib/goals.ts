import { addDays, diffDays, fromIso, toIso, WEEKDAY_SHORT, weekday, fmtClock, fmtDate, fmtDateWords, type IsoDate } from './time';
import type { Goal, Task } from '../store/types';

type GoalTask = Goal['milestones'][number]['tasks'][number];
type Milestone = Goal['milestones'][number];

export type TaskIndex = ReadonlyMap<string, Task>;

export function indexTasks(tasks: Task[]): TaskIndex {
  return new Map(tasks.map((t) => [t.id, t]));
}

/** Việc của mục tiêu đã xong: nếu gắn với việc thật thì theo việc thật, không thì theo dấu của chính nó. */
export function goalTaskDone(t: GoalTask, tasks: TaskIndex): boolean {
  if (t.taskId) {
    const linked = tasks.get(t.taskId);
    if (linked) return linked.status === 'done';
  }
  return t.done;
}

/** Nhãn "khi nào" của việc: Hộp việc, Hôm nay, T3 19:00. Chỉ có khi việc gắn với việc thật. */
export function goalTaskWhen(t: GoalTask, tasks: TaskIndex, today: IsoDate): string {
  const linked = t.taskId ? tasks.get(t.taskId) : undefined;
  if (!linked || linked.status === 'done') return '';
  if (linked.status === 'inbox') return 'Hộp việc';
  if (linked.status === 'later') return 'Để sau';
  if (!linked.date) return 'Hôm nay';
  const time = linked.start !== undefined ? ` ${fmtClock(linked.start)}` : '';
  if (linked.date === today) return linked.start !== undefined ? `Hôm nay${time}` : 'Hôm nay';
  const dm = fmtDate(linked.date, today);
  const gap = diffDays(linked.date, today);
  if (gap < 0) return `Quá hạn · ${dm}`;
  if (gap > 6) return `${dm}${time}`;
  return `${WEEKDAY_SHORT[weekday(linked.date)]}${time}`;
}

/** Việc "thật" (không tính việc Nhịp mới đề xuất chưa được nhận). */
const real = (m: Milestone) => m.tasks.filter((t) => !t.suggested);

export function milestoneDone(m: Milestone, tasks: TaskIndex): boolean {
  const r = real(m);
  return r.length > 0 && r.every((t) => goalTaskDone(t, tasks));
}

/** Tiến độ 0..1. Chặng chưa có việc nào tính là một đơn vị chưa xong. */
export function progress(g: Goal, tasks: TaskIndex): number {
  let done = 0;
  let total = 0;
  for (const m of g.milestones) {
    const r = real(m);
    if (!r.length) {
      total += 1;
      continue;
    }
    for (const t of r) {
      total += 1;
      if (goalTaskDone(t, tasks)) done += 1;
    }
  }
  return total ? done / total : 0;
}

/** Chặng đang làm: chặng đầu tiên chưa xong. Bằng số chặng nếu tất cả đã xong. */
export function currentMilestone(g: Goal, tasks: TaskIndex): number {
  const i = g.milestones.findIndex((m) => !milestoneDone(m, tasks));
  return i < 0 ? g.milestones.length : i;
}

export interface NextTask {
  milestone: number;
  task: GoalTask;
}

export function nextTask(g: Goal, tasks: TaskIndex): NextTask | null {
  if (g.done) return null;
  for (let i = currentMilestone(g, tasks); i < g.milestones.length; i++) {
    const t = g.milestones[i].tasks.find((x) => !x.suggested && !goalTaskDone(x, tasks));
    if (t) return { milestone: i, task: t };
  }
  return null;
}

export interface Pace {
  tone: 'ok' | 'lag';
  text: string;
}

/** So tiến độ thực với tiến độ theo thời gian từ ngày bắt đầu đến hạn. */
export function pace(g: Goal, tasks: TaskIndex, today: IsoDate): Pace {
  if (g.done) return { tone: 'ok', text: 'Đã hoàn thành' };
  const start = g.start ?? today;
  const due = g.due ?? addDays(today, 90);
  const span = Math.max(1, diffDays(due, start));
  const elapsed = Math.max(0, Math.min(1, diffDays(today, start) / span));
  const d = progress(g, tasks) - elapsed;
  if (d >= 0.12) return { tone: 'ok', text: 'Nhanh hơn dự kiến' };
  if (d >= -0.08) return { tone: 'ok', text: 'Đúng nhịp' };
  return { tone: 'lag', text: `Chậm khoảng ${Math.max(1, Math.round((-d * span) / 7))} tuần` };
}

/** Cộng tháng, giữ nguyên ngày trong tháng (cắt về cuối tháng nếu tháng ngắn hơn). */
export function addMonthsKeepDay(iso: IsoDate, n: number): IsoDate {
  const d = fromIso(iso);
  const day = d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(day, last));
  return toIso(t);
}

export interface GoalForm {
  title: string;
  doneWhen: string;
  due: IsoDate;
  hours: number;
}

export interface FormHints {
  /** nhắc đích nên có con số */
  doneWhen: string | null;
  /** câu về thời gian: cảnh báo hoặc tóm tắt */
  time: { tone: 'ok' | 'warn'; text: string };
  valid: boolean;
}

export const MAX_HOURS_PER_WEEK = 60;
/** Hạn chót xa nhất cho phép: 10 năm sau hôm nay. */
export const maxDue = (today: IsoDate): IsoDate => addMonthsKeepDay(today, 120);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function validateGoalForm(f: GoalForm, today: IsoDate): FormHints {
  if (!ISO.test(f.due) || f.due > maxDue(today)) {
    return { doneWhen: null, time: { tone: 'warn', text: 'Hạn chót quá xa. Chọn trong vòng 10 năm tới.' }, valid: false };
  }
  const days = diffDays(f.due, today);
  const weeks = Math.max(0, days / 7);
  const total = Math.round(f.hours * weeks);
  let time: FormHints['time'];
  if (days <= 0) time = { tone: 'warn', text: 'Hạn chót cần sau hôm nay.' };
  else if (weeks < 2) time = { tone: 'warn', text: `Chỉ còn ${days} ngày. Cân nhắc lùi hạn hoặc thu nhỏ đích.` };
  else {
    // tổng giờ làm cho tới hạn, nói rõ là giờ làm (không phải "còn bao nhiêu giờ nữa tới hạn")
    const w = Math.round(weeks);
    time = { tone: 'ok', text: `Tổng ≈ ${total} giờ làm (${f.hours} giờ/tuần × ${w} tuần) · hạn ${fmtDateWords(f.due, today)}` };
  }
  const hasNumber = /\d/.test(f.doneWhen);
  return {
    doneWhen: f.doneWhen && !hasNumber ? 'Nên có một con số, ví dụ 750 điểm, để biết khi nào xong.' : null,
    time,
    valid: !!f.title.trim() && !!f.doneWhen.trim() && days > 0 && f.hours >= 1 && f.hours <= MAX_HOURS_PER_WEEK,
  };
}

const SPLIT: Record<string, string[]> = {
  'Thi thử 2 đề, bấm giờ': ['Thi thử đề 1 trong 120 phút', 'Chữa lỗi sai đề 1', 'Thi thử đề 2 trong 120 phút', 'Chữa lỗi sai đề 2'],
  'Đăng ký và đi thi': ['Chọn ngày thi và đăng ký', 'Chuẩn bị giấy tờ', 'Ngủ sớm trước ngày thi'],
  'Bảo vệ thử': ['Hẹn lịch với thầy', 'Tập thuyết trình 2 lần', 'Bảo vệ thử trước nhóm'],
};

/** Gợi ý chia nhỏ một chặng thành các việc đầu tiên (bản phác, chưa phải AI thật). */
export function splitSuggestions(milestoneTitle: string): string[] {
  return SPLIT[milestoneTitle] ?? [`Xác định việc đầu tiên cho “${milestoneTitle}”`, 'Đặt hạn nhỏ cho từng phần', 'Xem lại cuối tuần'];
}

/** Số mục tiêu đang theo đuổi (chưa xong): một định nghĩa dùng chung cho desktop, thanh bên và mobile. */
export function activeGoalCount(goals: ReadonlyArray<Pick<Goal, 'done'>>): number {
  return goals.filter((g) => !g.done).length;
}
