import { unscheduledTasks } from '../lib/agentViews';
import { buildSnapshot, MAX_TASK_TITLE } from '../lib/agentSnapshot';
import { parseQuickAdd } from '../lib/quickadd';
import { today } from '../lib/time';
import { removeTasks } from './hopViec';
import { getDrafts, resetDraftsFromStorage, setDraft } from './journal';
import { emptyData } from './seed';
import { useStore } from './store';
import type { Task } from './types';

const DAY = '2026-12-23';
const store = () => useStore.getState();

beforeEach(() => {
  localStorage.clear();
  resetDraftsFromStorage();
  useStore.setState({ data: emptyData(), history: [], toast: null });
});

describe('việc lặp chưa có giờ', () => {
  const buoi = (date: string, status: Task['status'] = 'scheduled'): Task => ({
    id: `s:${date}`, title: 'Uống nước', labelId: 'canhan', duration: 15, status, date, createdAt: DAY, repeatSeriesId: 's', repeatOn: date,
  });
  const ids = (tasks: Task[]) => unscheduledTasks(tasks, DAY).map((t) => t.date);

  it('mỗi chuỗi chỉ hiện buổi gần nhất chưa xong', () => {
    expect(ids([buoi('2026-12-25'), buoi('2026-12-21'), buoi(DAY), buoi('2026-12-24')])).toEqual([DAY]);
    expect(ids([buoi(DAY, 'done'), buoi('2026-12-24'), buoi('2026-12-25')])).toEqual(['2026-12-24']);
    expect(ids([buoi('2026-12-20'), buoi('2026-12-21')])).toEqual(['2026-12-21']);
  });

  it('chọn nhiều rồi xóa thì buổi đó không sinh lại, hoàn tác thì trở về', () => {
    store().addTask({ title: 'Uống nước', date: today(), status: 'scheduled' }, 'daily');
    const before = store().data;
    expect(before.tasks.length).toBeGreaterThan(1);
    removeTasks(before.tasks.map((t) => t.id));
    store().refreshRepeats(today());
    expect(store().data.tasks).toEqual([]);
    store().undo();
    expect(store().data).toBe(before);
  });
});

it('tên việc dài quá mức bị cắt khi thêm nhanh và khi gửi cho Trợ lý; ghi chú không gửi đi', () => {
  const long = 'x'.repeat(900);
  store().addQuickTask({ ...parseQuickAdd('Mua sữa', { today: DAY, now: 600, labels: store().data.labels }), title: long });
  expect(store().data.tasks[0].title).toHaveLength(MAX_TASK_TITLE);
  const data = { ...store().data, tasks: [{ ...store().data.tasks[0], title: long, note: 'riêng tư', pinned: true }] };
  const sent = buildSnapshot(data, DAY, 600).tasks[0];
  expect(sent.title).toHaveLength(MAX_TASK_TITLE);
  expect(sent).not.toHaveProperty('note');
  expect(sent).not.toHaveProperty('pinned');
});

it('hoàn tác một việc khác không làm mất dấu thói quen vừa đánh', () => {
  useStore.setState({ data: { ...emptyData(), habits: [{ id: 'h', name: 'Đọc', labelId: 'canhan', perWeek: 7, log: {} }] } });
  store().addTask({ title: 'Gọi mẹ' });
  store().toggleHabit('h', DAY);
  store().undo();
  expect(store().data.tasks).toEqual([]);
  expect(store().data.habits[0].log).toEqual({ [DAY]: true });
});

describe('nháp Nhật ký ở hai tab', () => {
  const KEY = 'nhip-journal-drafts';
  const luu = (d: object) => localStorage.setItem(KEY, JSON.stringify(d));

  it('gõ tiếp thì giữ ô tab khác vừa viết, kể cả cùng một ngày', () => {
    setDraft(DAY, { mood: null, answers: ['tab này', '', ''], free: '' });
    luu({ [DAY]: { mood: null, answers: ['tab này', 'tab kia', ''], free: '' }, '2026-12-22': { mood: 2, answers: ['', '', ''], free: '' } });
    setDraft(DAY, { mood: null, answers: ['tab này viết tiếp', '', ''], free: '' });
    expect(getDrafts()[DAY].answers).toEqual(['tab này viết tiếp', 'tab kia', '']);
    expect(getDrafts()['2026-12-22'].mood).toBe(2);
  });

  it('tab khác vừa ghi thì tab này thấy ngay', () => {
    luu({ [DAY]: { mood: 3, answers: ['', '', ''], free: 'chào' } });
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(getDrafts()[DAY].free).toBe('chào');
  });
});
