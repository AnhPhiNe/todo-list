import { useOpenSheets } from '../mobile/BottomSheet';
import { isWelcomed } from '../pages/ChaoPage';
import { useAssistant } from '../store/assistant';
import { useAuth } from '../store/auth';
import { loadRun } from '../store/focus';
import { useStore } from '../store/store';
import { useTodayUi } from '../store/todayUi';

/** Không có thông báo, bảng, khung chat, phiên tập trung nào đang chiếm người dùng: lúc này mới nên mời một điều gì. */
export function useLucRanh(): boolean {
  const toast = useStore((s) => Boolean(s.toast));
  const bang = useOpenSheets((s) => s.count > 0);
  const user = useAuth((s) => Boolean(s.user));
  const hoi = useAuth((s) => s.authModalOpen || s.feedbackModalOpen);
  const chat = useAssistant((s) => s.panelOpen);
  const ngam = useTodayUi((s) => s.ngam);
  const phien = loadRun();
  return !toast && !bang && !hoi && !chat && !ngam && !(phien && !phien.ended) && (user || isWelcomed());
}
