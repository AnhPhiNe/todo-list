import { useEffect, useRef, useState } from 'react';
import { notifyPermission, showLocalNotification, usePushState } from '../lib/notify';
import { applyPwaUpdate, usePwa } from '../lib/pwa';
import { pushReminders, subscribePush, unsubscribePush, VAPID_PUBLIC_KEY } from '../lib/push';
import { computeReminders, dueReminders, notifyOf } from '../lib/reminders';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';

/** Nhắc đến hạn muộn quá khoảng này thì thôi, không báo lại việc đã qua lâu. */
const LATE_WINDOW_MS = 5 * 60000;
const SYNC_DEBOUNCE_MS = 5000;

/**
 * Bộ nhắc việc và thói quen, không vẽ gì.
 * - Mức B (đã đăng nhập, bật thông báo, có khóa VAPID): đăng ký đẩy rồi đồng bộ lịch nhắc 7 ngày lên máy chủ.
 * - Mức A (mọi người, kể cả khách): hẹn giờ ngay trong app. Im khi mức B đang chạy để không báo đôi.
 */
export function ReminderEngine() {
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const series = useStore((s) => s.data.taskSeries);
  const rawNotify = useStore((s) => s.data.settings.notify);
  const userId = useAuth((s) => s.user?.id ?? null);
  // đã kéo dữ liệu đám mây ít nhất một lần và không đang xung đột: dữ liệu trên máy đủ tin để thay lịch nhắc của tài khoản
  const cloudReady = useAuth((s) => s.lastSyncedAt !== null && s.syncState !== 'conflict');
  const pushActive = usePushState((s) => s.active);
  const setPushActive = usePushState((s) => s.set);
  const enabled = rawNotify?.enabled === true;
  const [perm, setPerm] = useState(notifyPermission);
  const fired = useRef(new Set<string>());
  const sentSig = useRef('');
  const firstSync = useRef(true);

  // quyền có thể đổi trong cài đặt trình duyệt khi người dùng ở tab khác
  useEffect(() => {
    const refresh = () => setPerm(notifyPermission());
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  // mức B: đăng ký hoặc hủy đẩy của thiết bị này
  useEffect(() => {
    if (!userId || !VAPID_PUBLIC_KEY) {
      setPushActive(false);
      return;
    }
    if (!enabled || perm !== 'granted') {
      setPushActive(false);
      if (!enabled) void unsubscribePush();
      return;
    }
    let cancelled = false;
    void subscribePush(userId).then((ok) => {
      if (!cancelled) setPushActive(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, enabled, perm, setPushActive]);

  // mức B: đồng bộ lịch nhắc lên máy chủ (khi mở app ngay, sau đó gộp thay đổi trong 5 giây).
  // Mọi thiết bị đã đăng nhập đều gửi, kể cả máy không nhận đẩy: việc sửa trên laptop vẫn đến được điện thoại.
  useEffect(() => {
    if (!userId || !VAPID_PUBLIC_KEY || !enabled || !cloudReady) {
      firstSync.current = true;
      sentSig.current = '';
      return;
    }
    const send = async () => {
      const data = useStore.getState().data;
      const now = new Date();
      const items = computeReminders(data, now, notifyOf(data));
      const sig = JSON.stringify(items);
      if (sig === sentSig.current) return;
      if (await pushReminders(items)) sentSig.current = sig;
      // thất bại (mạng): lần đổi dữ liệu hoặc lần mở app sau sẽ gửi lại
    };
    const id = window.setTimeout(() => void send(), firstSync.current ? 0 : SYNC_DEBOUNCE_MS);
    firstSync.current = false;
    return () => window.clearTimeout(id);
  }, [userId, enabled, cloudReady, tasks, habits, series, rawNotify]);

  // mức A: hẹn giờ trong app
  useEffect(() => {
    if (!enabled || perm !== 'granted' || pushActive) return;
    let timer: number | undefined;
    const run = () => {
      window.clearTimeout(timer);
      const nowMs = Date.now();
      const data = useStore.getState().data;
      const list = computeReminders(data, new Date(nowMs), notifyOf(data), nowMs - LATE_WINDOW_MS);
      for (const r of dueReminders(list, nowMs, fired.current, LATE_WINDOW_MS)) {
        fired.current.add(r.key);
        void showLocalNotification({ title: r.title, body: r.body, url: r.url, tag: r.key });
      }
      const next = list.find((r) => Date.parse(r.fire_at) > nowMs);
      const wait = next ? Date.parse(next.fire_at) - nowMs + 250 : 3600000;
      timer = window.setTimeout(run, Math.min(Math.max(wait, 1000), 3600000));
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, perm, pushActive, tasks, habits, series, rawNotify]);

  return null;
}

/** Thanh báo "Có bản mới — Tải lại" khi Service Worker mới đang chờ. */
export function PwaUpdateBanner() {
  const waiting = usePwa((s) => s.waiting);
  if (!waiting) return null;
  return (
    <div className="pwa-update" role="status" aria-live="polite">
      <span>Có bản mới —</span>
      <button type="button" onClick={applyPwaUpdate}>Tải lại</button>
    </div>
  );
}
