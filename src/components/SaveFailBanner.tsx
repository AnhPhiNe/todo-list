import { useState } from 'react';
import { downloadBackup } from '../lib/backup';
import { useSaveHealth } from '../store/saveHealth';
import { useStore } from '../store/store';

/**
 * Cảnh báo bền vững khi trình duyệt từ chối lưu dữ liệu. Không tự ẩn như thông báo thường,
 * để thông báo hoàn thành việc không che mất việc dữ liệu sẽ mất khi tải lại.
 */
export function SaveFailBanner() {
  const failed = useSaveHealth((s) => s.failed);
  const retry = useSaveHealth((s) => s.retry);
  const [stillFailing, setStillFailing] = useState(false);
  if (!failed) return null;
  return (
    <div className="save-fail" role="alert">
      <span>
        <b>Chưa lưu được trên máy này.</b> {stillFailing ? 'Vẫn chưa lưu được. Hãy tải bản sao để giữ dữ liệu.' : 'Thay đổi sẽ mất nếu tải lại trang.'}
      </span>
      <span className="save-fail-actions">
        <button type="button" onClick={() => setStillFailing(!retry())}>Thử lại</button>
        <button type="button" onClick={() => downloadBackup(useStore.getState().data, '-chua-luu')}>Tải bản sao</button>
      </span>
    </div>
  );
}
