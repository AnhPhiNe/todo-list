import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim();
const SUPABASE_KEY = ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? '').trim();

/** True khi bản build đã gắn URL và publishable key của Supabase. */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** Client Supabase dùng chung toàn app; null khi chạy local/test không có cấu hình Supabase. */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

const DEVICE_KEY = 'nhip-device-id';

/** Mã thiết bị ngẫu nhiên lưu bền ở trình duyệt (chỉ dùng dạng hash ở server để chống farm acc). */
export function getDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing && existing.length >= 16) return existing;
    const fresh =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(DEVICE_KEY, fresh);
    return fresh;
  } catch {
    return '';
  }
}

/** Nhận diện trình duyệt nhúng trong app (Threads, Instagram, Facebook, Zalo, Line) nơi Google OAuth thường bị chặn 403. */
export function isInAppBrowser(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return /(FBAN|FBAV|Instagram|Barcelona|Threads|Zalo|TikTok|musical_ly|Bytedance|Line\/|MicroMessenger|; wv\))/i.test(ua);
}

export type FeedbackKind = 'bug' | 'idea' | 'feeling';

export interface FeedbackPayload {
  kind: FeedbackKind;
  mood: number | null;
  message: string;
  contact?: string;
  page?: string;
  viewport?: 'desktop' | 'mobile';
  userId?: string | null;
}

const LOCAL_FB_KEY = 'nhip-local-feedback';

/** Gửi góp ý lên bảng public.feedback của Supabase (hoặc lưu tạm cục bộ khi chạy local chưa gắn Supabase). */
export async function submitFeedback(payload: FeedbackPayload): Promise<{ ok: boolean; error?: string; localOnly?: boolean }> {
  const cleanMsg = payload.message.trim();
  if (cleanMsg.length < 3) return { ok: false, error: 'Bạn viết thêm vài chữ giúp Nhịp hiểu rõ hơn nhé.' };

  const row = {
    user_id: payload.userId ?? null,
    kind: payload.kind,
    mood: payload.mood,
    message: cleanMsg.slice(0, 2000),
    contact: payload.contact?.trim() ? payload.contact.trim().slice(0, 160) : null,
    page: payload.page ? payload.page.slice(0, 120) : null,
    viewport: payload.viewport ?? null,
  };

  if (!supabase) {
    try {
      const prev = JSON.parse(localStorage.getItem(LOCAL_FB_KEY) || '[]') as unknown[];
      localStorage.setItem(LOCAL_FB_KEY, JSON.stringify([...prev.slice(-19), { ...row, ts: new Date().toISOString() }]));
    } catch {
      /* bỏ qua */
    }
    return { ok: true, localOnly: true };
  }

  if (!payload.userId) return { ok: false, error: 'Hãy đăng nhập Google để gửi góp ý cho bản beta.' };
  const { data, error } = await supabase.rpc('submit_beta_feedback', {
    p_kind: row.kind,
    p_mood: row.mood,
    p_message: row.message,
    p_contact: row.contact,
    p_page: row.page,
    p_viewport: row.viewport,
  });
  if (error) {
    return { ok: false, error: 'Chưa gửi được lúc này, bạn thử lại sau giây lát nhé.' };
  }
  if (data !== true) return { ok: false, error: 'Bạn đã gửi góp ý gần đây. Hãy thử lại sau.' };
  return { ok: true };
}
