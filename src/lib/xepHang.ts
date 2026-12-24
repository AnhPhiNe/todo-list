import { anhGoogle } from './phong';
import type { FocusSession } from '../store/types';
import { PHIEN_TOI_THIEU, SAMPLE_FOCUS_ID } from './hang';
import { addDays, type IsoDate } from './time';

export type LoaiBang = 'focus' | 'steady';

/** Hai bảng mở trước; Đúng hẹn và Tiến bộ làm sau. */
export const BANG: Record<LoaiBang, { ten: string; nghia: string; tuan: boolean; luat: string[] }> = {
  focus: {
    ten: 'Tập trung',
    nghia: 'Tổng giờ học tuần này',
    tuan: true,
    luat: ['Cộng giờ các phiên tập trung từ thứ Hai tới Chủ nhật.', 'Phiên từ 10 phút mới tính, tối đa 10 giờ mỗi ngày.', 'Sáng thứ Hai tính lại từ đầu.'],
  },
  steady: {
    ten: 'Đều đặn',
    nghia: 'Số ngày có học trong 4 tuần',
    tuan: false,
    luat: ['Ngày nào có ít nhất một phiên từ 10 phút là được tính.', 'Bằng số ngày thì ai học nhiều giờ hơn đứng trên.', 'Luôn xét 28 ngày gần nhất, tính cả hôm nay.'],
  },
};

export interface HangBang {
  /** mã trên bảng, không phải mã tài khoản */
  id: string;
  n: number;
  name: string;
  /** hạng 0 đến 7; null là người đó ẩn hạng */
  rank: number | null;
  /** ảnh Google; người tắt ảnh hoặc không có thì trống */
  photo?: string;
  /** phút (Tập trung) hoặc số ngày (Đều đặn) */
  score: number;
  minutes: number;
  me: boolean;
  /** mình đã báo tên này */
  reported: boolean;
}

export interface TenToi {
  joined: boolean;
  name: string;
  /** tên cũ bị nhiều người báo, đang tạm dùng tên app đặt */
  renamed: boolean;
  banned: boolean;
  admin: boolean;
  /** số tên chờ duyệt, chỉ có với quản trị */
  waiting: number;
}

export interface Bang {
  rows: HangBang[];
  /** lên bao nhiêu bậc so với lần xem của ngày trước */
  up: number;
  today: IsoDate;
  /** lúc tải, mili giây */
  luc: number;
}

const so = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const chu = (v: unknown): string => (typeof v === 'string' ? v : '');

export function docToi(raw: unknown): TenToi {
  const o = (raw ?? {}) as Record<string, unknown>;
  return { joined: o.joined === true, name: chu(o.name), renamed: o.renamed === true, banned: o.banned === true, admin: o.admin === true, waiting: so(o.waiting) };
}

export function docBang(raw: unknown, now = Date.now()): Bang | null {
  const o = raw as Record<string, unknown> | null;
  if (!o || !Array.isArray(o.rows) || !/^\d{4}-\d\d-\d\d$/.test(chu(o.today))) return null;
  return {
    up: so(o.up),
    today: chu(o.today),
    luc: now,
    rows: (o.rows as Record<string, unknown>[]).map((r) => ({
      id: chu(r.id),
      n: so(r.n),
      name: chu(r.name),
      rank: typeof r.rank === 'number' ? r.rank : null,
      photo: anhGoogle(r.photo),
      score: so(r.score),
      minutes: so(r.minutes),
      me: r.me === true,
      reported: r.reported === true,
    })),
  };
}

/** "6 giờ 40 phút", không làm tròn: hai người sát nhau phải thấy được ai hơn. */
export function gioPhut(phut: number): string {
  const g = Math.floor(phut / 60);
  const p = phut % 60;
  return [g ? `${g} giờ` : '', p || !g ? `${p} phút` : ''].filter(Boolean).join(' ');
}
export const diem = (loai: LoaiBang, r: Pick<HangBang, 'score'>): string => (loai === 'steady' ? `${r.score} ngày` : gioPhut(r.score));

/** Còn bao nhiêu nữa thì vượt người ngay trên. Phiên dưới 10 phút không tính nên không nói con số nhỏ hơn 10. */
export function conVuot(loai: LoaiBang, rows: readonly HangBang[]): string {
  const i = rows.findIndex((r) => r.me);
  const toi = rows[i];
  if (!toi) return '';
  if (toi.n === 1) return 'Bạn đang dẫn đầu';
  const tren = rows[i - 1];
  if (!tren) return '';
  if (loai === 'steady' && tren.score > toi.score) return `Học thêm ${tren.score - toi.score + 1} ngày nữa là vượt ${tren.name}`;
  const thieu = loai === 'steady' ? tren.minutes - toi.minutes : tren.score - toi.score;
  return `Còn ${gioPhut(Math.max(PHIEN_TOI_THIEU, thieu + 1))} nữa là vượt ${tren.name}`;
}

/** Số ngày còn lại của tuần, tính cả hôm nay. */
export function conNgay(today: IsoDate): string {
  const d = new Date(`${today}T00:00:00Z`).getUTCDay();
  const con = d === 0 ? 1 : 8 - d;
  return con > 1 ? `còn ${con} ngày` : 'hết hôm nay là xong';
}

export const TEN_MAX = 16;
const VAN_DAU = ['Thuyền', 'Sao', 'Mây', 'Gió', 'Đèn', 'Trăng', 'Lá', 'Sóng', 'Nắng', 'Mưa'];
const VAN_SAU = ['Xanh', 'Sớm', 'Hồng', 'Nhỏ', 'Khuya', 'Êm', 'Trôi', 'Bạc', 'Xa', 'Mai'];
/** Tên app gợi sẵn, khác `tru`. */
export function tenNgau(tru = '', rnd: () => number = Math.random): string {
  const boc = (a: string[]) => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 8; i++) {
    const t = `${boc(VAN_DAU)} ${boc(VAN_SAU)}`;
    if (t !== tru) return t;
  }
  return tru === 'Thuyền Xanh' ? 'Sao Sớm' : 'Thuyền Xanh';
}

export const gonTen = (t: string): string => t.normalize('NFC').trim().replace(/\s+/g, ' ');

const LOI: Record<string, string> = {
  short: 'Tên cần ít nhất 2 ký tự.',
  long: 'Tên dài tối đa 16 ký tự.',
  link: 'Tên không được có link hay chỗ liên lạc.',
  digits: 'Tên có tối đa 4 chữ số, đừng ghi số điện thoại nhé.',
  chars: 'Tên chỉ gồm chữ, số và dấu cách.',
  bad: 'Tên này không dùng được, bạn thử tên khác nhé.',
  limit: 'Hôm nay bạn đã đổi tên 5 lần, mai đổi tiếp nhé.',
  banned: 'Bạn đang bị cấm lên bảng nên chưa đổi tên được.',
};
/** Câu báo lỗi theo mã của máy chủ (leaderboard_join). */
export const cauLoiTen = (ma: string): string => LOI[ma] ?? 'Chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.';

/** Kiểm tên ngay lúc gõ; cùng luật với leaderboard_name_error, máy chủ vẫn kiểm lại. Trả mã lỗi, rỗng là được. */
export function loiTen(ten: string): string {
  const t = gonTen(ten);
  const k = t.toLocaleLowerCase('vi');
  const tu = ` ${k} `;
  if (t.length < 2) return 'short';
  if (t.length > TEN_MAX) return 'long';
  if (/https?|www|zalo|telegram|\.[a-z]{2,}/.test(k)) return 'link';
  if (!/^[a-z0-9 àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]+$/.test(k)) return 'chars';
  if (k.replace(/\D/g, '').length > 4) return 'digits';
  if (/^(nhịp|nhip)( |$)/.test(k) || / (admin|quản trị|quan tri) /.test(tu)) return 'bad';
  if (/ (đm|dm|đmm|dmm|đcm|dcm|vcl|vl|vkl|clm|cmm|đéo|địt|đụ|lồn|cặc|buồi|đĩ|cave|ngu|óc chó|chó đẻ|mẹ mày|bố mày|con mẹ|fuck|shit|bitch|dick|pussy|sex|porn) /.test(tu)) return 'bad';
  return '';
}

export interface PhienGui {
  id: string;
  from: string;
  to: string;
  minutes: number;
}
/** Số ngày bảng Đều đặn xét, cũng là số ngày gửi lùi lúc mới tham gia. */
const NGAY_GUI = 28;
/** Máy chủ chỉ nhận phiên mới kết thúc trong 3 ngày qua, để không ai gửi một lần cả tháng giờ học bịa. */
const NGAY_NHAN = 3;
const GUI_MOT_LAN = 200;

/**
 * Phiên cần gửi lên bảng: phiên thật trong 3 ngày qua mà máy chủ chưa có, hoặc phiên đã gửi trong 28 ngày vừa bớt giờ.
 * `daGui` là {mã phiên: số phút đã gửi}. Chỉ có giờ và số phút, không có tên việc.
 */
export function phienCanGui(focus: readonly FocusSession[], daGui: Readonly<Record<string, number>>, today: IsoDate): { gui: PhienGui[]; bo: string[] } {
  const tu = addDays(today, 1 - NGAY_GUI);
  const nhanTu = addDays(today, -NGAY_NHAN);
  const gui: PhienGui[] = [];
  const con = new Set<string>();
  for (const f of focus) {
    con.add(f.id);
    if (SAMPLE_FOCUS_ID.test(f.id) || f.date < tu || f.date > today) continue;
    if (daGui[f.id] === undefined && f.date < nhanTu) continue;
    if (daGui[f.id] === f.minutes || (daGui[f.id] === undefined && f.minutes < PHIEN_TOI_THIEU)) continue;
    const phut = Math.min(600, f.minutes);
    const [y, m, d] = f.date.split('-').map(Number);
    const at = new Date(y, m - 1, d, 0, f.start).getTime();
    gui.push({ id: f.id, from: new Date(at).toISOString(), to: new Date(at + phut * 60000).toISOString(), minutes: phut });
  }
  const bo = Object.keys(daGui).filter((id) => !con.has(id));
  // mất sạch lịch sử là do dữ liệu trên máy chưa tải xong hoặc bị xóa, không phải Hoàn tác từng phiên
  return { gui: gui.slice(0, GUI_MOT_LAN), bo: bo.length > 3 && focus.length === 0 ? [] : bo.slice(0, GUI_MOT_LAN) };
}
