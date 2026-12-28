import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { BangMay } from './bangMay';
import { laKin, useKin } from './nhacKin';
import { notifyPermission, type LocalNotice, type NotifyPermission } from './notify';
import { noticePayloadForReminder, type Reminder } from './reminders';
import type { ViecNgoai } from './viecNgoai';

/**
 * Phần Android của Nhịp (android/app/src/main/java/vn/io/nhip/app): thông báo hẹn sẵn, đồng hồ trên màn hình khóa, widget.
 * Lịch nằm trong máy nên đóng app hay mất mạng vẫn báo đúng giờ, không cần đăng nhập. Chỉ nạp khi chạy trong app (import động).
 */

export interface TinNhac {
  ma: string;
  luc: number;
  loai: 'task' | 'habit' | 'digest';
  ten: string;
  phu: string;
  url: string;
  urlTapTrung?: string;
  taskId?: string;
  habitId?: string;
  ngay?: string;
  /** nhắc kín màn hình khi máy khóa */
  kin?: true;
  /** Trợ lý làm xong: chữ trên nút, câu chung khi giấu tên việc */
  nut?: string;
  chung?: string;
}

export interface PhienMay {
  khoa: string;
  kho: string;
  loai: 'work' | 'break';
  ten: string;
  end: number;
  total: number;
  /** số giây còn lại khi đang tạm dừng */
  left?: number;
  /** còn thêm được 5 phút */
  them: boolean;
  /** hết giờ thì có báo không */
  bao: boolean;
  /** độ dài phiên làm và giờ nghỉ, cho nút trên thông báo hết phiên */
  lam: number;
  nghi: number;
  /** số phút đã tập trung hôm nay trước phiên này; không có khi phiên kéo qua nửa đêm */
  truoc?: number;
  /** mục tiêu mỗi ngày (phút) */
  muc: number;
  /** phiên này chạy hết thì lên hạng */
  lenHang?: { b: number; ten: string; gio: string };
}

/** Bản đang chạy: ma/ten là APK, so là lúc dựng giao diện, cho = đã tải sẵn bản mới. */
export interface BanNay {
  ma: number;
  ten: string;
  so: number;
  cho: boolean;
}

export interface TimBan {
  tt: 'moi-nhat' | 'da-tai' | 'can-app' | 'loi';
  apk?: { ma: number; ten: string; tai: string; ghiChu?: string };
}

/** Bài đang phát, cho bộ điều khiển nhạc của máy. Thời gian tính bằng mili giây. */
export interface NhacMay {
  phat: boolean;
  cho: boolean;
  ten: string;
  ai: string;
  vt: number;
  dai: number;
}
export interface NutNhac {
  viec: 'phat' | 'dung' | 'truoc' | 'sau' | 'tua';
  vt?: number;
}

interface NhipMay {
  banOn(): Promise<{ vuaDoi: boolean }>;
  banNay(): Promise<BanNay>;
  timBan(): Promise<TimBan>;
  dungBanMoi(): Promise<void>;
  quyen(): Promise<{ quyen: NotifyPermission }>;
  xinQuyen(): Promise<{ quyen: NotifyPermission }>;
  datLich(o: { ds: TinNhac[] }): Promise<{ henLai: TinNhac[] }>;
  henLai(o: { tin: TinNhac }): Promise<void>;
  boHenLai(o: { ma: string[] }): Promise<void>;
  hienNgay(o: { tin: TinNhac }): Promise<void>;
  datPhien(o: { phien: PhienMay | null }): Promise<void>;
  datBang(o: { bang: BangMay }): Promise<void>;
  datKin(o: { het: boolean; an: boolean }): Promise<void>;
  quyenKin(): Promise<{ duoc: boolean }>;
  xinKin(): Promise<void>;
  datNhac(o: { nhac: NhacMay | null }): Promise<void>;
  datTroLy(o: { dang: boolean }): Promise<void>;
  giuSang(o: { bat: boolean }): Promise<void>;
  layViecNgoai(): Promise<{ ds: ViecNgoai[] }>;
  addListener(ten: 'viecNgoai', fn: () => void): Promise<PluginListenerHandle>;
  addListener(ten: 'nutNhac', fn: (o: NutNhac) => void): Promise<PluginListenerHandle>;
}

export const Nhip = registerPlugin<NhipMay>('Nhip');

export const docQuyen = async (): Promise<NotifyPermission> => (await Nhip.quyen()).quyen;
export const xinQuyen = async (): Promise<NotifyPermission> => (await Nhip.xinQuyen()).quyen;

function tin(r: Reminder): TinNhac {
  const p = noticePayloadForReminder(r);
  return {
    ma: r.key,
    luc: Date.parse(r.fire_at),
    // máy chưa có loại riêng cho phòng: hiện như một việc, chạm vào là mở phòng
    loai: r.kind === 'phong' ? 'task' : (r.kind ?? 'task'),
    ten: p.title,
    phu: p.body,
    url: p.url,
    ...(r.kind === 'phong' ? { urlTapTrung: r.url } : {}),
    ...(p.actionUrls.focus ? { urlTapTrung: p.actionUrls.focus } : {}),
    ...(r.taskId ? { taskId: r.taskId } : {}),
    ...(r.habitId ? { habitId: r.habitId } : {}),
    ...(r.date ? { ngay: r.date } : {}),
    ...(laKin(useKin.getState().viec, r.taskId) ? { kin: true as const } : {}),
  };
}

/** Đặt lại cả lịch nhắc. `conMo` cho biết việc hay thói quen của một lần "nhắc lại sau" còn cần báo không. */
export async function henNhac(list: readonly Reminder[], conMo: (k: TinNhac) => boolean): Promise<void> {
  const now = Date.now();
  const { henLai: cho } = await Nhip.datLich({ ds: list.map(tin).filter((t) => t.luc > now) });
  const bo = cho.filter((t) => !conMo(t)).map((t) => t.ma);
  if (bo.length) await Nhip.boHenLai({ ma: bo });
}

/** "Nhắc lại sau": điện thoại giữ lịch, không phụ thuộc app còn mở. */
export const henLai = (r: Reminder, phut: number): Promise<void> =>
  Nhip.henLai({ tin: { ...tin(r), ma: r.key.split(':snooze:')[0], phu: 'Nhắc lại', luc: Date.now() + phut * 60000 } });

/** Hiện ngay một thông báo (nút Gửi thử). */
export async function hienNgay(n: LocalNotice): Promise<boolean> {
  if (notifyPermission() !== 'granted') return false;
  await Nhip.hienNgay({
    tin: n.nhac ? tin(n.nhac) : { ma: n.tag ?? n.title, luc: Date.now(), loai: n.actionUrls?.focus ? 'task' : n.actionUrls?.habits ? 'habit' : 'digest', ten: n.title, phu: n.body, url: n.url ?? '/hom-nay', ...(n.nut ? { nut: n.nut } : {}), ...(n.chung ? { chung: n.chung } : {}), ...(n.actionUrls?.focus ? { urlTapTrung: n.actionUrls.focus } : {}) },
  });
  return true;
}
