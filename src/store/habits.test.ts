import { addHabit, addReminderBlock, removeHabit, toggleHabitDay, updateHabit } from './habits';
import { useStore } from './store';
import { appDataSchema } from './types';
import { MAX_HABITS, nextWeekday } from '../lib/habits';
import { addDays, today } from '../lib/time';

const TODAY = today();
const data = () => useStore.getState().data;

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

describe('thêm thói quen', () => {
  it('thêm hợp lệ rồi hoàn tác', () => {
    const n = data().habits.length;
    const r = addHabit({ name: '  Uống đủ nước ', labelId: 'sk', perWeek: 7, at: '08:00' });
    expect(r.ok).toBe(true);
    expect(data().habits).toHaveLength(n + 1);
    const h = data().habits[n];
    expect(h).toMatchObject({ name: 'Uống đủ nước', labelId: 'sk', perWeek: 7, at: '08:00', log: {} });
    expect(appDataSchema.safeParse(data()).success).toBe(true);
    useStore.getState().undo();
    expect(data().habits).toHaveLength(n);
  });

  it('tên rỗng hoặc số buổi vô lý thì không thêm gì', () => {
    const before = data();
    expect(addHabit({ name: '   ', labelId: 'sk', perWeek: 3, at: '' }).ok).toBe(false);
    expect(addHabit({ name: 'a', labelId: 'sk', perWeek: 0, at: '' }).ok).toBe(false);
    expect(addHabit({ name: 'a', labelId: 'sk', perWeek: 8, at: '' }).ok).toBe(false);
    expect(addHabit({ name: 'a', labelId: 'sk', perWeek: 3, at: '99:99' }).ok).toBe(false);
    expect(data()).toBe(before);
  });

  it('không có giờ nhắc thì không lưu trường at; nhãn lạ về Cá nhân', () => {
    addHabit({ name: 'Viết nhật ký', labelId: 'khong-co', perWeek: 3, at: '' });
    const h = data().habits.at(-1)!;
    expect('at' in h).toBe(false);
    expect(h.labelId).toBe('canhan');
  });

  it('giới hạn số thói quen', () => {
    while (data().habits.length < MAX_HABITS) addHabit({ name: 'x' + data().habits.length, labelId: 'canhan', perWeek: 3, at: '' });
    const r = addHabit({ name: 'thừa', labelId: 'canhan', perWeek: 3, at: '' });
    expect(r.ok).toBe(false);
    expect(data().habits).toHaveLength(MAX_HABITS);
  });
});

describe('sửa và xóa thói quen', () => {
  it('sửa giữ nguyên lịch sử tick, và hoàn tác được', () => {
    const h = data().habits[0];
    const logBefore = { ...h.log };
    const r = updateHabit(h.id, { name: 'Thiền 15 phút', labelId: 'sk', perWeek: 3, at: '' });
    expect(r.ok).toBe(true);
    const now = data().habits[0];
    expect(now).toMatchObject({ name: 'Thiền 15 phút', labelId: 'sk', perWeek: 3 });
    expect('at' in now).toBe(false);
    expect(now.log).toEqual(logBefore);
    useStore.getState().undo();
    expect(data().habits[0]).toEqual(h);
  });

  it('sửa thành tên rỗng bị từ chối, dữ liệu không đổi', () => {
    const before = data();
    expect(updateHabit(before.habits[0].id, { name: '', labelId: 'sk', perWeek: 3, at: '' }).ok).toBe(false);
    expect(updateHabit('khong-co', { name: 'a', labelId: 'sk', perWeek: 3, at: '' }).ok).toBe(false);
    expect(data()).toBe(before);
  });

  it('xóa rồi hoàn tác khôi phục đủ lịch sử', () => {
    const h = data().habits[1];
    removeHabit(h.id);
    expect(data().habits.find((x) => x.id === h.id)).toBeUndefined();
    expect(useStore.getState().toast?.undoable).toBe(true);
    useStore.getState().undo();
    expect(data().habits.find((x) => x.id === h.id)).toEqual(h);
  });
});

describe('tick và tick bù', () => {
  it('tick hôm nay, bỏ tick, đều hoàn tác được', () => {
    const h = data().habits[2];
    expect(h.log[TODAY]).toBeUndefined();
    expect(toggleHabitDay(h.id, TODAY, TODAY)).toBe(true);
    expect(data().habits[2].log[TODAY]).toBe(true);
    expect(useStore.getState().toast?.message).toContain('chuỗi');
    useStore.getState().undo();
    expect(data().habits[2].log[TODAY]).toBeUndefined();
    toggleHabitDay(h.id, TODAY, TODAY);
    toggleHabitDay(h.id, TODAY, TODAY);
    expect(data().habits[2].log[TODAY]).toBeUndefined();
  });

  it('tick bù ngày đã qua', () => {
    const h = data().habits[2];
    const day = addDays(TODAY, -12);
    const was = !!h.log[day];
    toggleHabitDay(h.id, day, TODAY);
    expect(!!data().habits[2].log[day]).toBe(!was);
  });

  it('không tick được ngày tương lai', () => {
    const before = data();
    expect(toggleHabitDay(before.habits[2].id, addDays(TODAY, 1), TODAY)).toBe(false);
    expect(data()).toBe(before);
  });

  it('thói quen không tồn tại thì bỏ qua', () => {
    expect(toggleHabitDay('khong-co', TODAY, TODAY)).toBe(false);
  });
});

describe('khối nhắc trên Lịch', () => {
  it('đặt khối vào ngày thứ gần nhất sau hôm nay, đúng giờ nhắc, rồi không đặt lại lần hai', () => {
    const h = data().habits[1]; // Thể dục 17:30
    const n = data().tasks.length;
    const thu = nextWeekday(TODAY, 3); // thứ năm gần nhất sau hôm nay
    addReminderBlock(h.id, 3, TODAY);
    expect(data().tasks).toHaveLength(n + 1);
    const t = data().tasks[0];
    expect(t).toMatchObject({ title: h.name, date: thu, start: 1050, status: 'scheduled', labelId: h.labelId });
    addReminderBlock(h.id, 3, TODAY);
    expect(data().tasks).toHaveLength(n + 1);
    useStore.getState().undo();
    expect(data().tasks).toHaveLength(n);
  });

  it('khi giờ nhắc đã có việc thì dời sang giờ trống kế tiếp, không trùng giờ', () => {
    const h = data().habits[1];
    const thu = nextWeekday(TODAY, 3);
    useStore.getState().addTask({ title: 'Họp', status: 'scheduled', date: thu, start: 1050, duration: 60 });
    addReminderBlock(h.id, 3, TODAY);
    const t = data().tasks[0];
    expect(t.date).toBe(thu);
    expect(t.start).toBeGreaterThanOrEqual(1110);
  });
});

describe('khối nhắc gắn với thói quen', () => {
  it('đổi tên thì khối chưa làm đổi theo, đặt lại không ra hai khối', () => {
    const h = data().habits[0];
    addReminderBlock(h.id, 3, TODAY);
    updateHabit(h.id, { name: 'Tên mới', labelId: h.labelId, perWeek: h.perWeek, at: h.at ?? '' });
    const blocks = data().tasks.filter((t) => t.habitId === h.id);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].title).toBe('Tên mới');
    addReminderBlock(h.id, 3, TODAY);
    expect(data().tasks.filter((t) => t.habitId === h.id)).toHaveLength(1);
  });

  it('xóa thói quen dọn khối chưa làm, hoàn tác trả lại đủ', () => {
    const h = data().habits[0];
    addReminderBlock(h.id, 3, TODAY);
    removeHabit(h.id);
    expect(data().tasks.some((t) => t.habitId === h.id)).toBe(false);
    useStore.getState().undo();
    expect(data().tasks.some((t) => t.habitId === h.id)).toBe(true);
    expect(data().habits.some((x) => x.id === h.id)).toBe(true);
  });
});

describe('ngày xong của việc', () => {
  it('đánh xong thì ghi ngày xong, bỏ xong thì xóa', () => {
    const t = data().tasks.find((x) => x.status === 'inbox')!;
    useStore.getState().patchTask(t.id, { status: 'done' }, 'x');
    expect(data().tasks.find((x) => x.id === t.id)!.doneAt).toBe(TODAY);
    useStore.getState().updateTask(t.id, { status: 'inbox' });
    expect(data().tasks.find((x) => x.id === t.id)!.doneAt).toBeUndefined();
  });
});
