import { fmtDateFull, toIso } from '../lib/time';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { listMyCreditKeys, redeemCreditKey, type CreditKeyRecord } from '../lib/credits';
import { CONTACT_THREADS_URL, PLAN_NO_EXPIRY, PLAN_UNIT_NOTE, PLANS, REFUND_NOTE, bestValuePlanId, fmtVnd, savingsPct } from '../lib/plans';
import { usePlanContact } from '../lib/usePlanContact';
import { AccountCode } from './AccountCode';
import { FREE_BETA_CREDITS, creditBreakdown, useAuth } from '../store/auth';
import '../pages/plans.css';

type Variant = 'desktop' | 'mobile';
type Feedback = { tone: 'ok' | 'err'; text: string } | null;

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return fmtDateFull(toIso(d));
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
  const best = bestValuePlanId();

  return (
    <div className={`pl pl--${variant}`}>
      {user ? (
        <section className="pl-hero" aria-labelledby={`${inputId}-bal`}>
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
              {p.id === best && <em className="pl-badge">{savingsPct(p) > 0 ? `Lợi hơn · −${savingsPct(p)}%` : 'Lợi hơn'}</em>}
              <b>{p.name}</b>
              <span className="pl-price">{fmtVnd(p.priceVnd)}</span>
              <span className="pl-credits">{p.credits} lượt Trợ lý</span>
              <span className="pl-pnote">{PLAN_NO_EXPIRY}</span>
            </li>
          ))}
        </ul>
        <p className="pl-note">{PLAN_UNIT_NOTE}</p>
        <div className="pl-acts">
          <button type="button" className={primary} onClick={contact}>
            Liên hệ mua gói
          </button>
        </div>
        <p className="pl-alt">
          <b>Muốn thử thêm?</b> Kể mình nghe bạn đã dùng Trợ lý thế nào, mình tặng thêm lượt nhé.{' '}
          {CONTACT_THREADS_URL ? (
            <a className="pl-mini" href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">
              Nhắn mình qua Threads
            </a>
          ) : (
            <button type="button" className="pl-mini" onClick={openFeedback}>
              Nhắn mình
            </button>
          )}
        </p>
        {user && <AccountCode userId={user.id} buttonClass="pl-mini" />}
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
          {REFUND_NOTE.length > 0 && (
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

      <p className="pl-hint" style={{ paddingTop: 10 }}>
        <a href="/chinh-sach-rieng-tu" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 }}>
          Chính sách riêng tư
        </a>
        {' · '}
        <a href="/dieu-khoan" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 }}>
          Điều khoản
        </a>
      </p>
    </div>
  );
}
