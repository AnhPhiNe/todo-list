import type { Habit } from '../store/types';
import { streak } from './habits';
import type { Reminder } from './reminders';
import { addDays, diffDays, fmtClock, fmtDuration, type IsoDate } from './time';

export interface DongThe {
  /** số lớn trong ô nhỏ; không có thì ô chỉ là tranh hồ */
  so?: string;
  donVi?: string;
  /** phần tô màu mơ ở đầu dòng */
  dau?: string;
  phu: string;
  /** phần tô màu mơ ở cuối dòng */
  cuoi?: string;
}

/** Bắt đầu sau (dương) hoặc trước (âm) bao nhiêu phút, nói bằng lời. */
export function conBaoLau(con: number): string {
  if (con >= 1440) return con < 2880 ? 'Còn 1 ngày' : `Còn ${Math.floor(con / 1440)} ngày`;
  if (con > 0) return `Còn ${fmtDuration(con)}`;
  return con > -5 ? 'Đến giờ rồi' : `Đã qua ${fmtDuration(-con)}`;
}

/** Chữ trên thẻ nhắc trong app, tính theo giờ hiện tại nên luôn đúng dù thẻ đứng lâu hay được nhắc lại. */
export function dongThe(r: Reminder, habit: Pick<Habit, 'log' | 'perWeek'> | undefined, homNay: IsoDate, phut: number): DongThe {
  if (r.kind === 'habit') {
    // hôm nay chưa làm nên chuỗi đang giữ tính tới hôm qua
    const chuoi = habit ? Math.max(streak(habit, homNay), streak(habit, addDays(homNay, -1))) : 0;
    return chuoi > 1 ? { so: String(chuoi), donVi: 'ngày', phu: 'Làm tiếp để giữ chuỗi ', cuoi: `${chuoi} ngày` } : { phu: 'Đến giờ làm rồi' };
  }
  if ((r.kind && r.kind !== 'task') || r.start === undefined) return { phu: r.body };
  // mẫu xem thử lúc nào cũng là việc 09:00: tính theo giờ báo của chính nó, không theo đồng hồ
  const bao = r.key.includes(':preview:') ? new Date(r.fire_at) : null;
  if (bao) phut = bao.getHours() * 60 + bao.getMinutes();
  const con = (r.date ? diffDays(r.date, homNay) : 0) * 1440 + r.start - phut;
  const dai = r.duration ?? 0;
  const gio = dai >= 60 && dai % 60 === 0;
  return {
    ...(dai > 0 ? { so: String(gio ? dai / 60 : dai), donVi: gio ? 'giờ' : 'phút' } : {}),
    dau: fmtClock(r.start),
    phu: `${dai > 0 ? ` đến ${fmtClock((r.start + dai) % 1440)}` : ''} · ${conBaoLau(con)}`,
  };
}
