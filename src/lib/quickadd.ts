import { addDays, fromIso, startOfWeek, toIso, type IsoDate } from './time';
import type { Label } from '../store/types';

export interface QuickAddResult {
  title: string;
  labelId?: string;
  /** nhãn do Nhịp đoán từ nội dung, không phải người dùng gõ #nhãn */
  guessed?: boolean;
  /** tên nhãn mới người dùng gõ nhưng chưa tồn tại */
  newLabel?: string;
  urgent?: boolean;
  due?: IsoDate;
  /** giờ của hạn, phút từ 0h */
  dueTime?: number;
  /** thời lượng, phút */
  duration?: number;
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

const WD: Record<string, number> = { '2': 0, hai: 0, '3': 1, ba: 1, '4': 2, tu: 2, '5': 3, nam: 3, '6': 4, sau: 4, '7': 5, bay: 5 };

const KEYWORDS: Array<[string, RegExp]> = [
  ['hoc', / (on|hoc|bai tap|thi|giai tich|thay|co giao|de cuong|thu vien|luan van) /],
  ['viec', / (bao cao|hop|slide|du an|khach|sep|cong ty|thuc tap|code|loi|deadline) /],
  ['sk', / (chay|gym|yoga|boi|bong|the duc|cau long|da bong) /],
];

/** Ngày gần nhất của một thứ (0 = thứ hai) tính từ ngày mai trở đi, không trả về hôm nay. */
function nextWeekday(today: IsoDate, wd: number): IsoDate {
  const start = startOfWeek(today);
  let d = addDays(start, wd);
  while (d <= today) d = addDays(d, 7);
  return d;
}

/**
 * Hiểu một câu gõ nhanh kiểu "Nộp báo cáo thứ 6 lúc 9h 30p #công-việc !cao".
 * Phần nào đọc được thì tách ra, phần còn lại là tên việc.
 */
export function parseQuickAdd(input: string, ctx: { today: IsoDate; labels: Label[] }): QuickAddResult {
  const text = input.normalize('NFC');
  const f = fold(text);
  const removed = new Array<boolean>(text.length).fill(false);
  const res: QuickAddResult = { title: '' };

  const cur = () => f.split('').map((c, i) => (removed[i] ? ' ' : c)).join('');
  const take = (re: RegExp) => {
    const m = re.exec(cur());
    if (!m) return null;
    for (let i = m.index; i < m.index + m[0].length; i++) removed[i] = true;
    return m;
  };

  // nhãn: #công-việc
  const reTag = /#([a-z0-9][a-z0-9-]*)/g;
  let tag: RegExpExecArray | null;
  const snapshot = cur();
  const tags: Array<{ raw: string; folded: string; at: number; len: number }> = [];
  while ((tag = reTag.exec(snapshot))) tags.push({ raw: text.slice(tag.index + 1, tag.index + tag[0].length), folded: tag[1], at: tag.index, len: tag[0].length });
  for (const t of tags) {
    for (let i = t.at; i < t.at + t.len; i++) removed[i] = true;
    const a = t.folded.replace(/-/g, ' ');
    const hit = ctx.labels.find((l) => {
      const n = fold(l.name);
      return n === a || (a.length >= 3 && n.startsWith(a));
    });
    const alias: Record<string, string> = { work: 'viec', 'suc khoe': 'sk', 'the duc': 'sk' };
    const aliasId = alias[a] && ctx.labels.find((l) => l.id === alias[a])?.id;
    if (hit && !res.labelId) res.labelId = hit.id;
    else if (aliasId && !res.labelId) res.labelId = aliasId;
    else if (!hit && !aliasId && !res.newLabel) res.newLabel = t.raw.replace(/-/g, ' ');
  }

  if (take(/(!cao|!!|\bgap\b)/)) res.urgent = true;

  // ngày
  let pm = false;
  let m = take(/(^|\s)(hom nay|sang nay|trua nay|chieu nay|toi nay|ngay mai)(?=\s|$)/);
  if (!m) {
    // "mai" trần chỉ tính là ngày mai khi viết thường; "Mai" viết hoa là tên người
    const re = /(^|\s)(mai)(?=\s|$)/g;
    const now = cur();
    let hit: RegExpExecArray | null;
    while ((hit = re.exec(now))) {
      const at = hit.index + hit[1].length;
      if (text.slice(at, at + 3) === 'mai') {
        for (let i = at; i < at + 3; i++) removed[i] = true;
        m = hit;
        break;
      }
    }
  }
  if (m) {
    const w = m[2];
    pm = /^(chieu|toi)/.test(w);
    res.due = /nay$/.test(w) ? ctx.today : addDays(ctx.today, 1);
  } else if ((m = take(/(^|\s)(thu\s*(2|3|4|5|6|7|hai|ba|tu|nam|sau|bay)|t([2-7])|chu nhat|cn)(?=\s|$)/))) {
    const key = m[3] ?? m[4];
    res.due = nextWeekday(ctx.today, key ? WD[key] : 6);
  } else if ((m = take(/\b(\d{1,2})\/(\d{1,2})\b/))) {
    const d = +m[1];
    const mo = +m[2];
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
      const y = fromIso(ctx.today).getFullYear();
      let cand = toIso(new Date(y, mo - 1, d));
      if (cand < ctx.today) cand = toIso(new Date(y + 1, mo - 1, d));
      res.due = cand;
    }
  }

  // giờ
  let tm = take(/(?:luc\s*)?\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?:\s*(sang|trua|chieu|toi))?(?=\s|$)/);
  if (!tm) tm = take(/luc\s*(\d{1,2})(?:\s*gio)?(?:\s*(\d{2}))?(?:\s*(sang|trua|chieu|toi))?(?=\s|$)/);
  if (tm) {
    let h = +tm[1];
    const mi = tm[2] ? +tm[2] : 0;
    const part = tm[3] ?? '';
    if ((part === 'chieu' || part === 'toi' || pm) && h < 12) h += 12;
    if (h < 24 && mi < 60) res.dueTime = h * 60 + mi;
  }
  // "9h chiều" tách rời buổi
  const part2 = res.dueTime !== undefined ? take(/(^|\s)(sang|trua|chieu|toi)(?=\s|$)/) : null;
  if (part2 && res.dueTime !== undefined && /^(chieu|toi)/.test(part2[2]) && res.dueTime < 720) res.dueTime += 720;

  // thời lượng
  let dm = take(/\b(\d+)\s*(?:p|ph|phut)(?=\s|$)/);
  if (dm) res.duration = +dm[1];
  else if ((dm = take(/\b(\d+(?:[.,]5)?)\s*(?:tieng|gio)(?=\s|$)/))) res.duration = Math.round(parseFloat(dm[1].replace(',', '.')) * 60);
  if (res.duration !== undefined && (res.duration <= 0 || res.duration > MAX_DURATION)) delete res.duration;
  // có giờ mà không nói ngày: hiểu là hạn trong hôm nay
  if (res.dueTime !== undefined && res.due === undefined) res.due = ctx.today;

  let title = '';
  for (let i = 0; i < text.length; i++) if (!removed[i]) title += text[i];
  title = title.replace(/\s+luc\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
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
