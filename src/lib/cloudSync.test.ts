import type { Session } from '@supabase/supabase-js';
import { useAuth } from '../store/auth';
import { getDrafts, resetDraftsFromStorage, setDraft } from '../store/journal';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';
import { importGuestData, initAuthAndSync, keepLocalVersion, reloadCloudVersion, resolveCloudReview, retryCloudSync, useCloudReview } from './cloudSync';

interface Row { data: AppData; version: number }

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  onAuth: undefined as ((event: string, session: Session | null) => void) | undefined,
  beforeWrite: undefined as (() => void) | undefined,
  /** giả lập trigger phía máy chủ: bỏ qua version client gửi, tự đặt version mới = cũ + bước này */
  serverStep: undefined as number | undefined,
  /** số ký tự app tải xuống, số lần tải cả dữ liệu và số lần chỉ hỏi phiên bản */
  net: { down: 0, full: 0, light: 0 },
  listeners: [] as { type: string; cb: (msg: unknown) => void }[],
  /** máy chủ báo có bản mới cho mọi máy đang nghe, kể cả máy vừa ghi */
  announce(uid: string) {
    const row = db.rows.get(uid);
    if (!row) return;
    db.listeners.forEach(({ type, cb }) => {
      const msg = type === 'broadcast' ? { payload: { version: row.version } } : { new: row };
      db.net.down += JSON.stringify(msg).length;
      setTimeout(() => cb(msg), 50);
    });
  },
}));

vi.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: { onAuthStateChange: (callback: typeof db.onAuth) => { db.onAuth = callback; } },
    realtime: { setAuth: async () => undefined },
    channel: () => {
      const channel = {
        on: (type: string, _filter: unknown, cb: (msg: unknown) => void) => {
          db.listeners.push({ type, cb });
          return channel;
        },
        subscribe: (cb?: (status: string) => void) => {
          cb?.('SUBSCRIBED');
          return channel;
        },
      };
      return channel;
    },
    removeChannel: async () => {
      db.listeners = [];
      return 'ok';
    },
    from: (table: string) => ({
      select: (columns = '*') => ({
        eq: (_name: string, uid: string) => ({
          maybeSingle: async () => {
            const row = table === 'user_states' ? db.rows.get(uid) : undefined;
            if (!row) return { data: null, error: null };
            const light = columns === 'version';
            const data = light ? { version: row.version } : row;
            db.net.down += JSON.stringify(data).length;
            db.net[light ? 'light' : 'full'] += 1;
            return { data, error: null };
          },
        }),
      }),
      insert: async (row: Row & { user_id: string }) => {
        db.beforeWrite?.();
        if (db.rows.has(row.user_id)) return { error: { code: '23505' } };
        db.rows.set(row.user_id, row);
        return { error: null };
      },
      update: (next: Row) => ({
        eq: (_name: string, uid: string) => ({
          eq: (_version: string, version: number) => ({
            select: () => ({
              maybeSingle: async () => {
                db.beforeWrite?.();
                if (db.rows.get(uid)?.version !== version) return { data: null, error: null };
                const stored = db.serverStep ? { ...next, version: version + db.serverStep } : next;
                db.rows.set(uid, stored);
                db.announce(uid);
                return { data: { version: stored.version }, error: null };
              },
            }),
          }),
        }),
      }),
    }),
  },
}));

const noteDate = '2026-11-27';

async function login(userId: string | null) {
  const session = userId ? ({ user: { id: userId }, access_token: 'test' } as Session) : null;
  db.onAuth?.(userId ? 'SIGNED_IN' : 'SIGNED_OUT', session);
  await vi.runAllTimersAsync();
}

function withTask(title: string): AppData {
  return {
    ...emptyData(),
    tasks: [{ id: 't1', title, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: noteDate }],
  };
}

beforeAll(() => initAuthAndSync());

beforeEach(async () => {
  vi.useFakeTimers();
  await login(null);
  localStorage.clear();
  resetDraftsFromStorage();
  db.rows.clear();
  db.beforeWrite = undefined;
  db.serverStep = undefined;
  db.net = { down: 0, full: 0, light: 0 };
  useStore.setState({ data: emptyData(), history: [], toast: null, cloudVersion: null, cloudPending: false });
});

afterEach(() => vi.useRealTimers());

it('giữ dữ liệu khách và nháp Nhật ký riêng cho mỗi tài khoản', async () => {
  useStore.setState({ data: withTask('Việc khách') });
  db.rows.set('a', { version: 1, data: withTask('Việc riêng A') });
  await login('a');
  expect(useStore.getState().data.tasks[0].title).toBe('Việc riêng A');
  setDraft(noteDate, { mood: 1, answers: ['Nháp riêng A', '', ''], free: '' });

  await login(null);
  expect(useStore.getState().data.tasks[0].title).toBe('Việc khách');
  expect(getDrafts()[noteDate]).toBeUndefined();

  await login('b');
  expect(useStore.getState().data.tasks).toEqual([]);
  expect(db.rows.has('b')).toBe(false);
  expect(getDrafts()[noteDate]).toBeUndefined();

  await login('a');
  expect(useStore.getState().data.tasks[0].title).toBe('Việc riêng A');
  expect(getDrafts()[noteDate].answers[0]).toBe('Nháp riêng A');
});

it('đổi màu nhãn lõi còn màu mặc định cũ khi nhận dữ liệu từ cloud, giữ màu người dùng tự chọn', async () => {
  const old = withTask('Việc cũ');
  old.labels = old.labels.map((l) => (l.id === 'hoc' ? { ...l, color: '#7CE3B0' } : l.id === 'viec' ? { ...l, color: '#123456' } : l));
  db.rows.set('a', { version: 1, data: old });
  await login('a');
  const labels = useStore.getState().data.labels;
  expect(labels.find((l) => l.id === 'hoc')?.color).toBe('#7fd6b8');
  expect(labels.find((l) => l.id === 'viec')?.color).toBe('#123456');
});

it('chỉ sao chép dữ liệu khách sau thao tác nhập', async () => {
  useStore.setState({ data: withTask('Việc mang sang') });
  await login('a');
  expect(db.rows.has('a')).toBe(false);
  expect(importGuestData()).toBe(true);
  await vi.runAllTimersAsync();
  expect(db.rows.get('a')?.data.tasks[0].title).toBe('Việc mang sang');
  await login(null);
  expect(useStore.getState().data.tasks[0].title).toBe('Việc mang sang');
});

it('giữ bản local khi thiết bị khác ghi trước giữa lúc đọc và ghi', async () => {
  db.rows.set('a', { version: 1, data: withTask('Việc ban đầu') });
  await login('a');
  db.beforeWrite = () => db.rows.set('a', { version: 2, data: withTask('Bản điện thoại') });
  useStore.getState().patchTask('t1', { title: 'Bản máy tính' }, 'Đổi tên');
  await vi.runAllTimersAsync();
  expect(useAuth.getState().syncState).toBe('conflict');
  expect(useStore.getState().data.tasks[0].title).toBe('Bản máy tính');
  expect(db.rows.get('a')?.data.tasks[0].title).toBe('Bản điện thoại');

  db.beforeWrite = undefined;
  await login(null);
  await login('a');
  expect(useAuth.getState().syncState).toBe('conflict');
  expect(useStore.getState().data.tasks[0].title).toBe('Bản máy tính');
  await reloadCloudVersion();
  expect(useStore.getState().data.tasks[0].title).toBe('Bản điện thoại');
  expect(useAuth.getState().syncState).toBe('synced');
});

it('gửi tiếp thay đổi xảy ra trong lúc lượt ghi trước đang chạy', async () => {
  db.rows.set('a', { version: 1, data: withTask('Việc ban đầu') });
  await login('a');
  db.beforeWrite = () => {
    db.beforeWrite = undefined;
    useStore.getState().patchTask('t1', { duration: 45 }, 'Sửa thời lượng');
  };
  useStore.getState().patchTask('t1', { title: 'Tên mới' }, 'Đổi tên');
  await vi.runAllTimersAsync();
  expect(db.rows.get('a')).toMatchObject({ version: 3, data: { tasks: [{ title: 'Tên mới', duration: 45 }] } });
  expect(useAuth.getState().syncState).toBe('synced');
});

it('tự ghép việc đổi riêng trên máy và cloud kể cả khi máy đã đóng rồi mở lại', async () => {
  const original = withTask('Việc ban đầu');
  db.rows.set('a', { version: 1, data: original });
  await login('a');
  useStore.getState().patchTask('t1', { title: 'Tên trên laptop' }, 'Đổi tên');
  // Thoát trước timer gửi, bản chờ và bản nền phải còn trong kho của A.
  await login(null);
  const remoteTask = { ...original.tasks[0], id: 't2', title: 'Việc trên điện thoại' };
  db.rows.set('a', { version: 2, data: { ...original, tasks: [...original.tasks, remoteTask] } });
  await login('a');
  expect(db.rows.get('a')?.data.tasks.map((t) => t.title)).toEqual(['Tên trên laptop', 'Việc trên điện thoại']);
  expect(useAuth.getState().syncState).toBe('synced');
  expect(useStore.getState().cloudBase).toBeNull();
});

it('chỉ yêu cầu chọn mục trùng thay đổi và giữ nguyên các mục độc lập', async () => {
  const original = withTask('Việc ban đầu');
  db.rows.set('a', { version: 1, data: original });
  await login('a');
  const other = { ...original.tasks[0], id: 'new-from-cloud', title: 'Một việc mới' };
  db.rows.set('a', { version: 2, data: { ...original, tasks: [{ ...original.tasks[0], title: 'Tên trên cloud' }, other] } });
  useStore.getState().patchTask('t1', { title: 'Tên trên máy' }, 'Đổi tên');
  await vi.runAllTimersAsync();
  const review = useCloudReview.getState().review!;
  expect(review.conflicts).toEqual([expect.objectContaining({ local: expect.stringContaining('Tên trên máy'), remote: expect.stringContaining('Tên trên cloud') })]);
  expect(await resolveCloudReview(review, new Map())).toBe('conflict');
  expect(db.rows.get('a')?.version).toBe(2);
  expect(await resolveCloudReview(review, new Map([[review.conflicts[0].key, 'local']]))).toBe('ok');
  expect(db.rows.get('a')?.data.tasks.map((t) => t.title)).toEqual(['Tên trên máy', 'Một việc mới']);
});

it('máy mới, mạng chậm: việc thêm trước khi dữ liệu về được ghép vào, không bắt chọn bản', async () => {
  const cloud = withTask('Việc trên đám mây');
  db.rows.set('a', { version: 4, data: cloud });
  const session = { user: { id: 'a' }, access_token: 'test' } as Session;
  db.onAuth?.('SIGNED_IN', session);
  vi.advanceTimersByTime(0);
  useStore.getState().addTask({ title: 'Việc mới' });
  await vi.runAllTimersAsync();
  expect(useAuth.getState().syncState).toBe('synced');
  expect(db.rows.get('a')?.data.tasks.map((t) => t.title).sort()).toEqual(['Việc mới', 'Việc trên đám mây']);
});

it('không áp lựa chọn cũ nếu cloud đã đổi thêm', async () => {
  db.rows.set('a', { version: 1, data: withTask('Ban đầu') });
  await login('a');
  db.rows.set('a', { version: 2, data: withTask('Cloud lần hai') });
  useStore.getState().patchTask('t1', { title: 'Tên trên máy' }, 'Đổi tên');
  await vi.runAllTimersAsync();
  const review = useCloudReview.getState().review!;
  db.rows.set('a', { version: 3, data: withTask('Cloud lần ba') });
  expect(await resolveCloudReview(review, new Map([[review.conflicts[0].key, 'local']]))).toBe('conflict');
  expect(db.rows.get('a')?.version).toBe(3);
  expect(useCloudReview.getState().review?.conflicts[0]?.remote).toContain('Cloud lần ba');
});

it('xác nhận lại khi mất phản hồi ghi, không tăng phiên bản lần hai', async () => {
  db.rows.set('a', { version: 1, data: withTask('Việc ban đầu') });
  await login('a');
  db.beforeWrite = () => {
    db.rows.set('a', { version: 2, data: withTask('Tên đã đổi') });
    throw new Error('timeout');
  };
  useStore.getState().patchTask('t1', { title: 'Tên đã đổi' }, 'Đổi tên');
  await vi.runAllTimersAsync();
  expect(useAuth.getState().syncState).toBe('error');
  db.beforeWrite = undefined;
  retryCloudSync();
  await vi.runAllTimersAsync();
  expect(useAuth.getState().syncState).toBe('synced');
  expect(useStore.getState().cloudPending).toBe(false);
  expect(db.rows.get('a')?.version).toBe(2);
});

it('so sánh nội dung không phụ thuộc thứ tự khóa khi mất phản hồi ghi', async () => {
  const habit = (log: Record<string, true>) => ({ id: 'h1', name: 'Đọc', labelId: 'canhan', perWeek: 3, log });
  const base = { ...withTask('Việc ban đầu'), habits: [habit({ '2026-11-26': true, '2026-11-27': true })] };
  db.rows.set('a', { version: 1, data: base });
  await login('a');
  db.beforeWrite = () => {
    // máy chủ đã lưu bản mới nhưng khóa của Nhật ký thói quen nằm thứ tự khác
    db.rows.set('a', { version: 2, data: { ...withTask('Tên đã đổi'), habits: [habit({ '2026-11-27': true, '2026-11-26': true })] } });
    throw new Error('timeout');
  };
  useStore.getState().patchTask('t1', { title: 'Tên đã đổi' }, 'Đổi tên');
  await vi.runAllTimersAsync();
  db.beforeWrite = undefined;
  retryCloudSync();
  await vi.runAllTimersAsync();
  expect(useAuth.getState().syncState).toBe('synced');
  expect(db.rows.get('a')?.version).toBe(2);
});

it('lấy phiên bản máy chủ trả về thay vì tự tính', async () => {
  db.rows.set('a', { version: 1, data: withTask('Việc ban đầu') });
  await login('a');
  db.serverStep = 5;
  useStore.getState().patchTask('t1', { title: 'Tên mới' }, 'Đổi tên');
  await vi.runAllTimersAsync();
  expect(db.rows.get('a')?.version).toBe(6);
  expect(useStore.getState().cloudVersion).toBe(6);
  expect(useAuth.getState().syncState).toBe('synced');
});

describe('dùng bản trên máy khi xung đột', () => {
  async function makeConflict() {
    db.rows.set('a', { version: 1, data: withTask('Việc ban đầu') });
    await login('a');
    db.rows.set('a', { version: 4, data: withTask('Bản điện thoại') });
    useStore.getState().patchTask('t1', { title: 'Bản máy tính' }, 'Đổi tên');
    await vi.runAllTimersAsync();
    expect(useAuth.getState().syncState).toBe('conflict');
  }

  it('ghi đè bản cloud bằng bản trên máy rồi trở lại trạng thái đã đồng bộ', async () => {
    await makeConflict();
    expect(await keepLocalVersion()).toBe('ok');
    expect(db.rows.get('a')).toMatchObject({ version: 5, data: { tasks: [{ title: 'Bản máy tính' }] } });
    expect(useStore.getState().data.tasks[0].title).toBe('Bản máy tính');
    expect(useStore.getState().cloudVersion).toBe(5);
    expect(useStore.getState().cloudPending).toBe(false);
    expect(useAuth.getState().syncState).toBe('synced');
  });

  it('dùng phiên bản máy chủ trả về khi ghi đè', async () => {
    await makeConflict();
    db.serverStep = 3;
    expect(await keepLocalVersion()).toBe('ok');
    expect(useStore.getState().cloudVersion).toBe(7);
  });

  it('cloud lại đổi giữa lúc ghi đè thì dừng, không mất bản nào', async () => {
    await makeConflict();
    db.beforeWrite = () => db.rows.set('a', { version: 9, data: withTask('Bản thứ ba') });
    expect(await keepLocalVersion()).toBe('conflict');
    expect(useAuth.getState().syncState).toBe('conflict');
    expect(db.rows.get('a')?.data.tasks[0].title).toBe('Bản thứ ba');
    expect(useStore.getState().data.tasks[0].title).toBe('Bản máy tính');
    expect(useStore.getState().cloudPending).toBe(true);
  });

  it('không làm gì khi không ở trạng thái xung đột', async () => {
    db.rows.set('a', { version: 1, data: withTask('Việc ban đầu') });
    await login('a');
    expect(await keepLocalVersion()).toBe('error');
    expect(db.rows.get('a')?.version).toBe(1);
  });
});

describe('tương thích dữ liệu (P6)', () => {
  const LONG_NAME = 'Nguyễn Hoàng Minh Quân dài hơn 20 ký tự';

  function futureAppData(taskTitle = 'Việc bản mới', overrides?: { reverseKeys?: boolean; extraTask?: string }): AppData {
    const habitLog: Record<string, true> = overrides?.reverseKeys
      ? { '2026-11-27': true, '2026-11-26': true }
      : { '2026-11-26': true, '2026-11-27': true };
    const base = {
      ...emptyData(),
      extraRoot: { schemaHint: 'v2', flag: true },
      labels: [
        ...emptyData().labels.slice(0, 1).map((l) => ({ ...l, extraLabel: 'lbl-v2' })),
        ...emptyData().labels.slice(1),
      ],
      tasks: [
        {
          id: 't1',
          title: taskTitle,
          labelId: 'canhan',
          duration: 30,
          status: 'inbox' as const,
          createdAt: noteDate,
          extraTask: overrides?.extraTask ?? 'task-v2',
        },
      ],
      habits: [{ id: 'h1', name: 'Đọc', labelId: 'canhan', perWeek: 3, log: habitLog, extraHabit: 'habit-v2' }],
      goals: [
        {
          id: 'g1',
          title: 'Học đàn',
          labelId: 'canhan',
          extraGoal: 'goal-v2',
          milestones: [
            {
              id: 'ms1',
              title: 'Chặng 1',
              extraMilestone: 'ms-v2',
              tasks: [{ id: 'gt1', title: 'Tập gam', done: false, extraGoalTask: 'gt-v2' }],
            },
          ],
        },
      ],
      focus: [{ id: 'f1', date: noteDate, start: 540, minutes: 25, title: 'Tập trung', labelId: 'canhan', extraFocus: 'focus-v2' }],
      journal: [{ date: noteDate, mood: 3, answers: ['Tốt'], free: 'Ổn', extraJournal: 'journal-v2' }],
      settings: {
        glass: 'moi',
        focusGoalMinutes: 120,
        displayName: LONG_NAME,
        notify: { enabled: true, leadMinutes: 60, habits: true, extraNotify: 'notify-v2' },
        extraSettings: 'settings-v2',
      },
      memories: [
        {
          id: 'mem1',
          text: 'Không xếp sau 21h',
          kind: 'rule' as const,
          createdAt: noteDate,
          rule: { type: 'no_after' as const, end: 21 * 60, extraRule: 'rule-v2' },
          extraMemory: 'mem-v2',
        },
      ],
      taskSeries: [
        {
          id: 's1',
          title: 'Ôn bài',
          labelId: 'hoc',
          duration: 45,
          firstDate: noteDate,
          cadence: 'daily' as const,
          skipped: [],
          extraSeries: 'series-v2',
        },
      ],
    };
    if (overrides?.reverseKeys) {
      return Object.fromEntries(Object.entries(base).reverse()) as unknown as AppData;
    }
    return base as unknown as AppData;
  }

  function expectAllExtrasPreserved(data: unknown, expectedTitle: string) {
    const d = data as Record<string, unknown>;
    expect(d.extraRoot).toEqual({ schemaHint: 'v2', flag: true });
    expect((d.labels as Array<Record<string, unknown>>)[0].extraLabel).toBe('lbl-v2');
    expect((d.tasks as Array<Record<string, unknown>>)[0]).toMatchObject({ title: expectedTitle, extraTask: 'task-v2' });
    expect((d.habits as Array<Record<string, unknown>>)[0].extraHabit).toBe('habit-v2');
    const goal = (d.goals as Array<Record<string, unknown>>)[0];
    expect(goal.extraGoal).toBe('goal-v2');
    const milestone = (goal.milestones as Array<Record<string, unknown>>)[0];
    expect(milestone.extraMilestone).toBe('ms-v2');
    expect((milestone.tasks as Array<Record<string, unknown>>)[0].extraGoalTask).toBe('gt-v2');
    expect((d.focus as Array<Record<string, unknown>>)[0].extraFocus).toBe('focus-v2');
    expect((d.journal as Array<Record<string, unknown>>)[0].extraJournal).toBe('journal-v2');
    const settings = d.settings as Record<string, unknown>;
    expect(settings.glass).toBe('moi');
    expect(settings.displayName).toBe(LONG_NAME);
    expect(settings.extraSettings).toBe('settings-v2');
    expect(settings.notify).toMatchObject({ enabled: true, leadMinutes: 60, habits: true, extraNotify: 'notify-v2' });
    const memory = (d.memories as Array<Record<string, unknown>>)[0];
    expect(memory.extraMemory).toBe('mem-v2');
    expect((memory.rule as Record<string, unknown>).extraRule).toBe('rule-v2');
    expect((d.taskSeries as Array<Record<string, unknown>>)[0].extraSeries).toBe('series-v2');
  }

  it('pull, sửa và push giữ nguyên trường lạ ở mọi cấp dữ liệu, leadMinutes=60, glass lạ và displayName > 20 ký tự', async () => {
    db.rows.set('a', { version: 1, data: futureAppData() });
    await login('a');
    expectAllExtrasPreserved(useStore.getState().data, 'Việc bản mới');

    useStore.getState().patchTask('t1', { title: 'Việc đã sửa' }, 'Đổi tên');
    await vi.runAllTimersAsync();

    expect(useAuth.getState().syncState).toBe('synced');
    expect(db.rows.get('a')?.version).toBe(2);
    expectAllExtrasPreserved(db.rows.get('a')?.data, 'Việc đã sửa');
  });

  it('nhánh canonical khi mất phản hồi ghi khớp được cả trường lạ ở mọi cấp và không tạo xung đột giả', async () => {
    db.rows.set('a', { version: 1, data: futureAppData() });
    await login('a');

    db.beforeWrite = () => {
      db.rows.set('a', { version: 2, data: futureAppData('Việc đã sửa', { reverseKeys: true }) });
      throw new Error('timeout');
    };
    useStore.getState().patchTask('t1', { title: 'Việc đã sửa' }, 'Đổi tên');
    await vi.runAllTimersAsync();
    expect(useAuth.getState().syncState).toBe('error');

    db.beforeWrite = undefined;
    retryCloudSync();
    await vi.runAllTimersAsync();

    expect(useAuth.getState().syncState).toBe('synced');
    expect(useStore.getState().cloudPending).toBe(false);
    expect(db.rows.get('a')?.version).toBe(2);
    expectAllExtrasPreserved(useStore.getState().data, 'Việc đã sửa');
    expectAllExtrasPreserved(db.rows.get('a')?.data, 'Việc đã sửa');
  });

  it('nhánh canonical phát hiện xung đột khi máy chủ đổi giá trị trường lạ', async () => {
    db.rows.set('a', { version: 1, data: futureAppData() });
    await login('a');

    db.beforeWrite = () => {
      db.rows.set('a', { version: 2, data: futureAppData('Việc đã sửa', { extraTask: 'task-v3' }) });
      throw new Error('timeout');
    };
    useStore.getState().patchTask('t1', { title: 'Việc đã sửa' }, 'Đổi tên');
    await vi.runAllTimersAsync();
    expect(useAuth.getState().syncState).toBe('error');

    db.beforeWrite = undefined;
    retryCloudSync();
    await vi.runAllTimersAsync();

    expect(useAuth.getState().syncState).toBe('conflict');
  });
});

describe('lượng dữ liệu tải xuống', () => {
  const many = (n: number): AppData => ({
    ...emptyData(),
    tasks: Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, title: `Việc số ${i + 1}`, labelId: 'canhan', duration: 30, status: 'inbox' as const, createdAt: noteDate })),
  });
  const start = async () => {
    db.rows.set('a', { version: 1, data: many(300) });
    await login('a');
    db.net = { down: 0, full: 0, light: 0 };
  };

  it('sửa một việc thì chỉ gửi lên, không tải lại cả dữ liệu', async () => {
    await start();
    for (let i = 1; i <= 10; i++) {
      useStore.getState().patchTask(`t${i}`, { title: `Tên mới ${i}` }, 'Đổi tên');
      await vi.runAllTimersAsync();
    }
    expect(db.rows.get('a')?.version).toBe(11);
    expect(useAuth.getState().syncState).toBe('synced');
    expect(db.net.full).toBe(0);
    expect(db.net.down).toBeLessThan(2000);
  });

  it('quay lại app khi không có gì đổi thì chỉ hỏi phiên bản', async () => {
    await start();
    retryCloudSync();
    await vi.runAllTimersAsync();
    expect(db.net).toMatchObject({ full: 0, light: 1 });
    expect(useAuth.getState().syncState).toBe('synced');
  });

  it('máy khác vừa sửa thì tải về đúng một lần', async () => {
    await start();
    db.rows.set('a', { version: 2, data: withTask('Sửa trên điện thoại') });
    db.announce('a');
    await vi.runAllTimersAsync();
    expect(useStore.getState().data.tasks.map((t) => t.title)).toEqual(['Sửa trên điện thoại']);
    expect(db.net.full).toBe(1);
  });

  it('lỡ tín hiệu của máy khác: ghi bị từ chối thì tải bản mới về ghép, không mất bên nào', async () => {
    db.rows.set('a', { version: 1, data: withTask('Ban đầu') });
    await login('a');
    const other = { ...withTask('').tasks[0], id: 't2', title: 'Thêm trên điện thoại' };
    db.rows.set('a', { version: 2, data: { ...withTask('Ban đầu'), tasks: [...withTask('Ban đầu').tasks, other] } });
    db.net.full = 0;
    useStore.getState().patchTask('t1', { title: 'Sửa trên máy tính' }, 'Đổi tên');
    await vi.runAllTimersAsync();
    expect(db.rows.get('a')).toMatchObject({ version: 3 });
    expect(db.rows.get('a')?.data.tasks.map((t) => t.title)).toEqual(['Sửa trên máy tính', 'Thêm trên điện thoại']);
    expect(useStore.getState().data.tasks).toHaveLength(2);
    expect(useAuth.getState().syncState).toBe('synced');
    expect(db.net.full).toBe(1);
  });

  it('máy chủ báo phiên bản cao hơn bản đang có (hàng bị tạo lại) thì không tải lặp vô hạn', async () => {
    await start();
    db.rows.set('a', { version: 1, data: withTask('Tạo lại') });
    db.listeners.forEach(({ cb }) => cb({ payload: { version: 40 } }));
    await vi.runAllTimersAsync();
    expect(db.net.full).toBe(1);
    expect(useAuth.getState().syncState).toBe('synced');
  });

  it('đăng xuất rồi thì tín hiệu của tài khoản cũ không làm gì', async () => {
    await start();
    const old = [...db.listeners];
    await login(null);
    db.net = { down: 0, full: 0, light: 0 };
    old.forEach(({ cb }) => cb({ payload: { version: 9 } }));
    await vi.runAllTimersAsync();
    expect(db.net).toEqual({ down: 0, full: 0, light: 0 });
    expect(useStore.getState().data.tasks).toEqual([]);
  });

  it.each([1, 2, 3, 4, 5, 6])('hai máy sửa xen kẽ, tín hiệu lúc có lúc mất: không việc nào mất (lần %i)', async (seed) => {
    let x = seed * 7919;
    const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    db.rows.set('a', { version: 1, data: withTask('Gốc') });
    await login('a');
    const phone = (n: number) => {
      const row = db.rows.get('a')!;
      const task = { ...withTask('').tasks[0], id: `p${n}`, title: `Điện thoại ${n}` };
      db.rows.set('a', { version: row.version + 1, data: { ...row.data, tasks: [...row.data.tasks, task] } });
      if (rnd() < 0.5) db.announce('a');
    };
    const want = ['Gốc'];
    for (let i = 0; i < 60; i++) {
      const k = rnd();
      if (k < 0.4) {
        useStore.getState().addTask({ title: `Máy tính ${i}` });
        want.push(`Máy tính ${i}`);
      } else if (k < 0.75) {
        want.push(`Điện thoại ${i}`);
        // có khi chen đúng giữa lúc đọc và lúc ghi
        if (rnd() < 0.4 && useStore.getState().cloudPending) db.beforeWrite = () => { db.beforeWrite = undefined; phone(i); };
        else phone(i);
      } else if (k < 0.85) retryCloudSync();
      await vi.advanceTimersByTimeAsync(Math.floor(rnd() * 1500));
      if (db.beforeWrite) { const run = db.beforeWrite; run(); }
    }
    retryCloudSync();
    await vi.runAllTimersAsync();
    const titles = (d: AppData) => d.tasks.map((t) => t.title).sort();
    expect(titles(db.rows.get('a')!.data)).toEqual(want.sort());
    expect(titles(useStore.getState().data)).toEqual(want);
    expect(useAuth.getState().syncState).toBe('synced');
    expect(useStore.getState().cloudPending).toBe(false);
  });

  it('sửa đúng lúc đang hỏi phiên bản thì thay đổi vẫn được gửi', async () => {
    await start();
    retryCloudSync();
    vi.advanceTimersByTime(0);
    useStore.getState().patchTask('t1', { title: 'Sửa giữa chừng' }, 'Đổi tên');
    await vi.runAllTimersAsync();
    expect(db.rows.get('a')?.data.tasks[0].title).toBe('Sửa giữa chừng');
    expect(useStore.getState().cloudPending).toBe(false);
  });
});
