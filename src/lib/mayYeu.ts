import { create } from 'zustand';
import { useStore } from '../store/store';
import type { Settings } from '../store/types';
import { hieuUngCuaSettings, type HieuUng } from './canh';

/* Mặc định luôn là đầy đủ. Chỉ khi bộ vẽ hồ đo thấy máy không theo kịp trong nhiều giây thì mới hạ từng bậc.
 * 0: đầy đủ. 1: nhẹ (ít hình hơn, độ nét vừa phải). 2: hồ đứng yên, tắt các chuyển động lặp.
 * Máy có thể chỉ bận một lúc, nên mức tự hạ không được nhớ: tải lại trang là bắt đầu từ đầy đủ, còn đang mở thì một lát sau tự thử lên lại.
 * Người dùng tự bật thì nhớ hẳn và không hạ nữa.
 * `mem`: trình duyệt không dùng card hình; bộ vẽ tự vẽ tiết kiệm (engine.ts), trang bỏ các lớp mờ kính tốn sức. */
export type Bac = 0 | 1 | 2;
/** Đợi bao lâu thì thử lên lại một bậc; hết danh sách mà vẫn chậm thì thôi tới lần mở sau */
export const THU_LAI_MS = [45_000, 180_000];
const KEY_EP = 'nhip-may-ep';

interface May { bac: Bac; ep: boolean; mem?: boolean }

export function docMay(): May {
  try {
    return { bac: 0, ep: localStorage.getItem(KEY_EP) === '1' };
  } catch {
    return { bac: 0, ep: false }; // kho trên máy bị chặn: coi như chưa biết
  }
}

export const useMay = create<May>(() => docMay());

let daThu = 0;
let henThu: ReturnType<typeof setTimeout> | undefined;

function ghi(m: May) {
  useMay.setState(m);
  try {
    localStorage.removeItem('nhip-may'); // bản trước nhớ mức tự hạ tới 3 ngày
    sessionStorage.removeItem('nhip-may-bac'); // bản trước nhớ tới khi đóng thẻ, chậm một lần là đứng yên mãi
    if (m.ep) localStorage.setItem(KEY_EP, '1');
    else localStorage.removeItem(KEY_EP);
  } catch {
    /* không nhớ được thì lần sau đo lại */
  }
}

/** Bộ vẽ báo máy không theo kịp. Trả về true nếu có hạ. */
export function haBac(bac: Bac): boolean {
  const m = useMay.getState();
  if (m.ep || bac <= m.bac) return false;
  ghi({ bac, ep: false });
  clearTimeout(henThu);
  const doi = THU_LAI_MS[daThu];
  if (doi !== undefined)
    henThu = setTimeout(() => {
      daThu++;
      useMay.setState((s) => ({ bac: Math.max(0, s.bac - 1) as Bac }));
    }, doi);
  return true;
}

/** Người dùng tự chọn mức hiệu ứng: theo đúng ý họ. */
export const chonTay = (v: HieuUng) => {
  clearTimeout(henThu);
  ghi({ bac: 0, ep: v !== 'off' });
};

/** chỉ cho test */
export const __datLaiMay = () => {
  clearTimeout(henThu);
  daThu = 0;
  useMay.setState({ bac: 0, ep: false, mem: false });
};

const THU: HieuUng[] = ['full', 'light', 'off'];
/** Mức đang chạy thật: mức người dùng chọn hoặc mức máy chịu được, lấy cái nhẹ hơn. */
export const mucThat = (settings: Pick<Settings, 'hieuUng'> | undefined, bac: Bac): HieuUng => THU[Math.max(THU.indexOf(hieuUngCuaSettings(settings)), bac)]!;

export function useHieuUng(): HieuUng {
  const chon = useStore((s) => s.data.settings.hieuUng);
  const bac = useMay((s) => s.bac);
  return mucThat({ hieuUng: chon }, bac);
}

/** Đánh dấu lên thẻ html để css tắt các chuyển động lặp ở máy rất yếu. */
export function ganMayYeu() {
  const dat = ({ bac, mem }: May) => {
    if (bac === 2) document.documentElement.dataset.may = 'yeu';
    else if (mem) document.documentElement.dataset.may = 'mem';
    else delete document.documentElement.dataset.may;
  };
  dat(useMay.getState());
  useMay.subscribe(dat);
}
