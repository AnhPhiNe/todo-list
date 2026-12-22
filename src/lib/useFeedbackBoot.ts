import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { hasUnseenUpdate, takeUpdateNotice } from './updates';
import { useFeedbackInbox, useFreshFeedbackCount } from './feedbackInbox';

/**
 * Chạy một lần ở khung app (máy tính và điện thoại):
 * - tải góp ý của người dùng đã đăng nhập (để có chấm báo khi Nhịp trả lời);
 * - sau một bản mới, hiện thông báo nhỏ "Nhịp vừa cập nhật · Xem" đúng một lần (người mới thì bỏ qua).
 */
export function useFeedbackBoot() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const load = useFeedbackInbox((s) => s.load);
  const userId = user && !user.is_anonymous ? user.id : null;

  useEffect(() => {
    if (userId) void load(userId);
  }, [userId, load]);

  useEffect(() => {
    let isNew = true;
    try {
      isNew = localStorage.getItem('nhip-welcomed') !== '1';
    } catch {
      /* bỏ qua */
    }
    const u = takeUpdateNotice(isNew);
    if (!u) return;
    const id = window.setTimeout(() => {
      useStore.setState({ toast: { id: Date.now(), message: `Nhịp vừa cập nhật: ${u.title}`, action: { label: 'Xem', run: () => navigate('/gop-y?moi=1') } } });
    }, 1800);
    return () => window.clearTimeout(id);
    // chỉ khi mở app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Có tin mới ở trang Góp ý: bản cập nhật chưa xem hoặc góp ý vừa có trả lời. */
export function useGopYHasNews(): boolean {
  const fresh = useFreshFeedbackCount();
  return fresh > 0 || hasUnseenUpdate();
}
