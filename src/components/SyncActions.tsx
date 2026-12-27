import { useState } from 'react';
import { canImportGuestData, importGuestData, keepLocalVersion, reloadCloudVersion, resolveCloudReview, retryCloudSync, useCloudReview, type CloudReview } from '../lib/cloudSync';
import type { CloudChoice } from '../lib/cloudMerge';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';

function ReviewChoices({ review, buttonClass, exportData, exportRemote }: {
  review: CloudReview;
  buttonClass: string;
  exportData: () => void;
  exportRemote: (data: AppData) => void;
}) {
  const [selection, setSelection] = useState<{ review: CloudReview; values: Map<string, CloudChoice> }>();
  const [busy, setBusy] = useState(false);
  const say = useStore((s) => s.say);
  const values = selection?.review === review ? selection.values : new Map<string, CloudChoice>();
  const apply = async () => {
    setBusy(true);
    const result = await resolveCloudReview(review, values);
    setBusy(false);
    if (result === 'ok') say('Đã đồng bộ các thay đổi.');
    else if (result === 'conflict') say('Dữ liệu vừa đổi. Hãy xem lại các mục cần chọn.');
    else if (result === 'busy') say('Nhịp đang đồng bộ. Hãy thử lại sau giây lát.');
    else say('Chưa đồng bộ được. Bạn kiểm tra mạng nhé.', { label: 'Thử lại', run: () => void apply() });
  };
  return (
    <div className="sync-actions sync-review">
      <p role="status">Có {review.conflicts.length} mục đã thay đổi ở cả hai nơi. Những thay đổi độc lập sẽ được giữ.</p>
      <div className="settings-actions">
        <button type="button" className={buttonClass} onClick={exportData}>Tải bản trên máy</button>
        <button type="button" className={buttonClass} onClick={() => exportRemote(review.remote)}>Tải bản đồng bộ</button>
      </div>
      {review.conflicts.map((item) => (
        <fieldset key={item.key} className="sync-review-item">
          <legend>{item.title}</legend>
          {(['local', 'remote'] as const).map((choice) => (
            <label key={choice} className="sync-review-choice">
              <input
                type="radio"
                name={item.key}
                value={choice}
                checked={values.get(item.key) === choice}
                disabled={busy}
                onChange={() => setSelection({ review, values: new Map(values).set(item.key, choice) })}
              />
              <span><b>{choice === 'local' ? 'Trên máy' : 'Bản đồng bộ'}</b>{item[choice]}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <button type="button" className={buttonClass} onClick={() => void apply()} disabled={busy || values.size !== review.conflicts.length}>
        {busy ? 'Đang đồng bộ…' : 'Đồng bộ lựa chọn'}
      </button>
    </div>
  );
}

export function SyncActions({ buttonClass, exportData, exportRemote }: { buttonClass: string; exportData: () => void; exportRemote: (data: AppData) => void }) {
  const sync = useAuth((s) => s.syncState);
  const user = useAuth((s) => s.user);
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
  const review = useCloudReview((s) => s.review);
  const [confirm, setConfirm] = useState<'guest' | 'cloud' | 'local' | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  if (sync === 'conflict') {
    if (review) return <ReviewChoices review={review} buttonClass={buttonClass} exportData={exportData} exportRemote={exportRemote} />;
    return (
      <div className="sync-actions" role="status">
        <p>Thiết bị này và bản đồng bộ có thay đổi khác nhau. Bản trên máy vẫn được giữ; chọn bản nào sẽ dùng cho tài khoản.</p>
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
        ) : confirm === 'local' ? (
          <>
            <p>Bản đang lưu trên cloud sẽ bị thay bằng bản trên máy này, kể cả trên các thiết bị khác. Những thay đổi chỉ có ở bản cloud sẽ mất. Hãy tải bản sao trước nếu chưa chắc.</p>
            <button type="button" className={buttonClass} disabled={busy} aria-busy={busy} onClick={async () => {
              setBusy(true);
              const result = await keepLocalVersion();
              setBusy(false);
              setConfirm(null);
              if (result === 'ok') say('Đã dùng bản trên máy cho tài khoản.');
              else if (result === 'conflict') say('Bản trên cloud vừa thay đổi lần nữa nên chưa ghi đè. Hãy xem lại rồi chọn tiếp.');
              else if (result === 'busy') say('Nhịp đang đồng bộ, hãy thử lại sau giây lát.');
              else say('Chưa ghi đè được bản trên cloud. Hãy thử lại sau.');
            }}>{busy ? 'Đang ghi…' : 'Xác nhận dùng bản trên máy'}</button>
            <button type="button" className={buttonClass} disabled={busy} onClick={() => setConfirm(null)}>Hủy</button>
          </>
        ) : (
          <>
            <button type="button" className={buttonClass} onClick={() => setConfirm('cloud')}>Nạp bản đồng bộ…</button>
            <button type="button" className={buttonClass} onClick={() => setConfirm('local')}>Dùng bản trên máy…</button>
          </>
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
        <button type="button" className={buttonClass} onClick={() => setConfirm('guest')}>Đưa dữ liệu lúc chưa đăng nhập vào tài khoản</button>
      )}
    </div>
  );
}
