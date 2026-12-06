import { useEffect, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { MOODS } from '../lib/journal';
import { dismissPlanInterest } from '../lib/betaInterest';
import { PLANS, accountCode, fmtVnd, type Plan } from '../lib/plans';
import { GUEST_FEEDBACK_MAX_CHARS, submitFeedback, type FeedbackKind } from '../lib/supabase';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { MoodFace } from '../pages/journal/parts';
import { FEEDBACK_BONUS_CREDITS, FEEDBACK_BONUS_MIN_CHARS, useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { AccountCode } from './AccountCode';
import { Icon } from './Icon';
import { useDialogFocus } from './useDialogFocus';
import { useKeyboardInset } from '../mobile/BottomSheet';
import './FeedbackModal.css';

const KINDS: Array<{ id: FeedbackKind; label: string; tone: string; ph: string }> = [
  { id: 'bug', label: 'Báo lỗi', tone: 'rose', ph: 'Bạn đang bấm ở đâu và điều gì xảy ra khác mong đợi?' },
  { id: 'idea', label: 'Đề xuất', tone: 'ai', ph: 'Tính năng nào sẽ khiến bạn muốn mở Nhịp mỗi ngày?' },
  { id: 'feeling', label: 'Cảm nhận', tone: 'gold', ph: 'Bạn thấy giao diện, tốc độ hay Trợ lý Nhịp thế nào?' },
];
const INTEREST_ANSWERS = ['Có thể trả phí', 'Cần dùng thêm', 'Chưa muốn trả phí'] as const;
type InterestAnswer = (typeof INTEREST_ANSWERS)[number];

/** Hộp thoại Góp ý cho Nhịp — dùng chung cho cả Desktop (nút đáy Sidebar) và Mobile (Hub Thêm / Cài đặt). */
export function FeedbackModal() {
  const open = useAuth((s) => s.feedbackModalOpen);
  const configured = useAuth((s) => s.configured);
  const purpose = useAuth((s) => s.feedbackPurpose);
  const interestMode = purpose === 'plan-interest';
  const urgentMode = purpose === 'urgent-bug';
  const buyMode = purpose === 'buy-plan';
  const close = useAuth((s) => s.closeFeedbackModal);
  const openAuth = useAuth((s) => s.openAuthModal);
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
  const [done, setDone] = useState(false);
  const [interest, setInterest] = useState<InterestAnswer | null>(null);
  const [interestDetail, setInterestDetail] = useState('');
  const [bonus, setBonus] = useState(0);
  const [planId, setPlanId] = useState<Plan['id'] | null>(null);
  const dialog = useDialogFocus(open, close);
  useKeyboardInset(open && isMobile, dialog);

  useEffect(() => {
    if (!open) {
      setErr(null);
      setDone(false);
      setBusy(false);
      setInterest(null);
      setInterestDetail('');
      setBonus(0);
      setPlanId(null);
    }
  }, [open]);

  if (!open) return null;

  const activeKind = KINDS.find((k) => k.id === kind) ?? KINDS[1];
  const chosenPlan = PLANS.find((p) => p.id === planId) ?? null;
  const code = accountCode(user?.id);
  // Góp ý và báo lỗi gửi được khi chưa đăng nhập (RPC submit_guest_feedback, có chặn spam ở máy chủ).
  // Ý định trả phí và mua gói vẫn cần tài khoản để biết cộng lượt cho ai.
  const needsAccount = configured && (interestMode || buyMode);
  const guest = configured && !user;
  const canSend =
    (!needsAccount || Boolean(user)) &&
    (interestMode ? interest !== null && Boolean(user) : buyMode ? chosenPlan !== null && contact.trim().length >= 3 : message.trim().length >= 3);
  // lời mời chỉ cho tài khoản thường chưa nhận lượt tặng; cột chưa có thì coi như chưa nhận
  const offersBonus = purpose === 'general' && Boolean(user) && profile?.feedbackBonusGranted !== true && !profile?.aiTrialExempt && profile?.plan !== 'pro';
  const title = interestMode ? 'Góp ý cách xếp lại lịch' : urgentMode ? 'Báo lỗi gấp' : buyMode ? 'Liên hệ mua gói' : 'Góp ý cho Nhịp';
  const subtitle = interestMode
    ? 'Một câu hỏi về phiên bản sau beta'
    : urgentMode
      ? 'Mình xem lỗi này trước các góp ý khác'
      : buyMode
        ? 'Mình sẽ nhắn lại để hướng dẫn bạn'
        : 'Mình đọc từng góp ý để hoàn thiện Nhịp tốt hơn mỗi tuần';
  const device = isMobile ? 'mobile' : 'desktop';
  const buildMessage = () => {
    if (interestMode) return `Ý định trả phí cho xếp lại lịch: ${interest}${interestDetail.trim() ? `\n${interestDetail.trim()}` : ''}`;
    if (buyMode && chosenPlan) return `[Mua gói] Gói ${chosenPlan.name} (${fmtVnd(chosenPlan.priceVnd)}, ${chosenPlan.credits} lượt). Mã tài khoản: ${code || 'chưa đăng nhập'}`;
    if (urgentMode) return `[Khẩn] ${message.trim()}\nTrang: ${pathname} · Thiết bị: ${device} · Mã tài khoản: ${code || 'chưa đăng nhập'}`;
    return message;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!canSend) {
      setErr('Bạn viết thêm vài chữ giúp Nhịp hiểu rõ hơn nhé.');
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await submitFeedback({
      kind: urgentMode ? 'bug' : interestMode || buyMode ? 'idea' : kind,
      mood: interestMode || urgentMode || buyMode ? null : mood,
      message: buildMessage(),
      contact: interestMode ? '' : contact,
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
    if (interestMode && user) dismissPlanInterest(user.id);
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
      <div ref={dialog} className="nmod nmod-fb" role="dialog" tabIndex={-1} aria-modal="true" aria-label={title}>
        <div className="nmod-h">
          <span className="nmod-av">
            <Icon name="chat" size={17} />
          </span>
          <div>
            <h3>{title}</h3>
            {!urgentMode && <span className="nsub">{subtitle}</span>}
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
            <p>{buyMode ? 'Mình đã nhận và sẽ nhắn lại bạn sớm.' : urgentMode ? 'Mình đã nhận báo lỗi và sẽ xem sớm.' : 'Nhịp đã ghi nhận góp ý này rồi.'}{bonus > 0 ? ` Bạn được tặng thêm ${bonus} lượt Trợ lý.` : ''}</p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <div className="nmod-b fb-body">
              {interestMode ? (
                <>
                  <div>Sau beta, Trợ lý dự kiến có hai gói: {PLANS.map((p) => `${p.name} ${fmtVnd(p.priceVnd)} cho ${p.credits} lượt`).join(' và ')}. Bạn có sẵn lòng trả phí để tiếp tục nhờ Nhịp xếp lại lịch không?</div>
                  <div className="fb-kinds" role="group" aria-label="Ý định trả phí">
                    {INTEREST_ANSWERS.map((answer) => (
                      <button key={answer} type="button" className={`fb-kind ai${interest === answer ? ' on' : ''}`} aria-pressed={interest === answer} onClick={() => setInterest(answer)}>
                        {answer}
                      </button>
                    ))}
                  </div>
                  <div className="fb-field">
                    <textarea
                      rows={3}
                      value={interestDetail}
                      maxLength={1800}
                      aria-label="Lợi ích đáng trả phí (tùy chọn)"
                      placeholder="Điều gì khiến phần xếp lại lịch có giá trị với bạn?"
                      onChange={(e) => setInterestDetail(e.target.value)}
                    />
                  </div>
                  <div className="fb-meta">Gửi câu trả lời không tạo đăng ký hoặc khoản phí.</div>
                </>
              ) : buyMode ? (
                <>
                  <div>Bạn quan tâm gói nào?</div>
                  <div className="fb-kinds fb-plans" role="group" aria-label="Chọn gói">
                    {PLANS.map((p) => (
                      <button key={p.id} type="button" className={`fb-kind gold${planId === p.id ? ' on' : ''}`} aria-pressed={planId === p.id} onClick={() => setPlanId(p.id)}>
                        {p.name} · {fmtVnd(p.priceVnd)} · {p.credits} lượt
                      </button>
                    ))}
                  </div>
                  {chosenPlan && <div className="fb-meta">{chosenPlan.credits} lượt, {chosenPlan.note}.</div>}
                  <AccountCode userId={user?.id} buttonClass="b sm" />
                  <div className="fb-field">
                    <input
                      type="text"
                      value={contact}
                      maxLength={160}
                      aria-label="Cách để mình nhắn lại"
                      placeholder="Email hoặc @Threads"
                      onChange={(e) => setContact(e.target.value)}
                    />
                  </div>
                  <div className="fb-meta">Gửi yêu cầu này không tạo đăng ký hoặc khoản phí. Mình sẽ nhắn để hướng dẫn thanh toán.</div>
                </>
              ) : urgentMode ? (
                <>
                  <div className="fb-field">
                    <textarea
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
                          <span className="fb-morb">
                            <MoodFace mood={i} />
                          </span>
                          <span>{m.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="fb-field">
                    <textarea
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
                  </div>
                  {offersBonus && (
                    <div className="fb-meta" role="note">
                      Góp ý đầu tiên (từ {FEEDBACK_BONUS_MIN_CHARS} ký tự) được tặng thêm {FEEDBACK_BONUS_CREDITS} lượt Trợ lý.
                    </div>
                  )}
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
                  <div className="fb-meta">Nếu bạn nhập email hoặc @Threads, Nhịp lưu thông tin này cùng góp ý để phản hồi. Bạn có thể bỏ trống.</div>
                </>
              )}

              {err && <div className="auth-err">{err}</div>}
              {needsAccount && !user && (
                <button type="button" className="b sm" onClick={() => { close(); openAuth(); }}>Đăng nhập Google để gửi</button>
              )}
            </div>

            <div className="nmod-f fb-foot">
              {!urgentMode && <span className="fb-meta">
                Kèm trang {pathname} và loại thiết bị ({isMobile ? 'mobile' : 'desktop'}).{user ? ' Gắn với tài khoản đang đăng nhập.' : guest ? ' Không cần đăng nhập.' : ''}
              </span>}
              <button type="submit" className="b w sm" disabled={busy || !canSend} aria-busy={busy}>
                {busy ? 'Đang gửi…' : buyMode ? 'Gửi yêu cầu' : urgentMode ? 'Gửi báo lỗi' : 'Gửi góp ý'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
