import { switchWorkspace, useStore } from './store';
import { appDataSchema } from './types';
import { emptyData, seedData } from './seed';
import { workspaceKey } from './workspace';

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

describe('chuỗi lặp và tiêu đề dài', () => {
  it('cắt tiêu đề quá 300 ký tự khi tạo chuỗi để dữ liệu vẫn hợp lệ', () => {
    useStore.getState().addTask({ title: 'x'.repeat(400), date: '2026-11-30', start: 540, status: 'scheduled' }, 'weekly');
    const { data } = useStore.getState();
    expect(data.taskSeries?.[0].title).toHaveLength(300);
    expect(appDataSchema.safeParse(data).success).toBe(true);
  });

  it('đọc khoan dung: bỏ chuỗi hỏng, cắt tiêu đề dài, giữ nguyên phần dữ liệu còn lại', () => {
    const good = { id: 's1', title: 'Học', labelId: 'hoc', duration: 60, firstDate: '2026-11-30', cadence: 'daily', skipped: [] };
    const parsed = appDataSchema.safeParse({
      ...emptyData(),
      tasks: [{ id: 't1', title: 'Việc', labelId: 'canhan', duration: 30, status: 'inbox', createdAt: '2026-11-29' }],
      taskSeries: [good, { ...good, id: 's2', title: 'y'.repeat(500) }, { id: 's3' }, 'rác'],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.tasks).toHaveLength(1);
    expect(parsed.data.taskSeries?.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(parsed.data.taskSeries?.[1].title).toHaveLength(300);
  });
});

describe('hai tab cùng mở', () => {
  const stored = (title: string) =>
    JSON.stringify({
      state: { data: { ...emptyData(), tasks: [{ id: 'x', title, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: '2026-11-29' }] }, cloudVersion: null, cloudPending: false },
      version: 1,
    });

  afterEach(() => switchWorkspace(null));

  it('tab khác ghi vào kho của tài khoản đang đăng nhập thì nạp lại', async () => {
    switchWorkspace('u1');
    await vi.waitFor(() => expect(useStore.getState().data.tasks).toEqual([]));
    const key = workspaceKey('nhip-v2');
    expect(key).toContain('account:u1');
    const value = stored('Từ tab khác');
    localStorage.setItem(key, value);
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
    await vi.waitFor(() => expect(useStore.getState().data.tasks[0]?.title).toBe('Từ tab khác'));
  });

  it('bỏ qua thay đổi ở kho của chế độ khách khi đang đăng nhập', async () => {
    switchWorkspace('u1');
    await vi.waitFor(() => expect(useStore.getState().data.tasks).toEqual([]));
    const value = stored('Của khách');
    localStorage.setItem('nhip-v2', value);
    window.dispatchEvent(new StorageEvent('storage', { key: 'nhip-v2', newValue: value }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(useStore.getState().data.tasks).toEqual([]);
  });
});
