import { useState } from 'react';
import { dismissPlanInterest, shouldAskPlanInterest } from '../../lib/betaInterest';
import { PLAN_PERIOD, PLANS, fmtVnd } from '../../lib/plans';
import { useAuth } from '../../store/auth';

export function PlanInterestPrompt({ buttonClass }: { buttonClass: string }) {
  const user = useAuth((s) => s.user);
  const feedbackOpen = useAuth((s) => s.feedbackModalOpen);
  const open = useAuth((s) => s.openPlanInterest);
  const [dismissed, setDismissed] = useState(false);
  if (!user || feedbackOpen || dismissed || !shouldAskPlanInterest(user.id)) return null;
  const offer = PLANS.map((p) => `${p.name} ${fmtVnd(p.priceVnd)}/${PLAN_PERIOD} (${p.credits} lượt)`).join(' và ');
  return (
    <aside className="plan-interest" aria-label="Phản hồi về xếp lại lịch">
      <p>
        Bạn đã áp dụng hai đề xuất xếp lại lịch. Sau beta, Trợ lý dự kiến có hai gói: {offer}. Duyệt đề xuất không tốn lượt. Bạn thấy thế nào?
      </p>
      <div>
        <button type="button" className={buttonClass} onClick={open}>Trả lời một câu</button>
        <button type="button" className={buttonClass} onClick={() => {
          dismissPlanInterest(user.id);
          setDismissed(true);
        }}>Bỏ qua</button>
      </div>
    </aside>
  );
}
