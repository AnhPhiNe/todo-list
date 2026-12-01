import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { listMyCreditKeys, redeemCreditKey, type CreditKeyRecord } from '../lib/credits';
import { CONTACT_THREADS_URL, PLAN_NO_EXPIRY, PLAN_UNIT_NOTE, PLANS, REFUND_NOTE, bestValuePlanId, fmtVnd, savingsPct } from '../lib/plans';
import { usePlanContact } from '../lib/usePlanContact';
import { AccountCode } from './AccountCode';
import { FREE_BETA_CREDITS, creditBreakdown, totalCredits, useAuth } from '../store/auth';
import '../pages/plans.css';

type Variant = 'desktop' | 'mobile';
type Feedback = { tone: 'ok' | 'err'; text: string } | null;

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Vòng tiến độ số lượt còn lại (tím Dusk Iris vì đây là lượt của Trợ lý); `frac` 0..1. */
function CreditRing({ frac, unlimited }: { frac: number; unlimited: boolean }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const f = unlimited ? 1 : Math.max(0, Math.min(1, frac));
  return (
    <svg className="pl-ring" viewBox="0 0 76 76" aria-hidden="true">
      <circle cx="38" cy="38" r={r} className="pl-ring-track" />
      <circle cx="38" cy="38" r={r} className="pl-ring-bar" strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 38 38)" />
      <path className="pl-ring-spark" d="M38 27l2.6 7.4L48 37l-7.4 2.6L38 47l-2.6-7.4L28 37l7.4-2.6z" />
    </svg>
  );
}

/** Phần thân trang "Gói và lượt", dùng chung cho desktop và điện thoại. */
export function PlansView({ variant }: { variant: Variant }) {
  const mobile = variant === 'mobile';
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const openAuth = useAuth((s) => s.openAuthModal);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const contact = usePlanContact(variant);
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
  const { trial, paid, total } = creditBreakdown(profile);
  const granted = totalCredits(profile);
  const best = bestValuePlanId();

  return (
    <div className={`pl pl--${variant}`}>
      {user ? (
        <section className="pl-hero" aria-labelledby={`${inputId}-bal`}>
          <CreditRing frac={granted > 0 ? total / granted : 0} unlimited={unlimited} />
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
                <p className="pl-big">
                  <b className="m-num">{total}</b> lượt còn lại
                </p>
                <p className="pl-sub m-num">
                  {trial} lượt thử · {paid} lượt đã mua
                </p>
              </>
            )}
          </div>
        </section>
      ) : (
        <section className="pl-login" aria-label="Đăng nhập">
          <p>Đăng nhập để xem số lượt còn lại. Bạn nhận {FREE_BETA_CREDITS} lượt thử khi đăng ký.</p>
          <button type="button" className={ghost} onClick={openAuth}>
            Đăng nhập
          </button>
        </section>
      )}

      <section className="pl-sec" aria-labelledby={`${inputId}-plans`}>
        <h2 id={`${inputId}-plans`} className="pl-h">
          Các gói
        </h2>
        <ul className="pl-plans" aria-label="Các gói Trợ lý">
          {PLANS.map((p) => (
            <li key={p.id} className={p.id === best ? 'pl-plan pl-plan--best' : 'pl-plan'}>
              {p.id === best && <em className="pl-badge">Lợi hơn</em>}
              <b>{p.name}</b>
              <span className="pl-price">{fmtVnd(p.priceVnd)}</span>
              <span className="pl-credits">{p.credits} lượt Trợ lý</span>
              <span className="pl-pnote">{PLAN_NO_EXPIRY}</span>
              {p.id === best && savingsPct(p) > 0 && <span className="pl-save m-num">Tiết kiệm ~{savingsPct(p)}%</span>}
            </li>
          ))}
        </ul>
        <div className="pl-acts">
          <button type="button" className={primary} onClick={contact}>
            Liên hệ mua gói
          </button>
        </div>
        <p className="pl-note pl-note--c">{PLAN_UNIT_NOTE}</p>
        {user && <AccountCode userId={user.id} buttonClass={ghost} label="Gửi kèm mã tài khoản" />}
      </section>

      {user && (
        <section className="pl-sec pl-redeem-sec">
          <button
            type="button"
            className="pl-link"
            aria-expanded={redeemOpen}
            aria-controls={redeemPanelId}
            onClick={() => setRedeemOpen((v) => !v)}
          >
            Đã có mã? <span>Nhập mã</span>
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
              Mã nhận được sau khi mua gói. Mỗi mã dùng một lần.
            </p>
            <p className={`pl-result${feedback ? ` pl-result--${feedback.tone}` : ''}`} role="status" aria-live="polite">
              {feedback?.text ?? ''}
            </p>
          </form>
        </section>
      )}

      <section className="pl-sec pl-trial" aria-labelledby={`${inputId}-trial`}>
        <h2 id={`${inputId}-trial`} className="pl-h">
          Muốn thử thêm?
        </h2>
        <p className="pl-note">Kể mình nghe bạn đã dùng Trợ lý thế nào, mình tặng thêm lượt nhé.</p>
        <div className="pl-acts">
          {CONTACT_THREADS_URL ? (
            <a className={ghost} href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">
              Nhắn mình qua Threads
            </a>
          ) : (
            <button type="button" className={ghost} onClick={openFeedback}>
              Nhắn mình
            </button>
          )}
        </div>
        {user && <AccountCode userId={user.id} buttonClass={ghost} label="Gửi kèm mã tài khoản" />}
      </section>

      {user && (
        <details className="pl-fold">
          <summary>Lịch sử nạp</summary>
          <ul className="pl-history">
            <li>
              <span>Lượt thử và lượt tặng</span>
              <b className="m-num">+{profile?.aiCredits ?? FREE_BETA_CREDITS} lượt</b>
            </li>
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
          {history && history.length === 0 && <p className="pl-hint">Bạn chưa nạp mã nào.</p>}
        </details>
      )}

      <details className="pl-fold">
        <summary>Hỏi nhanh</summary>
        <dl className="pl-faq">
          <div>
            <dt>Thanh toán thế nào?</dt>
            <dd>Chuyển khoản theo hướng dẫn khi bạn liên hệ. Bạn nhận mã trong 24 giờ.</dd>
          </div>
          <div>
            <dt>Lượt có hết hạn không?</dt>
            <dd>Không. Lượt mua dùng đến khi hết.</dd>
          </div>
          {REFUND_NOTE && (
            <div>
              <dt>Hoàn tiền?</dt>
              <dd>{REFUND_NOTE}</dd>
            </div>
          )}
        </dl>
      </details>
    </div>
  );
}
