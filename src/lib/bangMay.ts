import type { AppData } from '../store/types';
import { extendRepeatingTasks } from '../store/repeat';
import { dayStats, focusUrl } from './focus';
import { streak } from './habits';
import { conBaoNhieu, HANG, hangBat, hangCua } from './hang';
import { addDays, type IsoDate } from './time';

/** Bản chép nhỏ cho widget Android: đủ vẽ cả khi app đã tắt, kể cả mấy ngày sau chưa mở lại. */
export const SO_NGAY = 7;
const TOI_DA = 60;

export interface ViecMay { id: string; ten: string; g: number; dai: number; xong: boolean; url: string }
/** `chuoi`: số ngày liền tính tới hôm trước; `tuan`: sáu ngày trước đó, 1 là đã làm. */
export interface QuenMay { id: string; ten: string; xong: boolean; chuoi: number; tuan: string }
export interface BangMay {
  kho: string;
  canh: string;
  chu: string;
  hang: { b: number; ten: string; con: string; sao: number } | null;
  ngay: Record<IsoDate, { viec: ViecMay[]; quen: QuenMay[]; phut: number }>;
  /** mục tiêu tập trung mỗi ngày (phút) */
  muc: number;
}

export function bangMay(data: AppData, homNay: IsoDate, kho: string, ten: string): BangMay {
  const cuoi = addDays(homNay, SO_NGAY - 1);
  const { tasks } = extendRepeatingTasks(data, homNay, cuoi);
  const ngay: BangMay['ngay'] = {};
  for (let d = homNay; d <= cuoi; d = addDays(d, 1)) {
    const viec = tasks
      // khối giờ của thói quen đã có ở phần thói quen
      .filter((t) => t.date === d && !t.habitId && (t.status === 'scheduled' || t.status === 'done'))
      .sort((a, b) => (a.start ?? 1441) - (b.start ?? 1441))
      .slice(0, TOI_DA)
      .map((t) => ({
        id: t.id,
        ten: t.title,
        g: t.start ?? -1,
        dai: t.duration,
        xong: t.status === 'done',
        url: focusUrl({ title: t.title, taskId: t.id, minutes: t.duration, labelId: t.labelId }),
      }));
    ngay[d] = {
      viec,
      quen: data.habits.slice(0, TOI_DA).map((h) => {
        const { [d]: xong, ...truoc } = h.log;
        return { id: h.id, ten: h.name, xong: Boolean(xong), chuoi: streak({ ...h, log: truoc }, d), tuan: [6, 5, 4, 3, 2, 1].map((n) => (h.log[addDays(d, -n)] ? '1' : '0')).join('') };
      }),
      phut: dayStats(data.focus, d).total,
    };
  }
  const h = hangCua(data);
  return {
    kho,
    canh: data.settings.canh ?? 'auto',
    chu: (ten.trim()[0] ?? 'N').toUpperCase(),
    hang: hangBat(data) ? { b: h.b, ten: `Hạng ${HANG[h.b].ten}`, con: conBaoNhieu(h), sao: h.sao } : null,
    ngay,
    muc: data.settings.focusGoalMinutes,
  };
}
