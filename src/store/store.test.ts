import { useStore } from './store';
import { appDataSchema } from './types';
import { seedData } from './seed';

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

describe('dữ liệu mẫu', () => {
  it('hợp lệ với schema', () => {
    expect(appDataSchema.safeParse(seedData('2026-11-22')).success).toBe(true);
  });
});

describe('kho dữ liệu', () => {
  it('thêm việc rồi hoàn tác', () => {
    const before = useStore.getState().data.tasks.length;
    useStore.getState().addTask({ title: 'Nộp báo cáo' });
    expect(useStore.getState().data.tasks.length).toBe(before + 1);
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.length).toBe(before);
  });

  it('xóa việc rồi hoàn tác', () => {
    const id = useStore.getState().data.tasks[0].id;
    useStore.getState().removeTask(id);
    expect(useStore.getState().data.tasks.find((t) => t.id === id)).toBeUndefined();
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.find((t) => t.id === id)).toBeDefined();
  });

  it('tick thói quen bật tắt', () => {
    const h = useStore.getState().data.habits[2];
    const day = '2030-01-01';
    useStore.getState().toggleHabit(h.id, day);
    expect(useStore.getState().data.habits[2].log[day]).toBe(true);
    useStore.getState().toggleHabit(h.id, day);
    expect(useStore.getState().data.habits[2].log[day]).toBeUndefined();
  });

  it('hoàn tác nhiều bước, kể cả khi thông báo đã tắt', () => {
    const before = useStore.getState().data.tasks.length;
    useStore.getState().addTask({ title: 'A' });
    useStore.getState().addTask({ title: 'B' });
    useStore.getState().dismissToast();
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.length).toBe(before + 1);
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.length).toBe(before);
    useStore.getState().undo(); // hết lịch sử thì không hỏng
    expect(useStore.getState().data.tasks.length).toBe(before);
  });

  it('đặt lại dữ liệu mẫu hoàn tác được', () => {
    useStore.getState().addTask({ title: 'Việc riêng của tôi' });
    useStore.getState().resetDemoUndoable();
    expect(useStore.getState().data.tasks.some((t) => t.title === 'Việc riêng của tôi')).toBe(false);
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.some((t) => t.title === 'Việc riêng của tôi')).toBe(true);
  });

  it('thêm từ câu gõ nhanh tạo luôn nhãn mới, một bước hoàn tác', () => {
    const labels = useStore.getState().data.labels.length;
    const id = useStore.getState().addQuickTask({ title: 'Đọc chương 1', newLabel: 'đọc sách', duration: 40 });
    const d = useStore.getState().data;
    expect(d.labels.length).toBe(labels + 1);
    expect(d.tasks.find((t) => t.id === id)?.labelId).toBe(d.labels[labels].id);
    useStore.getState().undo();
    expect(useStore.getState().data.labels.length).toBe(labels);
    expect(useStore.getState().data.tasks.find((t) => t.id === id)).toBeUndefined();
  });

  it('không tạo nhãn trùng tên', () => {
    const before = useStore.getState().data.labels.length;
    const id = useStore.getState().addLabel('học tập', '#000000');
    expect(id).toBe('hoc');
    expect(useStore.getState().data.labels.length).toBe(before);
  });
});

describe('dữ liệu lưu hỏng', () => {
  it('giữ bản sao dự phòng thay vì mất im lặng', async () => {
    localStorage.setItem('nhip-v2', JSON.stringify({ state: { data: { tasks: 'hỏng' } }, version: 1 }));
    await useStore.persist.rehydrate();
    const backups = Object.keys(localStorage).filter((k) => k.startsWith('nhip-v2-hong-'));
    expect(backups.length).toBe(1);
    expect(useStore.getState().toast?.message).toContain('bản sao');
  });
});
