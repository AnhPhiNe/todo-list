import { useEffect, useId, useState, type FormEvent } from 'react';
import { listMyCreditKeys, redeemCreditKey, type CreditKeyRecord } from '../lib/credits';
import { PLAN_KEEP_NOTE, PLAN_FREE_NOTE, PLAN_PERIOD, PLANS, REFUND_NOTE, fmtVnd } from '../lib/plans';
import { usePlanContact } from '../lib/usePlanContact';
import { FREE_BETA_CREDITS, creditBreakdown, useAuth } from '../store/auth';
import { AccountCode } from './AccountCode';
import '../pages/plans.css';

type Variant = 'desktop' | 'mobile';
type Feedback = { tone: 'ok' | 'err'; text: string } | null;

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Phần thân trang "Gói và lượt", dùng chung cho desktop và điện thoại. */
export function PlansView({ variant }: { variant: Variant }) {
  const mobile = variant === 'mobile';
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const openAuth = useAuth((s) => s.openAuthModal);
  const contact = usePlanContact(variant);
  const primary = mobile ? 'm-btn m-btn--primary' : 'b w';
  const ghost = mobile ? 'm-btn' : 'b sm';
  const inputId = useId();
  const hintId = useId();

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
  const { trial, paid, total } = creditBreakdown(profile);

  const planList = (
    <ul className="pl-plans" aria-label="Các gói Trợ lý">
      {PLANS.map((p) => (
        <li key={p.id}>
          <b>{p.name}</b>
          <span className="pl-price">
            {fmtVnd(p.priceVnd)}
            <small>/{PLAN_PERIOD}</small>
          </span>
          <span className="pl-credits">
            {p.credits} lượt · {p.note}
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className={`pl pl--${variant}`}>
      {user ? (
        <>
          <section className="pl-sec pl-balance" aria-labelledby={`${inputId}-bal`}>
            <h2 id={`${inputId}-bal`} className="pl-h">
              Lượt Trợ lý của bạn
            </h2>
            {exempt || isPro ? (
              <p className="pl-big pl-big--text">{exempt ? 'Miễn lượt thử AI' : 'Gói Pro'}</p>
            ) : (
              <>
                <p className="pl-big">
                  <span aria-hidden="true">✦ </span>
                  <b className="m-num">{total}</b> lượt còn lại
                </p>
                <p className="pl-sub m-num">
                  {trial} lượt thử · {paid} lượt đã mua
                </p>
              </>
            )}
            <p className="pl-note">
              {PLAN_FREE_NOTE} {PLAN_KEEP_NOTE}
            </p>
          </section>

          <section className="pl-sec">
            <form className="pl-redeem" onSubmit={(e) => void submit(e)} noValidate>
              <label htmlFor={inputId} className="pl-h">
                Nhập mã
              </label>
              <div className="pl-row">
                <input
                  id={inputId}
                  className={mobile ? 'm-input pl-input' : 'pl-input'}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder="NHIP-XXXX-XXXX-XXXX"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby={hintId}
                />
                <button type="submit" className={primary} disabled={busy || !code.trim()}>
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
        </>
      ) : (
        <section className="pl-sec" aria-label="Đăng nhập">
          <p className="pl-note">Đăng nhập để xem số lượt còn lại và nhập mã nạp lượt. Bạn nhận {FREE_BETA_CREDITS} lượt thử khi đăng ký.</p>
          <div className="pl-acts">
            <button type="button" className={primary} onClick={openAuth}>
              Đăng nhập
            </button>
          </div>
        </section>
      )}

      <section className="pl-sec" aria-labelledby={`${inputId}-plans`}>
        <h2 id={`${inputId}-plans`} className="pl-h">
          Các gói
        </h2>
        {planList}
        <p className="pl-note">Gửi kèm mã tài khoản khi liên hệ để mình cộng lượt đúng người.</p>
        {user && <AccountCode userId={user.id} buttonClass={ghost} />}
        <div className="pl-acts">
          <button type="button" className={user ? primary : ghost} onClick={contact}>
            Liên hệ mua gói
          </button>
        </div>
      </section>

      {user && (
        <section className="pl-sec" aria-labelledby={`${inputId}-his`}>
          <h2 id={`${inputId}-his`} className="pl-h">
            Lịch sử nạp
          </h2>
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
        </section>
      )}

      <section className="pl-sec" aria-labelledby={`${inputId}-faq`}>
        <h2 id={`${inputId}-faq`} className="pl-h">
          Hỏi nhanh
        </h2>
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
      </section>
    </div>
  );
}
