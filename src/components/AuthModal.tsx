import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { laApp } from '../lib/laApp';
import { isInAppBrowser } from '../lib/supabase';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { Sheet } from '../ui/Sheet';
import './auth-modal.css';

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
    if (laApp()) setBusy(false); // trình duyệt mở đè lên app: quay lại thì bấm được ngay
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

  // đặt thẳng vào trang chứ không nằm trong khung app: phòng học phủ trên cả khung app, để ở trong thì hộp mở mà bị che
  return createPortal(
    <Sheet
      open
      onClose={close}
      title="Lưu và đồng bộ"
      className="auth2"
      mid={460}
      footer={
        configured ? (
          <>
            <button type="button" className="auth2-google" disabled={busy} aria-busy={busy} onClick={() => void handleGoogle()}>
              <GoogleMark />
              <span>{busy ? 'Đang chuyển tới Google…' : 'Tiếp tục với Google'}</span>
            </button>
            <button type="button" className="auth2-cancel" onClick={close}>
              Hủy
            </button>
          </>
        ) : undefined
      }
    >
      <p className="auth2-lead">Việc, lịch, thói quen theo bạn trên mọi máy. Dữ liệu trên máy này được giữ nguyên.</p>

      {inApp && (
        <div className="auth2-warn" role="note">
          <p>
            Google thường chặn đăng nhập trong trình duyệt của mạng xã hội. Bấm <b>••• → Mở bằng Safari / Chrome</b>.
          </p>
          <button type="button" className="u-btn u-btn--text" onClick={() => void copyLink()}>
            {copied ? 'Đã sao chép ✓' : 'Sao chép đường dẫn'}
          </button>
        </div>
      )}

      {err && <div className="auth-err" role="alert">{err}</div>}

      {!configured && <p className="auth2-local">{import.meta.env.DEV ? 'Chế độ cục bộ: chưa gắn Supabase.' : 'Đồng bộ chưa sẵn sàng. Dữ liệu vẫn được lưu trên máy này.'}</p>}

      <p className="auth2-tiny">
        <a href="/chinh-sach-rieng-tu">Riêng tư</a>
        {' · '}
        <a href="/dieu-khoan">Điều khoản</a>
      </p>
    </Sheet>,
    document.body,
  );
}
