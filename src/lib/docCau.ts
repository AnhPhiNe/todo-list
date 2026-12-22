import { addMonthsKeepDay } from './goals';
import { addDays, fmtClock, fromIso, toIso, type IsoDate } from './time';

/** Đọc một câu gõ tự nhiên ở form Thói quen và Mục tiêu: rút phần hiểu được (`doan`), phần còn lại là tên. */
export type Doan = readonly [number, number];
interface Cau {
  ten: string;
  doan: Doan[];
}
export interface CauThoiQuen extends Cau {
  perWeek?: number;
  at?: string;
}
export interface CauMucTieu extends Cau {
  due?: IsoDate;
  /** số tháng khi câu nói đúng "trong N tháng" */
  thang?: number;
}

const isIsoDate = (d: string) => toIso(fromIso(d)) === d;

const HET = '(?=$|[\\s,.;!?])';
const DAU = '(^|\\s)';
const re = (s: string) => new RegExp(DAU + s + HET, 'i');

const MOI_NGAY = re('(?:mỗi|hằng|hàng) ngày');
const BUOI_TUAN = re('([1-7]) (?:(?:buổi|lần|ngày) ?(?:\\/|một|mỗi|1) ?tuần|buổi(?! ?(?:\\/|một|mỗi|1) ?ngày))');
const GIO = re('(lúc )?(\\d{1,2})(?:h|:|g|(?= giờ (?:sáng|trưa|chiều|tối)))(\\d{2})?(?: giờ)?(?: (sáng|trưa|chiều|tối))?');
const TRONG = re('(trong |sau )?(\\d{1,2}) (tháng|tuần)');
const TRUOC = re('(?:trước|tới|đến) (?:ngày )?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}))?');

function rut(raw: string) {
  const doan: Doan[] = [];
  const lay = (r: RegExp, fn: (m: RegExpExecArray) => boolean) => {
    const m = r.exec(raw);
    if (!m) return;
    const a = m.index + m[1].length;
    const b = m.index + m[0].length;
    if (doan.some((q) => a < q[1] && b > q[0]) || !fn(m)) return;
    doan.push([a, b]);
  };
  const xong = (): Cau => {
    doan.sort((x, y) => x[0] - y[0]);
    let s = '';
    let p = 0;
    for (const [a, b] of doan) {
      s += raw.slice(p, a);
      p = b;
    }
    s = (s + raw.slice(p)).replace(/\s+/g, ' ').replace(/\s+([,.;!?])/g, '$1').trim();
    // phần đã hiểu bị rút đi thì dấu phẩy thừa ở hai đầu cũng bỏ
    if (doan.length) s = s.replace(/^[,;.\s]+|[,;\s]+$/g, '');
    return { ten: s ? s[0].toUpperCase() + s.slice(1) : '', doan };
  };
  return { lay, xong };
}

/** "Đọc sách 4 buổi một tuần 9h tối" → tên "Đọc sách", 4 buổi, 21:00. */
export function docThoiQuen(raw: string): CauThoiQuen {
  const { lay, xong } = rut(raw);
  const kq: Omit<CauThoiQuen, keyof Cau> = {};
  lay(BUOI_TUAN, (m) => {
    kq.perWeek = +m[2];
    return true;
  });
  if (kq.perWeek === undefined)
    lay(MOI_NGAY, () => {
      kq.perWeek = 7;
      return true;
    });
  lay(GIO, (m) => {
    let h = +m[3];
    const buoi = m[5]?.toLowerCase();
    const phut = +(m[4] ?? 0);
    // "học 2h mỗi ngày" là hai tiếng, không phải 2 giờ sáng: số nhỏ phải có "lúc", phút hoặc buổi đi kèm
    if (h < 5 && !m[2] && !buoi && !m[4]) return false;
    if (h < 12 && (buoi === 'chiều' || buoi === 'tối' || (buoi === 'trưa' && h < 4))) h += 12;
    if (h > 23 || phut > 59) return false;
    kq.at = fmtClock(h * 60 + phut);
    return true;
  });
  return { ...xong(), ...kq };
}

/** "Đạt TOEIC 900 trong 6 tháng", "Đọc 6 cuốn trước 30/6" → tên và hạn chót. */
export function docMucTieu(raw: string, td: IsoDate): CauMucTieu {
  const { lay, xong } = rut(raw);
  const kq: Omit<CauMucTieu, keyof Cau> = {};
  lay(TRUOC, (m) => {
    const nam = m[4] ? +m[4] : +td.slice(0, 4);
    const ngay = (y: number) => `${y}-${m[3].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    let d = ngay(nam);
    if (!m[4] && isIsoDate(d) && d <= td) d = ngay(nam + 1);
    if (!isIsoDate(d) || d <= td) return false;
    kq.due = d;
    return true;
  });
  if (!kq.due)
    lay(TRONG, (m) => {
      const n = +m[3];
      // "tiết kiệm 3 tháng lương": không có "trong/sau" thì chỉ hiểu khi nằm cuối câu
      if (!n || (!m[2] && raw.slice(m.index + m[0].length).trim())) return false;
      if (m[4].toLowerCase() === 'tháng') {
        kq.due = addMonthsKeepDay(td, n);
        kq.thang = n;
      } else kq.due = addDays(td, 7 * n);
      return true;
    });
  return { ...xong(), ...kq };
}
