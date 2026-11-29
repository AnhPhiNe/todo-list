import type { ReactNode } from 'react';
import { recordPlanContactClick } from '../../lib/betaInterest';
import { CONTACT_THREADS_URL, PLAN_FREE_NOTE, PLAN_PERIOD, PLAN_RULE, PLANS, accountCode, fmtVnd } from '../../lib/plans';
import { submitFeedback } from '../../lib/supabase';
import { useAuth } from '../../store/auth';
import { AccountCode } from '../AccountCode';

/**
 * Đề xuất gói khi hết lượt Trợ lý: hai gói, quy tắc lượt, mã tài khoản và nút liên hệ.
 * Có CONTACT_THREADS_URL thì mở Threads ở tab mới; trống thì mở hộp góp ý "Liên hệ mua gói" trong app.
 */
export function PlanOffer({ variant, children }: { variant: 'desktop' | 'mobile'; children?: ReactNode }) {
  const user = useAuth((s) => s.user);
  const openBuyPlan = useAuth((s) => s.openBuyPlan);
  const mobile = variant === 'mobile';
  const primary = mobile ? 'm-btn m-btn--primary' : 'b w sm';
  const ghost = mobile ? 'm-btn' : 'b sm';

  const contact = () => {
    if (!CONTACT_THREADS_URL) {
      openBuyPlan();
      return;
    }
    window.open(CONTACT_THREADS_URL, '_blank', 'noopener,noreferrer');
    if (user) {
      recordPlanContactClick(user.id, (message) =>
        submitFeedback({ kind: 'idea', mood: null, message, page: '/tro-ly', viewport: mobile ? 'mobile' : 'desktop', userId: user.id }),
      );
    }
  };

  return (
    <div className={`plan-offer plan-offer--${variant}`}>
      <ul className="po-plans" aria-label="Các gói Trợ lý">
        {PLANS.map((p) => (
          <li key={p.id}>
            <b>{p.name}</b>
            <span className="po-price">
              {fmtVnd(p.priceVnd)}
              <small>/{PLAN_PERIOD}</small>
            </span>
            <span className="po-credits">{p.credits} lượt · {p.note}</span>
          </li>
        ))}
      </ul>
      <p className="po-note">
        {PLAN_FREE_NOTE} {PLAN_RULE} Gửi kèm mã tài khoản khi liên hệ.
      </p>
      {user && accountCode(user.id) && (
        <div className="po-code">
          <AccountCode userId={user.id} buttonClass={ghost} />
        </div>
      )}
      <div className="po-acts">
        <button type="button" className={primary} onClick={contact}>
          Liên hệ mua gói
        </button>
        {children}
      </div>
    </div>
  );
}
