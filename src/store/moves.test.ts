import { useStore } from './store';
import { appDataSchema } from './types';

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

const find = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id)!;

describe('đếm số lần dời việc qua kho', () => {
  it('patchTask đổi giờ hoặc ngày của việc đã xếp lịch thì tăng moves; hoàn tác trả về số cũ', () => {
    const t = useStore.getState().data.tasks.find((x) => x.status === 'scheduled' && x.date && x.start !== undefined)!;
    expect(t.moves).toBeUndefined();
    useStore.getState().patchTask(t.id, { start: (t.start! + 60) % 1380 }, 'dời giờ');
    expect(find(t.id).moves).toBe(1);
    useStore.getState().patchTask(t.id, { date: '2031-01-02' }, 'dời ngày');
    expect(find(t.id).moves).toBe(2);
    useStore.getState().undo();
    expect(find(t.id).moves).toBe(1);
    expect(appDataSchema.safeParse(useStore.getState().data).success).toBe(true);
  });

  it('placeTask và updateTask cũng đi qua cùng một chỗ đếm', () => {
    const t = useStore.getState().data.tasks.find((x) => x.status === 'scheduled' && x.date && x.start !== undefined)!;
    useStore.getState().placeTask(t.id, { start: (t.start! + 30) % 1380 }, null, 'kéo thả');
    expect(find(t.id).moves).toBe(1);
    useStore.getState().updateTask(t.id, { date: '2031-02-03' });
    expect(find(t.id).moves).toBe(2);
  });

  it('xếp lịch lần đầu từ Hộp việc, đánh dấu xong, đổi tên không tính là dời', () => {
    const inbox = useStore.getState().data.tasks.find((x) => x.status === 'inbox')!;
    useStore.getState().patchTask(inbox.id, { status: 'scheduled', date: '2031-01-02', start: 540 }, 'xếp lịch');
    expect(find(inbox.id).moves).toBeUndefined();
    useStore.getState().patchTask(inbox.id, { title: 'tên mới' }, 'đổi tên');
    useStore.getState().patchTask(inbox.id, { status: 'done' }, 'xong');
    expect(find(inbox.id).moves).toBeUndefined();
  });
});
