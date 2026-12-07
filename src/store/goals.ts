import { splitSuggestions } from '../lib/goals';
import { today, type IsoDate } from '../lib/time';
import { makeId } from './seed';
import { useStore } from './store';
import type { AppData, Goal, Task } from './types';

type Milestone = Goal['milestones'][number];

const st = () => useStore.getState();

function mapGoal(d: AppData, id: string, fn: (g: Goal) => Goal): AppData {
  return { ...d, goals: d.goals.map((g) => (g.id === id ? fn(g) : g)) };
}
function mapMilestone(g: Goal, msId: string, fn: (m: Milestone) => Milestone): Goal {
  return { ...g, milestones: g.milestones.map((m) => (m.id === msId ? fn(m) : m)) };
}

export interface GoalInput {
  title: string;
  doneWhen: string;
  hours: number;
  labelId: string;
  why: string;
  due: IsoDate;
}

export function createGoal(input: GoalInput): string {
  const id = makeId('g');
  const goal: Goal = {
    id,
    title: input.title.trim(),
    doneWhen: input.doneWhen.trim(),
    hours: input.hours,
    labelId: input.labelId,
    ...(input.why.trim() ? { why: input.why.trim() } : {}),
    start: today(),
    due: input.due,
    milestones: [{ id: makeId('m'), title: `Về đích: ${input.doneWhen.trim()}`, due: input.due, tasks: [] }],
  };
  st().change(`Đã tạo mục tiêu “${goal.title}”`, (d) => ({ ...d, goals: [goal, ...d.goals] }));
  return id;
}

export function updateGoal(id: string, input: GoalInput): void {
  st().change('Đã lưu mục tiêu', (d) =>
    mapGoal(d, id, (g) => {
      const oldFinish = `Về đích: ${g.doneWhen}`;
      const newFinish = `Về đích: ${input.doneWhen.trim()}`;
      const milestones = g.milestones.map((m) => ({
        ...m,
        // không chặng nào được vượt hạn của mục tiêu
        ...(m.due && m.due > input.due ? { due: input.due } : {}),
        // chặng "Về đích" đi theo đích mới
        ...(m.title === oldFinish ? { title: newFinish } : {}),
      }));
      return {
        ...g,
        title: input.title.trim(),
        doneWhen: input.doneWhen.trim(),
        hours: input.hours,
        labelId: input.labelId,
        why: input.why.trim() || undefined,
        due: input.due,
        milestones,
      };
    }),
  );
}

export function deleteGoal(id: string): void {
  const g = st().data.goals.find((x) => x.id === id);
  if (!g) return;
  // thói quen đi kèm vẫn giữ (cùng lịch sử), chỉ bỏ gắn; một bước nên Hoàn tác gắn lại đủ
  st().change(`Đã xóa mục tiêu “${g.title}”`, (d) => ({
    ...d,
    goals: d.goals.filter((x) => x.id !== id),
    habits: d.habits.some((h) => h.goalId === id)
      ? d.habits.map((h) => {
          if (h.goalId !== id) return h;
          const { goalId: _goalId, ...rest } = h;
          return rest;
        })
      : d.habits,
  }));
}

export function toggleGoalDone(id: string): boolean {
  const g = st().data.goals.find((x) => x.id === id);
  if (!g) return false;
  const next = !g.done;
  st().change(next ? `Chúc mừng bạn đã hoàn thành “${g.title}”` : 'Đã mở lại mục tiêu', (d) => mapGoal(d, id, (x) => ({ ...x, done: next })));
  return next;
}

/** Đánh dấu một việc của mục tiêu. Việc đã gắn với việc thật thì đổi trạng thái việc thật. */
export function toggleGoalTask(goalId: string, msId: string, gtId: string): void {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const gt = goal?.milestones.find((m) => m.id === msId)?.tasks.find((t) => t.id === gtId);
  if (!goal || !gt) return;
  if (gt.taskId) {
    const linked = st().data.tasks.find((t) => t.id === gt.taskId);
    if (linked) {
      // việc có ngày (kể cả chưa có giờ) quay về lịch; không có ngày thì về Hộp việc
      const restore: Task['status'] = linked.date ? 'scheduled' : 'inbox';
      const next: Task['status'] = linked.status === 'done' ? restore : 'done';
      st().patchTask(linked.id, { status: next }, next === 'done' ? `Đã xong “${gt.title}”` : `Đã bỏ dấu xong “${gt.title}”`);
      return;
    }
  }
  st().change(gt.done ? `Đã bỏ dấu xong “${gt.title}”` : `Đã xong “${gt.title}”`, (d) =>
    mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === gtId ? { ...t, done: !t.done } : t)) }))),
  );
}

export function addGoalTask(goalId: string, msId: string, title: string): void {
  const name = title.trim();
  if (!name) return;
  st().change(`Đã thêm “${name}”`, (d) =>
    mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: [...m.tasks, { id: makeId('gt'), title: name, done: false }] }))),
  );
}

export function addMilestone(goalId: string, title: string): string | null {
  const name = title.trim();
  const goal = st().data.goals.find((g) => g.id === goalId);
  if (!name || !goal) return null;
  const id = makeId('m');
  st().change(`Đã thêm chặng “${name}”`, (d) => mapGoal(d, goalId, (g) => ({ ...g, milestones: [...g.milestones, { id, title: name, due: g.due, tasks: [] }] })));
  return id;
}

/** Đưa các việc chưa có chỗ của một chặng vào Hộp việc, gắn lại với việc thật. Trả về số việc đã đưa. */
export function sendMilestoneToInbox(goalId: string, msId: string): number {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const ms = goal?.milestones.find((m) => m.id === msId);
  if (!goal || !ms) return 0;
  const alive = new Set(st().data.tasks.map((t) => t.id));
  // liên kết tới việc đã bị xóa thì coi như chưa có chỗ
  const todo = ms.tasks.filter((t) => !t.done && !t.suggested && !(t.taskId && alive.has(t.taskId)));
  if (!todo.length) return 0;
  const created = todo.map((t) => ({ gtId: t.id, task: { id: makeId('t'), title: t.title, labelId: goal.labelId, duration: 45, status: 'inbox' as const, createdAt: today() } }));
  const byGt = new Map(created.map((c) => [c.gtId, c.task.id]));
  st().change(`Đã đưa ${todo.length} việc vào Hộp việc`, (d) => ({
    ...mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.map((t) => (byGt.has(t.id) ? { ...t, taskId: byGt.get(t.id) } : t)) }))),
    tasks: [...created.map((c) => c.task), ...d.tasks],
  }));
  return todo.length;
}

/** Nhịp đề xuất các việc nhỏ cho một chặng (chưa nhận, chưa tính vào tiến độ). */
export function suggestSplit(goalId: string, msId: string): number {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const ms = goal?.milestones.find((m) => m.id === msId);
  if (!ms) return 0;
  // đã có đề xuất đang chờ thì không đề xuất thêm (tránh nhân đôi)
  if (ms.tasks.some((t) => t.suggested)) return 0;
  const titles = splitSuggestions(ms.title);
  st().change(`Nhịp đề xuất ${titles.length} việc nhỏ. Nhận những việc bạn thấy hợp.`, (d) =>
    mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: [...m.tasks, ...titles.map((t) => ({ id: makeId('gt'), title: t, done: false, suggested: true }))] }))),
  );
  return titles.length;
}

export function acceptSuggestion(goalId: string, msId: string, gtId: string): void {
  st().change('Đã nhận việc đề xuất', (d) =>
    mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === gtId ? { ...t, suggested: undefined } : t)) }))),
  );
}

export function rejectSuggestion(goalId: string, msId: string, gtId: string): void {
  st().change('Đã bỏ việc đề xuất', (d) => mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.filter((t) => t.id !== gtId) }))));
}
