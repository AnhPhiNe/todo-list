import { CONTACT_THREADS_URL, SUPPORT_PLEDGE } from '../lib/plans';
import { useAuth } from '../store/auth';
import { Icon } from './Icon';

/** Mục "Hỗ trợ" trong Cài đặt: báo lỗi gấp, nhắn qua Threads (khi có liên kết) và lời cam kết phản hồi. */
export function SupportSection({ variant, onBeforeOpen }: { variant: 'desktop' | 'mobile'; onBeforeOpen?: () => void }) {
  const openUrgentBug = useAuth((s) => s.openUrgentBug);
  const mobile = variant === 'mobile';
  const btn = mobile ? 'm-btn' : 'b sm';
  return (
    <section className={`support-sec support-sec--${variant}`} aria-label="Hỗ trợ">
      <div className="support-h">
        <b>Hỗ trợ</b>
        <span>{SUPPORT_PLEDGE}</span>
      </div>
      <div className="support-acts">
        <button
          type="button"
          className={btn}
          onClick={() => {
            onBeforeOpen?.();
            openUrgentBug();
          }}
        >
          <Icon name="chat" size={14} />
          Báo lỗi gấp
        </button>
        {CONTACT_THREADS_URL && (
          <a className={btn} href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">
            Nhắn qua Threads
          </a>
        )}
      </div>
    </section>
  );
}
