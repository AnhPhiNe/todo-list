import { TodayView } from './today/TodayView';

/** Trang Hôm nay (máy tính): lời chào, một việc chính, ô Tiếp theo và thói quen trên tranh bên hồ. Phần chung với điện thoại nằm ở TodayView. */
export function TodayPage() {
  return <TodayView mobile={false} />;
}
