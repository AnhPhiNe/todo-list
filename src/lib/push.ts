import { supabase } from './supabase';
import type { Reminder } from './reminders';

/**
 * Thông báo đẩy mức B. Hợp đồng với backend:
 * - bảng public.push_subscriptions(user_id, endpoint unique, p256dh, auth, user_agent)
 * - RPC replace_push_reminders(p_items jsonb) nhận mảng {key, fire_at, title, body?, url?}
 * Tệp này không import store nào để store/auth.ts gọi được lúc đăng xuất mà không vòng lặp.
 */

export const VAPID_PUBLIC_KEY = ((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '').trim();

export function pushSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window;
}

/** Bản Service Worker đang đăng ký (không chờ vô hạn khi chưa đăng ký, ví dụ khi chạy localhost). */
export async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return (await navigator.serviceWorker.getRegistration()) ?? null;
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Đăng ký nhận đẩy và lưu vào Supabase. Trả true khi thiết bị này đã nhận được đẩy. */
export async function subscribePush(userId: string): Promise<boolean> {
  if (!supabase || !VAPID_PUBLIC_KEY || !pushSupported()) return false;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const reg = await getRegistration();
    if (!reg) return false;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }));
    const json = sub.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!json.endpoint || !p256dh || !auth) return false;
    const { error } = await supabase.from('push_subscriptions').upsert(
      { user_id: userId, endpoint: json.endpoint, p256dh, auth, user_agent: navigator.userAgent.slice(0, 250) },
      { onConflict: 'endpoint' },
    );
    return !error;
  } catch {
    return false;
  }
}

/** Hủy đăng ký ở trình duyệt và xóa hàng của endpoint này. Gọi trước khi đăng xuất để còn quyền xóa. */
export async function unsubscribePush(): Promise<void> {
  if (!pushSupported()) return;
  try {
    const reg = await getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
    await sub.unsubscribe();
  } catch {
    /* mạng lỗi: lần sau thử lại, không làm phiền người dùng */
  }
}

/** Thay toàn bộ lịch nhắc của tài khoản. Trả true khi gửi được. */
export async function pushReminders(items: readonly Reminder[]): Promise<boolean> {
  if (!supabase) return false;
  try {
    const payload = items.map((r) => ({
      key: r.key,
      fire_at: r.fire_at,
      title: r.title,
      body: r.body,
      url: r.pushUrl ?? r.url,
    }));
    const { error } = await supabase.rpc('replace_push_reminders', { p_items: payload });
    return !error;
  } catch {
    return false;
  }
}
