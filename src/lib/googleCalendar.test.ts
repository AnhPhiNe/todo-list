import type { Session } from '@supabase/supabase-js';
import { useAuth } from '../store/auth';
import { autoPlan } from './autoplan';

vi.stubEnv('VITE_GOOGLE_CALENDAR_PREVIEW', 'true');
const { disconnectGoogleCalendar, googleBusyFor, refreshGoogleCalendar, toBusyBlocks } = await import('./googleCalendar');

afterEach(() => {
  disconnectGoogleCalendar();
  useAuth.getState().setSession(null);
  vi.unstubAllGlobals();
});

it('tách khung bận qua nửa đêm và gộp giờ trùng theo giờ địa phương', () => {
  const blocks = toBusyBlocks([
    { start: new Date(2026, 10, 27, 23, 30).toISOString(), end: new Date(2026, 10, 28, 0, 45).toISOString() },
    { start: new Date(2026, 10, 28, 0, 30).toISOString(), end: new Date(2026, 10, 28, 1).toISOString() },
  ], '2026-11-27', 2);
  expect(blocks).toEqual([{ date: '2026-11-27', start: 1410, duration: 30 }, { date: '2026-11-28', start: 0, duration: 60 }]);
});

it('đọc lịch chính bằng quyền Google và giữ giờ bận theo đúng tài khoản', async () => {
  const session = { user: { id: 'calendar-owner' }, provider_token: 'preview-test-token' } as Session;
  useAuth.getState().setSession(session);
  const base = new Date();
  base.setHours(9, 0, 0, 0);
  const until = new Date(base.getTime() + 30 * 60000);
  const fetchBusy = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ calendars: { primary: { busy: [{ start: base.toISOString(), end: until.toISOString() }] } } }),
  );
  vi.stubGlobal('fetch', fetchBusy);
  await refreshGoogleCalendar(session);
  expect(fetchBusy.mock.calls[0][0]).toBe('https://www.googleapis.com/calendar/v3/freeBusy');
  expect(JSON.parse(String(fetchBusy.mock.calls[0][1].body)).items).toEqual([{ id: 'primary' }]);
  expect(googleBusyFor('calendar-owner')).toMatchObject([{ start: 540, duration: 30 }]);
  expect(googleBusyFor('another-user')).toEqual([]);
  disconnectGoogleCalendar();
  expect(googleBusyFor('calendar-owner')).toEqual([]);
});

it('hỏi giờ bận 14 ngày, khớp tầm lập kế hoạch của Trợ lý', async () => {
  const session = { user: { id: 'calendar-owner' }, provider_token: 'preview-test-token' } as Session;
  useAuth.getState().setSession(session);
  const far = new Date();
  far.setDate(far.getDate() + 12);
  far.setHours(10, 0, 0, 0);
  const fetchBusy = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ calendars: { primary: { busy: [{ start: far.toISOString(), end: new Date(far.getTime() + 3600000).toISOString() }] } } }),
  );
  vi.stubGlobal('fetch', fetchBusy);
  await refreshGoogleCalendar(session);
  const body = JSON.parse(String(fetchBusy.mock.calls[0][1].body)) as { timeMin: string; timeMax: string };
  expect((Date.parse(body.timeMax) - Date.parse(body.timeMin)) / 86400000).toBeCloseTo(14, 1);
  expect(googleBusyFor('calendar-owner')).toMatchObject([{ start: 600, duration: 60 }]);
});

it('xếp nhanh tránh giờ bận thay vì tạo một việc Google có thể sửa', () => {
  const date = '2026-11-27';
  const result = autoPlan([{ id: 't', title: 'Ôn đề', labelId: 'hoc', duration: 15, status: 'inbox', createdAt: date }], [], {
    today: date, now: 530, busy: [{ date, start: 540, duration: 60 }],
  });
  // 09:00–10:00 đã bận; đề xuất tự động ưu tiên nghỉ 15 phút khi ngày còn chỗ.
  expect(result.patches.get('t')).toMatchObject({ date, start: 615 });
  expect(result.patches.size).toBe(1);
});
