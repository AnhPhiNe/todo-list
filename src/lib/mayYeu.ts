import { create } from 'zustand';
import { useStore } from '../store/store';
import type { Settings } from '../store/types';
import { hieuUngCuaSettings, type HieuUng } from './canh';

/* Máy yếu: bộ vẽ hồ tự đo tốc độ, không theo kịp thì hạ từng bậc.
 * 0: đầy đủ. 1: nhẹ (ít hình hơn, độ nét vừa phải). 2: hồ đứng yên, tắt các chuyển động lặp.
 * Nhớ trên máy này vài ngày rồi đo lại, vì máy chậm có khi chỉ do đang mở nhiều thứ. Người dùng tự bật "đầy đủ" thì tôn trọng, không hạ nữa. */
export type Bac = 0 | 1 | 2;
const KEY = 'nhip-may';
const HAN = 3 * 864e5;

interface May { bac: Bac; ep: boolean }

export function docMay(luc = Date.now()): May {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { bac?: unknown; ep?: unknown; den?: unknown } | null;
    if (v && typeof v.den === 'number' && v.den > luc) return { bac: v.bac === 1 || v.bac === 2 ? v.bac : 0, ep: v.ep === true };
  } catch {
    /* kho trên máy bị chặn: coi như chưa biết */
  }
  return { bac: 0, ep: false };
}

export const useMay = create<May>(() => docMay());

function ghi(m: May) {
  useMay.setState(m);
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...m, den: Date.now() + HAN }));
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
