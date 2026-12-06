import { useState } from 'react';
import { isInAppBrowser } from '../lib/supabase';
import { useStore } from '../store/store';
import './inAppBrowserNotice.css';

const DISMISS_KEY = 'nhip-inapp-notice-dismissed';

function wasDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/** Lời nhắc gọn khi đang mở trong trình duyệt nhúng (Threads, Instagram, Facebook, Zalo, TikTok...). Không chặn việc dùng thử. */
export function InAppBrowserNotice() {
  const [hidden, setHidden] = useState(wasDismissed);
  const say = useStore((s) => s.say);
  if (hidden || !isInAppBrowser()) return null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/');
      say('Đã sao chép đường dẫn. Dán vào Safari hoặc Chrome nhé.');
    } catch {
      say('Hãy sao chép đường dẫn ở thanh địa chỉ và mở bằng Safari hoặc Chrome nhé.');
    }
  };
  const dismiss = () => {
    setHidden(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* bỏ qua */
    }
  };

  return (
    <div className="inapp-note" role="note">
      <p>
        Bạn đang mở trong trình duyệt của ứng dụng khác. Đăng nhập Google có thể bị chặn và dữ liệu dễ mất. Hãy bấm <b>••• → Mở bằng Safari / Chrome</b> để dùng ổn định hơn.
      </p>
      <div className="inapp-act">
        <button type="button" className="inapp-copy" onClick={() => void copyLink()}>
          Sao chép link
        </button>
        <button type="button" className="inapp-x" onClick={dismiss} aria-label="Đóng lời nhắc">
          Đóng
        </button>
      </div>
    </div>
  );
}
