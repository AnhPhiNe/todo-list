import { useEffect } from 'react';
import { create } from 'zustand';
import { laApp } from './laApp';

/**
 * Nhắc kín màn hình (chỉ app Android): màn hình tự sáng khi tới giờ, kể cả lúc máy khóa (android/.../NhacKin.java).
 * Lựa chọn nằm trên từng máy, không theo tài khoản: bật ở điện thoại này không làm máy khác tự sáng.
 */
const KEY = 'nhip-nhac-kin';

interface Kin {
  /** bản app trên máy có chức năng này; app cũ tải giao diện mới về thì chưa có */
  co: boolean;
  /** mã việc hoặc mã chuỗi lặp */
  viec: string[];
  /** khi hết giờ tập trung */
  het: boolean;
  /** giấu tên việc lúc máy khóa */
  an: boolean;
}

function doc(): Kin {
  const goc: Kin = { co: false, viec: [], het: false, an: false };
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kin>;
    return { ...goc, viec: Array.isArray(o.viec) ? o.viec.filter((v) => typeof v === 'string') : [], het: o.het === true, an: o.an === true };
  } catch {
    return goc;
  }
}

export const useKin = create<Kin>()(doc);

function ghi(doi: Partial<Kin>): void {
  useKin.setState(doi);
  const { viec, het, an } = useKin.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ viec, het, an }));
  } catch {
    /* hết chỗ lưu thì chỉ giữ tới khi tắt app */
  }
}

/** Mỗi buổi của chuỗi lặp có mã "chuỗi:ngày"; bật một buổi là bật cả chuỗi. */
const khoa = (taskId: string) => taskId.replace(/:\d{4}-\d{2}-\d{2}$/, '');

export const laKin = (viec: readonly string[], taskId: string | undefined): boolean => taskId !== undefined && viec.includes(khoa(taskId));

export function datKinViec(taskIds: readonly string[], bat: boolean): void {
  const ma = new Set(taskIds.map(khoa));
  const con = useKin.getState().viec.filter((v) => !ma.has(v));
  ghi({ viec: bat ? [...con, ...ma] : con });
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
    await (await may()).Nhip.quyenKin();
    useKin.setState({ co: true });
    await gui();
  } catch {
    useKin.setState({ co: false });
  }
}

export function datKinChung(doi: { het?: boolean; an?: boolean }): void {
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
