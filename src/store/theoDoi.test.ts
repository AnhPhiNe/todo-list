import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn(async (_ham: string, _so: Record<string, unknown>): Promise<{ error: unknown }> => ({ error: null })));
vi.mock('../lib/supabase', async (goc) => ({ ...(await goc<object>()), supabase: { rpc } }));
vi.mock('./workspace', async (goc) => ({ ...(await goc<object>()), workspaceAccount: () => 'u1' }));
import { today } from '../lib/time';
import { seedData } from './seed';

const N = today();
const viec = (id: string, them: object) => ({ id, title: 'Khám bệnh', labelId: 'canhan', duration: 30, status: 'done', createdAt: N, doneAt: N, ...them });

describe('theo dõi việc dùng app', () => {
  let m: typeof import('./theoDoi');
  beforeEach(async () => {
    rpc.mockClear();
    vi.resetModules();
    m = await import('./theoDoi');
    const { useAuth: a } = await import('./auth');
    const { useStore: s } = await import('./store');
    a.setState({ user: { id: 'u1' } as never });
    s.setState({ data: { ...seedData(N), habits: [], tasks: [viec('a', {}), viec('b', { doneAt: '2020-01-01' }), viec('c', { status: 'inbox', doneAt: undefined })], focus: [{ id: 'f', date: N, minutes: 25, title: 'Khám bệnh' }] } as never });
  });

  it('gửi số đếm và tên trang, không có tên việc hay mã phòng', async () => {
    m.ghiTrang('/phong/ab12cd34ef56');
    m.ghiTrang('/lich?ngay=2026-12-24');
    m.ghiTrang('/');
    await m.guiTheoDoi();
    expect(rpc.mock.calls).toEqual([['track_usage', { p_app: 'web', p_open: true, p_tasks: 1, p_focus: 25, p_habits: 0, p_pages: ['hom-nay', 'lich', 'phong'] }]]);
    expect(JSON.stringify(rpc.mock.calls)).not.toMatch(/Khám|ab12/);
  });

  it('không đổi gì thì không gửi lại; đổi trang thì gửi nhưng không tính thêm lần mở', async () => {
    await m.guiTheoDoi();
    await m.guiTheoDoi();
    expect(rpc).toHaveBeenCalledTimes(1);
    m.ghiTrang('/muc-tieu');
    await m.guiTheoDoi();
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_open: false, p_pages: ['muc-tieu'] });
  });

  it('chưa đăng nhập hoặc máy chủ chưa có hàm thì im lặng', async () => {
    const { useAuth: a } = await import('./auth');
    a.setState({ user: null });
    await m.guiTheoDoi();
    expect(rpc).not.toHaveBeenCalled();
    a.setState({ user: { id: 'u1' } as never });
    rpc.mockResolvedValueOnce({ error: { code: 'PGRST202' } });
    await m.guiTheoDoi();
    m.ghiTrang('/lich');
    await m.guiTheoDoi();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
