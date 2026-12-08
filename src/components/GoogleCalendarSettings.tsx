import { useState } from 'react';
import {
  GOOGLE_CALENDAR_PREVIEW,
  connectGoogleCalendar,
  disconnectGoogleCalendar,
  refreshGoogleCalendar,
  useGoogleCalendar,
} from '../lib/googleCalendar';
import { useAuth } from '../store/auth';

export function GoogleCalendarSettings({ buttonClass }: { buttonClass: string }) {
  const session = useAuth((s) => s.session);
  const calendar = useGoogleCalendar();
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  if (!GOOGLE_CALENDAR_PREVIEW || !session) return null;
  const connected = calendar.ownerId === session.user.id;

  const connect = async () => {
    setConnecting(true);
    setError(await connectGoogleCalendar());
    setConnecting(false);
  };

  return (
    <section className="sync-actions" aria-label="Google Calendar">
      <b>Giờ bận từ Google Calendar</b>
      <p>Nhịp đọc khung giờ bận của lịch chính trong 14 ngày tới. Khi bạn hỏi Trợ lý, các khung giờ bận này được gửi tới máy chủ Trợ lý và OpenAI (và ghi lại ở LangSmith trong 14 ngày), cùng với dữ liệu dùng để xếp lịch.</p>
      {connected && calendar.status === 'ready' && <p role="status">Đã đọc {calendar.blocks.length} khung giờ bận.</p>}
      {connected && calendar.status === 'loading' && <p role="status">Đang đọc giờ bận…</p>}
      {(error || (connected && calendar.error)) && <p role="alert">{error || calendar.error}</p>}
      {(!connected || calendar.status === 'error') && (
        <button type="button" className={buttonClass} disabled={connecting} aria-busy={connecting} onClick={() => void connect()}>
          {connecting ? 'Đang kết nối…' : connected ? 'Kết nối lại' : 'Kết nối Google Calendar'}
        </button>
      )}
      {connected && (
        <>
          {(calendar.status === 'ready' || calendar.status === 'loading') && <button type="button" className={buttonClass} disabled={calendar.status === 'loading'} aria-busy={calendar.status === 'loading'} onClick={() => void refreshGoogleCalendar(session)}>{calendar.status === 'loading' ? 'Đang cập nhật…' : 'Cập nhật giờ bận'}</button>}
          <button type="button" className={buttonClass} onClick={() => {
            disconnectGoogleCalendar();
            setError(null);
          }}>Ngắt kết nối trong Nhịp</button>
        </>
      )}
    </section>
  );
}
