import { useEffect, useState } from 'react';
import { isInAppBrowser } from '../lib/supabase';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { useDialogFocus } from './useDialogFocus';

export function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none' }}>
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
      <path fill="#34A853" d="M3.5 7.4l3.2 2.3C7.6 7.6 9.6 6 12 6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z" />
      <path fill="#FBBC05" d="M12 21.6c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.4c1.6 3.2 4.9 5.4 8.8 5.4z" />
      <path fill="#4285F4" d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 2.9-4.1 2.9-7.8z" />
    </svg>
  );
}

/** Hộp thoại đăng nhập Google 1 chạm, kèm cảnh báo thông minh cho trình duyệt nhúng (Threads/IG/FB). */
export function AuthModal() {
  const open = useAuth((s) => s.authModalOpen);
  const configured = useAuth((s) => s.configured);
  const close = useAuth((s) => s.closeAuthModal);
  const signInWithGoogle = useAuth((s) => s.signInWithGoogle);
  const say = useStore((s) => s.say);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const dialog = useDialogFocus(open, close);

  const inApp = isInAppBrowser();

  useEffect(() => {
    if (!open) {
      setBusy(false);
      setErr(null);
      setCopied(false);
    }
  }, [open]);

  if (!open) return null;

  const handleGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    const r = await signInWithGoogle();
    if (!r.ok) {
      setBusy(false);
      setErr(r.error ?? 'Chưa đăng nhập được, bạn thử lại nhé.');
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      say('Đã sao chép đường dẫn — dán vào Safari hoặc Chrome nhé.');
    } catch {
      say('Hãy sao chép đường dẫn ở thanh địa chỉ và mở bằng Safari/Chrome nhé.');
    }
  };

  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div ref={dialog} className="nmod nmod-sm" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Đăng nhập Nhịp">
        <div className="nmod-h">
          <span className="nmod-av">
            <Icon name="spark" size={18} />
          </span>
          <div>
            <h3>Đăng nhập Nhịp</h3>
            <span className="nsub">Một chạm với Google — dữ liệu đồng bộ giữa mọi thiết bị</span>
          </div>
          <button type="button" className="nx" onClick={close} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>

        <div className="nmod-b" style={{ gap: 12, padding: '16px 20px 20px' }}>
          <ul className="auth-perks">
            <li>
              <Icon name="firefly" size={15} style={{ color: '#FFD27A' }} />
              <span>Dùng thử <b>Trợ lý Nhịp</b> để xếp lịch và chuẩn bị ngày mới</span>
            </li>
            <li>
              <Icon name="cloud" size={15} style={{ color: '#7CE3B0' }} />
              <span><b>Đồng bộ tự động</b> giữa máy tính và điện thoại</span>
            </li>
            <li>
              <Icon name="book" size={15} style={{ color: '#C9BEFF' }} />
              <span>Dữ liệu được tách theo tài khoản. Bạn có thể chọn nhập dữ liệu khách từ Cài đặt.</span>
            </li>
          </ul>

          {inApp && (
            <div className="auth-warn" role="note">
              <p>
                Bạn đang mở Nhịp trong trình duyệt của <b>Threads / mạng xã hội</b> — Google thường chặn đăng nhập ở đây. Hãy bấm <b>••• → Mở bằng Safari / Chrome</b> rồi đăng nhập nhé.
              </p>
              <button type="button" className="b sm" onClick={() => void copyLink()}>
                {copied ? 'Đã sao chép đường dẫn ✓' : 'Sao chép đường dẫn'}
              </button>
            </div>
          )}

          {err && <div className="auth-err">{err}</div>}

          {configured ? (
            <button type="button" className="b w auth-google" disabled={busy} aria-busy={busy} onClick={() => void handleGoogle()}>
              <GoogleMark />
              <span>{busy ? 'Đang chuyển tới Google…' : 'Tiếp tục với Google'}</span>
            </button>
          ) : (
            <div className="auth-warn">
              <p>Ứng dụng đang chạy ở chế độ cục bộ (chưa gắn cấu hình Supabase). Bạn vẫn dùng trọn vẹn mọi tính năng ngay trên máy này.</p>
            </div>
          )}

          <p style={{ margin: '2px 0 0', textAlign: 'center', fontSize: 12, opacity: 0.72 }}>
            <a href="/chinh-sach-rieng-tu" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 }}>
              Chính sách riêng tư
            </a>
            {' · '}
            <a href="/dieu-khoan" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 }}>
              Điều khoản
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
