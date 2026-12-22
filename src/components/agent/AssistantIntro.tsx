import { useMemo } from 'react';
import { GoogleMark } from '../AuthModal';
import { useClock } from '../../lib/useClock';
import { FREE_DAILY_TURNS, useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { InAppBrowserNotice } from '../InAppBrowserNotice';
import { AssistantDataNotice } from './AssistantDataNotice';
import { buildExample } from './previewExample';

/** Ví dụ dựng từ việc thật của người dùng, để thấy Trợ lý làm được gì trước khi bật. Không gọi AI. */
function ExamplePreview() {
  const tasks = useStore((s) => s.data.tasks);
  const { today, now } = useClock();
  const ex = useMemo(() => buildExample(tasks, today, now), [tasks, today, now]);
  if (!ex.real) return <p>Ví dụ bạn nhắn “Chiều mai đi chợ một tiếng”, Nhịp tìm giờ trống rồi đề xuất cho bạn duyệt.</p>;
  return (
    <div className="tro-example" aria-label="Ví dụ với việc của bạn">
      <p>Ví dụ với việc của bạn: {ex.headline.charAt(0).toLowerCase() + ex.headline.slice(1)}.</p>
      <ul>
        {ex.rows.map((r) => (
          <li key={r.time + r.title}>
            <b>{r.time.split('–')[0]}</b>
            <span>{r.title}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Lần đầu dùng: ví dụ trước, một câu cam kết, nút bật; phần dữ liệu gửi đi thu gọn cho ai cần. */
export function EnableAssistant({ onEnable }: { onEnable: () => void }) {
  return (
    <div className="tro-start">
      <InAppBrowserNotice />
      <h2>Nhắn một câu, Nhịp xếp lịch</h2>
      <ExamplePreview />
      <p>Bạn duyệt trước khi có gì thay đổi, và luôn hoàn tác được.</p>
      <div className="tro-start-acts">
        <button className="u-btn u-btn--primary" type="button" onClick={onEnable} data-tour="ask">
          Bật Trợ lý
        </button>
        <details>
          <summary>Dữ liệu nào được gửi cho AI?</summary>
          <AssistantDataNotice />
        </details>
      </div>
    </div>
  );
}

/** Chưa đăng nhập (khi app có Supabase). */
export function SignInAssistant() {
  const openAuth = useAuth((s) => s.openAuthModal);
  return (
    <div className="tro-start">
      <InAppBrowserNotice />
      <h2>Đăng nhập để dùng Trợ lý</h2>
      <p>Mỗi ngày có {FREE_DAILY_TURNS} lượt miễn phí. Bạn luôn duyệt trước khi lịch thay đổi.</p>
      <div className="tro-start-acts">
        <button className="u-btn u-btn--primary" type="button" onClick={openAuth} data-tour="ask">
          <GoogleMark />
          Tiếp tục với Google
        </button>
      </div>
    </div>
  );
}
