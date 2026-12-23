import { boQuaApk, dungBanMoi, taiApk, timBan, useBan } from '../lib/banMoi';

const NGAY = new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Mục "Bản app" trong Cài đặt, chỉ có khi chạy trong app Android. */
export default function BanApp({ btn }: { btn: string }) {
  const { nay, dangTim, kq, apk } = useBan();
  const cho = nay?.cho === true;
  const noi = dangTim
    ? 'Đang xem có bản mới không…'
    : cho
      ? 'Đã tải xong bản mới. Nhịp sẽ dùng từ lần mở app sau.'
      : kq === 'loi'
        ? 'Chưa kiểm tra được. Bạn xem lại mạng rồi thử lại nhé.'
        : kq === 'can-app' || apk
          ? 'Bản mới này cần cài lại app. Dữ liệu của bạn vẫn giữ nguyên.'
          : kq === 'moi-nhat'
            ? 'Bạn đang dùng bản mới nhất.'
            : 'Nhịp tự tải bản mới khi có mạng.';
  return (
    <div className="st-grp st-ban">
      <h4>Bản app</h4>
      <div className="st-row">
        <span className="st-t">
          <b>Nhịp {nay?.ten}{nay?.so ? ` · cập nhật ${NGAY.format(nay.so)}` : ''}</b>
          <small role="status">{noi}</small>
        </span>
        {cho ? (
          <button type="button" className={btn} onClick={() => void dungBanMoi()}>Dùng ngay</button>
        ) : (
          <button type="button" className={btn} disabled={dangTim} onClick={() => void timBan(true)}>Kiểm tra</button>
        )}
      </div>
      {apk && (
        <div className="st-row">
          <span className="st-t">
            <b>Có app Nhịp {apk.ten}</b>
            {apk.ghiChu && <small>{apk.ghiChu}</small>}
          </span>
          <button type="button" className={btn} onClick={() => void taiApk()}>Tải về</button>
        </div>
      )}
    </div>
  );
}

/** Báo một lần khi có APK mới. */
export function BaoApkMoi() {
  const apk = useBan((s) => s.apk);
  const boQua = useBan((s) => s.boQua);
  if (!apk || boQua) return null;
  return (
    <div className="pwa-update" role="status" aria-live="polite">
      <span>Có app Nhịp {apk.ten}</span>
      <span>
        <button type="button" onClick={boQuaApk}>Để sau</button>
        <button type="button" onClick={() => { boQuaApk(); void taiApk(); }}>Tải về</button>
      </span>
    </div>
  );
}
