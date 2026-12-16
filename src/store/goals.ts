import { splitSuggestions, splitTaskDuration } from '../lib/goals';
import { addDays, fmtClock, fmtDate, today, type IsoDate } from '../lib/time';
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

export interface GoalStageInput {
  title: string;
  due?: IsoDate;
}

export interface GoalInput {
  title: string;
  doneWhen?: string;
  hours: number;
  labelId: string;
  why: string;
  due: IsoDate;
  /** các chặng ban đầu (tùy chọn); không tự sinh chặng "Về đích: ..." nữa */
  stages?: GoalStageInput[];
}

function clampDue(due: IsoDate | undefined, goalDue: IsoDate | undefined): IsoDate | undefined {
  if (!due) return undefined;
  return goalDue && due > goalDue ? goalDue : due;
}

export function createGoal(input: GoalInput): string {
  const id = makeId('g');
  const outcome = input.doneWhen?.trim() ?? '';
  const milestones: Milestone[] = (input.stages ?? [])
    .map((s) => ({ title: s.title.trim(), due: clampDue(s.due, input.due) }))
    .filter((s) => s.title.length > 0)
    .map((s) => ({
      id: makeId('m'),
      title: s.title,
      ...(s.due ? { due: s.due } : {}),
      tasks: [],
    }));
  const goal: Goal = {
    id,
    title: input.title.trim(),
    ...(outcome ? { doneWhen: outcome } : {}),
    hours: input.hours,
    labelId: input.labelId,
    ...(input.why.trim() ? { why: input.why.trim() } : {}),
    start: today(),
    due: input.due,
    milestones,
  };
  st().change(`Đã tạo mục tiêu “${goal.title}”`, (d) => ({ ...d, goals: [goal, ...d.goals] }));
  return id;
}

export function updateGoal(id: string, input: GoalInput): void {
  const outcome = input.doneWhen?.trim() ?? '';
  st().change('Đã lưu mục tiêu', (d) =>
    mapGoal(d, id, (g) => {
      const milestones = g.milestones.map((m) => ({
        ...m,
        // không chặng nào được vượt hạn của mục tiêu
        ...(m.due && m.due > input.due ? { due: input.due } : {}),
      }));
      return {
        ...g,
        title: input.title.trim(),
        doneWhen: outcome || undefined,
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
  const { title: name, minutes } = splitTaskDuration(title);
  if (!name) return;
  st().change(`Đã thêm “${name}”`, (d) =>
    mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: [...m.tasks, { id: makeId('gt'), title: name, done: false, ...(minutes ? { duration: minutes } : {}) }] }))),
  );
}

/** Khi mục tiêu chưa chia chặng: tạo ngay một danh sách việc mặc định và thêm việc đầu tiên trong một bước Hoàn tác. */
export function addFirstGoalTask(goalId: string, title: string): string | null {
  const { title: name, minutes } = splitTaskDuration(title);
  const goal = st().data.goals.find((g) => g.id === goalId);
  if (!name || !goal) return null;
  if (goal.milestones.length > 0) {
    addGoalTask(goalId, goal.milestones[0].id, title);
    return goal.milestones[0].id;
  }
  const msId = makeId('m');
  st().change(`Đã thêm “${name}”`, (d) =>
    mapGoal(d, goalId, (g) => ({
      ...g,
      milestones: [{ id: msId, title: 'Các việc cần làm', tasks: [{ id: makeId('gt'), title: name, done: false, ...(minutes ? { duration: minutes } : {}) }] }],
    })),
  );
  return msId;
}

export function updateGoalTask(goalId: string, msId: string, gtId: string, title: string): boolean {
  const name = title.trim();
  const goal = st().data.goals.find((g) => g.id === goalId);
  const gt = goal?.milestones.find((m) => m.id === msId)?.tasks.find((t) => t.id === gtId);
  if (!name || !gt || gt.title === name) return false;
  st().change(`Đã đổi tên việc thành “${name}”`, (d) => {
    const next = mapGoal(d, goalId, (g) =>
      mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === gtId ? { ...t, title: name } : t)) })),
    );
    if (gt.taskId && d.tasks.some((t) => t.id === gt.taskId)) {
      return { ...next, tasks: next.tasks.map((t) => (t.id === gt.taskId ? { ...t, title: name } : t)) };
    }
    return next;
  });
  return true;
}

/** Đặt/bỏ thời lượng của một việc trong mục tiêu; việc đã xếp vào Lịch (chưa xong) đổi độ dài theo. */
export function setGoalTaskDuration(goalId: string, msId: string, gtId: string, minutes: number | undefined): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const gt = goal?.milestones.find((m) => m.id === msId)?.tasks.find((t) => t.id === gtId);
  if (!gt || gt.duration === minutes) return false;
  st().change(minutes ? `Đã đặt “${gt.title}” ${minutes} phút` : `Đã bỏ thời lượng của “${gt.title}”`, (d) => {
    const next = mapGoal(d, goalId, (g) =>
      mapMilestone(g, msId, (m) => ({
        ...m,
        tasks: m.tasks.map((t) => {
          if (t.id !== gtId) return t;
          const { duration: _d, ...rest } = t;
          return minutes ? { ...rest, duration: minutes } : rest;
        }),
      })),
    );
    if (minutes && gt.taskId) return { ...next, tasks: next.tasks.map((t) => (t.id === gt.taskId && t.status !== 'done' ? { ...t, duration: minutes } : t)) };
    return next;
  });
  return true;
}

export function deleteGoalTask(goalId: string, msId: string, gtId: string): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const gt = goal?.milestones.find((m) => m.id === msId)?.tasks.find((t) => t.id === gtId);
  if (!gt) return false;
  st().change(`Đã xóa việc “${gt.title}”`, (d) =>
    mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.filter((t) => t.id !== gtId) }))),
  );
  return true;
}

export function addMilestone(goalId: string, title: string, due?: IsoDate): string | null {
  const name = title.trim();
  const goal = st().data.goals.find((g) => g.id === goalId);
  if (!name || !goal) return null;
  const id = makeId('m');
  const clamped = clampDue(due, goal.due);
  st().change(`Đã thêm chặng “${name}”`, (d) =>
    mapGoal(d, goalId, (g) => ({
      ...g,
      milestones: [...g.milestones, { id, title: name, ...(clamped ? { due: clamped } : {}), tasks: [] }],
    })),
  );
  return id;
}

export function updateMilestone(goalId: string, msId: string, patch: { title?: string; due?: IsoDate | '' }): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const ms = goal?.milestones.find((m) => m.id === msId);
  if (!goal || !ms) return false;
  const nextTitle = patch.title !== undefined ? patch.title.trim() : ms.title;
  if (!nextTitle) return false;
  const nextDue = patch.due === '' ? undefined : patch.due !== undefined ? clampDue(patch.due, goal.due) : ms.due;
  if (nextTitle === ms.title && nextDue === ms.due) return false;
  st().change(`Đã cập nhật chặng “${nextTitle}”`, (d) =>
    mapGoal(d, goalId, (g) =>
      mapMilestone(g, msId, (m) => {
        const { due: _oldDue, ...rest } = m;
        return { ...rest, title: nextTitle, ...(nextDue ? { due: nextDue } : {}) };
      }),
    ),
  );
  return true;
}

export function deleteMilestone(goalId: string, msId: string): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const ms = goal?.milestones.find((m) => m.id === msId);
  if (!ms) return false;
  st().change(`Đã xóa chặng “${ms.title}”`, (d) =>
    mapGoal(d, goalId, (g) => ({ ...g, milestones: g.milestones.filter((m) => m.id !== msId) })),
  );
  return true;
}

export function moveMilestone(goalId: string, msId: string, delta: -1 | 1): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  if (!goal) return false;
  const i = goal.milestones.findIndex((m) => m.id === msId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= goal.milestones.length) return false;
  const ms = goal.milestones[i];
  st().change(`Đã đổi thứ tự chặng “${ms.title}”`, (d) =>
    mapGoal(d, goalId, (g) => {
      const next = [...g.milestones];
      const [item] = next.splice(i, 1);
      next.splice(j, 0, item);
      return { ...g, milestones: next };
    }),
  );
  return true;
}

/** Xếp trực tiếp một việc của mục tiêu lên Lịch / Hôm nay (tạo hoặc cập nhật việc thật liên kết 2 chiều). */
export function scheduleGoalTask(goalId: string, msId: string, gtId: string, date: IsoDate, start?: number, duration?: number): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const gt = goal?.milestones.find((m) => m.id === msId)?.tasks.find((t) => t.id === gtId);
  if (!goal || !gt || gt.done || gt.suggested) return false;
  const td = today();
  const dayLabel = date === td ? 'Hôm nay' : date === addDays(td, 1) ? 'Ngày mai' : fmtDate(date, td);
  const timeSuffix = start !== undefined ? ` lúc ${fmtClock(start)}` : '';
  const msg = `Đã xếp “${gt.title}” vào ${dayLabel}${timeSuffix}`;
  const alive = gt.taskId ? st().data.tasks.find((t) => t.id === gt.taskId) : undefined;
  if (alive) {
    if (alive.status === 'done') return false;
    st().change(msg, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => {
        if (t.id !== alive.id) return t;
        const { start: _oldStart, ...rest } = t;
        return { ...rest, status: 'scheduled' as const, date, ...(start !== undefined ? { start } : {}), ...(duration ? { duration } : {}) };
      }),
      ...(duration ? { goals: mapGoal(d, goalId, (g) => mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === gtId ? { ...t, duration } : t)) }))).goals } : {}),
    }));
    return true;
  }
  const taskId = makeId('t');
  const task: Task = {
    id: taskId,
    title: gt.title,
    labelId: goal.labelId,
    duration: duration ?? gt.duration ?? 30,
    status: 'scheduled',
    date,
    ...(start !== undefined ? { start } : {}),
    createdAt: td,
  };
  st().change(msg, (d) => ({
    ...mapGoal(d, goalId, (g) =>
      mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === gtId ? { ...t, taskId, ...(duration ? { duration } : {}) } : t)) })),
    ),
    tasks: [task, ...d.tasks],
  }));
  return true;
}

/** Gỡ một việc của mục tiêu khỏi Lịch / Hôm nay (giữ nguyên việc trong mục tiêu, hoàn tác được). */
export function unscheduleGoalTask(goalId: string, msId: string, gtId: string): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const gt = goal?.milestones.find((m) => m.id === msId)?.tasks.find((t) => t.id === gtId);
  if (!goal || !gt || !gt.taskId) return false;
  const linkedId = gt.taskId;
  st().change(`Đã gỡ “${gt.title}” khỏi Lịch`, (d) => ({
    ...mapGoal(d, goalId, (g) =>
      mapMilestone(g, msId, (m) => ({
        ...m,
        tasks: m.tasks.map((t) => {
          if (t.id !== gtId) return t;
          const { taskId: _removed, ...rest } = t;
          return rest;
        }),
      })),
    ),
    tasks: d.tasks.filter((t) => t.id !== linkedId),
  }));
  return true;
}

/** Đưa một việc lẻ của chặng vào Hộp việc và gắn liên kết hai chiều. */
export function sendGoalTaskToInbox(goalId: string, msId: string, gtId: string): boolean {
  const goal = st().data.goals.find((g) => g.id === goalId);
  const gt = goal?.milestones.find((m) => m.id === msId)?.tasks.find((t) => t.id === gtId);
  if (!goal || !gt || gt.done || gt.suggested) return false;
  const alive = gt.taskId && st().data.tasks.some((t) => t.id === gt.taskId);
  if (alive) return false;
  const taskId = makeId('t');
  const task: Task = { id: taskId, title: gt.title, labelId: goal.labelId, duration: 45, status: 'inbox', createdAt: today() };
  st().change(`Đã đưa “${gt.title}” vào Hộp việc`, (d) => ({
    ...mapGoal(d, goalId, (g) =>
      mapMilestone(g, msId, (m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === gtId ? { ...t, taskId } : t)) })),
    ),
    tasks: [task, ...d.tasks],
  }));
  return true;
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
