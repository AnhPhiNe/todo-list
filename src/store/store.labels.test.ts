import { useStore } from './store';

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

describe('nhãn', () => {
  it('xóa nhãn tự tạo chuyển việc về Cá nhân, hoàn tác khôi phục', () => {
    const s = useStore.getState();
    const id = s.addLabel('Đọc sách', '#C9B6FF');
    const taskId = useStore.getState().addTask({ title: 'Đọc chương 1', labelId: id });
    useStore.getState().removeLabel(id);
    const after = useStore.getState().data;
    expect(after.labels.find((l) => l.id === id)).toBeUndefined();
    expect(after.tasks.find((t) => t.id === taskId)?.labelId).toBe('canhan');
    useStore.getState().undo();
    expect(useStore.getState().data.labels.find((l) => l.id === id)).toBeDefined();
    expect(useStore.getState().data.tasks.find((t) => t.id === taskId)?.labelId).toBe(id);
  });

  it('không xóa được nhãn gốc', () => {
    const before = useStore.getState().data.labels.length;
    useStore.getState().removeLabel('hoc');
    expect(useStore.getState().data.labels.length).toBe(before);
  });

  it('đổi tên và màu nhãn', () => {
    useStore.getState().updateLabel('hoc', { name: 'Ôn thi', color: '#FF8A8A' });
    const l = useStore.getState().data.labels.find((x) => x.id === 'hoc');
    expect(l).toMatchObject({ name: 'Ôn thi', color: '#FF8A8A' });
  });
});

describe('đặt việc vào vị trí', () => {
  it('chuyển cột và chèn trước một việc khác', () => {
    const tasks = useStore.getState().data.tasks;
    const a = tasks[0].id;
    const target = tasks[3].id;
    useStore.getState().placeTask(a, { status: 'later' }, target, 'x');
    const after = useStore.getState().data.tasks;
    expect(after.find((t) => t.id === a)?.status).toBe('later');
    expect(after.findIndex((t) => t.id === a)).toBe(after.findIndex((t) => t.id === target) - 1);
  });
});
