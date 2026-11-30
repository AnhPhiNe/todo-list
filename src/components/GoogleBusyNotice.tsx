import { useEffect, useState } from 'react';
import { overlaps, type BusyBlock } from '../lib/calendar';
import { GOOGLE_CALENDAR_PREVIEW, connectGoogleCalendar, refreshConnectedCalendar, useGoogleCalendar } from '../lib/googleCalendar';
import { fmtClock, today } from '../lib/time';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { ReplanButton } from './ReplanDialog';

export function GoogleBusyNotice({ date, blocks }: { date: string; blocks: readonly BusyBlock[] }) {
  const owner = useAuth((s) => s.user?.id);
  const calendar = useGoogleCalendar();
  const connected = !!owner && owner === calendar.ownerId;
  const tasks = useStore((s) => s.data.tasks);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const connect = () => {
    if (connecting) return;
    setConnecting(true);
    void connectGoogleCalendar().then(setError).finally(() => setConnecting(false));
  };
  useEffect(() => {
    if (!connected) return;
    const refresh = () => { if (!document.hidden) void refreshConnectedCalendar(); };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [connected, owner]);

  if (!GOOGLE_CALENDAR_PREVIEW || !owner) return null;
  const matching = blocks.filter((block) => block.date === date);
  const conflicts = tasks.filter((t) => t.status === 'scheduled' && t.date === date && t.start !== undefined
    && matching.some((block) => overlaps({ start: t.start!, duration: t.duration }, block)));
  if (!connected) return <details className="calendar-connection">
    <summary>Kết nối Google Calendar</summary>
    <p>Đọc giờ bận của lịch chính trong 14 ngày tới để tránh xếp trùng. Khi dùng Trợ lý AI, các khung giờ này được gửi cùng lịch Nhịp.</p>
    <button type="button" disabled={connecting} aria-busy={connecting} onClick={connect}>{connecting ? 'Đang kết nối…' : 'Cho phép đọc giờ bận'}</button>
    {error && <p role="alert">{error}</p>}
  </details>;
  const shown = matching.slice(0, 3).map(({ start, duration }) => {
    const end = start + duration;
    return `${fmtClock(start)}–${end === 1440 ? '24:00' : fmtClock(end)}`;
  });
  return <section className="calendar-connection" aria-label="Giờ bận Google Calendar">
    <small role="status">{calendar.status === 'loading' ? 'Đang cập nhật Google Calendar…' : 'Google Calendar'}
      {calendar.updatedAt && <> · Cập nhật {new Date(calendar.updatedAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</>}</small>
    {calendar.error && <p role="alert">{calendar.error} <button type="button" disabled={connecting} aria-busy={connecting} onClick={connect}>{connecting ? 'Đang kết nối…' : 'Kết nối lại'}</button></p>}
    {error && <p role="alert">{error}</p>}
    {matching.length > 0 && <p><strong>Giờ bận</strong> {shown.join(', ')}{matching.length > shown.length && ` và ${matching.length - shown.length} khung khác`}</p>}
    {conflicts.length > 0 && <p><strong>Trùng lịch Google</strong> · {conflicts.map((t) => t.title).join(', ')}</p>}
    {conflicts.length > 0 && date >= today() && <ReplanButton date={date} />}
  </section>;
}
