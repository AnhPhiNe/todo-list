import { TodayView } from '../pages/today/TodayView';

/** Hôm nay trên điện thoại: cùng TodayView với máy tính (cùng việc được chọn ở cùng một phút). Lời mời cài app nằm ở khung (MobileShell). */
export function MobileToday() {
  return <TodayView mobile />;
}
