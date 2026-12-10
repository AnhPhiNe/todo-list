import { parseQuickAdd } from '../lib/quickadd';
import { readGuestData, switchWorkspace, useStore } from './store';
import {
  appDataSchema,
  type AppData,
  type FocusSession,
  type Goal,
  type GoalMilestone,
  type GoalTask,
  type Habit,
  type JournalEntry,
  type Label,
  type Memory,
  type MemoryRule,
  type NotifySettings,
  type Settings,
  type Task,
  type TaskSeries,
} from './types';
import { CORE_LABELS, emptyData, seedData } from './seed';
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

describe('addQuickTask tích hợp P3 (lịch hẹn, hạn chót, lặp lại)', () => {
  it('lịch hẹn có ngày + giờ + thời lượng xếp thẳng vào Lịch và kẹp giờ an toàn trong ngày', () => {
    const parsed = parseQuickAdd('Đi khám răng 9h30 thứ 6 tuần sau 45p', { today: '2026-12-01', labels: CORE_LABELS });
    const id = useStore.getState().addQuickTask(parsed);
    expect(id).toBeTruthy();
    const task = useStore.getState().data.tasks.find((t) => t.id === id);
    expect(task).toMatchObject({
      title: 'Đi khám răng',
      status: 'scheduled',
      date: '2026-12-11',
      start: 570,
      duration: 45,
    });
    expect(task?.due).toBeUndefined();
    expect(task?.dueTime).toBeUndefined();
    expect(useStore.getState().toast?.message).toContain('Đã xếp “Đi khám răng” vào');
    expect(useStore.getState().toast?.message).toContain('09:30');
    expect(appDataSchema.safeParse(useStore.getState().data).success).toBe(true);

    expect(appDataSchema.safeParse(useStore.getState().data).success).toBe(true);
  });

  it('báo giờ vượt 24:00 và lưu nguyên giờ hợp lệ trong khung 24 giờ', () => {
    const store = useStore.getState();
    const task = { title: 'Trực', date: '2026-12-01', duration: 30 };
    expect(store.addQuickTask({ ...task, start: 1430 })).toBeNull();
    expect(useStore.getState().toast?.message).toContain('24:00');
    expect(useStore.getState().data.tasks).toEqual(store.data.tasks);
    const earlyId = store.addQuickTask({ ...task, start: 300 });
    expect(useStore.getState().data.tasks.find((t) => t.id === earlyId)).toMatchObject({ start: 300, duration: 30 });
    const id = store.addQuickTask({ ...task, start: 1410 });
    expect(useStore.getState().data.tasks.find((t) => t.id === id)).toMatchObject({ start: 1410, duration: 30 });
  });

  it('hạn chót rõ ràng lưu vào Hộp việc với due, không tự xếp lên Lịch', () => {
    const parsed = parseQuickAdd('Nộp báo cáo hạn 15/12', { today: '2026-12-01', labels: CORE_LABELS });
    const id = useStore.getState().addQuickTask(parsed);
    expect(id).toBeTruthy();
    const task = useStore.getState().data.tasks.find((t) => t.id === id);
    expect(task).toMatchObject({
      title: 'Nộp báo cáo',
      status: 'inbox',
      due: '2026-12-15',
    });
    expect(task?.date).toBeUndefined();
    expect(task?.start).toBeUndefined();
    expect(useStore.getState().toast?.message).toBe('Đã thêm “Nộp báo cáo”');
    expect(appDataSchema.safeParse(useStore.getState().data).success).toBe(true);
  });

  it('lịch lặp hằng ngày tạo taskSeries + các buổi lặp cùng nhãn mới, 1 lần undo() hoàn nguyên tất cả', () => {
    const labelsBefore = useStore.getState().data.labels.length;
    const tasksBefore = useStore.getState().data.tasks.length;
    const seriesBefore = useStore.getState().data.taskSeries?.length ?? 0;

    const parsed = parseQuickAdd('Học tiếng Anh mỗi ngày 20h #ngoại-ngữ', {
      today: '2026-12-01',
      now: 9 * 60,
      labels: useStore.getState().data.labels,
    });
    const firstId = useStore.getState().addQuickTask(parsed);

    const after = useStore.getState().data;
    expect(after.labels).toHaveLength(labelsBefore + 1);
    const createdLabel = after.labels[labelsBefore];
    expect(createdLabel.name).toBe('Ngoại ngữ');
    expect(after.taskSeries).toHaveLength(seriesBefore + 1);
    const series = after.taskSeries![seriesBefore];
    expect(series).toMatchObject({
      title: 'Học tiếng Anh',
      cadence: 'daily',
      firstDate: '2026-12-01',
      start: 20 * 60,
      labelId: createdLabel.id,
    });
    expect(firstId).toBe(`${series.id}:2026-12-01`);
    const occs = after.tasks.filter((t) => t.repeatSeriesId === series.id);
    expect(occs).toHaveLength(8);
    expect(occs[0]).toMatchObject({ status: 'scheduled', date: '2026-12-01', start: 20 * 60, labelId: createdLabel.id });
    expect(useStore.getState().toast?.message).toBe('Đã tạo việc lặp “Học tiếng Anh”');
    expect(appDataSchema.safeParse(after).success).toBe(true);

    useStore.getState().undo();
    const reverted = useStore.getState().data;
    expect(reverted.labels).toHaveLength(labelsBefore);
    expect(reverted.taskSeries?.length ?? 0).toBe(seriesBefore);
    expect(reverted.tasks).toHaveLength(tasksBefore);
  });

  it('lịch lặp nhiều thứ trong tuần tạo đúng weekdays, các buổi tương ứng và undo 1 bước', () => {
    const tasksBefore = useStore.getState().data.tasks.length;
    const seriesBefore = useStore.getState().data.taskSeries?.length ?? 0;

    const parsed = parseQuickAdd('Tập yoga thứ 2, 4, 6 hằng tuần 18h', {
      today: '2026-12-01',
      now: 9 * 60,
      labels: useStore.getState().data.labels,
    });
    const firstId = useStore.getState().addQuickTask(parsed);

    const after = useStore.getState().data;
    expect(after.taskSeries).toHaveLength(seriesBefore + 1);
    const series = after.taskSeries![seriesBefore];
    expect(series).toMatchObject({
      title: 'Tập yoga',
      cadence: 'weekly',
      weekdays: [0, 2, 4],
      firstDate: '2026-12-02',
      start: 18 * 60,
      labelId: 'sk',
    });
    expect(firstId).toBe(`${series.id}:2026-12-02`);
    const occDates = after.tasks.filter((t) => t.repeatSeriesId === series.id).map((t) => t.date);
    expect(occDates).toEqual(['2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09']);
    expect(appDataSchema.safeParse(after).success).toBe(true);

    useStore.getState().undo();
    const reverted = useStore.getState().data;
    expect(reverted.taskSeries?.length ?? 0).toBe(seriesBefore);
    expect(reverted.tasks).toHaveLength(tasksBefore);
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
    expect('_unread' in parsed.data).toBe(false);
  });

  it('tolerantSeriesList giữ trường lạ trên chuỗi lặp hợp lệ (kể cả khi cắt tiêu đề dài) và không tạo _unread', () => {
    const good = { id: 's1', title: 'Học', labelId: 'hoc', duration: 60, firstDate: '2026-11-30', cadence: 'daily', skipped: [], extraSeries: 'giu-s1' };
    const long = { ...good, id: 's2', title: 'z'.repeat(400), extraSeries: 'giu-s2' };
    const parsed = appDataSchema.safeParse({
      ...emptyData(),
      taskSeries: [good, long, { id: 's3' }, 'rác'],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const assigned: AppData = parsed.data;
    expect(assigned.taskSeries?.map((s) => s.id)).toEqual(['s1', 's2']);
    expect((assigned.taskSeries?.[0] as unknown as Record<string, unknown>).extraSeries).toBe('giu-s1');
    expect(assigned.taskSeries?.[1].title).toHaveLength(300);
    expect((assigned.taskSeries?.[1] as unknown as Record<string, unknown>).extraSeries).toBe('giu-s2');
    expect('_unread' in (parsed.data as Record<string, unknown>)).toBe(false);
  });
});

describe('tương thích dữ liệu qua localStorage (P6)', () => {
  type AssertFalse<T extends false> = T;
  type HasStringIndex<T> = string extends keyof T ? true : false;
  type _CleanTypes = [
    AssertFalse<HasStringIndex<AppData>>,
    AssertFalse<HasStringIndex<Label>>,
    AssertFalse<HasStringIndex<Task>>,
    AssertFalse<HasStringIndex<Habit>>,
    AssertFalse<HasStringIndex<Goal>>,
    AssertFalse<HasStringIndex<GoalMilestone>>,
    AssertFalse<HasStringIndex<GoalTask>>,
    AssertFalse<HasStringIndex<FocusSession>>,
    AssertFalse<HasStringIndex<JournalEntry>>,
    AssertFalse<HasStringIndex<Settings>>,
    AssertFalse<HasStringIndex<NotifySettings>>,
    AssertFalse<HasStringIndex<Memory>>,
    AssertFalse<HasStringIndex<MemoryRule>>,
    AssertFalse<HasStringIndex<TaskSeries>>,
  ];

  it('rehydrate và readGuestData giữ nguyên trường lạ ở các cấp, leadMinutes lạ, glass lạ và displayName dài', async () => {
    const _typeCheck: _CleanTypes | undefined = undefined;
    expect(_typeCheck).toBeUndefined();

    const longName = 'Nguyễn Hoàng Minh Quân dài hơn 20 ký tự';
    const raw = {
      ...emptyData(),
      extraRoot: 'root-v2',
      tasks: [{ id: 't1', title: 'Việc 1', labelId: 'canhan', duration: 30, status: 'inbox', createdAt: '2026-11-29', extraTask: 'task-v2' }],
      settings: {
        glass: 'moi',
        focusGoalMinutes: 120,
        displayName: longName,
        notify: { enabled: true, leadMinutes: 60, habits: true, extraNotify: 'notify-v2' },
        extraSettings: 'settings-v2',
      },
      taskSeries: [{ id: 's1', title: 'Đọc sách', labelId: 'hoc', duration: 30, firstDate: '2026-11-29', cadence: 'daily', skipped: [], extraSeries: 'series-v2' }],
    };
    localStorage.setItem('nhip-v2', JSON.stringify({ state: { data: raw, cloudVersion: null, cloudPending: false }, version: 1 }));

    const guest = readGuestData() as unknown as Record<string, unknown>;
    expect(guest).not.toBeNull();
    expect(guest.extraRoot).toBe('root-v2');
    expect((guest.tasks as Array<Record<string, unknown>>)[0].extraTask).toBe('task-v2');
    expect((guest.settings as Record<string, unknown>).extraSettings).toBe('settings-v2');
    expect((guest.settings as Record<string, unknown>).glass).toBe('moi');
    expect((guest.settings as Record<string, unknown>).displayName).toBe(longName);
    expect(((guest.settings as Record<string, unknown>).notify as Record<string, unknown>).leadMinutes).toBe(60);
    expect(((guest.settings as Record<string, unknown>).notify as Record<string, unknown>).extraNotify).toBe('notify-v2');
    expect((guest.taskSeries as Array<Record<string, unknown>>)[0].extraSeries).toBe('series-v2');

    await useStore.persist.rehydrate();
    const loaded = useStore.getState().data as unknown as Record<string, unknown>;
    expect(loaded.extraRoot).toBe('root-v2');
    expect((loaded.tasks as Array<Record<string, unknown>>)[0].extraTask).toBe('task-v2');
    expect(((loaded.settings as Record<string, unknown>).notify as Record<string, unknown>).extraNotify).toBe('notify-v2');
    expect((loaded.taskSeries as Array<Record<string, unknown>>)[0].extraSeries).toBe('series-v2');

    useStore.getState().patchTask('t1', { title: 'Việc 1 đã sửa' }, 'Đổi tên');
    const persisted = JSON.parse(localStorage.getItem('nhip-v2') ?? '{}') as { state?: { data?: Record<string, unknown> } };
    expect(persisted.state?.data?.extraRoot).toBe('root-v2');
    expect((persisted.state?.data?.tasks as Array<Record<string, unknown>>)[0]).toMatchObject({ title: 'Việc 1 đã sửa', extraTask: 'task-v2' });
    expect(((persisted.state?.data?.settings as Record<string, unknown>).notify as Record<string, unknown>)).toMatchObject({
      leadMinutes: 60,
      extraNotify: 'notify-v2',
    });
    expect((persisted.state?.data?.taskSeries as Array<Record<string, unknown>>)[0].extraSeries).toBe('series-v2');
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
