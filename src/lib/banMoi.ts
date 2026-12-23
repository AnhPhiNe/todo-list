import { create } from 'zustand';
import { loadRun } from '../store/focus';
import { useStore } from '../store/store';
import { Nhip, type BanNay, type TimBan } from './nhacApp';

/**
 * App Android tự lấy giao diện mới (phần tải ở android/.../CapNhat.java). Bản mới dùng từ lần mở sau, hoặc khi quay lại app
 * sau một lúc lâu mà không có gì đang dở. APK mới thì chỉ báo, người dùng tự cài.
 */
const CACH_MS = 60 * 60_000;
export const VANG_LAU_MS = 30 * 60_000;
const BO_KEY = 'nhip-bo-apk';

type ApkMoi = NonNullable<TimBan['apk']>;
interface TrangThai {
  nay: BanNay | null;
  dangTim: boolean;
  kq: TimBan['tt'] | null;
  apk: ApkMoi | null;
  /** người dùng đã bấm Để sau với APK này: chỉ còn hiện trong Cài đặt */
  boQua: boolean;
}

export const useBan = create<TrangThai>()(() => ({ nay: null, dangTim: false, kq: null, apk: null, boQua: false }));

let lanCuoi = 0;
export async function timBan(ep = false): Promise<void> {
  if (useBan.getState().dangTim || (!ep && Date.now() - lanCuoi < CACH_MS)) return;
  lanCuoi = Date.now();
  useBan.setState({ dangTim: true });
  try {
    const { tt, apk } = await Nhip.timBan();
    if (tt === 'loi') lanCuoi = 0; // mất mạng: lần quay lại app tới thử tiếp
    useBan.setState((s) => ({ kq: tt, apk: apk ?? (tt === 'loi' ? s.apk : null), boQua: localStorage.getItem(BO_KEY) === String((apk ?? s.apk)?.ma), nay: s.nay && { ...s.nay, cho: s.nay.cho || tt === 'da-tai' } }));
  } catch {
    lanCuoi = 0;
    useBan.setState({ kq: 'loi' });
  } finally {
    useBan.setState({ dangTim: false });
  }
}

/** Trang đã lên được: báo điện thoại giữ bản này, rồi xem có gì mới. */
export async function khoiDongBan(): Promise<void> {
  const { vuaDoi } = await Nhip.banOn();
  if (vuaDoi) useStore.getState().say('Đã cập nhật Nhịp lên bản mới');
  useBan.setState({ nay: await Nhip.banNay() });
  await timBan();
}

export const dungBanMoi = (): Promise<void> => Nhip.dungBanMoi();

/** Đang gõ dở, đang mở bảng hay đang chạy đồng hồ thì không đổi bản. */
export function dangDo(): boolean {
  if (loadRun() || document.querySelector('[role=dialog],[role=alertdialog]')) return true;
  return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea,input:not([type=checkbox]):not([type=radio]):not([type=range])')].some((e) => e === document.activeElement || e.value.trim() !== '');
}

export async function quayLai(vangMs: number): Promise<void> {
  if (useBan.getState().nay?.cho && vangMs >= VANG_LAU_MS && !dangDo()) return dungBanMoi();
  await timBan();
}

export function boQuaApk(): void {
  const { apk } = useBan.getState();
  if (apk) localStorage.setItem(BO_KEY, String(apk.ma));
  useBan.setState({ boQua: true });
}

export async function taiApk(): Promise<void> {
  const { apk } = useBan.getState();
  if (!apk) return;
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url: apk.tai });
}
