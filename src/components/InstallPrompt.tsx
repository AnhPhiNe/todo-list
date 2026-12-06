import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  currentInstallEnv,
  dismissInstall,
  installOffer,
  isIosNonSafari,
  isPositiveMoment,
  promptInstall,
  recordFirstSeen,
  shouldShowInstallCard,
  snoozeInstall,
  useInstall,
  useInstallPref,
} from '../lib/install';
import { useClock } from '../lib/useClock';
import { BottomSheet } from '../mobile/BottomSheet';
import { useStore } from '../store/store';
import { InAppBrowserNotice } from './InAppBrowserNotice';
import './install.css';

/** Biểu tượng Nhịp thu nhỏ (giống logo ở thanh bên). */
function NhipMark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 34 34" width={size} height={size} aria-hidden="true">
      <rect width="34" height="34" rx="9" fill="#fff" />
      <path d="M17 27V16" stroke="#0F7B56" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F" />
    </svg>
  );
}

/** Nút Chia sẻ của Safari: ô vuông hở đỉnh, mũi tên đi lên. */
function ShareGlyph({ x, y, s = 1, color = 'currentColor' }: { x: number; y: number; s?: number; color?: string }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`} fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M-3.5 -1.5H-5.5V8H5.5V-1.5H3.5" />
      <path d="M0 3.5V-8M-3.2 -4.8L0 -8L3.2 -4.8" />
    </g>
  );
}

function StepShare() {
  return (
    <svg className="inst-art" viewBox="0 0 120 76" aria-hidden="true">
      <rect x="4" y="8" width="112" height="60" rx="12" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.16)" />
      <rect x="14" y="15" width="92" height="10" rx="5" fill="rgba(255,255,255,.12)" />
      <rect x="40" y="18.5" width="40" height="3" rx="1.5" fill="rgba(255,255,255,.32)" />
      <g stroke="rgba(255,255,255,.5)" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 50l-4-4 4-4" />
        <path d="M34 42l4 4-4 4" />
        <path d="M82 41.5c3-1.5 6-1.5 8 0v10c-2-1.5-5-1.5-8 0zM90 41.5c2-1.5 5-1.5 8 0v10c-3-1.5-6-1.5-8 0z" />
        <rect x="102" y="41" width="9" height="9" rx="2" />
      </g>
      <circle className="inst-pulse" cx="60" cy="47" r="12" fill="rgba(255,210,122,.2)" stroke="#FFD27A" strokeWidth="1.4" />
      <ShareGlyph x={60} y={47.5} s={0.95} color="#FFE29E" />
    </svg>
  );
}

function StepAdd() {
  return (
    <svg className="inst-art" viewBox="0 0 120 76" aria-hidden="true">
      <rect x="4" y="4" width="112" height="68" rx="12" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.16)" />
      <g fill="rgba(255,255,255,.14)">
        <rect x="12" y="12" width="96" height="14" rx="5" />
        <rect x="12" y="50" width="96" height="14" rx="5" />
      </g>
      <g fill="rgba(255,255,255,.3)">
        <rect x="18" y="17" width="34" height="4" rx="2" />
        <rect x="18" y="55" width="28" height="4" rx="2" />
      </g>
      <rect className="inst-pulse" x="9" y="29" width="102" height="18" rx="6" fill="rgba(255,210,122,.2)" stroke="#FFD27A" strokeWidth="1.4" />
      <rect x="15" y="33" width="58" height="4.5" rx="2.25" fill="#FFE29E" />
      <rect x="15" y="40" width="38" height="3.5" rx="1.75" fill="rgba(255,226,158,.55)" />
      <g transform="translate(98,38)" fill="none" stroke="#FFE29E" strokeWidth="1.6" strokeLinecap="round">
        <rect x="-6" y="-6" width="12" height="12" rx="3" />
        <path d="M0 -3v6M-3 0h6" />
      </g>
    </svg>
  );
}

function StepOpen() {
  const tiles = [
    [14, 10], [44, 10], [74, 10],
    [14, 40], [74, 40],
  ];
  return (
    <svg className="inst-art" viewBox="0 0 120 76" aria-hidden="true">
      <rect x="4" y="2" width="112" height="72" rx="12" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.16)" />
      {tiles.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x + 4} y={y} width="24" height="24" rx="7" fill="rgba(255,255,255,.14)" />
      ))}
      <circle className="inst-pulse" cx="60" cy="48" r="13" fill="rgba(255,210,122,.16)" stroke="#FFD27A" strokeWidth="1.4" />
      <g transform="translate(50,38) scale(0.5882)">
        <rect width="34" height="34" rx="9" fill="#fff" />
        <path d="M17 27V16" stroke="#0F7B56" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M17 17c0-4-3-6-8-6 0 4 3 6 8 6zM17 19c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#F4B63F" />
      </g>
      <text x="60" y="70" textAnchor="middle" fontSize="7" fontWeight="700" fill="#fff">Nhịp</text>
    </svg>
  );
}

/** Ba bước thêm Nhịp vào Màn hình chính trên iPhone/iPad, kèm lợi ích thật. Dùng chung cho bảng mời và Cài đặt. */
export function InstallGuide() {
  const otherBrowser = isIosNonSafari();
  return (
    <div className="inst-guide">
      <ul className="inst-perks" aria-label="Lợi ích">
        <li>
          <b>Mở nhanh như app</b>
          <span>Một chạm từ Màn hình chính, không phải tìm lại thẻ.</span>
        </li>
        <li>
          <b>Chạy toàn màn hình</b>
          <span>Không còn thanh địa chỉ chiếm chỗ.</span>
        </li>
        <li>
          <b>Nhắc việc trên màn hình khóa</b>
          <span>iPhone chỉ nhận thông báo khi mở Nhịp từ Màn hình chính (iOS 16.4 trở lên).</span>
        </li>
      </ul>
      <ol className="inst-steps">
        <li>
          <StepShare />
          <div>
            <b>Chạm nút Chia sẻ</b>
            <span>
              {otherBrowser
                ? 'Nút này nằm ở thanh địa chỉ. Nếu không thấy, mở Nhịp bằng Safari.'
                : 'Ở thanh dưới của Safari. Trên iPad, nút nằm góc trên bên phải.'}
            </span>
          </div>
        </li>
        <li>
          <StepAdd />
          <div>
            <b>Chọn “Thêm vào Màn hình chính”</b>
            <span>Kéo danh sách lên nếu chưa thấy, rồi bấm Thêm.</span>
          </div>
        </li>
        <li>
          <StepOpen />
          <div>
            <b>Mở Nhịp từ biểu tượng mới</b>
            <span>Từ giờ Nhịp chạy toàn màn hình, dữ liệu vẫn giữ nguyên.</span>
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
    <BottomSheet open={open} onClose={onClose} label="Thêm Nhịp vào Màn hình chính">
      <div className="m-sheet-body inst-sheet">
        <div className="m-sheet-head">
          <h3>Thêm Nhịp vào Màn hình chính</h3>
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

/** Có nên mời cài lúc này không, và mời theo cách nào. */
export function useInstallInvite(busy: boolean) {
  const deferred = useInstall((s) => s.deferred);
  const installed = useInstall((s) => s.installed);
  const pref = useInstallPref((s) => s.pref);
  const tasks = useStore((s) => s.data.tasks);
  const { today } = useClock();
  const [firstSeen] = useState(() => recordFirstSeen());
  const offer = installOffer({ ...currentInstallEnv(), canPrompt: Boolean(deferred), installed });
  const positive = isPositiveMoment(tasks, today, firstSeen);
  const show = shouldShowInstallCard({ offer, pref, now: Date.now(), positive, busy });
  return { offer, show };
}

const CloseGlyph = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

/** Thẻ mời cài nhẹ trên trang Hôm nay (mobile). */
export function MobileInstallCard({ busy }: { busy: boolean }) {
  const { offer, show } = useInstallInvite(busy);
  const say = useStore((s) => s.say);
  const [guideOpen, setGuideOpen] = useState(false);

  if (offer === 'inapp') {
    return show ? (
      <div className="inst-inapp">
        <InAppBrowserNotice />
      </div>
    ) : null;
  }

  const install = async () => {
    if (offer === 'ios') {
      setGuideOpen(true);
      return;
    }
    const result = await promptInstall();
    if (result === 'accepted') say('Đã cài Nhịp. Lần sau mở từ màn hình chính nhé.');
  };

  return (
    <>
      {show && !guideOpen && (
        <section className="inst-card" aria-label="Cài Nhịp lên màn hình chính">
          <NhipMark />
          <div className="inst-txt">
            <b>Đặt Nhịp lên màn hình chính</b>
            <span>
              {offer === 'ios'
                ? 'Mở nhanh như app, chạy toàn màn hình và nhận nhắc việc trên màn hình khóa.'
                : 'Mở nhanh như app, chạy toàn màn hình, không lẫn giữa các thẻ.'}
            </span>
          </div>
          <button type="button" className="inst-x" aria-label="Không mời cài nữa" onClick={dismissInstall}>
            <CloseGlyph />
          </button>
          <div className="inst-act">
            <button type="button" className="m-btn m-btn--primary" onClick={() => void install()}>
              {offer === 'ios' ? 'Xem cách thêm' : 'Cài Nhịp'}
            </button>
            <button type="button" className="m-btn" onClick={() => snoozeInstall()}>
              Để sau
            </button>
          </div>
        </section>
      )}
      {offer === 'ios' && (
        <InstallGuideSheet
          open={guideOpen}
          onClose={() => {
            setGuideOpen(false);
            snoozeInstall();
          }}
          onDone={() => {
            setGuideOpen(false);
            dismissInstall();
          }}
        />
      )}
    </>
  );
}

/** Bản gọn ở thanh bên (máy tính): chỉ hiện khi trình duyệt cho cài (Chrome/Edge). */
export function RailInstallCard({ busy }: { busy: boolean }) {
  const { offer, show } = useInstallInvite(busy);
  const say = useStore((s) => s.say);
  if (offer !== 'prompt' || !show) return null;
  const install = async () => {
    const result = await promptInstall();
    if (result === 'accepted') say('Đã cài Nhịp. Lần sau mở từ màn hình chính hoặc thanh tác vụ nhé.');
  };
  return (
    <section className="rail-install" aria-label="Cài Nhịp lên máy">
      <div className="rail-install-head">
        <NhipMark size={24} />
        <b>Cài Nhịp lên máy</b>
        <button type="button" className="inst-x" aria-label="Không mời cài nữa" onClick={dismissInstall}>
          <CloseGlyph />
        </button>
      </div>
      <span>Mở trong cửa sổ riêng, nhanh như app.</span>
      <div className="rail-install-act">
        <button type="button" className="rail-install-go" onClick={() => void install()}>
          Cài Nhịp
        </button>
        <button type="button" className="rail-install-later" onClick={() => snoozeInstall()}>
          Để sau
        </button>
      </div>
    </section>
  );
}
