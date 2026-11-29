import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { useAuth } from '../store/auth';
import type { BusyBlock } from './calendar';
import { supabase } from './supabase';
import { addDays, fromIso, toIso, today } from './time';

export const GOOGLE_CALENDAR_PREVIEW = import.meta.env.VITE_GOOGLE_CALENDAR_PREVIEW === 'true';
const SCOPE = 'https://www.googleapis.com/auth/calendar.freebusy';
const CONNECTED = 'nhip-google-calendar-preview';
const PENDING = 'nhip-google-calendar-pending';
const WINDOW_DAYS = 14;
const NO_BLOCKS: BusyBlock[] = [];

interface CalendarState {
  ownerId: string | null;
  blocks: BusyBlock[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  updatedAt: number | null;
}

export const useGoogleCalendar = create<CalendarState>()(() => ({
  ownerId: null,
  blocks: NO_BLOCKS,
  status: 'idle',
  error: null,
  updatedAt: null,
}));

let request: AbortController | null = null;
let pending: { ownerId: string; promise: Promise<void> } | null = null;

export function toBusyBlocks(ranges: Array<{ start: string; end: string }>, from: string, days: number): BusyBlock[] {
  const intervals = ranges.map((range) => ({ start: Date.parse(range.start), end: Date.parse(range.end) }))
    .filter(({ start, end }) => Number.isFinite(start) && Number.isFinite(end) && end > start);
  const out: BusyBlock[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const first = fromIso(date).getTime();
    const last = fromIso(addDays(date, 1)).getTime();
    const forDay = intervals.filter(({ start, end }) => start < last && end > first).map(({ start, end }) => {
      const a = new Date(Math.max(start, first));
      const b = new Date(Math.min(end, last));
      const lo = a.getHours() * 60 + a.getMinutes();
      const hi = toIso(b) !== date ? 1440 : b.getHours() * 60 + b.getMinutes() + (b.getSeconds() || b.getMilliseconds() ? 1 : 0);
      // Giờ mùa đông có thể nhảy lùi giữa một sự kiện. Giữ toàn bộ khoảng giờ trên mặt đồng hồ.
      return { start: Math.min(lo, hi), end: hi > lo ? hi : Math.min(1440, lo + 60) };
    }).sort((a, b) => a.start - b.start || a.end - b.end);
    for (const part of forDay) {
      const previous = out.at(-1);
      if (previous?.date === date && previous.start + previous.duration >= part.start) {
        previous.duration = Math.max(previous.start + previous.duration, part.end) - previous.start;
      } else if (part.end > part.start) {
        out.push({ date, start: part.start, duration: part.end - part.start });
      }
    }
  }
  return out;
}

export function googleBusyFor(ownerId: string | null, state = useGoogleCalendar.getState()): BusyBlock[] {
  return ownerId && state.ownerId === ownerId ? state.blocks : NO_BLOCKS;
}

export function currentGoogleBusy(): BusyBlock[] {
  return googleBusyFor(useAuth.getState().user?.id ?? null);
}

export function useGoogleBusy(): BusyBlock[] {
  const owner = useAuth((s) => s.user?.id ?? null);
  return useGoogleCalendar((s) => googleBusyFor(owner, s));
}

export async function connectGoogleCalendar(): Promise<string | null> {
  const userId = useAuth.getState().user?.id;
  if (!GOOGLE_CALENDAR_PREVIEW || !supabase || !userId) return 'Hãy đăng nhập Google để đọc giờ bận.';
  try {
    sessionStorage.setItem(PENDING, userId);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: SCOPE,
        redirectTo: `${window.location.origin}/lich`,
        queryParams: { prompt: 'consent select_account', include_granted_scopes: 'true' },
      },
    });
    if (error) throw error;
    return null;
  } catch {
    try { sessionStorage.removeItem(PENDING); } catch { /* lưu trữ bị chặn */ }
    return 'Chưa mở được bước cấp quyền Google Calendar.';
  }
}

export function disconnectGoogleCalendar() {
  const owner = useAuth.getState().user?.id;
  if (owner) {
    try { localStorage.removeItem(`${CONNECTED}:${owner}`); } catch { /* lưu trữ bị chặn */ }
  }
  clearCalendarSession();
}

function clearCalendarSession() {
  request?.abort();
  request = null;
  pending = null;
  try {
    sessionStorage.removeItem(CONNECTED);
    sessionStorage.removeItem(PENDING);
  } catch { /* lưu trữ bị chặn */ }
  useGoogleCalendar.setState({ ownerId: null, status: 'idle', blocks: NO_BLOCKS, error: null, updatedAt: null });
}

export function refreshGoogleCalendar(session: Session): Promise<void> {
  if (pending?.ownerId === session.user.id) return pending.promise;
  const promise = readGoogleCalendar(session).finally(() => {
    if (pending?.promise === promise) pending = null;
  });
  pending = { ownerId: session.user.id, promise };
  return promise;
}

export function refreshConnectedCalendar(): Promise<void> {
  const { session } = useAuth.getState();
  if (session && useGoogleCalendar.getState().ownerId === session.user.id) return refreshGoogleCalendar(session);
  return Promise.resolve();
}

async function readGoogleCalendar(session: Session): Promise<void> {
  if (!GOOGLE_CALENDAR_PREVIEW || session.user.id !== useAuth.getState().user?.id) return;
  const ownerId = session.user.id;
  request?.abort();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  request = controller;
  const from = today();
  const previous = useGoogleCalendar.getState();
  useGoogleCalendar.setState({ ownerId, status: 'loading', error: null,
    ...(previous.ownerId !== ownerId ? { blocks: NO_BLOCKS, updatedAt: null } : {}) });
  try {
    if (!session.provider_token) throw new Error('Kết nối lại để cấp quyền đọc giờ bận.');
    const response = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.provider_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeMin: fromIso(from).toISOString(), timeMax: fromIso(addDays(from, WINDOW_DAYS)).toISOString(), items: [{ id: 'primary' }] }),
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) throw new Error('Google chưa cấp quyền hoặc phiên đã hết hạn. Hãy kết nối lại.');
    if (!response.ok) throw new Error('Chưa đọc được giờ bận. Hãy thử lại.');
    const result = await response.json() as { calendars?: { primary?: { busy?: Array<{ start: string; end: string }>; errors?: unknown[] } } };
    const primary = result.calendars?.primary;
    if (!primary?.busy || primary.errors?.length) throw new Error('Google chưa trả về giờ bận của lịch chính.');
    const blocks = toBusyBlocks(primary.busy, from, WINDOW_DAYS);
    if (blocks.length > 500) throw new Error('Lịch có quá nhiều khung giờ để xử lý trong bản thử.');
    if (request === controller && ownerId === useAuth.getState().user?.id) {
      useGoogleCalendar.setState({ ownerId, status: 'ready', blocks, error: null, updatedAt: Date.now() });
    }
  } catch {
    if (request === controller && ownerId === useAuth.getState().user?.id) {
      const message = controller.signal.aborted ? 'Lấy giờ bận quá lâu. Bạn thử lại nhé.' : 'Chưa đọc được giờ bận. Kiểm tra quyền hoặc kết nối lại.';
      useGoogleCalendar.setState({ ownerId, status: 'error', error: message });
    }
  } finally {
    clearTimeout(timeout);
    if (request === controller) request = null;
  }
}

export function restoreGoogleCalendar(session: Session | null) {
  if (!GOOGLE_CALENDAR_PREVIEW) return;
  if (!session) {
    if (useGoogleCalendar.getState().ownerId) clearCalendarSession();
    return;
  }
  try {
    const userId = session.user.id;
    const pending = sessionStorage.getItem(PENDING);
    if (pending) {
      sessionStorage.removeItem(PENDING);
      if (pending === userId) {
        sessionStorage.setItem(CONNECTED, userId);
        try { localStorage.setItem(`${CONNECTED}:${userId}`, '1'); } catch { /* dùng kết nối trong thẻ này */ }
      }
    }
    let connected = sessionStorage.getItem(CONNECTED) === userId;
    try { connected ||= localStorage.getItem(`${CONNECTED}:${userId}`) === '1'; } catch { /* dùng kết nối trong thẻ này */ }
    if (connected && (session.provider_token || useGoogleCalendar.getState().ownerId !== userId)) {
      void refreshGoogleCalendar(session);
    } else if (!connected && useGoogleCalendar.getState().ownerId && useGoogleCalendar.getState().ownerId !== userId) {
      clearCalendarSession();
    }
  } catch { /* không giữ kết nối khi trình duyệt chặn lưu trữ */ }
}
