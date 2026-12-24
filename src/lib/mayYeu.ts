import { create } from 'zustand';
import { useStore } from '../store/store';
import type { Settings } from '../store/types';
import { hieuUngCuaSettings, type HieuUng } from './canh';

/* Mặc định luôn là đầy đủ. Chỉ khi bộ vẽ hồ đo thấy máy không theo kịp trong nhiều giây thì mới hạ từng bậc.
 * 0: đầy đủ. 1: nhẹ (ít hình hơn, độ nét vừa phải). 2: hồ đứng yên, tắt các chuyển động lặp.
 * Mức tự hạ chỉ nhớ tới khi đóng app, lần mở sau lại bắt đầu từ đầy đủ. Người dùng tự bật thì nhớ hẳn và không hạ nữa. */
export type Bac = 0 | 1 | 2;
const KEY_BAC = 'nhip-may-bac';
const KEY_EP = 'nhip-may-ep';

interface May { bac: Bac; ep: boolean }

export function docMay(): May {
  try {
    const bac = Number(sessionStorage.getItem(KEY_BAC));
    return { bac: bac === 1 || bac === 2 ? bac : 0, ep: localStorage.getItem(KEY_EP) === '1' };
  } catch {
    return { bac: 0, ep: false }; // kho trên máy bị chặn: coi như chưa biết
  }
}

export const useMay = create<May>(() => docMay());

function ghi(m: May) {
  useMay.setState(m);
  try {
    localStorage.removeItem('nhip-may'); // bản trước nhớ mức tự hạ tới 3 ngày
    sessionStorage.setItem(KEY_BAC, String(m.bac));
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
  return true;
}

/** Người dùng tự chọn mức hiệu ứng: theo đúng ý họ. */
export const chonTay = (v: HieuUng) => ghi({ bac: 0, ep: v !== 'off' });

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
  const dat = (b: Bac) => {
    if (b === 2) document.documentElement.dataset.may = 'yeu';
    else delete document.documentElement.dataset.may;
  };
  dat(useMay.getState().bac);
  useMay.subscribe((s) => dat(s.bac));
}
