import { useEffect } from 'react';
import { create } from 'zustand';
import { laApp } from './laApp';

/**
 * Nhắc kín màn hình (chỉ app Android): màn hình tự sáng khi tới giờ, kể cả lúc máy khóa (android/.../NhacKin.java).
 * Bật sẵn cho mọi việc có giờ và lúc hết phiên; tắt chung trong Cài đặt, hoặc tắt riêng từng việc.
 * Lựa chọn nằm trên từng máy, không theo tài khoản: đổi ở điện thoại này không ảnh hưởng máy khác.
 */
const KEY = 'nhip-nhac-kin';

interface Kin {
  /** bản app trên máy có chức năng này; app cũ tải giao diện mới về thì chưa có */
  co: boolean;
  /** máy đang cho phép mở toàn màn hình */
  duoc: boolean;
  /** mọi việc có giờ, trừ những việc trong `tru` */
  moi: boolean;
  /** mã việc hoặc mã chuỗi lặp được bật riêng, dùng khi `moi` tắt */
  viec: string[];
  /** mã việc hoặc mã chuỗi lặp bị tắt riêng, dùng khi `moi` bật */
  tru: string[];
  /** khi hết giờ tập trung */
  het: boolean;
  /** giấu tên việc lúc máy khóa */
  an: boolean;
}

function doc(): Kin {
  const goc: Kin = { co: false, duoc: true, moi: true, viec: [], tru: [], het: true, an: false };
  const ds = (v: unknown) => (Array.isArray(v) ? v.filter((m): m is string => typeof m === 'string') : []);
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kin>;
    // bản trước 30/12 mặc định tắt và chưa có `moi`: chuyển sang bật sẵn, giữ lựa chọn giấu tên
    return { ...goc, moi: o.moi !== false, viec: ds(o.viec), tru: ds(o.tru), het: o.moi === undefined || o.het !== false, an: o.an === true };
  } catch {
    return goc;
  }
}

export const useKin = create<Kin>()(doc);

function ghi(doi: Partial<Kin>): void {
  useKin.setState(doi);
  const { moi, viec, tru, het, an } = useKin.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ moi, viec, tru, het, an }));
  } catch {
    /* hết chỗ lưu thì chỉ giữ tới khi tắt app */
  }
}

/** Mỗi buổi của chuỗi lặp có mã "chuỗi:ngày"; bật một buổi là bật cả chuỗi. */
const khoa = (taskId: string) => taskId.replace(/:\d{4}-\d{2}-\d{2}$/, '');

export function laKin(taskId: string | undefined): boolean {
  if (taskId === undefined) return false;
  const { moi, viec, tru } = useKin.getState();
  return moi ? !tru.includes(khoa(taskId)) : viec.includes(khoa(taskId));
}

export function datKinViec(taskIds: readonly string[], bat: boolean): void {
  const ma = new Set(taskIds.map(khoa));
  const { viec, tru } = useKin.getState();
  const bo = (ds: string[]) => ds.filter((v) => !ma.has(v));
  ghi(bat ? { viec: [...bo(viec), ...ma], tru: bo(tru) } : { viec: bo(viec), tru: [...bo(tru), ...ma] });
}

/** Trả về cả mô-đun, không trả thẳng `Nhip`: đó là Proxy nhận mọi tên hàm, kể cả `then`, nên await sẽ gọi nhầm `Nhip.then()`. */
const may = () => import('./nhacApp');

const gui = async (): Promise<void> => {
  const { het, an } = useKin.getState();
  await (await may()).Nhip.datKin({ het, an });
};

/** Gọi lúc mở app: hỏi máy có chức năng này không rồi gửi lựa chọn sang. */
export async function khoiDongKin(): Promise<void> {
  try {
    const { duoc } = await (await may()).Nhip.quyenKin();
    useKin.setState({ co: true, duoc });
    await gui();
  } catch {
    useKin.setState({ co: false });
  }
}

export function datKinChung(doi: { moi?: boolean; het?: boolean; an?: boolean }): void {
  ghi(doi);
  void gui().catch(() => undefined);
}

/** Android 14 trở lên có thể đang chặn: mở đúng trang cài đặt của máy. Trả về true khi đã được phép sẵn. */
export async function xinKin(): Promise<boolean> {
  try {
    const { Nhip: m } = await may();
    if ((await m.quyenKin()).duoc) return true;
    await m.xinKin();
  } catch {
    /* máy không có trang đó */
  }
  return false;
}

/** Giữ màn hình sáng trong lúc `bat`. App nhờ điện thoại, web dùng Wake Lock nếu trình duyệt có. */
export function useGiuSang(bat: boolean): void {
  useEffect(() => {
    if (!bat) return;
    if (laApp()) {
      const dat = (b: boolean) => void may().then(({ Nhip }) => Nhip.giuSang({ bat: b })).catch(() => undefined);
      dat(true);
      return () => dat(false);
    }
    const khoaMan = (navigator as Navigator & { wakeLock?: { request(l: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (!khoaMan) return;
    let giu: { release(): Promise<void> } | null = null;
    let xong = false;
    // trình duyệt tự nhả khi chuyển tab, quay lại thì xin lại
    const xin = () => {
      if (document.visibilityState !== 'visible') return;
      khoaMan.request('screen').then((g) => (xong ? void g.release() : (giu = g)), () => undefined);
    };
    xin();
    document.addEventListener('visibilitychange', xin);
    return () => {
      xong = true;
      document.removeEventListener('visibilitychange', xin);
      void giu?.release().catch(() => undefined);
    };
  }, [bat]);
}
