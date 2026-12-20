import { useEffect, useState } from 'react';
import { isInAppBrowser } from '../lib/supabase';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { useDialogFocus } from './useDialogFocus';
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
      <div ref={dialog} className="nmod nmod-sm auth2" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Đăng nhập Nhịp">
        <div className="auth2-h">
          <h3>Lưu và đồng bộ</h3>
          <button type="button" className="nx" onClick={close} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>

        <div className="auth2-b">
          {/* hình máy tính ⇄ điện thoại nói thay ba dòng giải thích (chuẩn form 20/12) */}
          <div className="auth2-sync" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="4.5" y="5" width="15" height="10" rx="1.5" /><path d="M2.5 18.5h19" /></svg>
            <svg viewBox="0 0 44 20" className="ar"><path d="M4 7h34l-5-4M40 13H6l5 4" /></svg>
            <svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2.2" /><path d="M11 18h2" /></svg>
          </div>
          <p className="auth2-lead">Việc, lịch, thói quen theo bạn trên mọi máy.</p>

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

          {err && <div className="auth-err">{err}</div>}

          {configured ? (
            <button type="button" className="auth2-google" disabled={busy} aria-busy={busy} onClick={() => void handleGoogle()}>
              <GoogleMark />
              <span>{busy ? 'Đang chuyển tới Google…' : 'Tiếp tục với Google'}</span>
            </button>
          ) : (
            <p className="auth2-local">{import.meta.env.DEV ? 'Chế độ cục bộ: chưa gắn Supabase.' : 'Đồng bộ chưa sẵn sàng. Dữ liệu vẫn được lưu trên máy này.'}</p>
          )}

          <p className="auth2-tiny">
            Dữ liệu trên máy này được giữ nguyên.
            <br />
            <a href="/chinh-sach-rieng-tu">Riêng tư</a>
            {' · '}
            <a href="/dieu-khoan">Điều khoản</a>
          </p>
        </div>
      </div>
    </div>
  );
}
