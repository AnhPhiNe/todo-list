import { addDays, diffDays, fromIso, startOfWeek, toIso, WEEKDAY_SHORT, weekday, fmtClock, fmtDate, fmtDateWords, type IsoDate } from './time';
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
/** Tách thời lượng gõ kèm ở cuối tên việc: "Đề 7 2 giờ", "Đề 7 45 phút", "Đề 7 1g30". Không có thì trả nguyên tên. */
export function splitTaskDuration(input: string): { title: string; minutes?: number } {
  const s = input.trim();
  const m = s.match(/^(.*\S)\s+(?:(\d+(?:[.,]\d+)?)\s*(?:giờ|g|h|tiếng)(?:\s*(\d{1,2})\s*(?:phút|p|ph)?)?|(\d+)\s*(?:phút|p|ph|m))$/i);
  if (!m) return { title: s };
  const minutes = m[4] ? Number(m[4]) : Math.round(Number(m[2].replace(',', '.')) * 60) + (m[3] ? Number(m[3]) : 0);
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 720) return { title: s };
  return { title: m[1].replace(/\s+trong$/i, '').trim(), minutes };
}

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
  if (gap === 1) return `Ngày mai${time}`;
  if (gap > 6) return `${dm}${time}`;
  return `${WEEKDAY_SHORT[weekday(linked.date)]}${time}`;
}

/** Việc "thật" (không tính việc Nhịp mới đề xuất chưa được nhận). */
const real = (m: Milestone) => m.tasks.filter((t) => !t.suggested);

export function milestoneDone(m: Milestone, tasks: TaskIndex): boolean {
  const r = real(m);
  return r.length > 0 && r.every((t) => goalTaskDone(t, tasks));
}

export interface GoalCounts {
  taskDone: number;
  taskTotal: number;
  stagesDone: number;
  stageTotal: number;
}

/** Đếm việc thật và chặng đã xong của mục tiêu (dùng chung cho Desktop và Mobile). */
export function goalTaskCounts(g: Goal, tasks: TaskIndex): GoalCounts {
  let taskDone = 0;
  let taskTotal = 0;
  let stagesDone = 0;
  for (const m of g.milestones) {
    const r = real(m);
    let mDone = 0;
    for (const t of r) {
      taskTotal += 1;
      if (goalTaskDone(t, tasks)) {
        taskDone += 1;
        mDone += 1;
      }
    }
    if (r.length > 0 && mDone === r.length) stagesDone += 1;
  }
  return { taskDone, taskTotal, stagesDone, stageTotal: g.milestones.length };
}

/** Tiến độ 0..1 tính trung thực trên tổng số việc thật (thêm chặng trống không làm tụt %). */
export function progress(g: Goal, tasks: TaskIndex): number {
  const { taskDone, taskTotal } = goalTaskCounts(g, tasks);
  return taskTotal ? taskDone / taskTotal : 0;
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
  tone: 'ok' | 'lag' | 'idle';
  text: string;
}

/** So tiến độ thực với tiến độ theo thời gian từ ngày bắt đầu đến hạn. */
export function pace(g: Goal, tasks: TaskIndex, today: IsoDate): Pace {
  if (g.done) return { tone: 'ok', text: 'Đã hoàn thành' };
  const { taskTotal } = goalTaskCounts(g, tasks);
  if (taskTotal === 0) return { tone: 'idle', text: 'Chưa có việc' };
  const start = g.start ?? today;
  const due = g.due ?? addDays(today, 90);
  const span = Math.max(1, diffDays(due, start));
  const elapsed = Math.max(0, Math.min(1, diffDays(today, start) / span));
  const d = progress(g, tasks) - elapsed;
  if (d >= 0.12) return { tone: 'ok', text: 'Nhanh hơn dự kiến' };
  if (d >= -0.08) return { tone: 'ok', text: 'Đúng nhịp' };
  return { tone: 'lag', text: `Chậm khoảng ${Math.max(1, Math.round((-d * span) / 7))} tuần` };
}

/** Sớm (dương) hay chậm (âm) bao nhiêu ngày so với nhịp đều từ ngày bắt đầu tới hạn; trong khoảng "đúng nhịp" là 0; chưa đủ dữ liệu là null. */
export function paceDays(g: Goal, tasks: TaskIndex, today: IsoDate): number | null {
  if (g.done || !g.due || goalTaskCounts(g, tasks).taskTotal === 0) return null;
  const start = g.start ?? today;
  const span = Math.max(1, diffDays(g.due, start));
  const d = progress(g, tasks) - Math.max(0, Math.min(1, diffDays(today, start) / span));
  return d >= 0.12 || d < -0.08 ? Math.round(d * span) : 0;
}

/** Số phút việc của mục tiêu đã xong trong tuần này (theo thời lượng của việc trên Lịch). */
export function goalWeekMinutes(g: Goal, tasks: TaskIndex, today: IsoDate): number {
  const tu = startOfWeek(today);
  let m = 0;
  for (const ms of g.milestones)
    for (const t of ms.tasks) {
      const l = t.taskId ? tasks.get(t.taskId) : undefined;
      if (l?.status === 'done' && l.doneAt && l.doneAt >= tu && l.doneAt <= today) m += l.duration;
    }
  return m;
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
  const doneWhen = f.doneWhen.trim();
  const hasNumber = /\d/.test(doneWhen) || /\d/.test(f.title);
  return {
    doneWhen: doneWhen && !hasNumber ? 'Gợi ý: thêm một con số (vd 750 điểm) sẽ giúp bạn dễ đo khi nào xong.' : null,
    time,
    valid: !!f.title.trim() && days > 0 && f.hours >= 1 && f.hours <= MAX_HOURS_PER_WEEK,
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

/** Nhãn hạn chặng gọn một mảnh duy nhất: bỏ lặp kiểu "hạn 10/12 · còn 1 ngày". */
export function stageDueTag(due: IsoDate | undefined, today: IsoDate): { text: string; tone: 'late' | 'soon' | 'plain' } | null {
  if (!due) return null;
  const d = diffDays(due, today);
  if (d < 0) return { text: `Trễ ${-d} ngày`, tone: 'late' };
  if (d === 0) return { text: 'Hạn hôm nay', tone: 'soon' };
  if (d === 1) return { text: 'Hạn ngày mai', tone: 'soon' };
  if (d <= 7) return { text: `Còn ${d} ngày`, tone: 'soon' };
  return { text: `Hạn ${fmtDate(due, today)}`, tone: 'plain' };
}
