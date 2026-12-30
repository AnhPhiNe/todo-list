import { boQuaApk, dungBanMoi, taiApk, timBan, useBan } from '../lib/banMoi';
import { Nhom, Viec } from './HangCaiDat';

const NGAY = new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Mục "Bản app" trong Cài đặt, chỉ có khi chạy trong app Android. */
export default function BanApp() {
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
    <Nhom ten="Bản app">
      <Viec ten={`Nhịp ${nay?.ten ?? ''}`} chu={`${nay?.so ? `Cập nhật ${NGAY.format(nay.so)}. ` : ''}${noi}`} bao lam={cho ? 'Dùng ngay' : 'Kiểm tra'} ban={dangTim} onBam={() => void (cho ? dungBanMoi() : timBan(true))} />
      {apk && <Viec ten={`Có app Nhịp ${apk.ten}`} chu={apk.ghiChu} lam="Tải về" onBam={() => void taiApk()} />}
    </Nhom>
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
