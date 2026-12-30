import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useInstall } from '../lib/install';
import { useKin, xinKin } from '../lib/nhacKin';
import { notifyPermission, requestNotifyPermission } from '../lib/notify';
import { DEFAULT_NOTIFY } from '../lib/reminders';
import { fmtClock } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import { MepNuoc } from './canh-ho/CanhHo';
import { Duck } from './duck/Duck';
import { CHO_HEN_MS, HOP_TRUOC, useDuocHien } from './MoiCai';
import { useLucRanh } from './useLucRanh';

const KEY = 'nhip-app-hoi-sang';
const daHoi = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return true; // không nhớ được thì thà không hỏi còn hơn hỏi hoài
  }
};

/**
 * App Android: vừa lưu việc có giờ đầu tiên thì hỏi một lần để tới giờ được nhắc và màn hình tự sáng.
 * Máy có thể chặn "Thông báo toàn màn hình" mà người dùng không biết, khi đó chỉ có thông báo thường.
 * Ai đã tự tắt nhắc hay tắt sáng màn hình thì không hỏi.
 */
export function XinSang() {
  const { pathname } = useLocation();
  const hen = useInstall((s) => s.hen);
  const { co, duoc, moi } = useKin();
  const notify = useStore((s) => s.data.settings.notify);
  const { today } = useClock();
  const ranh = useLucRanh();
  const [xong, setXong] = useState(daHoi);

  const thieuNhac = notify?.enabled !== true || notifyPermission() !== 'granted';
  const thieuSang = moi && !duoc;
  const muon = !xong && co && hen !== null && ranh && notify?.enabled !== false && notifyPermission() !== 'denied' && (thieuNhac || thieuSang) && !pathname.startsWith('/phong');
  const hien = useDuocHien(muon, CHO_HEN_MS, HOP_TRUOC);
  if (!muon || !hien) return null;

  const dong = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* chỉ ẩn trong lần mở này */
    }
    setXong(true);
    useInstall.setState({ hen: null });
  };
  const choPhep = async () => {
    dong();
    const { say, change } = useStore.getState();
    if ((await requestNotifyPermission()) !== 'granted') return say('Khi cần, bật nhắc ở Cài đặt, mục Thông báo.');
    if (useStore.getState().data.settings.notify?.enabled !== true) change('Đã bật nhắc việc', (d) => ({ ...d, settings: { ...d.settings, notify: { ...DEFAULT_NOTIFY, ...d.settings.notify, enabled: true } } }));
    if (thieuSang) await xinKin();
  };

  return (
    <section className="mc mc--sang" aria-label="Xin sáng màn hình khi nhắc">
      <div className="mc-vit" aria-hidden="true"><Duck canh="day" state="done" size={88} /></div>
      <div className="mc-the">
        <MepNuoc />
        <h2>{hen.ngay === today ? `Sáng màn hình lúc ${fmtClock(hen.nhac)} để nhắc bạn?` : 'Sáng màn hình để nhắc bạn khi tới giờ?'}</h2>
        <p>{thieuSang ? 'Kể cả lúc máy khóa. Máy sẽ mở trang có công tắc này:' : 'Kể cả khi máy đang khóa. Bạn cho phép Nhịp gửi thông báo nhé.'}</p>
        {thieuSang && (
          <div className="mc-gat" role="img" aria-label="Công tắc của Nhịp ở trang cài đặt của máy. Bật lên rồi quay lại Nhịp.">
            <div><img src="/icon-192.png?v=e2" alt="" width={38} height={38} /><b>Nhịp</b><i /></div>
            <p>Bật lên rồi quay lại Nhịp<svg viewBox="0 0 22 24"><path d="M3 20c8 1 14-4 14-15M12 9l5-5 4 6" /></svg></p>
          </div>
        )}
        <div className="mc-nut">
          <button type="button" className="chinh" onClick={() => void choPhep()}>Cho phép</button>
          <button type="button" onClick={() => {
            dong();
            useStore.getState().say('Khi cần, bật ở Cài đặt, mục Thông báo.');
          }}>Để sau</button>
        </div>
      </div>
    </section>
  );
}
