import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { flyToToday } from '../lib/feedback';
import { notifyPermission, showLocalNotification, usePushState } from '../lib/notify';
import { applyPwaUpdate, usePwa } from '../lib/pwa';
import { pushReminders, subscribePush, unsubscribePush, VAPID_PUBLIC_KEY } from '../lib/push';
import { computeReminders, dueReminders, noticePayloadForReminder, notificationText, notifyOf, type Reminder } from '../lib/reminders';
import { today } from '../lib/time';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';

/** Nhắc đến hạn muộn quá khoảng này thì thôi, không báo lại việc đã qua lâu. */
const LATE_WINDOW_MS = 5 * 60000;
const SYNC_DEBOUNCE_MS = 5000;
const AUTO_DISMISS_MS = 45000;

interface LiveReminderState {
  items: Reminder[];
  push: (item: Reminder) => void;
  dismiss: (key: string) => void;
  clear: () => void;
}

const snoozeTimers = new Map<string, number>();

/** Hàng đợi thẻ nhắc việc nổi ngay trong ứng dụng (hiển thị tối đa 2 thẻ cùng lúc, thẻ mới lên trên). */
export const useLiveReminders = create<LiveReminderState>()((set) => ({
  items: [],
  push: (item) =>
    set((s) => {
      const isPreview = item.key.includes(':preview:');
      const isDigest = item.kind === 'digest' || item.key.startsWith('digest:');
      const filtered = s.items.filter((x) =>
        isPreview
          ? !x.key.includes(':preview:')
          : isDigest
            ? x.kind !== 'digest' && !x.key.startsWith('digest:')
            : x.key !== item.key,
      );
      return { items: [item, ...filtered].slice(0, 2) };
    }),
  dismiss: (key) => set((s) => ({ items: s.items.filter((x) => x.key !== key) })),
  clear: () => set({ items: [] }),
}));

export function snoozeLiveReminder(item: Reminder, minutes: number): void {
  useLiveReminders.getState().dismiss(item.key);
  const baseKey = item.key.split(':snooze:')[0];
  const prevTimer = snoozeTimers.get(baseKey);
  if (prevTimer !== undefined) window.clearTimeout(prevTimer);

  useStore.getState().say(`Sẽ nhắc lại “${item.title}” sau ${minutes} phút`);
  const timerId = window.setTimeout(() => {
    snoozeTimers.delete(baseKey);
    const data = useStore.getState().data;
    if (item.taskId) {
      const cur = data.tasks.find((t) => t.id === item.taskId);
      if (!cur || cur.status === 'done') return;
    }
    if (item.habitId) {
      const d = item.date ?? today();
      const curH = data.habits.find((h) => h.id === item.habitId);
      if (!curH || curH.log[d]) return;
    }
    const nextItem: Reminder = {
      ...item,
      key: `${baseKey}:snooze:${Date.now()}`,
      body: item.body.startsWith('Nhắc lại · ') ? item.body : `Nhắc lại · ${item.body}`,
    };
    useLiveReminders.getState().push(nextItem);
    if (notifyPermission() === 'granted' && notifyOf(data).enabled) {
      void showLocalNotification(noticePayloadForReminder(nextItem));
    }
  }, minutes * 60000);
  snoozeTimers.set(baseKey, timerId);
}

/** Xóa các thẻ nhắc việc đang nổi và hủy mọi lịch hẹn nhắc lại khi đổi hoặc đăng xuất tài khoản. */
export function resetLiveReminders(): void {
  useLiveReminders.getState().clear();
  for (const id of snoozeTimers.values()) window.clearTimeout(id);
  snoozeTimers.clear();
}

function BotanicalGlyph({ kind, color }: { kind: 'task' | 'habit' | 'digest'; color: string }) {
  if (kind === 'habit') {
    return (
      <svg viewBox="0 0 36 36" className="lrem-svg" aria-hidden="true">
        <ellipse cx="18" cy="29" rx="9" ry="2.6" fill="rgba(124,227,176,0.28)" />
        <path d="M18 28V16" stroke="#7CE3B0" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M18 18C14 14 9 15 8 19.5C12 21.5 16.5 20.5 18 18Z" fill="#7CE3B0" />
        <path d="M18 16.5C21.5 11.5 27.5 12.2 28.5 17.2C24.2 19.8 19.8 19 18 16.5Z" fill="#A9F3CE" />
        <path d="M25.5 7.5L26.6 10.1L29.2 11.2L26.6 12.3L25.5 14.9L24.4 12.3L21.8 11.2L24.4 10.1Z" fill="#FFD2A1" />
      </svg>
    );
  }
  if (kind === 'digest') {
    return (
      <svg viewBox="0 0 36 36" className="lrem-svg" aria-hidden="true">
        <circle cx="18" cy="16.5" r="7.5" fill="#FFD2A1" />
        <circle cx="18" cy="16.5" r="10.8" fill="#FFD2A1" opacity="0.2" />
        <path d="M4 26.5Q12 22 20 25.5T32 24.5V31H4Z" fill="#5F9F5C" opacity="0.85" />
        <path d="M4 28.5Q15 25.5 24 27.8T32 27V32H4Z" fill="#2A5B46" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className="lrem-svg" aria-hidden="true">
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <ellipse
          key={deg}
          cx="18"
          cy="11.2"
          rx="4.3"
          ry="6.4"
          fill={color}
          opacity="0.92"
          transform={`rotate(${deg} 18 18)`}
        />
      ))}
      <circle cx="18" cy="18" r="4.2" fill="#FFE6A3" />
    </svg>
  );
}

function LiveReminderItem({ item }: { item: Reminder }) {
  const navigate = useNavigate();
  const dismiss = useLiveReminders((s) => s.dismiss);
  const patchTask = useStore((s) => s.patchTask);
  const toggleHabit = useStore((s) => s.toggleHabit);
  const [paused, setPaused] = useState(false);
  const cardRef = useRef<HTMLElement>(null);

  const kind = item.kind ?? (item.key.startsWith('digest:') ? 'digest' : item.key.startsWith('habit:') ? 'habit' : 'task');
  const accent = item.labelColor ?? (kind === 'habit' ? '#7CE3B0' : kind === 'digest' ? '#FFD2A1' : '#FFB45C');

  useEffect(() => {
    if (paused) return;
    const id = window.setTimeout(() => dismiss(item.key), AUTO_DISMISS_MS);
    return () => window.clearTimeout(id);
  }, [dismiss, item.key, paused]);

  const onStartFocus = () => {
    const params = new URLSearchParams({ task: item.title });
    if (item.duration && item.duration >= 5) params.set('min', String(Math.round(item.duration)));
    if (item.labelId) params.set('p', item.labelId);
    dismiss(item.key);
    navigate(`/tap-trung?${params.toString()}`);
  };

  const onDoneTask = () => {
    if (item.taskId) {
      flyToToday(cardRef.current);
      patchTask(item.taskId, { status: 'done' }, `Đã xong “${item.title}”`);
    }
    dismiss(item.key);
  };

  const onWaterHabit = () => {
    const day = item.date ?? today();
    if (item.habitId) {
      const cur = useStore.getState().data.habits.find((h) => h.id === item.habitId);
      if (cur && !cur.log[day]) toggleHabit(item.habitId, day);
      useStore.getState().say(`Đã tưới “${item.title}” hôm nay`);
    }
    dismiss(item.key);
  };

  return (
    <article
      ref={cardRef}
      className={`lrem-card lrem-card--${kind}`}
      style={{ ['--rem-c' as string]: accent }}
      aria-label={`Nhắc việc: ${item.title}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <div className="lrem-top">
        <div className="lrem-badge">
          <BotanicalGlyph kind={kind} color={accent} />
        </div>
        <div className="lrem-main">
          <div className="lrem-title-row">
            <strong className="lrem-title">{item.title}</strong>
            <button type="button" className="lrem-close" aria-label={`Đóng nhắc “${item.title}”`} onClick={() => dismiss(item.key)}>
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p className={`lrem-body${kind === 'digest' ? ' lrem-body--digest' : ''}`}>
            {kind !== 'digest' && <span className="lrem-dot" style={{ background: accent }} aria-hidden="true" />}
            {item.labelName && kind !== 'digest' && !item.body.includes(item.labelName) && (
              <>
                <span className="lrem-lbl">{item.labelName}</span>
                <span aria-hidden="true"> · </span>
              </>
            )}
            <span>{item.body}</span>
          </p>
        </div>
      </div>

      <div className="lrem-acts">
        {kind === 'task' && (
          <>
            <button type="button" className="lrem-btn lrem-btn--primary" onClick={onStartFocus}>
              <svg viewBox="0 0 12 12" width="10" height="10" fill="currentColor" aria-hidden="true">
                <path d="M2.5 1.5l8 4.5-8 4.5z" />
              </svg>
              <span>Tập trung</span>
            </button>
            {item.taskId && (
              <button type="button" className="lrem-btn lrem-btn--mint" onClick={onDoneTask}>
                ✓ Xong
              </button>
            )}
            <button type="button" className="lrem-btn lrem-btn--ghost" onClick={() => snoozeLiveReminder(item, 10)}>
              +10p
            </button>
          </>
        )}

        {kind === 'habit' && (
          <>
            <button type="button" className="lrem-btn lrem-btn--primary" onClick={onWaterHabit}>
              ✓ Tưới xong
            </button>
            <button type="button" className="lrem-btn lrem-btn--ghost" onClick={() => snoozeLiveReminder(item, 15)}>
              +15p
            </button>
          </>
        )}

        {kind === 'digest' && (
          <>
            <button
              type="button"
              className="lrem-btn lrem-btn--primary"
              onClick={() => {
                dismiss(item.key);
                navigate('/hom-nay');
              }}
            >
              Mở Hôm nay
            </button>
            <button
              type="button"
              className="lrem-btn lrem-btn--ghost"
              onClick={() => {
                dismiss(item.key);
                navigate('/lich');
              }}
            >
              Xem Lịch
            </button>
          </>
        )}
      </div>
    </article>
  );
}

/** Khung nổi hiển thị các nhắc việc đang đến hạn ngay trong ứng dụng (desktop góc trên phải, mobile dải nổi phía trên). */
export function LiveReminderStack() {
  const items = useLiveReminders((s) => s.items);
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const dismiss = useLiveReminders((s) => s.dismiss);

  // Tự thu dọn thẻ nếu người dùng vừa đánh dấu xong việc hoặc thói quen ở màn hình chính
  useEffect(() => {
    for (const item of items) {
      if (item.taskId) {
        const cur = tasks.find((t) => t.id === item.taskId);
        if (!cur || cur.status === 'done') dismiss(item.key);
      } else if (item.habitId) {
        const d = item.date ?? today();
        const cur = habits.find((h) => h.id === item.habitId);
        if (!cur || cur.log[d]) dismiss(item.key);
      }
    }
  }, [items, tasks, habits, dismiss]);

  if (!items.length) return null;
  return (
    <div className="lrem-stack" role="region" aria-label="Nhắc việc đến hạn" aria-live="polite">
      {items.map((item) => (
        <LiveReminderItem key={item.key} item={item} />
      ))}
    </div>
  );
}

/**
 * Bộ nhắc việc và thói quen:
 * - Mức Online (khi đang mở ứng dụng): hiện thẻ kính thực vật có nút Tập trung / Đánh dấu xong / Hẹn lại.
 * - Mức B (đã đăng nhập, bật thông báo, có khóa VAPID): đăng ký đẩy rồi đồng bộ lịch nhắc 7 ngày lên máy chủ.
 * - Mức A (mọi người, kể cả khách): thông báo hệ điều hành qua Service Worker; tự im khi mức B đang chạy để không báo đôi.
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
      // thông báo đẩy dùng chữ gọn "14:00 · Tên việc" như thông báo trên máy
      const items = computeReminders(data, now, notifyOf(data)).map((r) => ({ ...r, ...notificationText(r) }));
      const sig = JSON.stringify(items);
      if (sig === sentSig.current) return;
      if (await pushReminders(items)) sentSig.current = sig;
      // thất bại (mạng): lần đổi dữ liệu hoặc lần mở app sau sẽ gửi lại
    };
    const id = window.setTimeout(() => void send(), firstSync.current ? 0 : SYNC_DEBOUNCE_MS);
    firstSync.current = false;
    return () => window.clearTimeout(id);
  }, [userId, enabled, cloudReady, tasks, habits, series, rawNotify]);

  // mức Online + mức A: hẹn giờ ngay trong phiên mở app
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const run = () => {
      window.clearTimeout(timer);
      const nowMs = Date.now();
      const data = useStore.getState().data;
      const list = computeReminders(data, new Date(nowMs), notifyOf(data), nowMs - LATE_WINDOW_MS);
      const isVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
      for (const r of dueReminders(list, nowMs, fired.current, LATE_WINDOW_MS)) {
        fired.current.add(r.key);
        if (isVisible) {
          useLiveReminders.getState().push(r);
        }
        if (perm === 'granted' && !pushActive) {
          void showLocalNotification(noticePayloadForReminder(r, new Date(nowMs).getHours()));
        }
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

  return <LiveReminderStack />;
}

/** Thanh báo "Có bản mới — Tải lại" khi Service Worker mới đang chờ. */
export function PwaUpdateBanner() {
  const waiting = usePwa((s) => s.waiting);
  if (!waiting) return null;
  return (
    <div className="pwa-update" role="status" aria-live="polite">
      <span>Nhịp có bản mới</span>
      <button type="button" onClick={() => void applyPwaUpdate()}>Tải lại</button>
    </div>
  );
}
