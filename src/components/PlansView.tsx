import { fmtDateFull, toIso } from '../lib/time';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { listMyCreditKeys, redeemCreditKey, type CreditKeyRecord } from '../lib/credits';
import { CONTACT_THREADS_URL, PLAN_UNIT_NOTE, REFUND_NOTE, accountCode } from '../lib/plans';
import { copyText } from '../lib/clipboard';
import { AccountCode } from './AccountCode';
import { FREE_DAILY_TURNS, creditBreakdown, dailyLimit, useAuth } from '../store/auth';
import '../pages/plans.css';

type Variant = 'desktop' | 'mobile';
type Feedback = { tone: 'ok' | 'err'; text: string } | null;

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return fmtDateFull(toIso(d));
}

/** Phần thân trang "Lượt Trợ lý" (đường dẫn /goi), dùng chung cho desktop và điện thoại. */
export function PlansView({ variant }: { variant: Variant }) {
  const mobile = variant === 'mobile';
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const openAuth = useAuth((s) => s.openAuthModal);
  const primary = mobile ? 'm-btn m-btn--primary' : 'b w';
  const ghost = mobile ? 'm-btn' : 'b sm';
  const inputId = useId();
  const hintId = useId();
  const redeemPanelId = useId();
  const codeRef = useRef<HTMLInputElement>(null);

  const [redeemOpen, setRedeemOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [history, setHistory] = useState<CreditKeyRecord[] | null | undefined>(undefined);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setHistory(undefined);
    void listMyCreditKeys().then((rows) => alive && setHistory(rows));
    return () => {
      alive = false;
    };
  }, [userId]);

  // mở ô nhập mã thì đưa con trỏ vào ô ngay
  useEffect(() => {
    if (redeemOpen) codeRef.current?.focus();
  }, [redeemOpen]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setFeedback(null);
    const res = await redeemCreditKey(code);
    setBusy(false);
    if (res.ok) {
      setFeedback({ tone: 'ok', text: `Đã thêm ${res.added} lượt` });
      setCode('');
      void listMyCreditKeys().then((rows) => setHistory(rows));
    } else {
      setFeedback({ tone: 'err', text: res.message });
    }
  };

  const exempt = Boolean(profile?.aiTrialExempt);
  const isPro = profile?.plan === 'pro';
  const unlimited = exempt || isPro;
  const { daily, reserve, total } = creditBreakdown(profile);
  const limit = dailyLimit(profile) || FREE_DAILY_TURNS;
  const out = Boolean(user && profile && !unlimited && total <= 0);
  const acct = accountCode(user?.id);

  const askMsg = `Chào Nhịp, mình muốn xin thêm lượt Trợ lý để trải nghiệm.${acct ? ` Mã tài khoản: ${acct}.` : ''}`;
  // Bước 1: chép lời nhắn (trong cú bấm nên được quyền ghi bộ nhớ tạm) và hiện khung hướng dẫn ngay trong Nhịp,
  // chưa rời trang, để người dùng biết lời nhắn đã chép và cần làm gì ở Threads.
  const ask = () => {
    setCopied(null);
    setReady(true);
    void copyText(askMsg).then(setCopied);
  };

  return (
    <div className={`pl pl--${variant}`}>
      {user ? (
        <section className={'pl-hero' + (out ? ' pl-hero--out' : '')} aria-labelledby={`${inputId}-bal`}>
          <div className="pl-hero-txt">
            <h2 id={`${inputId}-bal`} className="pl-h">
              Lượt Trợ lý của bạn
            </h2>
            {unlimited ? (
              <>
                <p className="pl-big pl-big--text">Không giới hạn</p>
                <p className="pl-sub">{exempt ? 'Miễn lượt thử AI' : 'Gói Pro'}</p>
              </>
            ) : (
              <>
                {reserve === 0 && limit <= 8 && (
                  <div className="pl-den" role="img" aria-label={`Còn ${daily} trong ${limit} lượt hôm nay`}>
                    {Array.from({ length: limit }, (_, i) => (
                      <img key={i} src="/ho/den-troi.webp" alt="" className={i < daily ? 'sang' : ''} width={44} height={56} />
                    ))}
                  </div>
                )}
                <p className="pl-big">
                  Còn <b className="m-num">{total}</b> lượt{reserve === 0 ? ' hôm nay' : ''}
                </p>
                <p className="pl-sub">
                  {out
                    ? `Hôm nay bạn đã dùng hết ${limit} lượt. Lượt mới có lúc 0 giờ.`
                    : `Mỗi ngày ${limit} lượt miễn phí, làm mới lúc 0 giờ.`}
                </p>
                <p className="pl-sub">Trợ lý chỉ hỏi lại cho rõ thì không tính lượt, tối đa 2 lần mỗi ngày.</p>
                {reserve > 0 && <p className="pl-sub m-num">Thêm {reserve} lượt dự phòng, không hết hạn.</p>}
              </>
            )}
          </div>
        </section>
      ) : (
        <section className="pl-login" aria-label="Đăng nhập">
          <p>Đăng nhập để dùng {FREE_DAILY_TURNS} lượt Trợ lý miễn phí mỗi ngày.</p>
          <button type="button" className={ghost} onClick={openAuth}>
            Đăng nhập
          </button>
        </section>
      )}

      <section className="pl-letter" aria-labelledby={`${inputId}-letter`}>
        <h2 id={`${inputId}-letter`} className="pl-h">
          Đôi lời từ người làm Nhịp
        </h2>
        <p className="pl-note">
          Nhịp do một bạn sinh viên tự làm. Trợ lý chạy bằng AI nên lượt nào cũng tốn chút phí, vì vậy mỗi ngày bạn có{' '}
          {FREE_DAILY_TURNS} lượt miễn phí.
        </p>
        <p className="pl-note">Cần thêm lượt để trải nghiệm? Nhắn mình qua Threads nhé.</p>
        <p className="pl-sign">Người làm Nhịp</p>
        {ready ? (
          <div className="pl-ready" role="region" aria-label="Nhắn xin thêm lượt">
            <p className="pl-ready-h" aria-live="polite">
              {copied === false ? 'Chưa chép được, bạn bấm Chép lại nhé' : 'Đã chép lời nhắn cho bạn'}
            </p>
            <blockquote className="pl-ready-msg">{askMsg}</blockquote>
            <p className="pl-ready-how">
              Mở Threads, bấm <b>Nhắn tin</b> trên trang của mình, dán lời nhắn rồi gửi. Mình thường trả lời trong 24 giờ.
            </p>
            <div className="pl-ready-acts">
              <button type="button" className={primary} onClick={() => window.open(CONTACT_THREADS_URL, '_blank', 'noopener,noreferrer')}>
                Mở Threads
              </button>
              <button type="button" className={ghost} onClick={() => void copyText(askMsg).then(setCopied)}>
                {copied === true ? 'Đã chép' : 'Chép lại'}
              </button>
            </div>
          </div>
        ) : (
          <div className="pl-acts">
            <button type="button" className={primary + ' pl-buy'} onClick={ask}>
              Nhắn mình qua Threads
            </button>
          </div>
        )}
        {user && <AccountCode userId={user.id} buttonClass="pl-mini" />}
      </section>

      <div className="pl-nhom">
      {user && (
        <section className="pl-redeem-sec">
          <button
            type="button"
            className="pl-link"
            aria-expanded={redeemOpen}
            aria-controls={redeemPanelId}
            onClick={() => setRedeemOpen((v) => !v)}
          >
            Có mã thêm lượt? <span>Nhập mã</span>
            <i aria-hidden="true">›</i>
          </button>
          <form id={redeemPanelId} className="pl-redeem" hidden={!redeemOpen} onSubmit={(e) => void submit(e)} noValidate>
            <div className="pl-row">
              <input
                id={inputId}
                ref={codeRef}
                className={mobile ? 'm-input pl-input' : 'pl-input'}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (feedback) setFeedback(null);
                }}
                aria-label="Nhập mã"
                placeholder="NHIP-XXXX-XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                aria-describedby={hintId}
              />
              <button type="submit" className={primary} disabled={busy || !code.trim()} aria-busy={busy}>
                {busy ? 'Đang kiểm tra…' : 'Thêm lượt'}
              </button>
            </div>
            <p id={hintId} className="pl-hint">
              Mã do Nhịp gửi khi bạn nhắn xin thêm lượt. Mỗi mã dùng một lần.
            </p>
            <p className={`pl-result${feedback ? ` pl-result--${feedback.tone}` : ''}`} role="status" aria-live="polite">
              {feedback?.text ?? ''}
            </p>
          </form>
        </section>
      )}

      {user && (
        <details className="pl-fold">
          <summary>Lịch sử nạp</summary>
          <ul className="pl-history">
            {(profile?.aiCredits ?? 0) > 0 && (
              <li>
                <span>Lượt thử cũ và lượt tặng</span>
                <b className="m-num">+{profile?.aiCredits} lượt</b>
              </li>
            )}
            {(history ?? []).map((r, i) => (
              <li key={`${r.codeTail}-${r.redeemedAt}-${i}`}>
                <span>
                  {r.label || 'Mã nạp lượt'}
                  <small className="m-num">
                    {[r.codeTail && `…${r.codeTail}`, fmtDate(r.redeemedAt)].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <b className="m-num">+{r.credits} lượt</b>
              </li>
            ))}
          </ul>
          {history === null && <p className="pl-hint">Chưa đọc được lịch sử nạp lúc này.</p>}
          {history && history.length === 0 && !(profile?.aiCredits ?? 0) && <p className="pl-hint">Bạn chưa nạp mã nào.</p>}
        </details>
      )}

      <details className="pl-fold">
        <summary>Hỏi nhanh</summary>
        <dl className="pl-faq">
          <div>
            <dt>Một lượt là gì?</dt>
            <dd>{PLAN_UNIT_NOTE}</dd>
          </div>
          <div>
            <dt>Lượt làm mới khi nào?</dt>
            <dd>Mỗi ngày lúc 0 giờ (giờ Việt Nam). Lượt chưa dùng không cộng dồn sang hôm sau.</dd>
          </div>
          <div>
            <dt>Lượt dự phòng là gì?</dt>
            <dd>Lượt nhận bằng mã. Nhịp chỉ dùng tới khi bạn đã hết lượt trong ngày, và lượt này không hết hạn.</dd>
          </div>
          {REFUND_NOTE.length > 0 && (profile?.aiPaidCredits ?? 0) > 0 && (
            <div>
              <dt>Hoàn tiền?</dt>
              <dd>
                {REFUND_NOTE.map((line) => (
                  <span key={line} className="pl-line">
                    {line}
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>
      </details>
      </div>

      <p className="pl-chan">
        <a href="/chinh-sach-rieng-tu" className="pl-luat">
          Chính sách riêng tư
        </a>
        {' '}
        <a href="/dieu-khoan" className="pl-luat">
          Điều khoản
        </a>
      </p>
    </div>
  );
}
