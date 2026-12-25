import { useEffect, useState, type ReactNode } from 'react';
import { APK_LINK, caiMayTinh, currentInstallEnv, installOffer, isPositiveMoment, promptInstall, recordFirstSeen, shouldShowInstallCard, snoozeInstall, useInstall, useInstallPref, type HuongCai, type InstallOffer } from '../lib/install';
import { copyText } from '../lib/clipboard';
import { isIos } from '../lib/notify';
import { fmtClock, fmtDuration } from '../lib/time';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
import { useClock } from '../lib/useClock';
import { ghiTrang } from '../store/theoDoi';
import { useStore } from '../store/store';
import { MepNuoc } from './canh-ho/CanhHo';
import { useGuideStatus } from './BatDauStrip';
import { Duck } from './duck/Duck';
import { Icon } from './Icon';
import { CachCaiMay, InstallHelpSheet, useInstallHelpKind } from './InstallPrompt';
import { useLucRanh } from './useLucRanh';
import './moi-cai.css';

/** Máy này cài theo cách nào; null khi đã cài hoặc không cài được. Điện thoại và máy tính dùng chung nút Cài app. */
export function useCaiApp(): { kieu: 'prompt' | HuongCai | null; daCai: boolean; nho: boolean; cai: () => void } {
  const mobile = useMedia(MOBILE_Q);
  const { deferred, installed, tung } = useInstall();
  const pref = useInstallPref((s) => s.pref);
  const say = useStore((s) => s.say);
  const dt = useInstallHelpKind();
  const env = currentInstallEnv();
  const kieu = mobile ? dt : env.standalone || installed || env.inApp ? null : caiMayTinh(navigator.userAgent, { deferred: Boolean(deferred), tung, ios: env.ios, apk: Boolean(env.apk) });
  const cai = () => {
    ghiTrang('/bam-cai');
    if (!kieu) return;
    if (kieu !== 'prompt') return useInstall.setState({ huong: kieu });
    void promptInstall().then((r) => {
      if (r === 'accepted') say(mobile ? 'Đã cài Nhịp. Lần sau mở từ màn hình chính nhé.' : 'Đã cài Nhịp. Lần sau mở từ Desktop hoặc thanh tác vụ nhé.');
      else if (r === 'unavailable') useInstall.setState({ huong: mobile ? 'manual' : 'chrome' });
      else say(mobile ? 'Khi cần, bấm Cài app ở trang Hôm nay.' : 'Khi cần, bấm Cài app ở thanh bên.');
    });
  };
  return { kieu, daCai: pref.cai === true, nho: Boolean(pref.snoozedUntil && Date.now() < pref.snoozedUntil), cai };
}

/** Bảng hướng dẫn cài, mở từ nút nào cũng ra đúng một bảng. Đặt một lần trong khung app. */
export function BangCai() {
  const huong = useInstall((s) => s.huong);
  return (
    <InstallHelpSheet
      kind={huong}
      onClose={() => {
        useInstall.setState({ huong: null });
        // đã xem cách cài thì khoan mời lại
        snoozeInstall();
      }}
    />
  );
}

/** Đầu trang Hôm nay trên điện thoại. Đã bấm Để sau thì thu về chữ, tới lần mời sau mới nổi lại. */
export function NutCaiDau() {
  const { kieu, daCai, nho, cai } = useCaiApp();
  if (!kieu || kieu === 'inapp' || daCai) return null;
  return (
    <button type="button" className={'m-cai' + (nho ? ' nho' : '')} onClick={cai}>
      <span><Icon name="install" size={17} />Cài app</span>
    </button>
  );
}

/** Cuối thanh bên trên máy tính, luôn có tới khi đã cài. */
export function NutCaiRail({ gon }: { gon: boolean }) {
  const { kieu, daCai, cai } = useCaiApp();
  if (!kieu || daCai) return null;
  return (
    <button type="button" className="nv rail-cai" title={gon ? 'Cài app' : 'Mở Nhịp trong cửa sổ riêng, như một app'} onClick={cai}>
      <Icon name="install" />
      <span className="nv-t">Cài app</span>
    </button>
  );
}

const NHUNG_KEY = 'nhip-inapp-notice-dismissed';
const daDongNhung = () => {
  try {
    return sessionStorage.getItem(NHUNG_KEY) === '1';
  } catch {
    return false;
  }
};

/** Hộp khác đang mở thì lời mời cài nhường. Lời mời nhạc chỉ chặn lúc đầu, vì chính nó tự lui khi thấy hộp này. */
const HOP_TRUOC = '.lrem-card,.pwa-update,.save-fail,.gi-wrap,[aria-modal="true"]';
/** Mẹo cho người mới: đi trước lời mời thường, nhưng vừa lưu việc xong thì mẹo tạm ẩn (moi-cai.css) nhường lời mời. */
const MEO = '.meo-nho,.hn-meo';
/** Vừa lưu việc thì mời gần như ngay; mở trang thì đợi hồ yên và các hộp khác hiện trước */
export const CHO_HEN_MS = 700;
export const CHO_MO_MS = 4500;

function useDuocHien(muon: boolean, cho: number, truoc: string): boolean {
  const [hien, setHien] = useState(false);
  useEffect(() => {
    if (!muon) return setHien(false);
    let da = false;
    let roi = false;
    const xem = () => {
      if (!roi) return;
      const chan = document.querySelector(da ? truoc : `${truoc},.at-moi`) !== null;
      if (!chan) da = true;
      setHien(!chan);
    };
    const id = window.setTimeout(() => {
      roi = true;
      xem();
    }, cho);
    const o = new MutationObserver(xem);
    o.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.clearTimeout(id);
      o.disconnect();
    };
  }, [muon, cho, truoc]);
  return hien;
}

/**
 * Lời mời cài app, mỗi máy một nội dung (mockup moi-cai-app-25-12.html, duyệt 25/12).
 * Hiện sau khi lưu một việc có giờ nhắc, hoặc từ ngày thứ hai (chỉ ở Hôm nay).
 * Người mới thấy dải Bắt đầu trước; mỗi lúc chỉ nhắc một điều. `noi`: Hôm nay, trang làm việc khác, hay trang không nên mời.
 */
export function MoiCai({ noi }: { noi: 'nay' | 'lam' | null }) {
  const mobile = useMedia(MOBILE_Q);
  const { kieu, cai } = useCaiApp();
  const { deferred, installed, hen } = useInstall();
  const pref = useInstallPref((s) => s.pref);
  const say = useStore((s) => s.say);
  const { today } = useClock();
  const [dauTien] = useState(() => recordFirstSeen());
  const [dongNhung, setDongNhung] = useState(daDongNhung);

  const offer: InstallOffer | 'mac' = !mobile && kieu === 'mac' ? 'mac' : installOffer({ ...currentInstallEnv(), canPrompt: Boolean(deferred), installed });
  const ranh = useLucRanh();
  const guide = useGuideStatus();
  const nhuong = guide.visible && !hen && offer !== 'inapp' && !(dauTien < today);
  const busy = !noi || !ranh || nhuong || (offer === 'inapp' && noi !== 'nay');
  const positive = isPositiveMoment(today, noi === 'nay' ? dauTien : today, hen);
  const muon = !(offer === 'inapp' && (dongNhung || !mobile)) && shouldShowInstallCard({ offer: offer === 'mac' ? 'prompt' : offer, pref, now: Date.now(), positive, busy });
  const hien = useDuocHien(muon, hen ? CHO_HEN_MS : CHO_MO_MS, hen ? HOP_TRUOC : `${HOP_TRUOC},${MEO}`);
  if (!muon || !hien) return null;

  const sau = () => {
    if (offer === 'inapp') {
      setDongNhung(true);
      try {
        sessionStorage.setItem(NHUNG_KEY, '1');
      } catch {
        /* chỉ ẩn trong lần xem này */
      }
      return;
    }
    snoozeInstall();
    say(mobile ? 'Khi cần, bấm Cài app ở trang Hôm nay.' : 'Khi cần, bấm Cài app ở thanh bên.');
  };
  const saoChep = async () => {
    const ok = await copyText(window.location.origin + '/');
    say(ok ? `Đã sao chép link. Dán vào ${isIos() ? 'Safari' : 'Chrome'} nhé.` : `Hãy sao chép link ở thanh địa chỉ rồi mở bằng ${isIos() ? 'Safari' : 'Chrome'} nhé.`);
  };

  const homNay = hen?.ngay === today;
  let ten: string;
  let chu: string;
  let giua: ReactNode = null;
  let nut = { chu: 'Cài Nhịp', bam: cai };
  if (offer === 'ios') {
    ten = hen ? (homNay ? `Muốn Nhịp nhắc bạn lúc ${fmtClock(hen.nhac)}?` : 'Muốn Nhịp nhắc bạn khi tới giờ?') : 'Nhịp nhắc được cả khi đã đóng trang';
    chu = 'Trên iPhone, Nhịp chỉ nhắc được khi đã cài lên màn hình chính.';
    if (hen) {
      giua = (
        <div className="mc-tin">
          <img src="/icon-192.png" alt="" width={36} height={36} />
          <div>
            <b>{hen.ten}</b>
            {fmtClock(hen.gio)}
            {hen.gio > hen.nhac ? `, còn ${fmtDuration(hen.gio - hen.nhac)}` : ''}
          </div>
          <time>{fmtClock(hen.nhac)}</time>
        </div>
      );
    }
    nut = { chu: 'Xem cách cài', bam: cai };
  } else if (offer === 'apk' && APK_LINK) {
    ten = 'Xem việc ngay ngoài màn hình';
    chu = 'App Nhịp có widget và nhắc đúng giờ, cả khi mất mạng.';
    giua = <img className="mc-anh" src="/cai/tiep-theo.webp" alt="Widget Tiếp theo của Nhịp" width={648} height={258} />;
    nut = { chu: 'Xem app Android', bam: cai };
  } else if (offer === 'inapp') {
    const noi = isIos() ? 'Safari' : 'Chrome';
    ten = `Mở Nhịp bằng ${noi} nhé`;
    chu = 'Trong ứng dụng này, Nhịp không cài được và việc bạn ghi dễ bị mất.';
    giua = (
      <ol className="mc-buoc">
        <li><span>Chạm nút <b>ba chấm</b> ở góc màn hình.</span></li>
        <li><span>Chọn <b>Mở trong trình duyệt</b>.</span></li>
      </ol>
    );
    nut = { chu: 'Sao chép link', bam: () => void saoChep() };
  } else if (offer === 'mac') {
    ten = 'Thêm Nhịp vào Dock';
    chu = 'Cài xong, Nhịp mở trong cửa sổ riêng như một app.';
    giua = <CachCaiMay kieu="mac" />;
    nut = { chu: 'Đã hiểu', bam: sau };
  } else {
    ten = 'Mở Nhịp nhanh hơn';
    chu = mobile ? 'Cài xong, Nhịp có biểu tượng riêng ngoài màn hình chính.' : 'Cài xong, Nhịp có cửa sổ riêng, khỏi tìm trong đống tab.';
  }

  return (
    <section className="mc" aria-label="Mời cài Nhịp">
      <div className="mc-vit" aria-hidden="true"><Duck canh="day" state="done" size={88} /></div>
      <div className="mc-the">
        <MepNuoc />
        <h2>{ten}</h2>
        <p>{chu}</p>
        {giua}
        <div className="mc-nut">
          <button type="button" className="chinh" onClick={nut.bam}>{nut.chu}</button>
          {offer !== 'mac' && <button type="button" onClick={sau}>Để sau</button>}
        </div>
      </div>
    </section>
  );
}
