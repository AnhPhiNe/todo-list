import { TodayView } from '../pages/today/TodayView';
import { MobileInstallCard } from '../components/InstallPrompt';
import { useGuideStatus } from '../components/BatDauStrip';
import { useAssistant } from '../store/assistant';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { useOpenSheets } from './BottomSheet';
import { isWelcomed } from '../pages/ChaoPage';
import { recordFirstSeen } from '../lib/install';
import { useClock } from '../lib/useClock';

/**
 * Hôm nay trên điện thoại: cùng TodayView với máy tính (cùng việc được chọn ở cùng một phút).
 * Mỗi lúc chỉ nhắc một điều: màn Chào, rồi dải Bắt đầu, rồi lời mời cài; lời mời cài chỉ hiện khi dải đã xong hoặc đã ẩn.
 */
export function MobileToday() {
  const toastOn = useStore((s) => Boolean(s.toast));
  const sheetsOpen = useOpenSheets((s) => s.count > 0);
  const user = useAuth((s) => s.user);
  const authOpen = useAuth((s) => s.authModalOpen || s.feedbackModalOpen);
  const assistantOpen = useAssistant((s) => s.panelOpen);
  const guide = useGuideStatus();
  const { today } = useClock();
  // thẻ cài app chỉ hiện khi dải đã xong hoặc đã ẩn, hoặc từ ngày thứ 2 dùng Nhịp trên máy này
  const day2 = recordFirstSeen() < today;
  const inviteBusy = toastOn || sheetsOpen || authOpen || assistantOpen || !(user || isWelcomed()) || (guide.visible && !day2);
  return (
    <>
      <TodayView mobile />
      <div className="hn-inst"><MobileInstallCard busy={inviteBusy} /></div>
    </>
  );
}
