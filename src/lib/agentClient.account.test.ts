import type { Session } from '@supabase/supabase-js';
import { useAuth } from '../store/auth';
import { chat, deleteAccount } from './agentClient';
import type { AgentSnapshot } from './agentSnapshot';

afterEach(() => {
  vi.unstubAllGlobals();
  useAuth.getState().setSession(null);
});

it('xóa tài khoản: gọi /agent/account/delete với Bearer token của phiên', async () => {
  useAuth.getState().setSession({ user: { id: 'u1' }, access_token: 'jwt-test' } as Session);
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  expect(await deleteAccount()).toEqual({ ok: true });
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toMatch(/\/agent\/account\/delete$/);
  expect(init.method).toBe('POST');
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-test');
});

it('xóa tài khoản: không gọi máy chủ khi chưa đăng nhập, báo lỗi khi máy chủ từ chối hoặc mất mạng', async () => {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: 'Chưa xóa được.' }, { status: 500 }));
  vi.stubGlobal('fetch', fetchMock);
  expect((await deleteAccount()).ok).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();

  useAuth.getState().setSession({ user: { id: 'u1' }, access_token: 'jwt-test' } as Session);
  expect(await deleteAccount()).toEqual({ ok: false, error: 'Chưa xóa được.' });
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
  const offline = await deleteAccount();
  expect(offline.ok).toBe(false);
  expect(offline.error).toContain('chưa bị xóa');
});

it('lý do từ chối hết suất người dùng mới có câu thân thiện khi máy chủ không kèm lời giải thích', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'trial_full' }, { status: 429 })));
  const events = [];
  for await (const ev of chat('Xếp lịch', [], {} as AgentSnapshot, 'req1')) events.push(ev);
  expect(events).toMatchObject([{ type: 'error', code: 'trial_full', message: expect.stringContaining('nhận đủ người dùng mới') }]);
});

it('nơi đặt máy chủ báo lỗi (Quota exceeded): không đưa câu tiếng Anh cho người dùng, nói rõ lượt còn nguyên', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Quota exceeded', code: 'FORBIDDEN' }, { status: 403 })));
  const events = [];
  for await (const ev of chat('Xếp lịch', [], {} as AgentSnapshot, 'req1')) events.push(ev);
  expect(events).toMatchObject([{ type: 'error', message: expect.stringContaining('Lượt của bạn vẫn còn nguyên') }]);
});
