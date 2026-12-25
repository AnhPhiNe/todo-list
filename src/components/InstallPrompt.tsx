import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  APK_LINK,
  currentInstallEnv,
  dismissInstall,
  isIosNonSafari,
  snoozeInstall,
  useInstall,
  type HuongCai,
} from '../lib/install';
import { Sheet } from '../ui/Sheet';
import { BottomSheet } from '../mobile/BottomSheet';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { copyText } from '../lib/clipboard';
import './install.css';

const NEN = '#dfe4ee';
const XANH = '#1f6fe5';
const net = { fill: 'none', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Hình vẽ lại đúng nút cần chạm trên iPhone, nút đó màu xanh. */
const StepShare = () => (
  <svg className="inst-art" viewBox="0 0 138 88" aria-hidden="true">
    <rect width="138" height="88" fill={NEN} />
    <rect y="38" width="138" height="50" fill="#f7f8fb" />
    <rect x="10" y="10" width="86" height="7" rx="3.5" fill="#c3cad9" />
    <rect x="10" y="23" width="60" height="7" rx="3.5" fill="#c3cad9" />
    <g {...net} stroke="#9aa3b8"><path d="m20 56-6 7 6 7M39 56l6 7-6 7M98 57c4-2 7-2 9 0v13c-3-2-6-2-9 0zM107 57c2-2 6-2 9 0v13c-3-2-6-2-9 0z" /></g>
    <circle cx="72" cy="63" r="18" fill={XANH} />
    <path transform="translate(60 50.5)" {...net} stroke="#fff" d="M8 9.500H6V21h12V9.500h-2M12 14V3M8 6.800 12 3l4 3.800" />
  </svg>
);
const StepAdd = () => (
  <svg className="inst-art" viewBox="0 0 138 88" aria-hidden="true">
    <rect width="138" height="88" fill={NEN} />
    <g fill="#fff"><rect x="6" y="-14" width="126" height="34" rx="9" /><rect x="6" y="66" width="126" height="34" rx="9" /></g>
    <g fill="#c3cad9"><rect x="15" y="5" width="58" height="6" rx="3" /><rect x="15" y="75" width="44" height="6" rx="3" /></g>
    <rect x="6" y="26" width="126" height="34" rx="9" fill={XANH} />
    <g fill="#fff" fontSize="10" fontWeight="600"><text x="14" y="40">Thêm vào MH</text><text x="14" y="53">chính</text></g>
    <g {...net} stroke="#fff"><rect x="107" y="35" width="16" height="16" rx="4" /><path d="M115 39.500v7M111.500 43h7" /></g>
  </svg>
);
const StepOpen = () => (
  <svg className="inst-art" viewBox="0 0 138 88" aria-hidden="true">
    <rect width="138" height="88" fill="#7fb0dc" />
    <g fill="#ffffff70">{[[12, 10], [48, 10], [84, 10], [12, 50], [84, 50]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="28" height="28" rx="7" />)}</g>
    {/* biểu tượng trên màn hình chính luôn là bản ban ngày */}
    <image href="/favicon.svg?v=e1" x="45" y="43" width="34" height="34" />
    <text x="62" y="86" fontSize="8" fontWeight="600" textAnchor="middle" fill="#fff">Nhịp</text>
  </svg>
);
/** Safari trên Mac: mục Thêm vào Dock trong menu Tệp. */
export const HinhDock = () => (
  <svg className="inst-art" viewBox="0 0 138 88" aria-hidden="true">
    <rect width="138" height="88" fill={NEN} />
    <rect width="138" height="16" fill="#f7f8fb" />
    <text x="8" y="11.500" fontSize="8.500" fill="#1b2136">Safari</text>
    <rect x="38" y="2" width="24" height="12" rx="3" fill={XANH} />
    <text x="42" y="11.500" fontSize="8.500" fontWeight="600" fill="#fff">Tệp</text>
    <rect x="36" y="19" width="98" height="62" rx="7" fill="#fff" />
    <g fill="#c3cad9"><rect x="44" y="27" width="50" height="5" rx="2.500" /><rect x="44" y="66" width="34" height="5" rx="2.500" /></g>
    <rect x="40" y="40" width="90" height="17" rx="4" fill={XANH} />
    <text x="44" y="52" fontSize="9" fontWeight="600" fill="#fff">Thêm vào Dock…</text>
  </svg>
);

/** Ba bước thêm Nhịp vào Màn hình chính trên iPhone/iPad, dòng đầu nói cài xong được gì. Dùng chung cho bảng mời và Cài đặt. */
export function InstallGuide() {
  const otherBrowser = isIosNonSafari();
  // iPhone cho app trên Màn hình chính một bộ nhớ riêng, không dùng chung với Safari: chưa đăng nhập thì mở ra sẽ trống
  const guest = useAuth((s) => s.configured && !s.user);
  const openAuth = useAuth((s) => s.openAuthModal);
  return (
    <div className="inst-guide">
      <p className="inst-loi">Cài xong, Nhịp mở như app và nhắc được cả khi bạn đã đóng trang.</p>
      {guest && (
        <div className="inst-nhac" role="note">
          <p>Bạn nên đăng nhập trước. iPhone không chuyển dữ liệu từ trình duyệt sang app, phải có tài khoản thì việc của bạn mới đi theo.</p>
          <button type="button" onClick={openAuth}>
            Đăng nhập
          </button>
        </div>
      )}
      <ol className="inst-steps">
        <li>
          <StepShare />
          <div>
            <b>Chạm nút Chia sẻ</b>
            <span>
              {otherBrowser
                ? 'Nút này nằm ở thanh địa chỉ. Nếu không thấy, mở Nhịp bằng Safari.'
                : 'Ở thanh dưới của Safari. Không thấy thì chạm nút ••• trước.'}
            </span>
          </div>
        </li>
        <li>
          <StepAdd />
          <div>
            <b>Chọn “Thêm vào MH chính”</b>
            <span>Chưa thấy thì kéo danh sách lên. Chọn xong, bấm Thêm.</span>
          </div>
        </li>
        <li>
          <StepOpen />
          <div>
            <b>Mở Nhịp từ biểu tượng mới</b>
            <span>Đăng nhập cùng tài khoản để thấy đủ việc và lịch.</span>
          </div>
        </li>
      </ol>
    </div>
  );
}

/** Bảng trượt hướng dẫn (mobile). Đưa ra body để không bị kẹt trong bảng đang mở (vd Cài đặt). */
export function InstallGuideSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone?: () => void }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <BottomSheet open={open} onClose={onClose} label="Cài Nhịp lên điện thoại">
      <div className="m-sheet-body inst-sheet">
        <div className="m-sheet-head">
          <h3>Cài Nhịp lên điện thoại</h3>
          <button type="button" className="m-icon-btn" aria-label="Đóng hướng dẫn" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <InstallGuide />
        <div className="inst-sheet-act">
          {onDone && (
            <button type="button" className="m-btn" onClick={onDone}>
              Mình đã thêm rồi
            </button>
          )}
          <button type="button" className="m-btn m-btn--primary" onClick={onClose}>
            Đã hiểu
          </button>
        </div>
      </div>
    </BottomSheet>,
    document.body,
  );
}

/**
 * Dòng "Cài Nhịp" cố định trong Menu: cài theo cách nào trên máy này (null khi đã cài hoặc đang chạy như app).
 * Khác thẻ mời ở Hôm nay: không chờ lúc thích hợp, không tính "Để sau", và có cách cài tay khi trình duyệt
 * chưa cho hộp cài (Chrome vừa bị từ chối, Samsung Internet, Firefox...).
 */
export type InstallHelpKind = 'prompt' | 'ios' | 'inapp' | 'manual' | 'apk';
export function useInstallHelpKind(): InstallHelpKind | null {
  const deferred = useInstall((s) => s.deferred);
  const installed = useInstall((s) => s.installed);
  const env = currentInstallEnv();
  if (env.standalone || installed) return null;
  if (env.inApp) return 'inapp';
  if (env.ios) return 'ios';
  if (env.apk) return 'apk';
  return deferred ? 'prompt' : 'manual';
}

/** Bảng hướng dẫn mở từ Menu: iPhone (3 bước Chia sẻ), cài tay ở Android, hoặc nhắc mở bằng Safari/Chrome. */
export function InstallHelpSheet({ kind, onClose }: { kind: HuongCai | null; onClose: () => void }) {
  const say = useStore((s) => s.say);
  const [last, setLast] = useState(kind);
  if (kind && kind !== last) setLast(kind);
  const shown = kind ?? last;
  const copyLink = async () => {
    const ok = await copyText(window.location.origin + '/');
    say(ok ? 'Đã sao chép link. Dán vào Safari hoặc Chrome nhé.' : 'Hãy sao chép link ở thanh địa chỉ rồi mở bằng Safari hoặc Chrome nhé.');
  };
  if (typeof document === 'undefined') return null;
  if (shown === 'ios') {
    return <InstallGuideSheet open={kind === 'ios'} onClose={onClose} onDone={() => { onClose(); dismissInstall(); }} />;
  }
  if (shown === 'apk') return <TaiAppSheet open={kind === 'apk'} onClose={onClose} />;
  if (shown === 'mac' || shown === 'chrome' || shown === 'khac') {
    return (
      <Sheet open={kind === shown} onClose={onClose} title="Cài Nhịp lên máy" mid={440}>
        <CachCaiMay kieu={shown} />
      </Sheet>
    );
  }
  const inApp = shown === 'inapp';
  return createPortal(
    <BottomSheet open={kind === 'manual' || kind === 'inapp'} onClose={onClose} label="Cài Nhịp lên điện thoại">
      <div className="m-sheet-body inst-sheet">
        <div className="m-sheet-head">
          <h3>Cài Nhịp lên điện thoại</h3>
          <button type="button" className="m-icon-btn" aria-label="Đóng hướng dẫn" onClick={onClose}>
            <CloseGlyph />
          </button>
        </div>
        {inApp ? (
          <ol className="inst-manual">
            <li>
              <b>Mở Nhịp bằng Safari hoặc Chrome</b>
              <span>Bạn đang xem trong trình duyệt của ứng dụng khác (Threads, Facebook, Zalo...), ở đây không cài được và dữ liệu dễ mất. Bấm ••• rồi chọn Mở bằng trình duyệt, hoặc sao chép link dán vào Safari/Chrome.</span>
            </li>
            <li>
              <b>Vào Tất cả, chọn “Cài Nhịp lên điện thoại”</b>
              <span>Lúc đó Nhịp sẽ chỉ đúng cách cài cho máy của bạn.</span>
            </li>
          </ol>
        ) : (
          <ol className="inst-manual">
            <li>
              <b>Mở menu của trình duyệt</b>
              <span>Chrome: nút ⋮ ở góc trên bên phải. Samsung Internet: nút ☰ ở thanh dưới.</span>
            </li>
            <li>
              <b>Chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”</b>
              <span>Tên mục khác nhau tùy trình duyệt. Chưa thấy thì tải lại trang rồi thử lại.</span>
            </li>
            <li>
              <b>Mở Nhịp từ biểu tượng mới</b>
              <span>Từ giờ Nhịp chạy toàn màn hình, dữ liệu vẫn giữ nguyên.</span>
            </li>
          </ol>
        )}
        <div className="inst-sheet-act">
          {inApp && (
            <button type="button" className="m-btn" onClick={() => void copyLink()}>
              Sao chép link
            </button>
          )}
          <button type="button" className="m-btn m-btn--primary" onClick={onClose}>
            Đã hiểu
          </button>
        </div>
      </div>
    </BottomSheet>,
    document.body,
  );
}

/** Máy tính: từng trình duyệt một cách. */
export function CachCaiMay({ kieu }: { kieu: 'mac' | 'chrome' | 'khac' }) {
  if (kieu === 'mac') {
    return (
      <div className="inst-mac">
        <div>
          <b>1. Mở menu Tệp</b>
          <span>Ở thanh trên cùng màn hình.</span>
          <b>2. Chọn Thêm vào Dock</b>
          <span>Rồi bấm Thêm.</span>
        </div>
        <HinhDock />
      </div>
    );
  }
  return (
    <ol className="inst-manual">
      {kieu === 'chrome' ? (
        <li>
          <b>Bấm biểu tượng cài ở cuối thanh địa chỉ</b>
          <span>Không thấy thì mở menu của trình duyệt, tìm mục cài Nhịp. Tải lại trang cũng giúp nút cài hiện lại.</span>
        </li>
      ) : (
        <li>
          <b>Mở nhip.io.vn bằng Chrome hoặc Edge</b>
          <span>Trình duyệt này chưa cài được Nhịp thành app. Đăng nhập cùng tài khoản là thấy đủ việc và lịch.</span>
        </li>
      )}
    </ol>
  );
}

/** Tải app Android: ba bước và một nút. */
function TaiAppSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const guest = useAuth((s) => s.configured && !s.user);
  const openAuth = useAuth((s) => s.openAuthModal);
  return createPortal(
    <BottomSheet open={open} onClose={onClose} label="Cài app Nhịp">
      <div className="m-sheet-body inst-sheet">
        <div className="m-sheet-head">
          <h3>Cài app Nhịp</h3>
          <button type="button" className="m-icon-btn" aria-label="Đóng hướng dẫn" onClick={onClose}>
            <CloseGlyph />
          </button>
        </div>
        {guest && (
          <div className="inst-nhac" role="note">
            <p>Bạn nên đăng nhập trước, để việc đang có ở đây đi theo sang app.</p>
            <button type="button" onClick={() => { onClose(); openAuth(); }}>
              Đăng nhập
            </button>
          </div>
        )}
        <div className="inst-nha">
          <img src="/cai/hom-nay.webp" alt="Widget Hôm nay" />
          <img src="/cai/tap-trung.webp" alt="Widget Tập trung" />
          <img src="/cai/tiep-theo.webp" alt="Widget Tiếp theo" />
          <img src="/cai/thoi-quen.webp" alt="Widget Thói quen" />
        </div>
        <ol className="inst-manual">
          <li>
            <b>Bấm Tải app</b>
            <span>Khoảng 15 MB.</span>
          </li>
          <li>
            <b>Mở tệp vừa tải</b>
            <span>Máy hỏi có cho trình duyệt cài app không thì chọn Cho phép.</span>
          </li>
          <li>
            <b>Mở Nhịp từ màn hình chính</b>
            <span>Đăng nhập là thấy lại lịch và việc của bạn.</span>
          </li>
        </ol>
        <div className="inst-sheet-act">
          <a className="m-btn m-btn--primary" href={APK_LINK} download="Nhip.apk" onClick={() => snoozeInstall(Date.now(), 2)}>
            Tải app
          </a>
        </div>
      </div>
    </BottomSheet>,
    document.body,
  );
}

const CloseGlyph = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
