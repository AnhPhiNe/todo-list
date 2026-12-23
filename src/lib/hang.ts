import type { AppData, FocusSession } from '../store/types';

/** 8 hạng theo tổng giờ tập trung. `m` là hai màu sáng của chữ, `a` là màu ánh sáng (r,g,b) dùng khi vẽ canvas. */
export const HANG = [
  { ten: 'Sắt', gio: 0, anh: '01-sat', m: ['#ffe3b0', '#e08a3c'], a: '185,198,216' },
  { ten: 'Đồng', gio: 10, anh: '02-dong', m: ['#ffdcb8', '#ff8240'], a: '255,150,90' },
  { ten: 'Bạc', gio: 30, anh: '03-bac', m: ['#ffffff', '#a9c8f0'], a: '175,205,245' },
  { ten: 'Vàng', gio: 80, anh: '04-vang', m: ['#fff3b8', '#ffb01f'], a: '255,200,80' },
  { ten: 'Lục Bảo', gio: 180, anh: '05-luc-bao', m: ['#e6fff2', '#1fd68c'], a: '60,230,150' },
  { ten: 'Thạch Anh', gio: 350, anh: '06-thach-anh-tim', m: ['#fbf4ff', '#a566ff'], a: '180,120,255' },
  { ten: 'Hồng Ngọc', gio: 600, anh: '07-hong-ngoc', m: ['#ffe6e2', '#ff3450'], a: '255,75,95' },
  { ten: 'Kim Cương', gio: 1000, anh: '08-kim-cuong', m: ['#ffffff', '#7cc8ff'], a: '185,222,255' },
] as const;

export const HANG_CAO_NHAT = HANG.length - 1;
/** Kim Cương không có hạng sau: ba sao ở 1.000, 1.200 và 1.400 giờ. */
const DINH_GIO = 1600;
/** Phiên ngắn hơn không tính vào hạng. */
export const PHIEN_TOI_THIEU = 10;
/** Mỗi ngày tính tối đa ngần này phút. */
export const TRAN_NGAY = 600;

/** Phiên tập trung của dữ liệu mẫu: 'f1'..'f3' và lịch sử 'fh<ngày>-<phiên>'. Phiên người dùng tạo có mã dạng khác. */
export const SAMPLE_FOCUS_ID = /^f(\d|h\d+-\d+)$/;

/** Tổng phút được tính vào hạng: bỏ phiên mẫu và phiên dưới 10 phút, mỗi ngày tối đa 10 giờ. */
export function phutHang(focus: readonly Pick<FocusSession, 'id' | 'date' | 'minutes'>[]): number {
  const ngay = new Map<string, number>();
  for (const s of focus) {
    if (s.minutes < PHIEN_TOI_THIEU || SAMPLE_FOCUS_ID.test(s.id)) continue;
    ngay.set(s.date, Math.min(TRAN_NGAY, (ngay.get(s.date) ?? 0) + s.minutes));
  }
  return [...ngay.values()].reduce((a, b) => a + b, 0);
}

export interface ViTri {
  /** hạng, 0 (Sắt) đến 7 (Kim Cương) */
  b: number;
  sao: 1 | 2 | 3;
  /** 0 đến 1: phần đường đã đi trong hạng này */
  f: number;
  /** số phút còn thiếu tới sao kế; 0 khi đã đủ 3 sao */
  toiSao: number;
  /** số phút còn thiếu tới hạng sau; 0 khi đã ở hạng cao nhất */
  toiHang: number;
}

/** Vị trí ứng với `phut`. `san` là hạng cao nhất từng đạt: xóa bớt phiên cũ cũng không tụt dưới hạng này. */
export function viTri(phut: number, san = 0): ViTri {
  let b = 0;
  HANG.forEach((h, i) => {
    if (phut >= h.gio * 60) b = i;
  });
  b = Math.max(b, san);
  const tu = HANG[b].gio * 60;
  const den = (HANG[b + 1]?.gio ?? DINH_GIO) * 60;
  const f = Math.min(1, Math.max(0, (phut - tu) / (den - tu)));
  const sao = (1 + Math.min(2, Math.floor(f * 3 + 1e-9))) as 1 | 2 | 3;
  return {
    b,
    sao,
    f,
    toiSao: sao < 3 ? Math.max(1, Math.ceil(tu + ((den - tu) * sao) / 3 - phut)) : 0,
    toiHang: b < HANG_CAO_NHAT ? Math.max(1, Math.ceil(den - phut)) : 0,
  };
}

export interface HangCuaToi extends ViTri {
  phut: number;
  /** đủ giờ lên hạng nhưng chưa xem cảnh Lên hạng */
  moi: boolean;
}

export function hangCua(data: Pick<AppData, 'focus' | 'settings'>): HangCuaToi {
  const phut = phutHang(data.focus);
  const cao = data.settings.hang?.cao ?? 0;
  const v = viTri(phut, cao);
  return { ...v, phut, moi: v.b > cao };
}

export const hangBat = (data: Pick<AppData, 'settings'>): boolean => !data.settings.hang?.tat;

/** Phiên `id` đem lại gì: số sao mới trong cùng hạng, và ngày hôm đó đã chạm trần tính hạng chưa. */
export function phienThem(data: Pick<AppData, 'focus' | 'settings'>, id: string): { themSao: boolean; chamTran: boolean } {
  const cao = data.settings.hang?.cao ?? 0;
  const phien = data.focus.find((s) => s.id === id);
  const truoc = viTri(phutHang(data.focus.filter((s) => s.id !== id)), cao);
  const nay = viTri(phutHang(data.focus), cao);
  return {
    themSao: nay.b === truoc.b && nay.sao > truoc.sao,
    chamTran: !!phien && data.focus.filter((s) => s.date === phien.date && s.minutes >= PHIEN_TOI_THIEU && !SAMPLE_FOCUS_ID.test(s.id)).reduce((a, s) => a + s.minutes, 0) >= TRAN_NGAY,
  };
}

/** "45 phút", "3 giờ", "3 giờ 20 phút"; từ 10 giờ trở lên làm tròn lên giờ cho dễ đọc. */
export function docGio(phut: number): string {
  if (phut >= 600) return `${Math.ceil(phut / 60).toLocaleString('vi')} giờ`;
  const g = Math.floor(phut / 60);
  const p = phut % 60;
  return g ? `${g} giờ${p ? ` ${p} phút` : ''}` : `${p} phút`;
}

/** Viết gọn cho chỗ hẹp: "45p", "3h", "3h20"; từ 10 giờ làm tròn lên. */
const gioGon = (phut: number) => (phut >= 600 ? `${Math.ceil(phut / 60)}h` : phut < 60 ? `${phut}p` : `${Math.floor(phut / 60)}h${phut % 60 ? String(phut % 60).padStart(2, '0') : ''}`);

/** Câu "còn bao nhiêu nữa" ngắn nhất: tới sao kế, rồi tới hạng sau. */
export function conBaoNhieu(v: ViTri): string {
  if (v.toiSao) return `còn ${gioGon(v.toiSao)} tới ${v.sao + 1} sao`;
  if (v.toiHang) return `còn ${gioGon(v.toiHang)} lên ${HANG[v.b + 1].ten}`;
  return 'hạng cao nhất';
}
