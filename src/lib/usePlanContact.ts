import { recordPlanContactClick } from './betaInterest';
import { CONTACT_THREADS_URL } from './plans';
import { submitFeedback } from './supabase';
import { useAuth } from '../store/auth';

/**
 * Hành động "Liên hệ mua gói": có CONTACT_THREADS_URL thì mở Threads ở tab mới (và ghi nhận một lần bấm),
 * trống thì mở hộp góp ý "Liên hệ mua gói" trong app.
 */
export function usePlanContact(variant: 'desktop' | 'mobile'): () => void {
  const user = useAuth((s) => s.user);
  const openBuyPlan = useAuth((s) => s.openBuyPlan);
  return () => {
    if (!CONTACT_THREADS_URL) {
      openBuyPlan();
      return;
    }
    window.open(CONTACT_THREADS_URL, '_blank', 'noopener,noreferrer');
    if (user) {
      recordPlanContactClick(user.id, (message) =>
        submitFeedback({ kind: 'idea', mood: null, message, page: '/goi', viewport: variant, userId: user.id }),
      );
    }
  };
}
