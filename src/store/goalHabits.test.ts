import { buildSnapshot } from '../lib/agentSnapshot';
import { mergeCloudData } from '../lib/cloudMerge';
import { DEFAULT_GOAL_HOURS, defaultGoalLabel, exampleLabelId, GOAL_EXAMPLES, goalExtrasSummary, hasGoalExtras } from '../lib/goalForm';
import { goalOfHabit, habitsOfGoal } from '../lib/habits';
import { today } from '../lib/time';
import { deleteGoal } from './goals';
import { addHabit, linkHabitToGoal, unlinkHabit, updateHabit } from './habits';
import { emptyData } from './seed';
import { useStore } from './store';
import { appDataSchema, type AppData, type Goal, type Habit } from './types';

const TODAY = today();
const data = () => useStore.getState().data;

const goal = (id: string, title: string): Goal => ({ id, title, labelId: 'hoc', doneWhen: '1 lần', milestones: [] });
const habit = (id: string, name: string, over: Partial<Habit> = {}): Habit => ({ id, name, labelId: 'hoc', perWeek: 3, log: {}, ...over });

function load(over: Partial<AppData>) {
  useStore.setState({ data: { ...emptyData(), ...over }, history: [], toast: null });
}

beforeEach(() => {
  localStorage.clear();
  load({
    goals: [goal('g1', 'Thi TOEIC'), goal('g2', 'Chạy 5 km')],
    habits: [habit('h1', 'Luyện nghe'), habit('h2', 'Chạy bộ', { goalId: 'g2' }), habit('h3', 'Thiền')],
  });
});

describe('gắn thói quen vào mục tiêu', () => {
  it('gắn, chuyển sang mục tiêu khác và bỏ gắn; mỗi bước hoàn tác được', () => {
    expect(linkHabitToGoal('h1', 'g1')).toBe(true);
    expect(data().habits.find((h) => h.id === 'h1')?.goalId).toBe('g1');
    expect(useStore.getState().toast?.message).toBe('Đã gắn “Luyện nghe” vào “Thi TOEIC”');

    // đang ở mục tiêu khác thì chuyển sang (không nhân đôi)
    expect(linkHabitToGoal('h2', 'g1')).toBe(true);
    expect(data().habits.find((h) => h.id === 'h2')?.goalId).toBe('g1');
    expect(useStore.getState().toast?.message).toBe('Đã chuyển “Chạy bộ” từ “Chạy 5 km” sang “Thi TOEIC”');
    expect(habitsOfGoal(data().habits, 'g1').map((h) => h.id)).toEqual(['h1', 'h2']);
    expect(habitsOfGoal(data().habits, 'g2')).toEqual([]);

    unlinkHabit('h1');
    expect('goalId' in data().habits.find((h) => h.id === 'h1')!).toBe(false);
    expect(useStore.getState().toast?.message).toBe('Đã bỏ gắn “Luyện nghe” khỏi “Thi TOEIC”');

    useStore.getState().undo();
    expect(data().habits.find((h) => h.id === 'h1')?.goalId).toBe('g1');
    useStore.getState().undo();
    expect(data().habits.find((h) => h.id === 'h2')?.goalId).toBe('g2');
  });

  it('gắn lại đúng mục tiêu cũ hoặc mục tiêu không có thì không làm gì', () => {
    expect(linkHabitToGoal('h2', 'g2')).toBe(false);
    expect(linkHabitToGoal('h1', 'khong-co')).toBe(false);
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('tạo thói quen mới cho mục tiêu mang goalId; sửa thói quen giữ goalId khi form không có trường này', () => {
    const r = addHabit({ name: 'Đọc 1 bài báo', perWeek: 5, at: '', labelId: 'sk', goalId: 'g1' });
    expect(r.ok).toBe(true);
    const id = r.ok ? r.id : '';
    expect(data().habits.find((h) => h.id === id)).toMatchObject({ goalId: 'g1', labelId: 'sk', perWeek: 5 });
    expect(useStore.getState().toast?.message).toBe('Đã thêm thói quen “Đọc 1 bài báo” cho “Thi TOEIC”');

    updateHabit(id, { name: 'Đọc 2 bài báo', perWeek: 5, at: '', labelId: 'sk' });
    expect(data().habits.find((h) => h.id === id)?.goalId).toBe('g1');
    updateHabit(id, { name: 'Đọc 2 bài báo', perWeek: 5, at: '', labelId: 'sk', goalId: 'g2' });
    expect(data().habits.find((h) => h.id === id)?.goalId).toBe('g2');
    updateHabit(id, { name: 'Đọc 2 bài báo', perWeek: 5, at: '', labelId: 'sk', goalId: null });
    expect('goalId' in data().habits.find((h) => h.id === id)!).toBe(false);
  });

  it('goalId trỏ tới mục tiêu không còn thì coi như chưa gắn', () => {
    expect(goalOfHabit(habit('x', 'X', { goalId: 'mat' }), data().goals)).toBeNull();
    expect(goalOfHabit(habit('x', 'X', { goalId: 'g2' }), data().goals)?.title).toBe('Chạy 5 km');
  });
});

describe('xóa mục tiêu', () => {
  it('bỏ gắn các thói quen đi kèm (thói quen vẫn còn) trong cùng một bước hoàn tác', () => {
    linkHabitToGoal('h1', 'g2');
    const before = data().habits;
    deleteGoal('g2');
    expect(data().goals.map((g) => g.id)).toEqual(['g1']);
    expect(data().habits).toHaveLength(3);
    expect(data().habits.some((h) => h.goalId === 'g2')).toBe(false);
    expect(data().habits.some((h) => 'goalId' in h)).toBe(false);

    useStore.getState().undo();
    expect(data().goals.map((g) => g.id)).toEqual(['g1', 'g2']);
    expect(data().habits).toEqual(before);
  });
});

describe('goalId qua đồng bộ và Trợ lý', () => {
  it('giữ goalId khi đọc lại dữ liệu và khi ghép bản trên máy với bản cloud', () => {
    const base = { ...emptyData(), goals: [goal('g1', 'Thi TOEIC')], habits: [habit('h1', 'Luyện nghe')] };
    const parsed = appDataSchema.parse(JSON.parse(JSON.stringify({ ...base, habits: [habit('h1', 'Luyện nghe', { goalId: 'g1' })] })));
    expect(parsed.habits[0].goalId).toBe('g1');

    // máy này gắn thói quen, cloud thêm một lần tick ở thói quen khác: ghép không mất goalId
    const local = { ...base, habits: [habit('h1', 'Luyện nghe', { goalId: 'g1' })] };
    const remote = { ...base, habits: [habit('h1', 'Luyện nghe')], tasks: [] };
    const merged = mergeCloudData(base as AppData, local as AppData, remote as AppData);
    expect(merged?.conflicts).toEqual([]);
    expect(merged?.data.habits[0].goalId).toBe('g1');

    // ngược lại: cloud gắn, máy này chưa đổi
    const merged2 = mergeCloudData(base as AppData, base as AppData, local as AppData);
    expect(merged2?.data.habits[0].goalId).toBe('g1');
  });

  it('không gửi goalId cho Trợ lý', () => {
    linkHabitToGoal('h1', 'g1');
    const snap = buildSnapshot(data(), TODAY, 600);
    expect(snap.habits.find((h) => h.id === 'h1')).toBeDefined();
    expect(snap.habits.some((h) => 'goalId' in h)).toBe(false);
  });
});

describe('form Mục tiêu mới gọn', () => {
  const labels = emptyData().labels;

  it('mặc định 3 giờ/tuần, nhãn Học tập; tóm tắt phần chi tiết đang thu gọn', () => {
    expect(DEFAULT_GOAL_HOURS).toBe(3);
    expect(defaultGoalLabel(labels)).toBe('hoc');
    expect(goalExtrasSummary({ hours: 3, labelId: 'hoc', why: '' }, labels)).toBe('3 giờ/tuần · Học tập');
    expect(goalExtrasSummary({ hours: 5, labelId: 'sk', why: 'Để đi du học' }, labels)).toBe('5 giờ/tuần · Thể thao · có lý do');
    expect(hasGoalExtras({ hours: 3, labelId: 'hoc', why: ' ' }, 'hoc')).toBe(false);
    expect(hasGoalExtras({ hours: 4, labelId: 'hoc', why: '' }, 'hoc')).toBe(true);
    expect(hasGoalExtras({ hours: 3, labelId: 'sk', why: '' }, 'hoc')).toBe(true);
    expect(hasGoalExtras({ hours: 3, labelId: 'hoc', why: 'Vì thích' }, 'hoc')).toBe(true);
  });

  it('ví dụ chọn nhãn trùng tên (không phân biệt hoa thường, dấu), không có thì giữ nhãn đang chọn', () => {
    const run = GOAL_EXAMPLES.find((e) => e.title === 'Chạy bộ')!;
    expect(exampleLabelId(run, labels, 'hoc')).toBe('sk');
    expect(exampleLabelId(run, [{ id: 'x', name: 'THE THAO' }], 'hoc')).toBe('x');
    expect(exampleLabelId(run, [{ id: 'hoc', name: 'Học tập' }], 'hoc')).toBe('hoc');
  });
});
