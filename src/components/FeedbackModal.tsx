import { TanDi } from '../ui/tanDi';
import { chiO } from '../ui/chiO';
import { useRef, useEffect, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { MOODS } from '../lib/journal';
import { accountCode } from '../lib/plans';
import { GUEST_FEEDBACK_MAX_CHARS, submitFeedback, type FeedbackKind } from '../lib/supabase';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { Face } from '../pages/journal/parts';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { AccountCode } from './AccountCode';
import { Icon } from './Icon';
import { useDialogFocus } from './useDialogFocus';
import { useBackDong, useKeyboardInset } from '../mobile/BottomSheet';
import './FeedbackModal.css';

const KINDS: Array<{ id: FeedbackKind; label: string; tone: string; ph: string }> = [
  { id: 'bug', label: 'Báo lỗi', tone: 'rose', ph: 'Bạn đang bấm ở đâu và điều gì xảy ra khác mong đợi?' },
  { id: 'idea', label: 'Đề xuất', tone: 'ai', ph: 'Tính năng nào sẽ khiến bạn muốn mở Nhịp mỗi ngày?' },
  { id: 'feeling', label: 'Cảm nhận', tone: 'gold', ph: 'Bạn thấy giao diện, tốc độ hay Trợ lý Nhịp thế nào?' },
];

/** Hộp thoại Góp ý cho Nhịp — dùng chung cho cả Desktop (nút đáy Sidebar) và Mobile (Hub Thêm / Cài đặt). */
export function FeedbackModal() {
  const open = useAuth((s) => s.feedbackModalOpen);
  const configured = useAuth((s) => s.configured);
  const purpose = useAuth((s) => s.feedbackPurpose);
  const urgentMode = purpose === 'urgent-bug';
  const close = useAuth((s) => s.closeFeedbackModal);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const say = useStore((s) => s.say);
  const { pathname } = useLocation();
  const isMobile = useMedia(MOBILE_Q);

  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [mood, setMood] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const oRef = useRef<HTMLTextAreaElement>(null);
  const [done, setDone] = useState(false);
  const [bonus, setBonus] = useState(0);
  const dialog = useDialogFocus(open, close);
  useKeyboardInset(open && isMobile);
  useBackDong(open && isMobile, close);

  useEffect(() => {
    if (!open) {
      setErr(null);
      setDone(false);
      setBusy(false);
      setBonus(0);
    }
  }, [open]);

  if (!open) return null;

  const activeKind = KINDS.find((k) => k.id === kind) ?? KINDS[1];
  const code = accountCode(user?.id);
  // Góp ý và báo lỗi gửi được khi chưa đăng nhập (RPC submit_guest_feedback, có chặn spam ở máy chủ).
  const guest = configured && !user;
  const canSend = message.trim().length >= 3;
  const title = urgentMode ? 'Báo lỗi gấp' : 'Góp ý cho Nhịp';
  const device = isMobile ? 'mobile' : 'desktop';
  const buildMessage = () => {
    if (urgentMode) return `[Khẩn] ${message.trim()}\nTrang: ${pathname} · Thiết bị: ${device} · Mã tài khoản: ${code || 'chưa đăng nhập'}`;
    return message;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!canSend) {
      setErr('Bạn viết thêm vài chữ giúp Nhịp hiểu rõ hơn nhé.');
      chiO(oRef.current);
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await submitFeedback({
      kind: urgentMode ? 'bug' : kind,
      mood: urgentMode ? null : mood,
      message: buildMessage(),
      contact,
      page: pathname,
      viewport: device,
      userId: user?.id ?? null,
    });
    if (user?.id !== useAuth.getState().user?.id) return;
    setBusy(false);
    if (!res.ok) {
      setErr(res.error ?? 'Chưa gửi được lúc này, bạn thử lại nhé.');
      return;
    }
    // máy chủ có thể vừa tặng lượt: đọc lại hồ sơ để nhãn lượt và lời mời cập nhật
    const creditsBefore = profile?.aiCredits ?? 0;
    await useAuth.getState().refreshProfile();
    if (user?.id !== useAuth.getState().user?.id) return;
    const creditsAfter = useAuth.getState().profile?.aiCredits ?? creditsBefore;
    setBonus(Math.max(0, creditsAfter - creditsBefore));
    setDone(true);
    setMessage('');
    setMood(null);
    say('Cảm ơn bạn đã góp ý cho Nhịp!');
    setTimeout(() => {
      useAuth.getState().closeFeedbackModal();
    }, 1400);
  };

  return (
    <div
      className={`nscrim show${isMobile ? ' m-feedback-scrim' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <TanDi />
      <div ref={dialog} className="nmod nmod-fb" role="dialog" tabIndex={-1} aria-modal="true" aria-label={title}>
        <div className="nmod-h">
          <span className="nmod-av">
            <Icon name="chat" size={17} />
          </span>
          <div>
            <h3>{title}</h3>
            {!urgentMode && <span className="nsub">Mình đọc từng góp ý để hoàn thiện Nhịp tốt hơn mỗi tuần</span>}
          </div>
          <button type="button" className="nx" onClick={close} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>

        {done ? (
          <div className="fb-done">
            <span className="fb-done-ic">
              <Icon name="spark" size={24} />
            </span>
            <b>Cảm ơn bạn nhiều!</b>
            <p>{urgentMode ? 'Mình đã nhận báo lỗi và sẽ xem sớm.' : 'Nhịp đã ghi nhận góp ý này rồi.'}{bonus > 0 ? ` Bạn được tặng thêm ${bonus} lượt Trợ lý.` : ''}</p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <div className="nmod-b fb-body">
              {urgentMode ? (
                <>
                  <label className="fb-field">
                    <span className="fb-ten">Chuyện gì xảy ra?</span>
                    <textarea
                      ref={oRef}
                      aria-invalid={!!err || undefined}
                      rows={4}
                      value={message}
                      maxLength={guest ? GUEST_FEEDBACK_MAX_CHARS - 200 : 1700}
                      aria-label="Mô tả lỗi gấp"
                      placeholder="Bạn bấm gì và lỗi xảy ra thế nào?"
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (err) setErr(null);
                      }}
                    />
                    {err && <span className="fb-loi" role="alert">{err}</span>}
                  </label>
                  <label className="fb-field">
                    <span className="fb-ten">Nhịp trả lời bạn ở đâu? <i>Không bắt buộc</i></span>
                    <input
                      type="text"
                      value={contact}
                      maxLength={160}
                      aria-label="Liên hệ (không bắt buộc)"
                      placeholder="Email hoặc @Threads"
                      onChange={(e) => setContact(e.target.value)}
                    />
                  </label>
                  <details className="fb-meta">
                    <summary>Thông tin kèm báo lỗi</summary>
                    <p>Trang {pathname} · {isMobile ? 'Điện thoại' : 'Máy tính'}</p>
                    <AccountCode userId={user?.id} buttonClass="b sm" />
                  </details>
                </>
              ) : (
                <>
                  <div className="fb-kinds" role="group" aria-label="Loại góp ý">
                    {KINDS.map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        className={`fb-kind ${k.tone}${kind === k.id ? ' on' : ''}`}
                        aria-pressed={kind === k.id}
                        onClick={() => setKind(k.id)}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>

                  <div className="fb-mood-wrap">
                    <span className="fb-lbl">Trải nghiệm hôm nay của bạn (tùy chọn)</span>
                    <div className="fb-moods" role="group" aria-label="Cảm nhận trải nghiệm">
                      {MOODS.map((m, i) => (
                        <button
                          key={m.name}
                          type="button"
                          className={`fb-m${mood === i ? ' on' : ''}${mood !== null && mood !== i ? ' dim' : ''}`}
                          style={{ '--mc': m.color, '--mc2': m.color2 } as CSSProperties}
                          aria-pressed={mood === i}
                          title={m.name}
                          onClick={() => setMood((cur) => (cur === i ? null : i))}
                        >
                          <Face mood={i} />
                          <span>{m.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="fb-field">
                    <textarea
                      ref={oRef}
                      aria-invalid={!!err || undefined}
                      rows={3}
                      value={message}
                      maxLength={guest ? GUEST_FEEDBACK_MAX_CHARS : 2000}
                      aria-label="Nội dung góp ý"
                      placeholder={activeKind.ph}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (err) setErr(null);
                      }}
                    />
                    {err && <span className="fb-loi" role="alert">{err}</span>}
                  </div>
                  <div className="fb-field">
                    <input
                      type="text"
                      value={contact}
                      maxLength={160}
                      aria-label="Liên hệ (không bắt buộc)"
                      placeholder="Email hoặc @Threads (tùy chọn)"
                      onChange={(e) => setContact(e.target.value)}
                    />
                  </div>
                  <div className="fb-meta">Nhịp lưu thông tin này cùng góp ý để trả lời bạn. Có thể bỏ trống.</div>
                </>
              )}

            </div>

            <div className="nmod-f fb-foot">
              {!urgentMode && <span className="fb-meta">
                Kèm trang {pathname} và loại thiết bị ({isMobile ? 'mobile' : 'desktop'}).{user ? ' Gắn với tài khoản đang đăng nhập.' : guest ? ' Không cần đăng nhập.' : ''}
              </span>}
              <button type="submit" className="b w sm" disabled={busy} aria-disabled={!canSend || undefined} aria-busy={busy}>
                {busy ? 'Đang gửi…' : !canSend ? 'Viết vài chữ để gửi' : urgentMode ? 'Gửi báo lỗi' : 'Gửi góp ý'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
