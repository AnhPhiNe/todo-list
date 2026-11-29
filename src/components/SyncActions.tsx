import { useState } from 'react';
import { canImportGuestData, importGuestData, reloadCloudVersion, retryCloudSync } from '../lib/cloudSync';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';

export function SyncActions({ buttonClass, exportData }: { buttonClass: string; exportData: () => void }) {
  const sync = useAuth((s) => s.syncState);
  const user = useAuth((s) => s.user);
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
  const [confirm, setConfirm] = useState<'guest' | 'cloud' | null>(null);
  if (!user) return null;

  if (sync === 'conflict') {
    return (
      <div className="sync-actions" role="status">
        <p>Thiết bị này và bản đồng bộ có thay đổi khác nhau. Bản trên máy vẫn được giữ.</p>
        <button type="button" className={buttonClass} onClick={exportData}>Tải bản sao trên máy</button>
        {confirm === 'cloud' ? (
          <>
            <p>Nạp bản đồng bộ sẽ thay thế dữ liệu trên máy. Hãy tải bản sao trước nếu muốn giữ cả hai.</p>
            <button type="button" className={buttonClass} onClick={() => {
              setConfirm(null);
              void reloadCloudVersion();
            }}>Xác nhận nạp bản đồng bộ</button>
            <button type="button" className={buttonClass} onClick={() => setConfirm(null)}>Giữ bản trên máy</button>
          </>
        ) : (
          <button type="button" className={buttonClass} onClick={() => setConfirm('cloud')}>Nạp bản đồng bộ…</button>
        )}
      </div>
    );
  }

  if (sync === 'error') {
    return <button type="button" className={buttonClass} onClick={retryCloudSync}>Thử đồng bộ lại</button>;
  }

  if (!canImportGuestData(data)) return null;
  return (
    <div className="sync-actions">
      {confirm === 'guest' ? (
        <>
          <p>Sao chép việc, thói quen và Nhật ký từ chế độ khách vào tài khoản đang đăng nhập?</p>
          <button type="button" className={buttonClass} onClick={() => {
            setConfirm(null);
            if (!importGuestData()) say('Chưa nhập được dữ liệu. Hãy kiểm tra trạng thái đồng bộ.');
          }}>Xác nhận nhập</button>
          <button type="button" className={buttonClass} onClick={() => setConfirm(null)}>Bỏ qua</button>
        </>
      ) : (
        <button type="button" className={buttonClass} onClick={() => setConfirm('guest')}>Nhập dữ liệu khách…</button>
      )}
    </div>
  );
}
