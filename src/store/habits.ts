/**
 * Thao tác kho riêng cho trang Thói quen. Mọi thay đổi đi qua `change` nên đều hoàn tác được (Ctrl+Z hoặc nút trên thông báo).
 * Các hàm đọc dữ liệu mới nhất từ kho ở thời điểm gọi, không giữ bản cũ.
 */
import { eventsOf, GRID_START, DAY_END, nextFreeStart } from '../lib/calendar';
import { checkHabit, dayNum, MAX_HABITS, nextWeekday, streak, type HabitDraft } from '../lib/habits';
import { fmtDayMonth, parseClock, WEEKDAY_LONG, weekday, type IsoDate } from '../lib/time';
import { makeId } from './seed';
import { useStore } from './store';
import type { Habit, Task } from './types';

export type HabitResult = { ok: true; id: string } | { ok: false; error: string; field?: 'name' | 'at' | 'perWeek' };

export interface HabitForm extends HabitDraft {
  labelId: string;
  /** mục tiêu thói quen giúp đạt: chuỗi = gắn, null = bỏ gắn, thiếu = giữ nguyên (khi sửa) */
  goalId?: string | null;
}

const st = () => useStore.getState();
const labelOr = (labelId: string) => (st().data.labels.some((l) => l.id === labelId) ? labelId : 'canhan');
const goalById = (goalId: string | null | undefined) => (goalId ? st().data.goals.find((g) => g.id === goalId) : undefined);

/** Thêm thói quen mới. Trả về lỗi (không đổi dữ liệu) nếu tên rỗng, số buổi vô lý hoặc đã đủ số lượng tối đa. */
export function addHabit(form: HabitForm): HabitResult {
  const c = checkHabit(form);
  if (!c.ok) return c;
  if (st().data.habits.length >= MAX_HABITS) return { ok: false, error: `Tối đa ${MAX_HABITS} thói quen. Xóa bớt một thói quen cũ nhé.` };
  const id = makeId('h');
  const goal = goalById(form.goalId);
  const habit: Habit = {
    id,
    name: c.value.name,
    labelId: labelOr(form.labelId),
    perWeek: c.value.perWeek,
    log: {},
    ...(c.value.at ? { at: c.value.at } : {}),
    ...(goal ? { goalId: goal.id } : {}),
  };
  st().change(goal ? `Đã thêm thói quen “${habit.name}” cho “${goal.title}”` : `Đã thêm thói quen “${habit.name}”`, (d) => ({ ...d, habits: [...d.habits, habit] }));
  return { ok: true, id };
}

/** Sửa tên, nhãn, số buổi mỗi tuần, giờ nhắc (và mục tiêu nếu form có trường này). Lịch sử tick giữ nguyên. */
export function updateHabit(id: string, form: HabitForm): HabitResult {
  const cur = st().data.habits.find((h) => h.id === id);
  if (!cur) return { ok: false, error: 'Không tìm thấy thói quen này' };
  const c = checkHabit(form);
  if (!c.ok) return c;
  const next: Habit = { ...cur, name: c.value.name, labelId: labelOr(form.labelId), perWeek: c.value.perWeek };
  if (c.value.at) next.at = c.value.at;
  else delete next.at;
  if (form.goalId !== undefined) {
    const goal = goalById(form.goalId);
    if (goal) next.goalId = goal.id;
    else delete next.goalId;
  }
  st().change(`Đã lưu “${next.name}”`, (d) => ({
    ...d,
    habits: d.habits.map((h) => (h.id === id ? next : h)),
    // khối nhắc chưa làm trên Lịch đi theo tên và nhãn mới
    tasks: d.tasks.map((t) => (t.habitId === id && t.status !== 'done' ? { ...t, title: next.name, labelId: next.labelId } : t)),
  }));
  return { ok: true, id };
}

/** Xóa một thói quen cùng lịch sử của nó; hoàn tác khôi phục đủ. */
export function removeHabit(id: string): void {
  const h = st().data.habits.find((x) => x.id === id);
  if (!h) return;
  const blocks = st().data.tasks.filter((t) => t.habitId === id && t.status !== 'done').length;
  st().change(`Đã xóa thói quen “${h.name}”${blocks ? ` và ${blocks} khối nhắc chưa làm trên Lịch` : ''}`, (d) => ({
    ...d,
    habits: d.habits.filter((x) => x.id !== id),
    tasks: d.tasks.filter((t) => !(t.habitId === id && t.status !== 'done')),
  }));
}

/**
 * Gắn thói quen vào một mục tiêu. Thói quen đang gắn với mục tiêu khác thì chuyển sang (mỗi thói quen chỉ thuộc một mục tiêu).
 * Trả về true nếu có thay đổi.
 */
export function linkHabitToGoal(habitId: string, goalId: string): boolean {
  const h = st().data.habits.find((x) => x.id === habitId);
  const goal = goalById(goalId);
  if (!h || !goal || h.goalId === goal.id) return false;
  const from = goalById(h.goalId);
  st().change(from ? `Đã chuyển “${h.name}” từ “${from.title}” sang “${goal.title}”` : `Đã gắn “${h.name}” vào “${goal.title}”`, (d) => ({
    ...d,
    habits: d.habits.map((x) => (x.id === habitId ? { ...x, goalId: goal.id } : x)),
  }));
  return true;
}

/** Bỏ gắn thói quen khỏi mục tiêu; thói quen và lịch sử giữ nguyên. */
export function unlinkHabit(habitId: string): void {
  const h = st().data.habits.find((x) => x.id === habitId);
  if (!h || h.goalId === undefined) return;
  const from = goalById(h.goalId);
  st().change(from ? `Đã bỏ gắn “${h.name}” khỏi “${from.title}”` : `Đã bỏ gắn “${h.name}”`, (d) => ({
    ...d,
    habits: d.habits.map((x) => {
      if (x.id !== habitId) return x;
      const { goalId: _goalId, ...rest } = x;
      return rest;
    }),
  }));
}

const whenLabel = (date: IsoDate, today: IsoDate): string => {
  if (date === today) return 'hôm nay';
  if (dayNum(date) === dayNum(today) - 1) return 'hôm qua';
  return `${WEEKDAY_LONG[weekday(date)]} ${fmtDayMonth(date)}`;
};

/**
 * Đổi trạng thái một ngày của thói quen: đã làm thành chưa làm và ngược lại (tick và tick bù).
 * Không tick được ngày tương lai. Trả về true nếu có thay đổi.
 */
export function toggleHabitDay(id: string, date: IsoDate, today: IsoDate): boolean {
  if (date > today) return false;
  const h = st().data.habits.find((x) => x.id === id);
  if (!h) return false;
  const was = !!h.log[date];
  const log = { ...h.log };
  if (was) delete log[date];
  else log[date] = true;
  const when = whenLabel(date, today);
  const message = was ? `Đã bỏ đánh dấu “${h.name}” (${when})` : `Đã làm “${h.name}” (${when}) · chuỗi ${streak({ perWeek: h.perWeek, log }, today)} ngày`;
  st().change(message, (d) => ({ ...d, habits: d.habits.map((x) => (x.id === id ? { ...x, log } : x)) }));
  return true;
}

/**
 * Đặt một khối nhắc thói quen lên Lịch vào ngày `weekdayIdx` (0 = thứ hai) gần nhất sau hôm nay,
 * đúng giờ nhắc nếu còn trống, nếu không thì giờ trống kế tiếp. Không đặt hai lần cùng một khối.
 */
export function addReminderBlock(id: string, weekdayIdx: number, today: IsoDate): void {
  const h = st().data.habits.find((x) => x.id === id);
  if (!h) return;
  const date = nextWeekday(today, weekdayIdx);
  const where = `${WEEKDAY_LONG[weekdayIdx]} ${fmtDayMonth(date)}`;
  const tasks = st().data.tasks;
  if (tasks.some((t) => t.habitId === h.id && t.date === date && t.status !== 'done' && t.start !== undefined)) {
    st().say(`Đã có khối “${h.name}” vào ${where} trên Lịch`);
    return;
  }
  const duration = 30;
  const wanted = h.at ? parseClock(h.at) : null;
  const from = Math.min(Math.max(wanted ?? 480, GRID_START), DAY_END - duration);
  const start = nextFreeStart(eventsOf(tasks, date), from, duration) ?? nextFreeStart(eventsOf(tasks, date), GRID_START, duration);
  if (start === null) {
    st().say(`${where} đã kín lịch, chưa đặt được khối “${h.name}”`);
    return;
  }
  const task: Task = { id: makeId('t'), title: h.name, labelId: h.labelId, duration, status: 'scheduled', date, start, createdAt: today, habitId: h.id };
  st().change(`Đã đặt khối “${h.name}” vào ${where} trên Lịch`, (d) => ({ ...d, tasks: [task, ...d.tasks] }));
}
