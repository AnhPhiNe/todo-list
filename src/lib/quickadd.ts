import { GRID_START } from './calendar';
import { addDays, fmtClock, fromIso, startOfWeek, toIso, weekday, type IsoDate } from './time';
import { dayOfMonth as monthDayOf, monthIndex, monthlyDate } from '../store/repeat';
import type { Label } from '../store/types';

export interface QuickAddRepeat {
  cadence: 'daily' | 'weekly';
  /** 0 = thứ hai ... 6 = chủ nhật; bỏ trống với 'daily' */
  weekdays?: number[];
  /** "cách tuần", "3 tuần một lần": số tuần giữa hai buổi (2..4), chỉ với 'weekly' */
  interval?: number;
  /** "hằng tháng", "mỗi tháng ngày 5": ngày trong tháng (1..31); có thì là lặp hằng tháng (cadence vẫn 'weekly', xem types.ts) */
  monthDay?: number;
}

/**
 * Giờ gõ trong câu là GIỜ HẸN (việc có ngày và giờ bắt đầu, lên lịch), không phải hạn chót.
 * Chỉ khi câu có chữ "hạn", "hạn chót", "trước", "deadline" ngay trước ngày giờ thì mới là hạn (`due`, `dueTime`).
 */
export interface QuickAddResult {
  title: string;
  labelId?: string;
  /** nhãn do Nhịp đoán từ nội dung, không phải người dùng gõ #nhãn */
  guessed?: boolean;
  /** tên nhãn mới người dùng gõ nhưng chưa tồn tại */
  newLabel?: string;
  urgent?: boolean;
  /** ngày hẹn / ngày làm; có thể không kèm giờ bắt đầu */
  date?: IsoDate;
  /** giờ bắt đầu của lịch hẹn, phút từ 0h (luôn kèm `date`) */
  start?: number;
  /** thời lượng, phút */
  duration?: number;
  /** hạn chót, chỉ khi câu nói rõ là hạn */
  due?: IsoDate;
  /** giờ của hạn, phút từ 0h */
  dueTime?: number;
  /** lặp lại; chỉ tạo được chuỗi khi có cả `date` và `start` */
  repeat?: QuickAddRepeat;
  /** "nhắc trước 15 phút", "nhắc đúng giờ": nhắc riêng (phút, 0..1440) thay cho cài đặt chung */
  remindBefore?: number;
}

/** Giữ nguyên giờ đã hiểu từ câu gõ. Nếu nằm ngoài khung của Lịch, để người dùng sửa câu trước khi lưu. */
export function quickTaskSchedule(parsed: QuickAddResult, scheduledDate?: IsoDate, overrideStart?: number) {
  const date = scheduledDate ?? parsed.date;
  const start = overrideStart ?? parsed.start;
  const duration = Math.max(1, Math.min(1440, Math.round(parsed.duration ?? 30)));
  let issue: string | undefined;
  if (start !== undefined) {
    if (!date) issue = 'Chọn ngày trước khi hẹn giờ.';
    else if (!Number.isInteger(start) || start >= 1440) issue = 'Giờ bắt đầu chưa hợp lệ.';
    else if (start < GRID_START) issue = `Lịch bắt đầu từ ${fmtClock(GRID_START)}. Hãy chọn giờ hẹn khác.`;
    else if (start + duration > 1440) issue = 'Việc phải kết thúc trước hoặc đúng 24:00. Hãy đổi giờ hẹn hoặc thời lượng.';
  }
  return { date, start, duration, issue };
}

/** Bỏ dấu từng ký tự nhưng giữ nguyên độ dài chuỗi để cắt đúng vị trí. */
export function fold(s: string): string {
  // theo từng đơn vị UTF-16 để chuỗi bỏ dấu luôn dài bằng chuỗi gốc (emoji chiếm 2 đơn vị)
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === 'đ' || c === 'Đ') out += 'd';
    else out += c.normalize('NFD')[0].toLowerCase();
  }
  return out;
}

/** Việc dài hơn 12 giờ coi như gõ nhầm, bỏ qua thời lượng. */
const MAX_DURATION = 720;

const KEYWORDS: Array<[string, RegExp]> = [
  ['hoc', / (on|hoc|bai tap|thi|giai tich|thay|co giao|de cuong|thu vien|luan van) /],
  ['viec', / (bao cao|hop|slide|du an|khach|sep|cong ty|thuc tap|code|loi|deadline) /],
  ['sk', / (chay|gym|yoga|boi|bong|the duc|cau long|da bong) /],
];

type Buoi = 'sang' | 'trua' | 'chieu' | 'toi' | 'dem';
const BUOI_CANON: Record<Buoi, string> = { sang: 'sáng', trua: 'trưa', chieu: 'chiều', toi: 'tối', dem: 'đêm' };
/** "khuya" đọc như "đêm". */
const laBuoi = (w: string): Buoi => (w === 'khuya' ? 'dem' : (w as Buoi));
/** Nơi buổi xuất hiện, quyết định có nhận dạng không dấu hay không ("toi" dễ là "tôi", "sang" dễ là "sang nhà"). */
type BuoiCtx = 'clock' | 'preclock' | 'nay' | 'mai' | 'date';

function buoiOk(b: Buoi, orig: string, ctx: BuoiCtx, atStart: boolean): boolean {
  const lower = orig.toLowerCase();
  // viết hoa giữa câu là tên riêng ("Chiều")
  if (orig !== lower && !atStart && ctx !== 'mai' && ctx !== 'nay') return false;
  if (b === 'dem') return (ctx === 'clock' || ctx === 'mai' || ctx === 'nay') && (lower === 'đêm' || lower === 'khuya');
  if (lower !== fold(lower)) return lower === BUOI_CANON[b];
  if (b === 'chieu' || b === 'trua') return true;
  if (b === 'sang') return ctx === 'clock' || ctx === 'nay' || ctx === 'mai';
  return ctx === 'clock' || ctx === 'nay';
}

const CLK_WORD_OK: Record<string, string[]> = {
  luc: ['lúc', 'luc'],
  gio: ['giờ', 'gio'],
  tieng: ['tiếng', 'tieng'],
  ruoi: ['rưỡi', 'ruoi'],
  kem: ['kém', 'kem'],
  phut: ['phút', 'phut'],
  nua: ['nửa', 'nua'],
};

function clkOrigOk(origSlice: string): boolean {
  const ws = origSlice.match(/\p{L}+/gu);
  if (!ws) return true;
  for (const w of ws) {
    const low = w.toLowerCase();
    const allowed = CLK_WORD_OK[fold(low)];
    if (allowed && !allowed.includes(low)) return false;
  }
  return true;
}

/** Một cụm thứ trong tuần (đã bỏ dấu) và chỉ số 0 = thứ hai. Tên chữ dễ nhầm (tư, năm, sáu) chỉ nhận khi có dấu. */
const WD = '(?:thu\\s*(?:2|3|4|5|6|7|hai|ba|tu|nam|sau|bay)|t[2-7]|chu\\s*nhat|chua\\s*nhat|cn)';
const WD_UNIT_GUARD = '(?!\\s+(?:trieu|nghin|ngan|ty|tr|k|cai|nguoi|lan|usd|vnd|dong)(?![a-z]))';

function weekdayOf(orig: string): number {
  const o = orig.toLowerCase().replace(/\s+/g, ' ').trim();
  const fo = fold(o);
  if (fo === 'cn') return o === 'cn' ? 6 : -1;
  if (/^chu ?nhat$/.test(fo)) return o === fo || o === 'chủ nhật' || o === 'chủnhật' ? 6 : -1;
  if (/^chua ?nhat$/.test(fo)) return o === 'chúa nhật' ? 6 : -1;
  let m = /^t([2-7])$/.exec(o);
  if (m) return +m[1] - 2;
  m = /^(?:thu|thứ)\s*([2-7])$/.exec(o);
  if (m) return +m[1] - 2;
  m = /^(thu|thứ) (hai|ba|bay|bảy|bẩy)$/.exec(o);
  if (m) return { hai: 0, ba: 1, bay: 5, bảy: 5, bẩy: 5 }[m[2]] as number;
  m = /^thứ (tư|năm|sáu)$/.exec(o);
  if (m) return { tư: 2, năm: 3, sáu: 4 }[m[1]] as number;
  return -1;
}

const END = '(?=$|[\\s,.;!?)])';
const SP = '(^|\\s)';

/** Đồng hồ: "9h", "9h30", "3h30p", "9:30", "9 giờ", "9h rưỡi", "9h kém 15", "5 rưỡi", kèm "lúc" phía trước. */
const CLK =
  '(?:(luc)\\s+)?(\\d{1,2})(?:\\s*(h|gio)(?:(\\d{2})(?!\\d)(?:\\s*(?:phut|ph|p)(?![a-z]))?(?!\\s*(?:tieng|gio\\b|h\\b))|\\s+(\\d{2})(?!\\d)(?!\\s*(?:p\\b|ph\\b|phut|tieng|gio\\b|h\\b))|\\s*(ruoi)|\\s*kem\\s*(\\d{1,2})(?:\\s*(?:phut|ph|p)(?![a-z]))?)?|:(\\d{2})|\\s+(ruoi))';
const CLK_GROUPS = (new RegExp(CLK + '|').exec('') as RegExpExecArray).length - 1;
const CLK_ANCHORED = new RegExp('^()' + CLK + '$');
const RANGE =
  SP +
  '(?:(tu)\\s+)?(' +
  CLK +
  '|\\d{1,2})(?:\\s*(sang|trua|chieu|toi|dem|khuya))?\\s*(-|–|—|den|toi)\\s*(' +
  CLK +
  ')(?:\\s*(sang|trua|chieu|toi|dem|khuya))?' +
  '(?=$|[\\s,.;!?)])';

/** "3h", "2h30" không kèm buổi là từ 1 tới 4 giờ sáng: hầu như ai cũng muốn nói buổi chiều. Gõ "03:00" hoặc "3h sáng" thì giữ. */
function rangDong(g: ArrayLike<string | undefined>): boolean {
  const h = g[3] as string;
  return h.length === 1 && +h >= 1 && +h <= 4 && !g[9];
}

/** Đổi một khớp đồng hồ (nhóm chuẩn của CLK, lệch 1 vì có nhóm tiền tố) thành phút từ 0h. */
function clockMinutes(g: ArrayLike<string | undefined>, buoi?: Buoi): number | null {
  let h = +(g[3] as string);
  let mi = 0;
  let kem: number | undefined;
  if (g[4]) {
    if (g[5]) mi = +g[5];
    else if (g[6]) mi = +g[6];
    else if (g[7]) mi = 30;
    else if (g[8]) kem = +g[8];
  } else if (g[9]) mi = +g[9];
  else if (g[10]) mi = 30;
  if (h > 23) return null;
  if (buoi === 'chieu' || buoi === 'toi') {
    if (h < 12) h += 12;
    else if (h === 12 && buoi === 'toi') h = 0;
  } else if (buoi === 'trua' && h >= 1 && h <= 4) h += 12;
  else if (buoi === 'dem') {
    if (h === 12) h = 0;
    else if (h >= 7 && h <= 11) h += 12;
  }
  if (kem !== undefined) {
    if (kem < 1 || kem > 59) return null;
    mi = 60 - kem;
    h = h === 0 ? 23 : h - 1;
  }
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** Câu viết hoa hết ("MAI 8H HỌP NHÓM") hoặc hoa đầu mọi chữ ("Họp Nhóm Mai 8h"): chữ hoa không còn cho biết đâu là tên riêng. */
function hoaVoNghia(s: string): boolean {
  const w = s.match(/\p{L}{2,}/gu) ?? [];
  if (w.length >= 2 && w.every((x) => x === x.toUpperCase())) return true;
  return w.length >= 3 && w.every((x) => x[0] !== x[0].toLowerCase());
}
const SO_CHU: Record<string, string> = { một: '1', hai: '2', ba: '3', bốn: '4', năm: '5', sáu: '6', bảy: '7', bẩy: '7', tám: '8', chín: '9', mười: '10', 'mười một': '11', 'mười hai': '12' };
const BUOI_SAU = /^\s*(?:sang|trua|chieu|toi|dem|khuya)(?![a-z])/;
/** "#8h# 10h", "#8h #10h", "#8h-10h", "#9:30": dấu # đặt trước giờ. Hai giờ liền nhau là giờ bắt đầu và kết thúc. */
const GIO_THANG = '\\d{1,2}(?:\\s*(?:h|g|gio)(?:\\d{2})?|:\\d{2})(?![a-z\\d])';
function boThang(f: string): string {
  return f
    .replace(new RegExp(`#(\\s*${GIO_THANG}\\s*)#(\\s*${GIO_THANG})(\\s*)#?(?![\\w])`, 'g'), (all: string, a: string, b: string, c: string) => ` ${a}-${b}${c}`.padEnd(all.length, ' '))
    .replace(new RegExp(`#(?=\\s*${GIO_THANG})`, 'g'), ' ');
}
/**
 * Đưa các cách gõ khác về một dạng, giữ nguyên độ dài để vị trí cắt không lệch:
 * "9g sáng" → "9h sáng", "30'" → "30p", "tám giờ" → "8   giờ", "30-12" → "30/12".
 */
function dongDang(f: string, text: string): string {
  let s = f.replace(/(\d\s*)['’′](?!\d)/g, '$1p').replace(/(^|\s)(\d{1,2})g(\d{0,2}\s*[-–]\s*\d{1,2})g(?=\d{2}|[\s,.;!?)]|$)/g, '$1$2h$3h');
  s = s.replace(/(^|\s)(luc\s+)?(\d{1,2})g(\d{2})?(?=$|[\s,.;!?)\-–])/g, (all: string, tr: string, luc: string | undefined, h: string, mi: string | undefined, at: number) => {
    const sau = s.slice(at + all.length);
    const truoc = s.slice(0, at);
    if (+h > 23) return all;
    const ngaySau = /^\s*(?:mai|mot|hom nay|ngay|thu [2-7]|t[2-7]|cn)(?![a-z])/.test(sau);
    const ngayTruoc = /(?:^|\s)(?:mai|mot|nay|sang|trua|chieu|toi|thu [2-7]|t[2-7]|cn)$/.test(truoc);
    const buoi = BUOI_SAU.test(sau) && !(mi && +h < 6 && /^\s*\S+\s+(?:nay|mai)(?![a-z])/.test(sau));
    const gio = luc || buoi || (mi ? +h >= 6 : +h >= 5 && (ngaySau || ngayTruoc || (!sau.trim() && !/(?:^|\s)(?:mua|can|them|nau|pha|bot|duong|muoi|thit|tra|ca phe|hanh|toi|protein)(?![a-z])/.test(truoc))));
    return gio ? `${tr}${luc ?? ''}${h}h${mi ?? ''}` : all;
  });
  s = s.replace(
    /(^|\s)(muoi\s(?:mot|hai)|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)(?=\s+(?:gio(?![a-z])|tieng(?:\s*$|\s+(?:ruoi|nua|mai|toi|sang|chieu|hom|thu|luc|t[2-7]|#|\d))))/g,
    (all: string, tr: string, chu: string, at: number) => {
      const a = at + tr.length;
      const so = SO_CHU[text.slice(a, a + chu.length).toLowerCase()];
      return so && !/(?:^|\s)thu$/.test(s.slice(0, at)) ? tr + so.padEnd(chu.length, ' ') : all;
    },
  );
  return s.replace(/(^|\s)((?:ngay|han)\s+)?(\d{1,2})([-.])(\d{1,2})(?:\4(\d{4}))?(?=$|[\s,;!?)])/g, (all: string, tr: string, kw: string | undefined, d: string, _c: string, mo: string, y: string | undefined, at: number) => {
    if (+d < 1 || +d > 31 || +mo < 1 || +mo > 12) return all;
    const dem = /(?:^|\s)(?:trang|chương|số|phòng|từ|giá)$/i.test(text.slice(0, at)) || /^\s*(?:kg|g|l|ml|cai|nguoi|lan|trieu|nghin|k|tr|phut|tieng|gio|trang|cau|bai|%)(?![a-z])/.test(s.slice(at + all.length));
    return y || (!dem && (kw || (+d > 12 && mo.length === 2))) ? `${tr}${kw ?? ''}${d}/${mo}${y ? '/' + y : ''}` : all;
  });
}

/** Ngày gần nhất của một thứ (0 = thứ hai) tính từ ngày mai trở đi, không trả về hôm nay. */
function nextWeekday(today: IsoDate, wd: number): IsoDate {
  const start = startOfWeek(today);
  let d = addDays(start, wd);
  while (d <= today) d = addDays(d, 7);
  return d;
}

function realDate(y: number, mo: number, d: number): IsoDate | undefined {
  const c = new Date(y, mo - 1, d);
  return c.getFullYear() === y && c.getMonth() === mo - 1 && c.getDate() === d ? toIso(c) : undefined;
}

/** Ngày "d" của tháng này, hoặc các tháng sau nếu đã qua. */
function dayOfMonth(today: IsoDate, d: number): IsoDate | undefined {
  const t = fromIso(today);
  for (let k = 0; k < 13; k++) {
    const c = new Date(t.getFullYear(), t.getMonth() + k, d);
    if (c.getDate() === d && toIso(c) >= today) return toIso(c);
  }
  return undefined;
}

/** Biến lịch hẹn thành hạn chót (dùng cho nút "Hạn chót" ở bản di động). Việc lặp thì bỏ lặp. */
export function asDeadline(p: QuickAddResult, today: IsoDate): QuickAddResult {
  if (p.date === undefined && p.start === undefined) return p;
  const { date, start, repeat: _repeat, ...rest } = p;
  return { ...rest, due: date ?? today, ...(start !== undefined ? { dueTime: start } : {}) };
}

/**
 * Hiểu một câu gõ nhanh kiểu "Nộp báo cáo thứ 6 lúc 9h 30p #công-việc !cao".
 * Phần nào đọc được thì tách ra, phần còn lại là tên việc. `now` (phút từ 0h) chỉ dùng để chọn lần lặp kế tiếp.
 */
export function parseQuickAdd(input: string, ctx: { today: IsoDate; labels: Label[]; now?: number }): QuickAddResult {
  const goc = input.normalize('NFC');
  const thuong = goc.toLowerCase();
  const hoa = thuong.length === goc.length && hoaVoNghia(goc);
  /** câu để đọc; tên việc vẫn cắt từ câu gốc */
  const text = hoa ? thuong : goc;
  const f0 = fold(text);
  const f = dongDang(boThang(f0), text);
  const removed = new Array<boolean>(text.length).fill(false);
  const temporalRemoved = new Array<boolean>(text.length).fill(false);
  const res: QuickAddResult = { title: '' };
  for (let i = 0; i < f.length; i++) if (f0[i] === '#' && f[i] === ' ') removed[i] = true;
  const firstChar = text.search(/\S/);

  const cur = () => f.split('').map((c, i) => (removed[i] ? ' ' : c)).join('');
  const mark = (a: number, e: number) => {
    for (let i = a; i < e; i++) removed[i] = true;
  };
  const markTemporal = (a: number, e: number) => {
    for (let i = a; i < e; i++) {
      removed[i] = true;
      temporalRemoved[i] = true;
    }
  };
  /** Mọi mẫu bắt đầu bằng nhóm 1 là tiền tố (khoảng trắng hoặc rỗng); phần cần cắt là từ cuối nhóm 1. */
  const spanOf = (m: RegExpExecArray): [number, number] => [m.index + m[1].length, m.index + m[0].length];
  const find = (src: string, pred?: (m: RegExpExecArray) => boolean): RegExpExecArray | null => {
    const re = new RegExp(src, 'g');
    const s = cur();
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      if (!pred || pred(m)) return m;
      re.lastIndex = m.index + 1;
    }
    return null;
  };
  const wordOk = (m: RegExpExecArray, allowed: string[]) => allowed.includes(text.slice(...spanOf(m)).toLowerCase().split(/\s+/)[0]);

  // nhãn: #công-việc
  const reTag = /#([a-z0-9][a-z0-9-]*)/g;
  let tag: RegExpExecArray | null;
  const snapshot = cur();
  const tags: Array<{ raw: string; folded: string; at: number; len: number }> = [];
  while ((tag = reTag.exec(snapshot))) tags.push({ raw: text.slice(tag.index + 1, tag.index + tag[0].length), folded: tag[1], at: tag.index, len: tag[0].length });
  for (const t of tags) {
    // "#Sức khỏe" có dấu cách: nhận trọn tên nhãn đang có
    const dai = [...ctx.labels.map((l) => fold(l.name)), 'suc khoe', 'the duc'].filter((n) => n.length + 1 > t.len && f.startsWith(n, t.at + 1) && !/[a-z0-9]/.test(f[t.at + 1 + n.length] ?? ' ')).sort((x, y) => y.length - x.length)[0];
    if (dai) {
      t.folded = dai;
      t.len = dai.length + 1;
    }
    mark(t.at, t.at + t.len);
    const a = t.folded.replace(/-/g, ' ');
    const hit = ctx.labels.find((l) => {
      const n = fold(l.name);
      return n === a || (a.length >= 3 && n.startsWith(a));
    });
    const alias: Record<string, string> = { work: 'viec', viec: 'viec', 'suc khoe': 'sk', 'the duc': 'sk' };
    const aliasId = alias[a] && ctx.labels.find((l) => l.id === alias[a])?.id;
    if (hit && !res.labelId) res.labelId = hit.id;
    else if (aliasId && !res.labelId) res.labelId = aliasId;
    else if (!hit && !aliasId && !res.newLabel) res.newLabel = t.raw.replace(/-/g, ' ');
  }

  // gấp: "gap" không dấu hay là "gặp" nên chỉ nhận "!cao", "!!" và "gấp" có dấu
  const urgentBang = find('()(!cao|!!)');
  if (urgentBang) {
    mark(...spanOf(urgentBang));
    res.urgent = true;
  }
  const urgentWord = find(SP + 'gap' + END, (m) => text.slice(...spanOf(m)).toLowerCase() === 'gấp');
  if (urgentWord) {
    mark(...spanOf(urgentWord));
    res.urgent = true;
  }

  /* ---------- tìm và nuốt buổi (sáng, trưa, chiều, tối, đêm) đứng sát một cụm ngày giờ ---------- */
  const buoiBefore = (a: number, leftCtx: BuoiCtx): { b: Buoi; a: number; e: number } | undefined => {
    const s = cur();
    const l = /(^|\s)(sang|trua|chieu|toi|dem|khuya)\s*$/.exec(s.slice(0, a));
    if (l) {
      const a2 = l.index + l[1].length;
      if (buoiOk(laBuoi(l[2]), text.slice(a2, a2 + l[2].length), leftCtx, a2 === firstChar)) return { b: laBuoi(l[2]), a: a2, e: a2 + l[2].length };
    }
    return undefined;
  };

  const buoiAround = (a: number, e: number, rightCtx: BuoiCtx, leftCtx: BuoiCtx): { b: Buoi; a: number; e: number } | undefined => {
    const s = cur();
    const r = /^(\s*)(sang|trua|chieu|toi|dem|khuya)(?=$|[\s,.;!?)])/.exec(s.slice(e));
    if (r) {
      const a2 = e + r[1].length;
      if (buoiOk(laBuoi(r[2]), text.slice(a2, a2 + r[2].length), rightCtx, a2 === firstChar)) return { b: laBuoi(r[2]), a: a2, e: a2 + r[2].length };
    }
    return buoiBefore(a, leftCtx);
  };

  const spans: Array<[number, number]> = [];
  let part = undefined as Buoi | undefined;
  /** Nuốt cụm [a, e) cùng buổi sát bên (nếu có) và ghi nhớ vùng để dò chữ "hạn" phía trước. */
  const cover = (a: number, e: number, rightCtx: BuoiCtx | null, leftCtx: BuoiCtx | null) => {
    markTemporal(a, e);
    let lo = a;
    let hi = e;
    if (rightCtx && leftCtx) {
      const b = buoiAround(a, e, rightCtx, leftCtx);
      if (b) {
        markTemporal(b.a, b.e);
        lo = Math.min(lo, b.a);
        hi = Math.max(hi, b.e);
        part = b.b;
      }
    }
    spans.push([lo, hi]);
  };

  // "sáng sớm mai", "rạng sáng mai": chỉ giữ "sáng"
  {
    const m = /(?:^|\s)(rạng)(?=\s+sáng)|(?:^|\s)(nửa)(?=\s+đêm\s+nay)|(?:^|\s)sáng\s+(sớm)(?=\s+(?:mai|mốt|nay|ngày|hôm|thứ|t[2-7]|lúc|\d))/i.exec(text);
    if (m) {
      const w = (m[1] ?? m[2] ?? m[3]) as string;
      const a = m.index + m[0].lastIndexOf(w);
      markTemporal(a, a + w.length);
    }
  }

  /* ---------- nhắc riêng: "nhắc trước 15 phút", "nhắc trước 1 tiếng", "nhắc đúng giờ" (trước khi đọc giờ và thời lượng) ---------- */
  {
    const unitOf = (u: string) => (u === 'ngay' ? 1440 : u === 'tieng' || u === 'gio' || u === 'h' ? 60 : 1);
    const m = find(SP + 'nhac\\s+(?:truoc\\s+(\\d{1,4})\\s*(phut|ph|p|tieng|gio|h|ngay)|dung\\s+gio)' + END, (mm) => {
      const first = text.slice(...spanOf(mm)).toLowerCase().split(/\s+/)[0];
      if (first !== 'nhắc' && first !== 'nhac') return false;
      return !mm[2] || +mm[2] * unitOf(mm[3]) <= 1440;
    });
    if (m) {
      mark(...spanOf(m));
      res.remindBefore = m[2] ? +m[2] * unitOf(m[3]) : 0;
    }
  }

  /* ---------- lặp lại ---------- */
  let repeat: QuickAddRepeat | undefined;
  let giu = undefined as [number, number] | undefined;
  let weeklyGeneric = false;
  const moiWords = ['mỗi', 'moi', 'mọi'];
  const hangWords = ['hằng', 'hàng', 'hang'];
  // "cách tuần", "mỗi 2 tuần", "cứ 3 tuần một lần", "2 tuần 1 lần": số tuần giữa hai buổi
  let interval: number | undefined;
  {
    const NUM: Record<string, number> = { '1': 1, '2': 2, '3': 3, '4': 4, hai: 2, ba: 3, bon: 4 };
    const m = find(
      SP + '(?:cach\\s+(?:1\\s+)?tuan|(?:(?:moi|cu)\\s+)?([1-4]|hai|ba|bon)\\s+tuan)(?:\\s+(?:mot|1)\\s+lan)?' + END,
      (mm) => {
        const words = text.slice(...spanOf(mm)).toLowerCase().split(/\s+/);
        if (!mm[2]) return words[0] === 'cách' || words[0] === 'cach';
        // "2 tuần" trần là khoảng thời gian, không phải lặp: cần "mỗi/cứ" phía trước hoặc "một lần" phía sau
        const lead = [...moiWords, 'cứ', 'cu'].includes(words[0]);
        const tail = ['lần', 'lan'].includes(words[words.length - 1]);
        const num = lead ? words[1] : words[0];
        return (lead || tail) && num !== 'bon';
      },
    );
    if (m) {
      markTemporal(...spanOf(m));
      interval = m[2] ? NUM[m[2]] : 2;
    }
  }
  // "hằng tháng", "mỗi tháng": ngày trong tháng lấy từ ngày gõ kèm ("ngày 5") hoặc hôm nay
  let monthly = false;
  {
    const m = find(SP + '(?:moi|hang)\\s+thang' + END, (mm) => {
      const [a, e] = spanOf(mm);
      const [w0, w1] = text.slice(a, e).toLowerCase().split(/\s+/);
      if (![...moiWords, ...hangWords].includes(w0)) return false;
      if (w1 !== 'tháng' && !(w1 === 'thang' && w0 !== 'hàng')) return false;
      const after = cur().slice(e);
      // "mỗi tháng 2 lần" là số lần trong tháng, chưa hỗ trợ
      if (/^\s+(?:\d+|hai|ba)\s*lan(?![a-z])/.test(after)) return false;
      // tránh bẫy "nhập hàng tháng sau", "kiểm hàng tháng 12"
      if ((w0 === 'hàng' || w0 === 'hang') && /^\s+(?:sau|toi|nay|truoc|\d{1,2}(?![\d:]|\s*(?:h|gio|g)(?![a-z])))(?=$|[\s,.;!?)])/.test(after)) return false;
      return true;
    });
    if (m) {
      markTemporal(...spanOf(m));
      monthly = true;
    }
  }
  if (monthly) repeat = { cadence: 'weekly' };
  const dailyM = repeat ? null : find(SP + '(?:moi|hang)\\s+ngay' + END, (mm) => {
    const [a, e] = spanOf(mm);
    const [w0, w1] = text.slice(a, e).toLowerCase().split(/\s+/);
    if (![...moiWords, ...hangWords].includes(w0)) return false;
    if (w1 !== 'ngày' && !(w1 === 'ngay' && w0 !== 'hàng')) return false;
    // tránh bẫy "giao hàng ngày 15/12", "nhập hàng ngày mai", "giao hàng ngày 20" (nhưng vẫn nhận "đọc sách hàng ngày 20h")
    if (w0 === 'hàng' || w0 === 'hang') {
      const after = cur().slice(e);
      if (
        /^\s+(?:(?:mai|mot|kia|hom|mung|mong|cuoi\s+tuan|t[2-7]|cn|chu\s*nhat|thu\s*(?:[2-7]|hai|ba|tu|nam|sau|bay))(?=$|[\s,.;!?)])|\d{1,2}\s*(?:\/\s*\d{1,2}|thang\s*\d{1,2})|\d{1,2}(?![a-z\d:]|[.,]\d)(?=$|[\s,.;!?)])(?!\s*(?:h\b|gio\b|ruoi\b|tieng\b|phut\b|ph\b|p\b)))/.test(
          after,
        )
      ) {
        return false;
      }
    }
    return true;
  });
  if (dailyM) {
    markTemporal(...spanOf(dailyM));
    repeat = { cadence: 'daily' };
  }
  if (!repeat) {
    // "mỗi sáng 6h": nuốt cả buổi, giờ đọc theo buổi đó
    const m = find(SP + 'moi\\s+(sang|trua|chieu|toi)(?=\\s+(?:luc\\s+)?\\d)', (m) => {
      const w = text.slice(...spanOf(m)).toLowerCase().split(/\s+/)[1];
      return wordOk(m, moiWords) && (w === m[2] || w === BUOI_CANON[m[2] as Buoi]);
    });
    if (m) {
      markTemporal(...spanOf(m));
      part = m[2] as Buoi;
      repeat = { cadence: 'daily' };
    }
  }
  if (!repeat) {
    const m = find(SP + 'moi\\s+cuoi\\s+tuan' + END, (m) => wordOk(m, moiWords));
    if (m) {
      markTemporal(...spanOf(m));
      repeat = { cadence: 'weekly', weekdays: [5] };
    }
  }
  if (!repeat) {
    let days: number[] = [];
    let endAt = 0;
    const shortWdOf = (orig: string): number => {
      const o = orig.toLowerCase().trim();
      if (/^[2-7]$/.test(o)) return +o - 2;
      if (o === 'hai') return 0;
      if (o === 'ba') return 1;
      if (o === 'tư') return 2;
      if (o === 'năm') return 3;
      if (o === 'sáu') return 4;
      if (o === 'bảy' || o === 'bay') return 5;
      return -1;
    };
    const sepRe = new RegExp(
      '^\\s*(,|va|&|/)\\s*(?:(' +
        WD +
        ')' +
        WD_UNIT_GUARD +
        '|([2-7](?![a-z\\d:])(?!\\s*(?:h|gio|ruoi|tieng|phut|ph|p|thang|trieu|nghin|ngan|ty|tr|k|cai|nguoi|lan|usd|vnd|dong|bai|cuon|tap|trang|ky|kg|g|l|ml|ly|chai|phan|goi)(?![a-z]))|(?:hai|ba|tu|nam|sau|bay)(?![a-z])' +
        WD_UNIT_GUARD +
        '))(?=$|[\\s,.;!?)&/])',
    );
    const tailRe = /^\s+((hang|moi)\s+tuan)(?=$|[\s,.;!?)])(?!\s+khi)/;
    const m = find(SP + '(?:(moi)\\s+)?(' + WD + ')' + WD_UNIT_GUARD + '(?=$|[\\s,.;!?)&/])', (mm) => {
      const [a, e0] = spanOf(mm);
      const lead = mm[2] ? moiWords.includes(text.slice(a, a + mm[2].length).toLowerCase()) : false;
      if (mm[2] && !lead) return false;
      const wd0Start = e0 - mm[3].length;
      const wd0 = weekdayOf(text.slice(wd0Start, e0));
      if (wd0 < 0) return false;

      const s = cur();
      const found: number[] = [wd0];
      let pos = e0;
      while (true) {
        const nx = sepRe.exec(s.slice(pos));
        if (!nx) {
          // "t2 t4 t6", "thứ 2 thứ 4 thứ 6": cách nhau bằng dấu cách
          const n2 = new RegExp('^\\s+(' + WD + ')' + WD_UNIT_GUARD + '(?=$|[\\s,.;!?)&/])').exec(s.slice(pos));
          const wd = n2 ? weekdayOf(text.slice(pos + n2[0].length - n2[1].length, pos + n2[0].length)) : -1;
          if (!n2 || wd < 0) break;
          found.push(wd);
          pos += n2[0].length;
          continue;
        }
        const sep = nx[1];
        if (sep === 'va') {
          const sepOff = pos + nx[0].indexOf('va');
          const rawSep = text.slice(sepOff, sepOff + 2).toLowerCase();
          if (rawSep !== 'và' && rawSep !== 'va') break;
        }
        const itemEnd = pos + nx[0].length;
        if (nx[2]) {
          const itemStart = itemEnd - nx[2].length;
          const wd = weekdayOf(text.slice(itemStart, itemEnd));
          if (wd < 0) break;
          found.push(wd);
          pos = itemEnd;
        } else {
          const item = nx[3];
          const itemStart = itemEnd - item.length;
          if (/^[2-7]$/.test(item)) {
            if (sep !== '/' && /^\s*\/\s*\d/.test(s.slice(itemEnd))) break;
            if (sep === '/' && /^\s*\/\s*(?:\d{2}|[0189])/.test(s.slice(itemEnd))) break;
          }
          const wd = shortWdOf(text.slice(itemStart, itemEnd));
          if (wd < 0) break;
          found.push(wd);
          pos = itemEnd;
        }
      }

      let trail = false;
      const tl = tailRe.exec(s.slice(pos));
      if (tl) {
        const tlEnd = pos + tl[0].length;
        const tlStart = tlEnd - tl[1].length;
        const [w0, w1] = text.slice(tlStart, tlEnd).toLowerCase().split(/\s+/);
        const w1Ok = w1 === 'tuần' || (w1 === 'tuan' && w0 !== 'hàng');
        const hangTrap = (w0 === 'hàng' || w0 === 'hang') && /^\s+(?:sau|toi|nay|truoc)(?=$|[\s,.;!?)])/.test(s.slice(tlEnd));
        if ([...moiWords, ...hangWords].includes(w0) && w1Ok && !hangTrap) {
          trail = true;
          pos = tlEnd;
        }
      }

      // từ ba thứ trở lên thì chỉ có thể là lịch lặp, không cần chữ "mỗi"
      if (!lead && !trail && new Set(found).size < 3) {
        // hai thứ ("thứ 7 và chủ nhật") không rõ là lặp hay không: đặt vào ngày đầu, giữ cả cụm trong tên để không mất ngày thứ hai
        if (found.length === 2) giu = [a, pos];
        return false;
      }
      days = [...new Set(found)].sort((x, y) => x - y);
      endAt = pos;
      return true;
    });
    if (m) {
      const [a] = spanOf(m);
      markTemporal(a, endAt);
      repeat = { cadence: 'weekly', weekdays: days };
    }
  }
  if (!repeat) {
    const m = find(SP + '(?:moi|hang)\\s+tuan' + END + '(?!\\s+khi)', (mm) => {
      const [a, e] = spanOf(mm);
      const [w0, w1] = text.slice(a, e).toLowerCase().split(/\s+/);
      if (![...moiWords, ...hangWords].includes(w0)) return false;
      if (w1 !== 'tuần' && !(w1 === 'tuan' && w0 !== 'hàng')) return false;
      // tránh bẫy "bán hàng tuần sau", "nhập hàng tuần tới", "kiểm hàng tuần này", "tuần trước"
      if ((w0 === 'hàng' || w0 === 'hang') && /^\s+(?:sau|toi|nay|truoc)(?=$|[\s,.;!?)])/.test(cur().slice(e))) return false;
      return true;
    });
    if (m) {
      markTemporal(...spanOf(m));
      repeat = { cadence: 'weekly' };
      weeklyGeneric = true;
    }
  }
  // "học nhóm thứ 3 cách tuần": thứ đọc như một ngày, lặp theo thứ của ngày đó
  if (!repeat && interval) {
    repeat = { cadence: 'weekly' };
    weeklyGeneric = true;
  }

  /* ---------- ngày ---------- */
  let dExplicit: IsoDate | undefined;
  let dRel: IsoDate | undefined;
  let dWd: IsoDate | undefined;
  const thisYear = fromIso(ctx.today).getFullYear();

  const rollDM = (d: number, mo: number, yRaw?: string): IsoDate | undefined => {
    if (yRaw !== undefined) {
      const y = yRaw.length === 2 ? 2000 + +yRaw : +yRaw;
      return y >= 1000 && y <= 9999 ? realDate(y, mo, d) : undefined;
    }
    const c = realDate(thisYear, mo, d);
    if (c && c >= ctx.today) return c;
    return realDate(thisYear + 1, mo, d);
  };
  const FRACTION_UNIT_RE =
    /^\s*(?:kg|g|l|ml|cai|ly|chai|phan|tieng|gio|phut|p|h|cm|m|quyen|to|goi|ky|bai|chuong|sao|viec|muc|cuon|tap|trang)(?![a-z])/;

  /** "mồng 2 tết", "15/8 âm": ngày âm lịch thì để nguyên trong tên, đọc thành ngày dương là sai */
  const amLich = (e: number) => /^\s*(?:tet|am(?:\s+lich)?|al|thang\s+(?:gieng|chap))(?=$|[\s,.;!?)])/.test(cur().slice(e));
  // 15/12, ngày 15/12, 15/12/2027 (năm chỉ nhận 2 hoặc 4 chữ số)
  {
    let val: IsoDate | undefined;
    const m = find(SP + '(?:(ngay)\\s+)?(\\d{1,2})\\s*/\\s*(\\d{1,2})(?:\\s*/\\s*(\\d{2}(?:\\d{2})?(?!\\d)))?' + END, (mm) => {
      const [a, e] = spanOf(mm);
      if (!mm[5] && /^\s*\/\s*\d/.test(cur().slice(e))) return false;
      if (mm[2]) {
        const kw = text.slice(a, a + 4).toLowerCase();
        if (kw !== 'ngày' && kw !== 'ngay') return false;
      } else if (FRACTION_UNIT_RE.test(cur().slice(e))) {
        return false;
      }
      if (amLich(spanOf(mm)[1])) return false;
      val = rollDM(+mm[3], +mm[4], mm[5]);
      return val !== undefined;
    });
    if (m) {
      const [a, e] = spanOf(m);
      cover(a, e, 'date', 'date');
      dExplicit = val;
    }
  }
  // 15 tháng 12, ngày 15 tháng 12, mùng 5 tháng 1
  if (!dExplicit) {
    let val: IsoDate | undefined;
    const m = find(SP + '(?:(ngay|mung|mong)\\s+)?(\\d{1,2})\\s*thang\\s*(\\d{1,2})(?:\\s*(?:nam\\s*)?(\\d{4}))?' + END, (mm) => {
      if (mm[2]) {
        const kw = text.slice(mm.index + mm[1].length, mm.index + mm[1].length + 4).toLowerCase();
        if (mm[2] === 'ngay' ? kw !== 'ngày' && kw !== 'ngay' : !['mùng', 'mồng'].includes(kw)) return false;
      }
      if (amLich(spanOf(mm)[1])) return false;
      val = rollDM(+mm[3], +mm[4], mm[5]);
      return val !== undefined;
    });
    if (m) {
      const [a, e] = spanOf(m);
      cover(a, e, 'date', 'date');
      dExplicit = val;
    }
  }
  // ngày 15, mùng 5 (ngày, mùng, mồng đều đòi có dấu để tránh "trả ngay 20 triệu")
  if (!dExplicit) {
    let val: IsoDate | undefined;
    const m = find(SP + '(ngay|mung|mong)\\s+(\\d{1,2})' + END + '(?!\\s+(?:tuan|nguoi|cai|lan|buoi|tieng|phut|gio))', (mm) => {
      const kw = text.slice(mm.index + mm[1].length, mm.index + mm[1].length + 4).toLowerCase();
      if (mm[2] === 'ngay' ? kw !== 'ngày' : !['mùng', 'mồng'].includes(kw)) return false;
      const d = +mm[3];
      if (d < 1 || d > 31 || amLich(spanOf(mm)[1])) return false;
      val = dayOfMonth(ctx.today, d);
      return val !== undefined;
    });
    if (m) {
      const [a, e] = spanOf(m);
      cover(a, e, 'date', 'date');
      dExplicit = val;
    }
  }

  // hôm nay, sáng nay, chiều nay, tối nay
  {
    const m = find(SP + '(hom\\s+nay|hnay|bua\\s+nay|(sang|trua|chieu|toi|dem|khuya)\\s+nay)' + END, (mm) => {
      if (mm[2].startsWith('bua')) return /^(?:bữa|bua)\s+nay$/i.test(text.slice(...spanOf(mm)));
      if (!mm[3]) return true;
      const a = mm.index + mm[1].length;
      return buoiOk(laBuoi(mm[3]), text.slice(a, a + mm[3].length), 'nay', a === firstChar);
    });
    if (m) {
      const [a, e] = spanOf(m);
      markTemporal(a, e);
      spans.push([a, e]);
      if (m[3]) part = laBuoi(m[3]);
      dRel = ctx.today;
    }
  }
  // ngày mai, mai, mốt, ngày mốt, ngày kia (mốt phải có dấu; viết hoa giữa câu là tên người, viết hoa đầu câu là do bàn phím tự viết hoa)
  if (!dRel) {
    const m = find(SP + '((?:ngay\\s+)?mai|(?:(?:ngay|bua|hom)\\s+)?mot|ngay\\s+kia)' + END, (mm) => {
      const [a, e] = spanOf(mm);
      let last = text.slice(a, e).split(/\s+/).pop() as string;
      const truoc = text.slice(0, a);
      // "Tối Mai", "Ngày Mai" viết hoa giữa câu vẫn là ngày
      if (!truoc.trim() || /\s/.test(text.slice(a, e)) || /(?:^|\s)(?:sáng|trưa|chiều|tối|đêm|khuya)\s+$/i.test(truoc)) last = last.toLowerCase();
      // câu viết hoa hết: "GỌI CHỊ MAI" vẫn là tên người
      if (hoa && !/\s/.test(text.slice(a, e)) && /(?:^|\s)(?:anh|chị|em|cô|chú|bác|bà|ông|bạn|bé|thầy|gặp|gọi|với|cho|cùng|và)\s+$/.test(truoc)) return false;
      return mm[2].endsWith('mai') ? last === 'mai' : mm[2].endsWith('mot') ? last === 'mốt' : true;
    });
    if (m) {
      const [a, e] = spanOf(m);
      // "mai nhé 8h học": nuốt luôn tiếng đệm
      const dem = /^\s+(?:nhé|nha|nghen|nghe)(?=$|[\s,.;!?)])/i.exec(text.slice(e));
      cover(a, e, 'mai', 'mai');
      if (dem) markTemporal(e, e + dem[0].length);
      dRel = addDays(ctx.today, m[2].endsWith('mai') ? 1 : 2);
    }
  }

  // 3 ngày nữa, 2 tuần nữa
  if (!dRel) {
    const m = find(SP + '(\\d{1,2})\\s*(ngay|tuan)\\s+nua' + END, (mm) => {
      const w = text.slice(...spanOf(mm)).toLowerCase();
      return +mm[2] > 0 && /(?:ngày|ngay|tuần|tuan)\s+(?:nữa|nua)$/.test(w);
    });
    if (m) {
      const [a, e] = spanOf(m);
      cover(a, e, 'date', 'date');
      dRel = addDays(ctx.today, +m[2] * (m[3] === 'tuan' ? 7 : 1));
    }
  }

  // thứ 6, t6, chủ nhật, cn; kèm "tuần sau", "tuần này", "tới", "này"
  {
    const m = find(SP + '(' + WD + ')' + WD_UNIT_GUARD + END, (mm) => weekdayOf(text.slice(...spanOf(mm))) >= 0);
    if (m) {
      const [a, e] = spanOf(m);
      const wd = weekdayOf(text.slice(a, e));
      let lo = a;
      let hi = e;
      let mod: 'next' | 'this' | undefined;
      const s = cur();
      const weekWord = (at: number, len: number) => text.slice(at, at + len).toLowerCase();
      const r = /^(\s*)(tuan\s+(sau|toi|nay))(?=$|[\s,.;!?)])(?!\s+khi)/.exec(s.slice(e));
      const l = /(^|\s)(tuan\s+(sau|toi|nay))\s*$/.exec(s.slice(0, a));
      const okWeek = (at: number, whole: string, w: string) => {
        const o = weekWord(at + whole.length - w.length, w.length);
        return w === 'sau' ? o === 'sau' : w === 'toi' ? o === 'tới' || o === 'toi' : o === 'này' || o === 'nay';
      };
      if (r && okWeek(e + r[1].length, r[2], r[3])) {
        hi = e + r[1].length + r[2].length;
        mod = r[3] === 'nay' ? 'this' : 'next';
      } else if (l && okWeek(l.index + l[1].length, l[2], l[3])) {
        lo = l.index + l[1].length;
        mod = l[3] === 'nay' ? 'this' : 'next';
      } else {
        const q = /^(\s*)(toi|nay)(?=$|[\s,.;!?)])/.exec(s.slice(e));
        if (q) {
          const at = e + q[1].length;
          const o = weekWord(at, 3);
          if (o === 'tới' || o === 'này') {
            hi = at + 3;
            if (o === 'này') mod = 'this';
          }
        }
      }
      cover(lo, hi, 'date', 'date');
      const monday = startOfWeek(ctx.today);
      if (mod === 'next') dWd = addDays(addDays(monday, 7), wd);
      else if (mod === 'this') {
        const d = addDays(monday, wd);
        dWd = d < ctx.today ? addDays(d, 7) : d;
      } else dWd = nextWeekday(ctx.today, wd);
    }
  }

  let dWeek: IsoDate | undefined;
  if (!dExplicit && !dRel && !dWd) {
    // cuối tuần = thứ bảy (chủ nhật gõ "cuối tuần" thì hiểu là thứ bảy tuần tới)
    const m = find(SP + 'cuoi\\s+tuan(?:\\s+(sau|toi|nay))?' + END, (mm) => /^(?:cuối tuần|cuoi tuan)(?: (?:sau|tới|này))?$/.test(text.slice(...spanOf(mm)).toLowerCase().replace(/\s+/g, ' ')))
      ?? find(SP + 'cuoi\\s+tuan' + END, (mm) => /^(?:cuối tuần|cuoi tuan)$/.test(text.slice(...spanOf(mm)).toLowerCase().replace(/\s+/g, ' ')));
    if (m) {
      const [a, e] = spanOf(m);
      cover(a, e, 'date', 'date');
      const sat = addDays(startOfWeek(ctx.today), 5);
      dWeek = m[2] === 'sau' || sat < ctx.today ? addDays(sat, 7) : sat;
    }
  }
  if (!dExplicit && !dRel && !dWd && !dWeek) {
    // "tuần sau" một mình: thứ hai của tuần sau
    const m = find(SP + '(?:dau\\s+)?tuan\\s+(sau|toi)' + END + '(?!\\s+khi)', (mm) => {
      const [a, e] = spanOf(mm);
      const w = text.slice(a, e).toLowerCase().split(/\s+/);
      if (w.length === 3 && !['đầu', 'dau'].includes(w.shift() as string)) return false;
      if (w[0] !== 'tuần' && w[0] !== 'tuan') return false;
      if (w[1] === 'sau' || w[1] === 'tới') return true;
      // "tuan toi" không dấu có thể là "tuần tôi": chỉ nhận khi là chữ cuối hoặc đứng trước một con số
      return w[1] === 'toi' && /^\s*(\d|$)/.test(cur().slice(e));
    });
    if (m) {
      const [a, e] = spanOf(m);
      cover(a, e, 'date', 'date');
      dWeek = addDays(startOfWeek(ctx.today), 7);
    }
  }

  let date: IsoDate | undefined = dExplicit ?? dRel ?? dWd ?? dWeek;

  /* ---------- giờ và thời lượng ---------- */
  let start: number | undefined;
  let duration: number | undefined;
  let rangeDur = false;
  const rejectedRanges: Array<[number, number]> = [];
  const inRejectedRange = (a: number, e: number) => rejectedRanges.some(([ra, re]) => a < re && e > ra);
  const prevEndWord = (a: number): boolean => {
    const pm = /(^|\s)(\S+)(?:\s+(?:lúc|luc))?\s*$/i.exec(text.slice(0, a));
    if (!pm) return false;
    const pa = pm.index + pm[1].length;
    if (removed[pa]) return false;
    const pw = pm[2].toLowerCase();
    return pw === 'đến' || pw === 'tới';
  };

  // khoảng giờ: từ 17h30 đến 19h30, 9h-10h, chiều 3h-5h, tối từ 7h đến 9h
  {
    let out = undefined as { s: number; d: number; pre?: { b: Buoi; a: number; e: number } } | undefined;
    const m = find(RANGE, (mm) => {
      // "8-10h", "từ 8 đến 10h": giờ đầu không ghi "h"
      const tran = /^\d{1,2}$/.test(mm[3]);
      const g1: ArrayLike<string | undefined> | null = tran ? [undefined, undefined, undefined, mm[3]] : CLK_ANCHORED.exec(mm[3]);
      const g2 = CLK_ANCHORED.exec(mm[6 + CLK_GROUPS]);
      if (!g1 || !g2) return false;
      const b1 = mm[4 + CLK_GROUPS] ? laBuoi(mm[4 + CLK_GROUPS]) : undefined;
      const b2 = mm[7 + 2 * CLK_GROUPS] ? laBuoi(mm[7 + 2 * CLK_GROUPS]) : undefined;
      const conn = mm[5 + CLK_GROUPS];
      const [sa, se] = spanOf(mm);
      if (tran && !mm[2] && /[a-z]/.test(conn)) return false;
      if (mm[2]) {
        const tw = text.slice(sa, sa + mm[2].length).toLowerCase();
        if (tw !== 'từ' && tw !== 'tu') return false;
      }
      if (!clkOrigOk(text.slice(sa, se))) return false;
      if (conn === 'den') {
        const dens = (text.slice(sa, se).match(/\p{L}+/gu) ?? []).filter((w) => fold(w) === 'den');
        if (!dens.length || !dens.every((w) => ['đến', 'den'].includes(w.toLowerCase()))) return false;
      }
      // các chữ buổi (và "tới"/"toi" làm liên từ khi có "từ"/"tu" trước) trong câu gốc, theo thứ tự, phải đúng dấu
      const want: Array<Buoi | 'toi-conn'> = [];
      if (b1) want.push(b1);
      if (conn === 'toi') want.push('toi-conn');
      if (b2) want.push(b2);
      const words = (text.slice(sa, se).match(/\p{L}+/gu) ?? []).filter((w) => ['sang', 'trua', 'chieu', 'toi', 'dem', 'khuya'].includes(fold(w)));
      if (words.length !== want.length) return false;
      for (let i = 0; i < want.length; i++) {
        if (want[i] === 'toi-conn') {
          const lw = words[i].toLowerCase();
          if (lw !== 'tới' && !(lw === 'toi' && mm[2])) return false;
        } else if (!buoiOk(want[i] as Buoi, words[i], 'clock', false)) return false;
      }
      const preCand = !b1 ? buoiBefore(sa, 'preclock') : undefined;
      const pre = preCand && preCand.b !== b2 ? preCand : undefined;
      const effB1 = b1 ?? pre?.b ?? part;
      const effB2 = b2 ?? pre?.b ?? part;
      let c1 = clockMinutes(g1, effB1 ?? (tran ? b2 : undefined));
      if (c1 === null) return false;
      let c2 = clockMinutes(g2, effB2);
      if (c2 === null) return false;
      if (tran && !effB1 && c1 >= c2) c1 = clockMinutes(g1) as number;
      const h2 = +(g2[3] as string);
      if (effB1 && !b2 && c2 <= c1 && h2 >= 1 && (h2 < 12 || (h2 === 12 && c2 === 720)) && c2 + 720 > c1) {
        c2 += 720;
      }
      if (!effB1 && c1 < 720 && (c2 <= c1 || c2 - c1 > MAX_DURATION) && c1 + 720 < c2) c1 += 720;
      // "họp 3h-5h" không nói buổi: 3 giờ chiều, không phải 3 giờ sáng
      if (!effB1 && !b2 && !b1 && rangDong(g1) && c2 > c1 && c2 <= 720) {
        c1 += 720;
        c2 += 720;
      }
      const d = c2 - c1;
      if (tran && (d <= 0 || d > MAX_DURATION)) return false;
      if (d <= 0 || d > MAX_DURATION) {
        rejectedRanges.push([sa, se]);
        return false;
      }
      out = { s: c1, d, pre };
      return true;
    });
    if (m && out) {
      const [a, e] = spanOf(m);
      markTemporal(a, e);
      let lo = a;
      if (out.pre) {
        markTemporal(out.pre.a, out.pre.e);
        lo = Math.min(lo, out.pre.a);
        part = out.pre.b;
      }
      spans.push([lo, e]);
      start = out.s;
      duration = out.d;
      rangeDur = true;
    }
  }

  // thời lượng dính liền: 1g30, 1h30p
  if (duration === undefined) {
    let mins = 0;
    const m = find(SP + '(?:(\\d{1,2})g(\\d{2})|([1-5])h(\\d{2})\\s*(?:phut|ph|p))(?![a-z\\d])' + END, (mm) => {
      const [a, e] = spanOf(mm);
      if (inRejectedRange(a, e)) return false;
      if (!clkOrigOk(text.slice(a, e))) return false;
      const hVal = mm[2] ? +mm[2] : +mm[4];
      const mVal = mm[2] ? +mm[3] : +mm[5];
      if (mVal >= 60) return false;
      mins = hVal * 60 + mVal;
      if (mins < 5 || mins > MAX_DURATION) return false;
      if (mm[4]) {
        const prev = /(?:^|\s)(\S+)\s*$/.exec(text.slice(0, a));
        if (prev) {
          const pa = prev.index + prev[0].indexOf(prev[1]);
          const pw = prev[1].toLowerCase();
          if (!removed[pa] && (pw === 'lúc' || pw === 'luc' || pw === 'đêm')) return false;
        }
        if (buoiAround(a, e, 'clock', 'preclock')) return false;
      }
      return true;
    });
    if (m) {
      mark(...spanOf(m));
      duration = mins;
    }
  }

  // 3pm, 9:30 am
  if (start === undefined) {
    const m = find(SP + '(?:luc\\s+)?(\\d{1,2})(?:(?::|h)(\\d{2}))?\\s*h?\\s*(am|pm)' + END, (mm) => +mm[2] >= 1 && +mm[2] <= 12 && +(mm[3] ?? 0) < 60 && /(?:am|pm)$/i.test(text.slice(...spanOf(mm))));
    if (m) {
      start = ((+m[2] % 12) + (m[4] === 'pm' ? 12 : 0)) * 60 + +(m[3] ?? 0);
      cover(...spanOf(m), null, null);
    }
  }
  let dem = false;
  // "dậy 4h" là 4 giờ sáng
  const daySom = /(?:^|\s)(?:dậy|thức)(?=\s|$)/i.test(text);
  // một mốc giờ
  if (start === undefined) {
    const m = find(SP + CLK + '(?=$|[\\s,.;!?)\\-–—])', (mm) => {
      const [a, e] = spanOf(mm);
      if (inRejectedRange(a, e)) return false;
      if (!clkOrigOk(text.slice(a, e))) return false;
      // "đến 9h" / "tới 9h" là mốc kết thúc, không phải giờ hẹn: để nguyên trong tên
      if (prevEndWord(a)) return false;
      // "2 giờ" trơn (< 5) hoặc "trong 8 giờ" là thời lượng; từ 5 giờ hoặc có "lúc", phút, rưỡi, kém, buổi là giờ hẹn
      if (mm[4] === 'gio' && +mm[3] < 13 && (+mm[3] < 5 || /(?:^|\s)(?:trong|suốt|mất|hết|khoảng|đủ|ngủ)\s+$/i.test(text.slice(0, a))) && !mm[2] && !mm[5] && !mm[6] && !mm[7] && !mm[8] && !part && !buoiAround(a, e, 'clock', 'preclock')) return false;
      const b = buoiAround(a, e, 'clock', 'preclock');
      return clockMinutes(mm, b?.b ?? part) !== null;
    });
    if (m) {
      const [a, e] = spanOf(m);
      const b = buoiAround(a, e, 'clock', 'preclock');
      const bu = b?.b ?? part;
      start = clockMinutes(m, bu) as number;
      dem = bu === 'dem' || bu === 'toi';
      if (!bu && rangDong(m) && !daySom) start += 720;
      cover(a, e, 'clock', 'preclock');
    }
  }
  // "lúc 9", "lúc 9 30", "lúc 1 trưa"
  if (start === undefined) {
    const m = find(
      SP + 'luc\\s+(\\d{1,2})(?:\\s+(\\d{2}))?(?![\\d:])' + END + '(?!\\s*(?:p\\b|ph\\b|phut|tieng|gio\\b|h\\b|ngay|tuan|thang|nguoi|cai|lan|tr\\b|k\\b))',
      (mm) => {
        const [a, e] = spanOf(mm);
        if (inRejectedRange(a, e) || prevEndWord(a)) return false;
        if (!wordOk(mm, ['lúc', 'luc'])) return false;
        return +mm[2] < 24 && (!mm[3] || +mm[3] < 60);
      },
    );
    if (m) {
      const [a, e] = spanOf(m);
      const b = buoiAround(a, e, 'clock', 'preclock');
      let h = +m[2];
      const mi = m[3] ? +m[3] : 0;
      const bu = b?.b ?? part;
      if ((bu === 'chieu' || bu === 'toi') && h < 12) h += 12;
      else if (bu === 'trua' && h >= 1 && h <= 4) h += 12;
      else if (bu === 'dem') {
        if (h === 12) h = 0;
        else if (h >= 7 && h <= 11) h += 12;
      }
      dem = bu === 'dem' || bu === 'toi';
      if (bu === 'toi' && h === 12) h = 0;
      if (!bu && !daySom && !m[2].startsWith('0') && h >= 1 && h <= 4) h += 12;
      start = h * 60 + mi;
      cover(a, e, 'clock', 'preclock');
    }
  }

  // "đêm nay 1h", "12h đêm": đã sang ngày hôm sau
  if (dem && start !== undefined && start < 300 && !repeat && (date === undefined || (date === ctx.today && dRel === date))) date = addDays(ctx.today, 1);

  if (duration === undefined) {
    // nửa tiếng
    const half = find(SP + 'nua\\s+(?:tieng|gio)' + END, (mm) => {
      const [a, e] = spanOf(mm);
      return !inRejectedRange(a, e) && clkOrigOk(text.slice(a, e));
    });
    if (half) {
      mark(...spanOf(half));
      duration = 30;
    } else {
      // 2 tiếng, 1.5 tiếng, 2 tiếng 30, 1 tiếng rưỡi, 2 giờ
      let mins = 0;
      const h = find(SP + '(\\d+(?:[.,]\\d)?)\\s*(?:tieng|gio)(?:\\s*(ruoi)|\\s+(\\d{1,2})(?:\\s*(?:phut|ph|p)(?![a-z]))?)?' + END, (mm) => {
        const [a, e] = spanOf(mm);
        if (inRejectedRange(a, e) || !clkOrigOk(text.slice(a, e))) return false;
        if (mm[4] && +mm[4] >= 60) return false;
        mins = Math.round(parseFloat(mm[2].replace(',', '.')) * 60) + (mm[3] ? 30 : mm[4] ? +mm[4] : 0);
        return mins >= 5 && mins <= MAX_DURATION;
      });
      if (h) {
        mark(...spanOf(h));
        duration = mins;
      } else {
        const p = find(SP + '(\\d+)\\s*(?:phut|ph|p)(?![a-z])' + END, (mm) => {
          const [a, e] = spanOf(mm);
          if (inRejectedRange(a, e) || !clkOrigOk(text.slice(a, e))) return false;
          const v = +mm[2];
          return v >= 5 && v <= MAX_DURATION;
        });
        if (p) {
          mark(...spanOf(p));
          duration = +p[2];
        }
      }
    }
  }

  /* ---------- hạn chót: "hạn", "hạn chót", "hạn trước", "hạn là", "trước", "deadline" ngay trước ngày giờ ---------- */
  let deadline = false;
  if (!repeat && spans.length) {
    const DEADLINE_WORD_OK: Record<string, string[]> = {
      han: ['hạn', 'han'],
      chot: ['chót', 'chot'],
      nop: ['nộp', 'nop'],
      cuoi: ['cuối', 'cuoi'],
      xong: ['xong'],
      deadline: ['deadline'],
      la: ['là', 'la'],
      truoc: ['trước', 'truoc'],
    };
    const deadlineOk = (orig: string, folded: string) => {
      const ow = orig.toLowerCase().split(/\s+/);
      const fw = folded.split(/\s+/);
      return ow.length === fw.length && fw.every((w, i) => DEADLINE_WORD_OK[w]?.includes(ow[i]));
    };
    for (const [a] of spans) {
      const before = cur().slice(0, a);
      let m = /(^|\s)((?:han(?:\s+(?:chot|nop|cuoi|xong))?|deadline)(?:\s+(?:la|truoc))?(?:\s+truoc)?|truoc)\s*:?\s*(?:(?:luc|vao|ngay)\s+)*$/.exec(before);
      if (m) {
        const at = m.index + m[1].length;
        if (!deadlineOk(text.slice(at, at + m[2].length), m[2])) {
          m = /(^|\s)(truoc)\s*:?\s*(?:(?:luc|vao|ngay)\s+)*$/.exec(before);
          if (m && !deadlineOk(text.slice(m.index + m[1].length, m.index + m[1].length + m[2].length), m[2])) m = null;
        }
      }
      if (!m) continue;
      const at = m.index + m[1].length;
      markTemporal(at, a);
      deadline = true;
      break;
    }
  }

  if (deadline) {
    res.due = date ?? ctx.today;
    if (start !== undefined) res.dueTime = start;
    if (rangeDur) duration = undefined;
    date = undefined;
    start = undefined;
  } else {
    if (repeat) {
      const passed = (d: IsoDate) => d === ctx.today && ctx.now !== undefined && start !== undefined && start <= ctx.now;
      if (monthly) {
        let d = date ?? ctx.today;
        const md = monthDayOf(d);
        if (passed(d)) d = monthlyDate(monthIndex(d) + 1, md);
        date = d;
        repeat = { cadence: 'weekly', monthDay: md };
      } else if (repeat.cadence === 'daily') {
        if (!date) date = passed(ctx.today) ? addDays(ctx.today, 1) : ctx.today;
      } else if (weeklyGeneric) {
        if (!date) date = passed(ctx.today) ? addDays(ctx.today, 7) : ctx.today;
        repeat = { cadence: 'weekly', weekdays: [weekday(date)] };
      } else {
        const wds = repeat.weekdays as number[];
        let d = date ?? ctx.today;
        for (let i = 0; i < 8; i++) {
          if (wds.includes(weekday(d)) && !passed(d)) break;
          d = addDays(d, 1);
        }
        date = d;
      }
    }
    if (start !== undefined && date === undefined) date = ctx.today;
    if (date !== undefined) res.date = date;
    if (start !== undefined) res.start = start;
    if (repeat && repeat.cadence === 'weekly' && repeat.monthDay === undefined && interval && interval > 1) repeat = { ...repeat, interval };
    if (repeat) res.repeat = repeat;
  }
  if (duration !== undefined) res.duration = duration;

  /* ---------- tên việc: bỏ liên từ còn sót sát cụm đã nhận ---------- */
  const connectorOk = (orig: string): boolean => {
    const lower = orig.toLowerCase();
    if (['lúc', 'luc', 'vào', 'vao', 'tầm', 'khoảng', 'cỡ'].includes(lower)) return true;
    return lower === 'từ' || lower === 'đến' || lower === 'ngày';
  };
  for (let guard = 0; guard < 6; guard++) {
    let changed = false;
    const re = /\S+/g;
    let w: RegExpExecArray | null;
    while ((w = re.exec(text))) {
      const a = w.index;
      const e = a + w[0].length;
      if (removed[a] || !connectorOk(w[0])) continue;
      const next = /\S/.exec(text.slice(e));
      const nextAt = next ? e + next.index : -1;
      if (nextAt !== -1 && temporalRemoved[nextAt]) {
        markTemporal(a, e);
        changed = true;
      }
    }
    if (!changed) break;
  }

  if (duration !== undefined) {
    // "học trong 2 tiếng"
    const m = /(?:^|\s)(trong|khoảng|tầm)\s+(?=\d|nửa|một|hai|ba|bốn|năm)/i.exec(text);
    if (m && removed[m.index + m[0].length]) mark(m.index + m[0].indexOf(m[1]), m.index + m[0].length);
  }
  if (giu) for (let i = giu[0]; i < giu[1]; i++) removed[i] = false;
  let title = '';
  for (let i = 0; i < goc.length; i++) if (!removed[i]) title += goc[i];
  title = title.replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',').replace(/[\s,]+[.!?]+$/, '').replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, '');
  res.title = title ? title.charAt(0).toUpperCase() + title.slice(1) : '';

  if (!res.labelId && !res.newLabel && res.title) {
    const a = ' ' + fold(res.title) + ' ';
    for (const [id, re] of KEYWORDS) {
      if (re.test(a) && ctx.labels.some((l) => l.id === id)) {
        res.labelId = id;
        res.guessed = true;
        break;
      }
    }
  }
  return res;
}
