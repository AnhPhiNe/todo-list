import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../Icon';
import { GoogleMark } from '../AuthModal';
import { FREE_DAILY_TURNS, useAuth } from '../../store/auth';
import { InAppBrowserNotice } from '../InAppBrowserNotice';
import { AssistantDataNotice } from './AssistantDataNotice';
import { Demo, type CauMau } from './Demo';

const DOI_MS = 5200;
/** Ba điều nổi bật của Trợ lý, mỗi điều một câu mẫu kèm kết quả. */
const DIEU: ReadonlyArray<CauMau & { ten: string }> = [
  { ten: 'Xếp lịch', cau: 'Mai [9h] nộp hồ sơ, [tối] học guitar [1 tiếng]', tranh: { kieu: 'ngay', ten: 'Ngày mai', viec: [['9:00', 'Nộp hồ sơ'], ['19:00', 'Học guitar', '20:00']] } },
  { ten: 'Dời lịch', cau: '[Chiều nay] bận, dời hết [sang mai]', tranh: { kieu: 'doi', tu: 'Chiều nay', den: 'Ngày mai', viec: [['14:00', 'Họp nhóm'], ['15:30', 'Sửa slide']] } },
  { ten: 'Ghi nhớ', cau: '[Từ giờ] đừng xếp việc [sau 21h]', tranh: { kieu: 'trong', ten: 'Từ nay, tối nào cũng vậy' } },
];

/** Màn giới thiệu cho người chưa bật hoặc chưa đăng nhập: ví dụ tự chạy, chạm vào mục nào thì dừng ở mục đó. */
function GioiThieu({ nut, phu }: { nut: ReactNode; phu?: ReactNode }) {
  const [i, setI] = useState(0);
  const [tuChay, setTuChay] = useState(true);
  useEffect(() => {
    if (!tuChay) return;
    const id = setInterval(() => setI((x) => (x + 1) % DIEU.length), DOI_MS);
    return () => clearInterval(id);
  }, [tuChay]);
  return (
    <div className="tro-mo tro-gt" onFocus={() => setTuChay(false)}>
      <InAppBrowserNotice />
      <h2>
        Nhắn một câu, <em>Nhịp xếp lịch</em>
      </h2>
      <div className="tro-gt-the">
      <div className={'tro-seg' + (tuChay ? ' chay' : '')} role="group" aria-label="Trợ lý làm được gì">
        {DIEU.map((d, k) => (
          <button
            key={d.ten}
            type="button"
            aria-pressed={k === i}
            onClick={() => {
              setTuChay(false);
              setI(k);
            }}
          >
            {d.ten}
          </button>
        ))}
      </div>
      <Demo key={i} mau={DIEU[i]!} />
      </div>
      <div className="tro-gt-cuoi">
        {nut}
        <ul>
          <li>
            <Icon name="check" size={18} />
            Bạn duyệt thì lịch mới đổi
          </li>
          <li>
            <Icon name="check" size={18} />
            Miễn phí {FREE_DAILY_TURNS} lượt mỗi ngày
          </li>
        </ul>
        {phu}
      </div>
    </div>
  );
}

/** Lần đầu dùng: xem Trợ lý làm được gì, nút bật; phần dữ liệu gửi đi thu gọn cho ai cần. */
export function EnableAssistant({ onEnable }: { onEnable: () => void }) {
  return (
    <GioiThieu
      nut={
        <button className="u-btn u-btn--primary" type="button" onClick={onEnable} data-tour="ask">
          Bật Trợ lý
        </button>
      }
      phu={
        <details>
          <summary>Dữ liệu nào được gửi cho AI?</summary>
          <AssistantDataNotice />
        </details>
      }
    />
  );
}

/** Chưa đăng nhập (khi app có Supabase). */
export function SignInAssistant() {
  const openAuth = useAuth((s) => s.openAuthModal);
  return (
    <GioiThieu
      nut={
        <button className="u-btn u-btn--primary" type="button" onClick={openAuth} data-tour="ask">
          <GoogleMark />
          Tiếp tục với Google
        </button>
      }
    />
  );
}
