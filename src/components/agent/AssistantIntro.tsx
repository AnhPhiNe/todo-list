import { useMemo, type ReactNode } from 'react';
import { GoogleMark } from '../AuthModal';
import { useGoogleBusy } from '../../lib/googleCalendar';
import { useClock } from '../../lib/useClock';
import { FREE_BETA_CREDITS, useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { InAppBrowserNotice } from '../InAppBrowserNotice';
import { AssistantDataNotice } from './AssistantDataNotice';
import { buildExample } from './previewExample';

/** Thẻ "Ví dụ với dữ liệu của bạn": cho thấy Trợ lý làm được gì trước khi người dùng bật. Không gọi AI. */
export function ExamplePreview() {
  const tasks = useStore((s) => s.data.tasks);
  const busy = useGoogleBusy();
  const { today, now } = useClock();
  const ex = useMemo(() => buildExample(tasks, busy, today, now), [tasks, busy, today, now]);
  return (
    <div className="ai-example" aria-label={ex.real ? 'Ví dụ với dữ liệu của bạn' : 'Ví dụ minh họa'}>
      <span className="ai-example-tag">{ex.real ? 'Ví dụ với dữ liệu của bạn' : 'Ví dụ minh họa'}</span>
      <b className="ai-example-head">{ex.headline}</b>
      {ex.rows.length > 0 && (
        <ul className="ai-example-rows">
          {ex.rows.map((r) => (
            <li key={r.time + r.title}>
              <span className="t">{r.time}</span>
              <span className="n">{r.title}</span>
            </li>
          ))}
        </ul>
      )}
      {/* với dữ liệu thật: câu cam kết "Bạn duyệt trước khi có gì thay đổi" bên dưới đã nói đủ, không lặp lại */}
      {!ex.real && <small>Mình tìm khung giờ trống, không trùng lịch, rồi đề xuất cho bạn duyệt.</small>}
    </div>
  );
}

/** Phần dữ liệu gửi đi, thu gọn: ai cần mới mở ra. */
export function DataNoticeDetails() {
  return (
    <details className="ai-why">
      <summary>Dữ liệu nào được gửi?</summary>
      <AssistantDataNotice />
    </details>
  );
}

/** Màn "Bật Trợ lý": ví dụ trước, một câu cam kết, nút bật, dữ liệu để sau. */
export function EnableAssistant({ icon, buttonClass, onEnable }: { icon: ReactNode; buttonClass: string; onEnable: () => void }) {
  return (
    <>
      <InAppBrowserNotice />
      <div className="ic">{icon}</div>
      <h2>Bật Trợ lý Nhịp</h2>
      <ExamplePreview />
      <p className="ai-pledge">Bạn duyệt trước khi có gì thay đổi, và luôn hoàn tác được.</p>
      <button className={buttonClass} type="button" onClick={onEnable} data-tour="ask">
        Bật Trợ lý
      </button>
      <DataNoticeDetails />
    </>
  );
}

/** Màn chưa đăng nhập (khi app có Supabase), cùng tinh thần gọn với màn Bật Trợ lý. */
export function SignInAssistant({ icon, buttonClass }: { icon: ReactNode; buttonClass: string }) {
  const openAuth = useAuth((s) => s.openAuthModal);
  return (
    <>
      <InAppBrowserNotice />
      <div className="ic">{icon}</div>
      <h2>Đăng nhập để dùng Trợ lý Nhịp</h2>
      <p>
        Đăng nhập Google 1 chạm để nhận ngay <b>{FREE_BETA_CREDITS} lượt trải nghiệm AI miễn phí</b> và đồng bộ dữ liệu giữa các máy.
      </p>
      <p className="ai-pledge">Bạn duyệt trước khi có gì thay đổi. Nhật ký không bao giờ gửi tới AI, các tính năng khác vẫn miễn phí.</p>
      <button className={buttonClass} type="button" onClick={openAuth} data-tour="ask">
        <GoogleMark />
        Tiếp tục với Google
      </button>
    </>
  );
}
