import { useEffect } from 'react';
import { useAuth } from '../store/auth';
import { hasUnseenUpdate, markUpdatesSeen } from './updates';
import { useFeedbackInbox, useFreshFeedbackCount } from './feedbackInbox';

/**
 * Chạy một lần ở khung app (máy tính và điện thoại):
 * - tải góp ý của người dùng đã đăng nhập (để có chấm báo khi Nhịp trả lời);
 * - người mới thì coi như đã xem các bản cập nhật; người cũ thấy nút "Có gì mới" ở trang Hôm nay.
 */
export function useFeedbackBoot() {
  const user = useAuth((s) => s.user);
  const load = useFeedbackInbox((s) => s.load);
  const userId = user && !user.is_anonymous ? user.id : null;

  useEffect(() => {
    if (userId) void load(userId);
  }, [userId, load]);

  // người mới: ghi nhận luôn là đã xem, để qua màn chào không bị báo tin cũ
  useEffect(() => {
    try {
      if (localStorage.getItem('nhip-welcomed') !== '1') markUpdatesSeen();
    } catch {
      /* bỏ qua */
    }
  }, []);
}

/** Có tin mới ở trang Góp ý: bản cập nhật chưa xem hoặc góp ý vừa có trả lời. */
export function useGopYHasNews(): boolean {
  const fresh = useFreshFeedbackCount();
  return fresh > 0 || hasUnseenUpdate();
}
