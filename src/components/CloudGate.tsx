import { useEffect, useState, type ReactNode } from 'react';
import { ListSkeleton } from '../lib/lazyRoute';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';

/** Quá thời gian này mà máy chủ chưa trả lời thì thôi chờ và hiện dữ liệu trên máy. */
export const CLOUD_WAIT_MS = 8000;

/**
 * Đã đăng nhập mà máy này chưa kéo xong dữ liệu đám mây lần đầu (chưa có phiên bản nào, chưa đồng bộ xong).
 * Lỗi mạng hay xung đột thì không chờ nữa, để người dùng thấy dữ liệu có sẵn trên máy.
 */
export function useCloudLoading(): boolean {
  const waiting = useAuth((s) => Boolean(s.user) && s.lastSyncedAt === null && (s.syncState === 'idle' || s.syncState === 'syncing'));
  const neverSynced = useStore((s) => s.cloudVersion === null);
  const [timedOut, setTimedOut] = useState(false);
  const loading = waiting && neverSynced && !timedOut;
  useEffect(() => {
    if (!waiting || !neverSynced) {
      setTimedOut(false);
      return;
    }
    const id = setTimeout(() => setTimedOut(true), CLOUD_WAIT_MS);
    return () => clearTimeout(id);
  }, [waiting, neverSynced]);
  return loading;
}

/** Hôm nay, Hộp việc, Lịch: lúc dữ liệu đám mây chưa về, hiện khung xám dạng danh sách thay vì màn trống. */
export function CloudGate({ children, full = false }: { children: ReactNode; full?: boolean }) {
  const loading = useCloudLoading();
  if (!loading) return <>{children}</>;
  return (
    <div className={full ? 'cloud-gate cloud-gate--full' : 'cloud-gate'} data-testid="cloud-gate">
      <div className="skel skel-title" aria-hidden="true" />
      <ListSkeleton rows={full ? 5 : 4} />
    </div>
  );
}
