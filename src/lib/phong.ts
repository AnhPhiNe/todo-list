import type { AppData } from '../store/types';
import { flowCapAt, isInGrace, isOvertime, isPaused, type FocusRun } from './focus';
import { SAMPLE_FOCUS_ID, hangBat, hangCua } from './hang';
import { docNhanVat, nhanVatSan, type NhanVat } from './nhanVat';
import { addDays, startOfWeek, type IsoDate } from './time';

export const PHONG_TOI_DA = 8;
export const TEN_PHONG_MAX = 32;
export const TEN_TOI_MAX = 16;
/** Ba câu cổ vũ; máy chủ chỉ nhận mã 1, 2, 3. */
export const CO_VU = ['Cố lên!', 'Học tốt nhé', 'Giỏi quá!'] as const;

export type TrangThai = 'idle' | 'study' | 'break';
export const PHUT_PHONG = [25, 50, 90] as const;

export interface ThanhVien {
  id: string;
  name: string;
  me: boolean;
  owner: boolean;
  state: TrangThai;
  /** mili giây theo đồng hồ máy này; null khi đang học thêm giờ hoặc không học */
  het: number | null;
  phien: number | null;
  today: number;
  week: number;
  rank: number | null;
  stars: number | null;
  /** ảnh Google; người tắt ảnh hoặc không có thì trống */
  photo?: string;
  /** mình đã cổ vũ phiên này của người đó */
  cheered: boolean;
  /** con vật và đồ đang mặc; chưa chọn thì được phát sẵn một con */
  nv: NhanVat;
  /** máy chủ đã nhớ bộ này */
  daChon: boolean;
}

/** Giờ hẹn học chung của phòng, giờ Việt Nam; ngày 0 là chủ nhật. */
export interface HenPhong {
  time: string;
  days: number[];
  minutes: number;
}
/** Một lời rủ cả phòng đang chờ hoặc vừa bắt đầu. */
export interface LoiRu {
  id: string;
  by: string;
  minutes: number;
  /** lúc cả nhóm cùng bắt đầu, theo đồng hồ máy này */
  luc: number;
  joined: string[];
}

export interface Phong {
  id: string;
  name: string;
  code: string;
  /** mã 6 số để gõ tay; máy chủ cũ thì chưa có */
  pin?: string;
  owner: boolean;
  members: ThanhVien[];
  /** tên những người đã cổ vũ phiên gần nhất của mình */
  cheers: string[];
  /** phòng mở: chỉ biết mấy người cổ vũ, không biết ai */
  soCoVu?: number;
  /** phòng mở theo chủ đề (số thứ tự từ 1); phòng chung và phòng bạn bè thì không có */
  chuDe?: number;
  hen: HenPhong | null;
  ru: LoiRu | null;
  /** máy chủ đã có rủ cả phòng và hẹn giờ */
  coRu: boolean;
  /** đồng hồ máy chủ trừ đồng hồ máy này, mili giây */
  lech: number;
}

/** Chỉ nhận ảnh từ máy chủ ảnh của Google. */
export const anhGoogle = (v: unknown): string | undefined => (typeof v === 'string' && v.startsWith('https://lh3.googleusercontent.com/') ? v : undefined);
export const laPin = (v: string): boolean => /^\d{6}$/.test(v);
/** "482915" thành "482 915" cho dễ đọc */
export const chuPin = (v: string): string => `${v.slice(0, 3)} ${v.slice(3)}`;

const so = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const chu = (v: unknown): string => (typeof v === 'string' ? v : '');

function docHen(v: unknown): HenPhong | null {
  const o = v as { time?: unknown; days?: unknown; minutes?: unknown } | null;
  if (!o || typeof o !== 'object' || !/^\d\d:\d\d$/.test(chu(o.time)) || !Array.isArray(o.days) || !so(o.minutes)) return null;
  const days = o.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6);
  return days.length ? { time: chu(o.time), days, minutes: so(o.minutes) } : null;
}

/** Phòng ai cũng vào được chỉ mang một trong các tên này; máy chủ giữ số thứ tự từ 1. */
export const CHU_DE = ['Ôn thi', 'Ngoại ngữ', 'Lập trình', 'Làm bài tập', 'Đọc sách', 'Làm việc'] as const;
export const tenChuDe = (v: unknown): string | undefined => CHU_DE[so(v) - 1];

/** Một người nhìn qua ô cửa: chỉ có nhân vật và đang học hay không. */
export interface KhuonMat {
  nv: NhanVat;
  hoc: boolean;
}
export interface PhongMoi {
  id: string;
  ten: string;
  /** tên chủ phòng, khi chủ phòng đang ngồi trong đó */
  chu: string;
  cuaToi: boolean;
  nguoi: KhuonMat[];
}
export interface DanhSachPhong {
  dangHoc: number;
  chung: KhuonMat[];
  phong: PhongMoi[];
  /** máy chủ đã có phòng theo chủ đề */
  coChuDe: boolean;
}
export function docDanhSach(raw: unknown): DanhSachPhong | null {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.rooms)) return null;
  const mat = (v: unknown): KhuonMat[] => (Array.isArray(v) ? (v as Record<string, unknown>[]).map((m) => ({ nv: docNhanVat(m.look) ?? nhanVatSan(chu(m.id)), hoc: m.study === true })) : []);
  return {
    coChuDe: true,
    dangHoc: so(o.studying),
    chung: mat(o.common),
    phong: (o.rooms as Record<string, unknown>[]).flatMap((r) => {
      const ten = tenChuDe(r.topic);
      return ten && chu(r.id) ? [{ id: chu(r.id), ten, chu: chu(r.host), cuaToi: r.mine === true, nguoi: mat(r.faces) }] : [];
    }),
  };
}

/** Đọc kết quả study_room_state; đổi mốc giờ của máy chủ sang đồng hồ máy này để đếm lùi không lệch. */
export function docPhong(raw: unknown, now = Date.now()): Phong | null {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || !chu(o.id) || !Array.isArray(o.members)) return null;
  const mayChu = Date.parse(chu(o.now));
  const lech = Number.isNaN(mayChu) ? 0 : mayChu - now;
  const moc = (v: unknown) => {
    const t = Date.parse(chu(v));
    return Number.isNaN(t) ? null : t - lech;
  };
  const c = o.call as Record<string, unknown> | null | undefined;
  const lucRu = c ? moc(c.starts_at) : null;
  return {
    hen: docHen(o.plan),
    ru: c && lucRu !== null && chu(c.id) && so(c.minutes) ? { id: chu(c.id), by: chu(c.by), minutes: so(c.minutes), luc: lucRu, joined: Array.isArray(c.joined) ? c.joined.map(chu) : [] } : null,
    coRu: 'plan' in o,
    chuDe: tenChuDe(o.topic) ? so(o.topic) : undefined,
    id: chu(o.id),
    name: chu(o.name),
    code: chu(o.code),
    pin: laPin(chu(o.pin)) ? chu(o.pin) : undefined,
    owner: o.owner === true,
    lech,
    cheers: Array.isArray(o.cheers) ? o.cheers.filter((c): c is string => typeof c === 'string') : [],
    members: (o.members as Record<string, unknown>[]).map((m) => ({
      id: chu(m.id),
      name: chu(m.name),
      me: m.me === true,
      owner: m.owner === true,
      state: m.state === 'study' || m.state === 'break' ? m.state : 'idle',
      het: moc(m.ends_at),
      phien: moc(m.session_at),
      today: so(m.today),
      week: so(m.week),
      rank: typeof m.rank === 'number' ? m.rank : null,
      stars: typeof m.stars === 'number' ? m.stars : null,
      photo: anhGoogle(m.photo),
      cheered: m.cheered === true,
      nv: docNhanVat(m.look) ?? nhanVatSan(chu(m.id)),
      daChon: docNhanVat(m.look) !== null,
    })),
  };
}

/** Học thêm giờ không có mốc hết; quá lâu thì coi như người đó đã đóng app. */
const HOC_THEM_MAX = 6 * 3600_000;

export function dangHoc(m: ThanhVien, now: number): boolean {
  if (m.state !== 'study') return false;
  return m.het === null ? m.phien !== null && now - m.phien < HOC_THEM_MAX : m.het > now;
}
export const dangNghi = (m: ThanhVien, now: number): boolean => m.state === 'break' && (m.het === null || m.het > now);

/** Dòng chữ dưới tên: "còn 18 phút", "đang nghỉ", "chưa học". */
export function chuTrangThai(m: ThanhVien, now: number): string {
  if (dangHoc(m, now)) return m.het === null ? 'đang học thêm' : `còn ${Math.max(1, Math.ceil((m.het - now) / 60000))} phút`;
  return dangNghi(m, now) ? 'đang nghỉ' : 'chưa học';
}

/** Bản ngắn cho nhãn trên bàn ở điện thoại: "18p", "nghỉ", hoặc trống khi chưa học (nhãn đã mờ đi). */
export function chuNgan(m: ThanhVien, now: number): string {
  if (dangHoc(m, now)) return m.het === null ? 'học thêm' : `${Math.max(1, Math.ceil((m.het - now) / 60000))}p`;
  return dangNghi(m, now) ? 'nghỉ' : '';
}

export const soNguoiHoc = (p: Phong | null, now: number): number => p?.members.filter((m) => dangHoc(m, now)).length ?? 0;
export const banDangHoc = (p: Phong | null, now: number): number => p?.members.filter((m) => !m.me && dangHoc(m, now)).length ?? 0;

/** Trạng thái gửi lên phòng. Chỉ có giờ, số phút và hạng; tên việc không nằm ở đây. */
export interface GuiPhong {
  state: TrangThai;
  phien: number | null;
  het: number | null;
  today: number;
  week: number;
  rank: number | null;
  stars: number | null;
}

/** Phiên trên máy này đang ở đâu. Tạm dừng thì bạn bè thấy là đang nghỉ. */
export function trangThaiPhien(run: FocusRun | null, now: number): { state: TrangThai; het: number | null } {
  if (!run || run.ended) return { state: 'idle', het: null };
  if (run.phase === 'break') return { state: 'break', het: run.end };
  if (isPaused(run)) return { state: 'break', het: null };
  if (isOvertime(run)) return flowCapAt(run) > now ? { state: 'study', het: null } : { state: 'idle', het: null };
  if (isInGrace(run)) return { state: 'break', het: null };
  return { state: 'study', het: run.end };
}

/** Phút đã tập trung hôm nay và tuần này, không tính phiên của dữ liệu mẫu. */
export function gioCuaToi(data: Pick<AppData, 'focus'>, td: IsoDate): { today: number; week: number } {
  const a = startOfWeek(td);
  const b = addDays(a, 6);
  let today = 0;
  let week = 0;
  for (const f of data.focus) {
    if (SAMPLE_FOCUS_ID.test(f.id) || f.date < a || f.date > b) continue;
    week += f.minutes;
    if (f.date === td) today += f.minutes;
  }
  return { today, week };
}

export function hangGui(data: Pick<AppData, 'focus' | 'settings'>): { rank: number | null; stars: number | null } {
  if (!hangBat(data)) return { rank: null, stars: null };
  const h = hangCua(data);
  return { rank: h.b, stars: h.sao };
}

export const linkPhong = (code: string, goc = typeof location === 'undefined' ? '' : location.origin): string => `${goc}/phong/${code}`;
/** /phong/mo là phòng mở, không phải mã mời */
export const MA_MO = 'mo';
/** /phong/chon là màn chọn phòng, kể cả khi đang có phòng bạn bè */
export const MA_CHON = 'chon';
export const laMaPhong = (v: string | undefined): v is string => !!v && /^[a-f0-9]{12}$/.test(v);

/** Tên dài thì gọi bằng hai chữ cuối: "Nguyễn Hoàng Bảo Trân" là "Bảo Trân". Trùng với người khác trong phòng thì giữ cả tên. */
export function tenGon(ten: string, ca: readonly string[]): string {
  const gon = (t: string) => (t.length > 12 && t.trim().split(/\s+/).length > 2 ? t.trim().split(/\s+/).slice(-2).join(' ') : t);
  return ca.filter((t) => gon(t) === gon(ten)).length > 1 ? ten : gon(ten);
}
/** "An", "An và Khoa", "An và 3 người nữa" */
export function keTen(ten: readonly string[]): string {
  return ten.length > 2 ? `${ten[0]} và ${ten.length - 1} người nữa` : ten.join(' và ');
}

/** Chữ cái trong huy hiệu: chữ đầu của tên gọi (từ cuối). */
export const chuDau = (ten: string): string => ([...(ten.trim().split(/\s+/).pop() ?? '')][0] ?? '?').toLocaleUpperCase('vi');

/** Phòng nhớ trên máy có thể do bản cũ ghi: bù các ô mới. */
export const buPhong = (p: Phong | null): Phong | null =>
  p && { ...p, hen: p.hen ?? null, ru: null, coRu: p.coRu ?? false, members: p.members.map((m) => ({ ...m, nv: m.nv ?? nhanVatSan(m.id), daChon: m.daChon ?? false })) };
