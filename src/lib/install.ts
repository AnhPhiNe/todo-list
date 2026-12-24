import { create } from 'zustand';
import ban from '../../android/ban.json';
import type { Task } from '../store/types';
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

export const useInstall = create<{ deferred: BeforeInstallPromptEvent | null; installed: boolean }>()(() => ({
  deferred: null,
  installed: false,
}));

const PREF_KEY = 'nhip.install';
const SEEN_KEY = 'nhip.install.firstSeen';
export const SNOOZE_DAYS = 7;
/** Tự mời tối đa hai lần, để lời mời không thành phiền. */
export const MAX_INVITES = 2;
const DAY_MS = 86_400_000;

export interface InstallPref {
  /** Mốc (ms) trước đó không mời lại, sau khi bấm "Để sau". */
  snoozedUntil?: number;
  /** Số lần đã bấm "Để sau". */
  later?: number;
  /** Đã cài, hoặc đã "Để sau" đủ số lần: không tự mời nữa (vẫn cài được từ tab Tất cả hay menu tài khoản). */
  off?: boolean;
}

export function readInstallPref(): InstallPref {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? 'null') as InstallPref | null;
    return {
      snoozedUntil: typeof raw?.snoozedUntil === 'number' ? raw.snoozedUntil : undefined,
      later: typeof raw?.later === 'number' ? raw.later : undefined,
      off: raw?.off === true,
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

export function snoozeInstall(now = Date.now()) {
  const pref = readInstallPref();
  const later = (pref.later ?? 0) + 1;
  writeInstallPref({ ...pref, later, snoozedUntil: now + SNOOZE_DAYS * DAY_MS, off: pref.off || later >= MAX_INVITES });
}

export function dismissInstall() {
  writeInstallPref({ ...readInstallPref(), off: true });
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

/**
 * Khoảnh khắc tích cực: hôm nay đã đánh dấu xong ít nhất một việc,
 * hoặc đây là lần mở Nhịp ở một ngày khác ngày đầu tiên.
 */
export function isPositiveMoment(tasks: readonly Pick<Task, 'status' | 'doneAt'>[], today: IsoDate, firstSeen: IsoDate): boolean {
  return firstSeen < today || tasks.some((t) => t.status === 'done' && t.doneAt === today);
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
  if (pref.off) return false;
  return !(pref.snoozedUntil && now < pref.snoozedUntil);
}

/** Đăng ký sớm (trước khi React dựng) để không lỡ sự kiện beforeinstallprompt. */
export function initInstallPrompt(): void {
  if (typeof window === 'undefined') return;
  recordFirstSeen();
  window.addEventListener('beforeinstallprompt', (e) => {
    // chặn thanh mời mặc định của Chrome, để Nhịp mời đúng lúc
    e.preventDefault();
    useInstall.setState({ deferred: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => {
    useInstall.setState({ deferred: null, installed: true });
    dismissInstall();
  });
}

/** Mở hộp cài của trình duyệt. Từ chối thì tạm ẩn 7 ngày; đồng ý thì không mời lại. */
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
