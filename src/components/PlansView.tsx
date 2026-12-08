import { fmtDateFull, toIso } from '../lib/time';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { listMyCreditKeys, redeemCreditKey, type CreditKeyRecord } from '../lib/credits';
import { CONTACT_THREADS_URL, PLAN_NO_EXPIRY, PLAN_UNIT_NOTE, PLANS, REFUND_NOTE, accountCode, bestValuePlanId, fmtVnd, savingsPct, type Plan } from '../lib/plans';
import { copyText } from '../lib/clipboard';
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
  const [pick, setPick] = useState<Plan['id'] | null>(null);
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
  const { trial, paid, total } = creditBreakdown(profile);
  const out = Boolean(user && profile && !unlimited && total <= 0);
  const best = bestValuePlanId();
  const chosen = PLANS.find((p) => p.id === pick) ?? PLANS.find((p) => p.id === best) ?? PLANS[PLANS.length - 1];
  const acct = accountCode(user?.id);

  const buyMsg = `Chào Nhịp, mình muốn mua gói ${chosen.name} (${fmtVnd(chosen.priceVnd)}, ${chosen.credits} lượt).${acct ? ` Mã tài khoản: ${acct}.` : ''}`;
  // Bước 1: chép lời nhắn (trong cú bấm nên được quyền ghi bộ nhớ tạm) và hiện khung hướng dẫn ngay trong Nhịp,
  // chưa rời trang, để người dùng biết lời nhắn đã chép và cần làm gì ở Threads.
  // Không có Threads thì mở thẳng hộp "Liên hệ mua gói" trong app như trước.
  const buy = () => {
    if (!CONTACT_THREADS_URL) {
      contact();
      return;
    }
    setCopied(null);
    setReady(true);
    void copyText(buyMsg).then(setCopied);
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
                <p className="pl-big">
                  <b className="m-num">{total}</b> lượt còn lại
                </p>
                {out ? (
                  <p className="pl-sub">Đã hết lượt. Liên hệ mua gói bên dưới để dùng tiếp.</p>
                ) : (
                  <p className="pl-sub m-num">
                    {trial} lượt thử · {paid} lượt đã mua
                  </p>
                )}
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
          Liên hệ để mua gói
        </h2>
        <ul className="pl-plans" aria-label="Các gói Trợ lý">
          {PLANS.map((p) => (
            <li key={p.id} className={'pl-plan' + (p.id === best ? ' pl-plan--best' : '') + (p.id === chosen.id ? ' on' : '')}>
              <button type="button" className="pl-plan-pick" aria-pressed={p.id === chosen.id} onClick={() => {
                  setPick(p.id);
                  setReady(false); // đổi gói thì lời nhắn đã chép không còn đúng: quay về nút Liên hệ
                }}>
                {p.id === best && <em className="pl-badge">{savingsPct(p) > 0 ? `Lợi hơn · −${savingsPct(p)}%` : 'Lợi hơn'}</em>}
                <b>{p.name}</b>
                <span className="pl-price">{fmtVnd(p.priceVnd)}</span>
                <span className="pl-credits">{p.credits} lượt Trợ lý</span>
                <span className="pl-pnote">{PLAN_NO_EXPIRY}</span>
                <i className="pl-tick" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {ready ? (
          <div className="pl-ready" role="region" aria-label="Liên hệ mua gói">
            <p className="pl-ready-h" aria-live="polite">
              {copied === false ? 'Chưa chép được, bạn bấm Chép lại nhé' : `Đã chép lời nhắn mua gói ${chosen.name}`}
            </p>
            <blockquote className="pl-ready-msg">{buyMsg}</blockquote>
            <p className="pl-ready-how">
              Mở Threads, bấm <b>Nhắn tin</b> trên trang của mình, dán lời nhắn rồi gửi. Mình trả lời trong 24 giờ.
            </p>
            <div className="pl-ready-acts">
              <button type="button" className={primary} onClick={contact}>
                Mở Threads
              </button>
              <button type="button" className={ghost} onClick={() => void copyText(buyMsg).then(setCopied)}>
                {copied === true ? 'Đã chép' : 'Chép lại'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="pl-acts">
              <button type="button" className={primary + ' pl-buy'} onClick={buy}>
                Liên hệ mua gói {chosen.name}
              </button>
            </div>
            <p className="pl-buy-hint">Nhịp chép sẵn lời nhắn có mã tài khoản cho bạn.</p>
          </>
        )}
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
            <dt>Một lượt là gì?</dt>
            <dd>{PLAN_UNIT_NOTE}</dd>
          </div>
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
          <div>
            <dt>Muốn thử thêm?</dt>
            <dd>
              Kể mình nghe bạn đã dùng Trợ lý thế nào, mình tặng thêm lượt nhé.{' '}
              {CONTACT_THREADS_URL ? (
                <a className="pl-mini" href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">
                  Nhắn mình qua Threads
                </a>
              ) : (
                <button type="button" className="pl-mini" onClick={openFeedback}>
                  Nhắn mình
                </button>
              )}
            </dd>
          </div>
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
