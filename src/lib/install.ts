import { create } from 'zustand';
import ban from '../../android/ban.json';
import { isIos, isStandalone } from './notify';
import { isInAppBrowser } from './supabase';
import { today as todayIso, type IsoDate } from './time';

/**
 * Lời mời cài Nhịp lên màn hình chính (PWA).
 * Chrome/Edge/Android: giữ sự kiện beforeinstallprompt để nút "Cài Nhịp" gọi prompt().
 * iPhone/iPad: không có sự kiện, chỉ hướng dẫn thêm từ nút Chia sẻ của Safari.
 * Trình duyệt nhúng (Threads, Instagram...): không mời cài, nhắc mở bằng Safari/Chrome.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Việc vừa lưu có giờ nhắc: lúc dễ hiểu nhất để nói vì sao nên cài app. Chỉ nhớ trong lần mở này. */
export interface HenNhac {
  ten: string;
  /** ngày và giờ bắt đầu, giờ nhắc (phút trong ngày) */
  ngay: IsoDate;
  gio: number;
  nhac: number;
}

/** Bảng hướng dẫn cài đang mở. */
export type HuongCai = 'ios' | 'inapp' | 'manual' | 'apk' | 'mac' | 'chrome' | 'khac';

export const useInstall = create<{ deferred: BeforeInstallPromptEvent | null; installed: boolean; tung: boolean; hen: HenNhac | null; huong: HuongCai | null }>()(() => ({
  deferred: null,
  installed: false,
  /** lần mở này trình duyệt đã từng cho cài: phân biệt với Chrome đã cài rồi nên im lặng */
  tung: false,
  hen: null,
  huong: null,
}));

const PREF_KEY = 'nhip.install';
const SEEN_KEY = 'nhip.install.firstSeen';
/** Bấm "Để sau" thì mời lại thưa dần: sau 3 ngày, 2 tuần, rồi mỗi tháng một lần. */
export const SNOOZE_DAYS = [3, 14, 30] as const;
const DAY_MS = 86_400_000;

export interface InstallPref {
  /** Mốc (ms) trước đó không mời lại, sau khi bấm "Để sau". */
  snoozedUntil?: number;
  /** Số lần đã bấm "Để sau". */
  later?: number;
  /** Đã cài trên máy này: thôi mời, cất nút Cài app. */
  cai?: boolean;
}

export function readInstallPref(): InstallPref {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? 'null') as (InstallPref & { off?: boolean }) | null;
    return {
      snoozedUntil: typeof raw?.snoozedUntil === 'number' ? raw.snoozedUntil : undefined,
      later: typeof raw?.later === 'number' ? raw.later : undefined,
      // bản trước 25/12 ghi chung `off` cho cả đã cài lẫn đã bấm Để sau hai lần; hai lần thì không phải là đã cài
      cai: raw?.cai === true || (raw?.off === true && !((raw.later ?? 0) >= 2)),
    };
  } catch {
    return {};
  }
}

function writeInstallPref(pref: InstallPref) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(pref));
  } catch {
    /* không lưu được thì chỉ ẩn trong lần xem này */
  }
  useInstallPref.setState({ pref });
}

/** Bản sao tùy chọn trong bộ nhớ để mọi chỗ hiện lời mời cùng ẩn ngay khi một chỗ bấm. */
export const useInstallPref = create<{ pref: InstallPref }>()(() => ({ pref: readInstallPref() }));

/** `it`: tính ít nhất là lần thứ mấy (vừa bấm Tải app thì chờ hẳn 2 tuần). */
export function snoozeInstall(now = Date.now(), it = 1) {
  const pref = readInstallPref();
  const later = Math.max((pref.later ?? 0) + 1, it);
  writeInstallPref({ ...pref, later, snoozedUntil: now + SNOOZE_DAYS[Math.min(later, SNOOZE_DAYS.length) - 1] * DAY_MS });
  useInstall.setState({ hen: null });
}

export function dismissInstall() {
  writeInstallPref({ ...readInstallPref(), cai: true });
}

/** Ghi ngày đầu tiên mở Nhịp trên máy này; trả về ngày đã ghi (hoặc hôm nay nếu không lưu được). */
export function recordFirstSeen(day: IsoDate = todayIso()): IsoDate {
  try {
    const seen = localStorage.getItem(SEEN_KEY);
    if (seen && /^\d{4}-\d{2}-\d{2}$/.test(seen)) return seen as IsoDate;
    localStorage.setItem(SEEN_KEY, day);
  } catch {
    /* bỏ qua */
  }
  return day;
}

/** Link tải app Android; trống thì trang web mời cài kiểu trình duyệt như cũ. */
export const APK_LINK = ban.tai;

export type InstallOffer = 'none' | 'prompt' | 'ios' | 'inapp' | 'apk';

export interface InstallEnv {
  standalone: boolean;
  inApp: boolean;
  ios: boolean;
  canPrompt: boolean;
  installed: boolean;
  /** máy Android và đã có app để tải */
  apk?: boolean;
}

/** Máy này mời cài theo cách nào (chưa xét thời điểm). */
export function installOffer(env: InstallEnv): InstallOffer {
  if (env.standalone || env.installed) return 'none';
  if (env.inApp) return 'inapp';
  if (env.ios) return 'ios';
  if (env.apk) return 'apk';
  if (env.canPrompt) return 'prompt';
  return 'none';
}

export function currentInstallEnv(): InstallEnv {
  const { deferred, installed } = useInstall.getState();
  return {
    standalone: isStandalone(),
    inApp: isInAppBrowser(),
    ios: isIos(),
    canPrompt: Boolean(deferred),
    installed,
    apk: Boolean(APK_LINK) && /Android/i.test(navigator.userAgent),
  };
}

/** Lúc nên mời: vừa lưu một việc có giờ nhắc, hoặc đã quay lại Nhịp từ ngày thứ hai. */
export function isPositiveMoment(today: IsoDate, firstSeen: IsoDate, hen: HenNhac | null): boolean {
  return firstSeen < today || hen !== null;
}

/** Ghi nhớ việc vừa lưu nếu lời nhắc của nó còn ở phía trước. */
export function ghiHenNhac(h: HenNhac, homNay: IsoDate, bayGio: number): void {
  if (h.ngay < homNay || (h.ngay === homNay && h.nhac <= bayGio)) return;
  useInstall.setState({ hen: h });
}

export type CaiMayTinh = 'prompt' | Exclude<HuongCai, 'inapp' | 'manual'>;

/** Màn rộng cài theo cách nào. Chrome, Edge không cho cài mà cũng chưa từng cho trong lần mở này thì thường là đã cài rồi. */
export function caiMayTinh(ua: string, o: { deferred: boolean; tung: boolean; ios: boolean; apk: boolean }): CaiMayTinh | null {
  if (o.ios) return 'ios';
  if (o.apk) return 'apk';
  if (o.deferred) return 'prompt';
  if (/Chrome\//.test(ua)) return o.tung ? 'chrome' : null;
  if (/Firefox\//.test(ua)) return 'khac';
  if (/Macintosh/.test(ua) && /Safari\//.test(ua)) return Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0) >= 17 ? 'mac' : 'khac';
  return null;
}

export interface CardGate {
  offer: InstallOffer;
  pref: InstallPref;
  now: number;
  positive: boolean;
  /** Đang có toast, bảng trượt, màn chào hay đăng nhập: chờ lúc khác. */
  busy: boolean;
}

export function shouldShowInstallCard({ offer, pref, now, positive, busy }: CardGate): boolean {
  if (offer === 'none' || busy) return false;
  // trình duyệt nhúng (mở link từ Threads, Facebook, Zalo…): nhắc mở bằng Safari/Chrome ngay lần đầu, vì ở đó
  // không cài được và dữ liệu dễ mất; không chờ khoảnh khắc tích cực, không tính lượt "Để sau" của lời mời cài
  if (offer === 'inapp') return true;
  if (!positive) return false;
  if (pref.cai) return false;
  return !(pref.snoozedUntil && now < pref.snoozedUntil);
}

/** Đăng ký sớm (trước khi React dựng) để không lỡ sự kiện beforeinstallprompt. */
export function initInstallPrompt(): void {
  if (typeof window === 'undefined') return;
  recordFirstSeen();
  window.addEventListener('beforeinstallprompt', (e) => {
    // chặn thanh mời mặc định của Chrome, để Nhịp mời đúng lúc
    e.preventDefault();
    useInstall.setState({ deferred: e as BeforeInstallPromptEvent, tung: true });
  });
  window.addEventListener('appinstalled', () => {
    useInstall.setState({ deferred: null, installed: true });
    dismissInstall();
  });
}

/** Mở hộp cài của trình duyệt. Từ chối thì tính như bấm Để sau; đồng ý thì không mời lại. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const deferred = useInstall.getState().deferred;
  if (!deferred) return 'unavailable';
  // mỗi sự kiện chỉ prompt() được một lần
  useInstall.setState({ deferred: null });
  try {
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    if (outcome === 'accepted') dismissInstall();
    else snoozeInstall();
    return outcome;
  } catch {
    return 'unavailable';
  }
}

/** Trình duyệt trên iPhone/iPad không phải Safari (Chrome, Firefox, Edge): nút Chia sẻ nằm ở thanh địa chỉ. */
export function isIosNonSafari(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
}
