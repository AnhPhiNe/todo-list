import { fmtClock, fromIso, parseClockLoose, toIso, today, type IsoDate } from '../../lib/time';

const p2 = (n: number) => String(n).padStart(2, '0');

/** "2026-12-16" -> "16/12/2026" (ô gõ ngày của form) */
export function dmy(iso: IsoDate | ''): string {
  if (!iso) return '';
  const d = fromIso(iso);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** "16/12/2026", "16/12" (năm nay), "16-12-2026" -> "2026-12-16"; sai hoặc ngày không có thật -> null */
export function parseDmy(text: string): IsoDate | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(text.trim());
  if (!m) return null;
  const year = m[3] ? Number(m[3]) : fromIso(today()).getFullYear();
  const d = new Date(year, Number(m[2]) - 1, Number(m[1]));
  if (d.getFullYear() !== year || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[1])) return null;
  return toIso(d);
}

/** Giờ gõ dễ dãi ("9h", "2000", "20.30") -> "HH:MM"; không hiểu thì giữ nguyên chữ để báo lỗi. */
export function looseClock(text: string): string {
  const m = parseClockLoose(text);
  return m === null ? text : fmtClock(m);
}
