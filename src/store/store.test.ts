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
});
