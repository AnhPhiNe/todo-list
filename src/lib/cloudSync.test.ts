import type { Session } from '@supabase/supabase-js';
import { useAuth } from '../store/auth';
import { getDrafts, resetDraftsFromStorage, setDraft } from '../store/journal';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';
import { importGuestData, initAuthAndSync, keepLocalVersion, reloadCloudVersion, retryCloudSync } from './cloudSync';

interface Row { data: AppData; version: number }

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  onAuth: undefined as ((event: string, session: Session | null) => void) | undefined,
  beforeWrite: undefined as (() => void) | undefined,
  /** giả lập trigger phía máy chủ: bỏ qua version client gửi, tự đặt version mới = cũ + bước này */
  serverStep: undefined as number | undefined,
}));

vi.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: { onAuthStateChange: (callback: typeof db.onAuth) => { db.onAuth = callback; } },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: async () => 'ok',
    from: (table: string) => ({
      select: () => ({
        eq: (_name: string, uid: string) => ({
          maybeSingle: async () => ({ data: table === 'user_states' ? db.rows.get(uid) ?? null : null, error: null }),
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
