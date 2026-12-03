/** Logic thuần của trang Nhật ký: cảm xúc, chuỗi ngày, ma trận 4 tuần, lời chào, nháp. */
import type { JournalEntry } from '../store/types';
import { addDays, startOfWeek, fromIso, weekday, type IsoDate } from './time';

/** Sau nửa đêm vẫn khép ngày cũ cho đến 04:00. */
export function journalDay(calendarDay: IsoDate, minute: number): IsoDate {
  return minute < 240 ? addDays(calendarDay, -1) : calendarDay;
}

export interface MoodDef {
  name: string;
  color: string;
  color2: string;
  /** nền nhạt cho thẻ, vầng sáng sau trang */
  bg: string;
  wash: string;
  /** câu thì thầm khi chọn cảm xúc */
  whisper: string;
}

/** 5 cảm xúc, chỉ số trùng với `JournalEntry.mood`: 0 mệt ... 4 tuyệt. */
export const MOODS: MoodDef[] = [
  {
    name: 'Mệt',
    color: '#7FA4DB',
    color2: '#4D6B9E',
    bg: 'rgba(127,164,219,.20)',
    wash: 'rgba(127,164,219,.24)',
    whisper: 'Hôm nay đã tốn nhiều sức rồi. Viết vài dòng nhẹ thôi rồi nghỉ sớm nhé.',
  },
  {
    name: 'Hơi chán',
    color: '#B29ED9',
    color2: '#7562A3',
    bg: 'rgba(178,158,217,.20)',
    wash: 'rgba(178,158,217,.24)',
    whisper: 'Những ngày trôi chậm cũng giúp tâm trí lắng lại. Bạn không cần hoàn hảo mọi ngày.',
  },
  {
    name: 'Bình thường',
    color: '#D6C79C',
    color2: '#9A8B63',
    bg: 'rgba(214,199,156,.20)',
    wash: 'rgba(214,199,156,.22)',
    whisper: 'Một ngày bình yên và đều nhịp. Đôi khi bình thường chính là một món quà.',
  },
  {
    name: 'Ổn',
    color: '#7CE3B0',
    color2: '#43A878',
    bg: 'rgba(124,227,176,.20)',
    wash: 'rgba(124,227,176,.22)',
    whisper: 'Nhẹ nhàng và có tiến triển. Bạn đang giữ đúng nhịp của riêng mình.',
  },
  {
    name: 'Tuyệt',
    color: '#FFD27A',
    color2: '#E39A38',
    bg: 'rgba(255,210,122,.22)',
    wash: 'rgba(255,210,122,.26)',
    whisper: 'Một ngày đầy năng lượng. Hãy giữ lại khoảnh khắc khiến bạn mỉm cười nhé.',
  },
];

export const MOOD_IDLE_WASH = 'rgba(255,212,130,.17)';
export const MOOD_IDLE_WHISPER = 'Chạm vào gương mặt giống cảm giác của bạn nhất';

/** Đưa chỉ số bất kỳ về một cảm xúc hợp lệ (dữ liệu lạ vẫn hiển thị được). */
export function moodDef(m: number): MoodDef {
  return MOODS[Number.isInteger(m) && m >= 0 && m < MOODS.length ? m : 2];
}

/** Lời thì thầm: theo cảm xúc đã chọn, hoặc lời mời chọn khi chưa chọn. */
export function whisper(mood: number | null): string {
  return mood === null ? MOOD_IDLE_WHISPER : moodDef(mood).whisper;
}

/** Tiêu đề theo buổi trong ngày; `minutes` là phút từ 0h. */
export function greeting(minutes: number): string {
  if (minutes < 5 * 60) return 'Khuya rồi, hôm nay của bạn thế nào?';
  if (minutes < 12 * 60) return 'Buổi sáng của bạn thế nào?';
  if (minutes < 18 * 60) return 'Buổi chiều của bạn thế nào?';
  return 'Buổi tối của bạn thế nào?';
}

const DAY_NAMES = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'] as const;

/** "Thứ 6, 20/11" */
export function dayLabel(date: IsoDate): string {
  const d = fromIso(date);
  return `${DAY_NAMES[weekday(date)]}, ${d.getDate()}/${d.getMonth() + 1}`;
}

/** "Thứ 6 · 20 tháng 11" */
export function dayFull(date: IsoDate): string {
  const d = fromIso(date);
  return `${DAY_NAMES[weekday(date)]} · ${d.getDate()} tháng ${d.getMonth() + 1}`;
}

/** "20/11" */
export function dayShort(date: IsoDate): string {
  const d = fromIso(date);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

/** Số ngày liên tiếp có nhật ký. Hôm nay chưa viết thì chuỗi vẫn tính tới hôm qua (chưa bị đứt). */
export function streak(entries: ReadonlyArray<{ date: IsoDate }>, today: IsoDate): number {
  const days = new Set(entries.map((e) => e.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export interface MoodCell {
  date: IsoDate;
  /** future: chưa tới; empty: đã qua mà chưa viết; mood: có nhật ký */
  state: 'future' | 'empty' | 'mood';
  mood?: number;
  isToday: boolean;
}

/** Từ thứ hai của tuần cách đây 3 tuần tới chủ nhật tuần này: 28 ô. */
export function matrixRange(today: IsoDate): { from: IsoDate; to: IsoDate } {
  const from = addDays(startOfWeek(today), -21);
  return { from, to: addDays(from, 27) };
}

export function moodMatrix(entries: ReadonlyArray<JournalEntry>, today: IsoDate): MoodCell[] {
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const { from } = matrixRange(today);
  return Array.from({ length: 28 }, (_, i) => {
    const date = addDays(from, i);
    const e = byDate.get(date);
    const isToday = date === today;
    if (date > today) return { date, state: 'future' as const, isToday };
    if (e) return { date, state: 'mood' as const, mood: e.mood, isToday };
    return { date, state: 'empty' as const, isToday };
  });
}

/** Nhật ký mới nhất lên đầu; lọc theo cảm xúc nếu có. */
export function listEntries(entries: ReadonlyArray<JournalEntry>, mood: number | null): JournalEntry[] {
  return entries
    .filter((e) => mood === null || e.mood === mood)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Đoạn trích hiện ở danh sách ký ức. */
export function entryQuote(e: JournalEntry): string {
  const text = [e.answers[0], e.free, e.answers[1], e.answers[2]].find((s) => s && s.trim());
  return text ? text.trim() : 'Đã lưu cảm xúc trong ngày.';
}

/* ---------- nháp ---------- */

export type WriteMode = 'guided' | 'free';

/** Phần chữ người dùng đang viết. Ba câu trả lời luôn có đủ ba ô. */
export interface Draft {
  mood: number | null;
  answers: [string, string, string];
  free: string;
}

export const LIMITS = { answer: 1000, free: 8000 } as const;

export const emptyDraft = (): Draft => ({ mood: null, answers: ['', '', ''], free: '' });

export function entryToDraft(e: JournalEntry | undefined): Draft {
  if (!e) return emptyDraft();
  return {
    mood: e.mood,
    answers: [e.answers[0] ?? '', e.answers[1] ?? '', e.answers[2] ?? ''],
    free: e.free ?? '',
  };
}

export function draftHasText(d: Draft): boolean {
  return d.free.trim() !== '' || d.answers.some((a) => a.trim() !== '');
}

/** Nháp trống hẳn (chưa chọn gì, chưa viết gì) thì không cần giữ. */
export function draftIsEmpty(d: Draft): boolean {
  return d.mood === null && !draftHasText(d);
}

/** Chuyển nháp thành nhật ký để lưu. Chưa chọn cảm xúc thì chưa lưu được. */
export function draftToEntry(date: IsoDate, d: Draft): JournalEntry | null {
  if (d.mood === null) return null;
  const answers = d.answers.map((a) => a.trim());
  const free = d.free.trim();
  return {
    date,
    mood: d.mood,
    answers: answers.some(Boolean) ? answers : [],
    ...(free ? { free } : {}),
  };
}

export function sameEntry(a: JournalEntry, b: JournalEntry): boolean {
  return (
    a.date === b.date &&
    a.mood === b.mood &&
    (a.free ?? '') === (b.free ?? '') &&
    [0, 1, 2].every((i) => (a.answers[i] ?? '').trim() === (b.answers[i] ?? '').trim())
  );
}

/** Nháp có khác bản đã lưu không (không có bản đã lưu thì khác khi đã chọn hoặc viết gì đó). */
export function draftDiffers(d: Draft, saved: JournalEntry | undefined, date: IsoDate): boolean {
  if (!saved) return !draftIsEmpty(d);
  const e = draftToEntry(date, d);
  return !e || !sameEntry(e, saved);
}

/** Thêm một gợi ý vào cuối câu trả lời, ngăn bằng dấu chấm giữa hoặc khoảng trắng. */
export function addChip(current: string, chip: string): string {
  const v = current.trim();
  if (!v) return chip;
  if (v.toLowerCase().includes(chip.toLowerCase())) return current;
  return v + (/[.!?…]$/.test(v) ? ' ' : ' · ') + chip;
}

/** Thêm hoặc thay nhật ký của một ngày; giữ trường lạ của bản cũ cùng ngày và xếp theo ngày tăng dần. */
export function upsertEntry(list: ReadonlyArray<JournalEntry>, entry: JournalEntry): JournalEntry[] {
  const prev = list.find((e) => e.date === entry.date);
  let merged: JournalEntry = entry;
  if (prev) {
    const { free: _prevFree, ...restPrev } = prev;
    merged = { ...restPrev, ...entry };
    if (entry.free === undefined) delete merged.free;
  }
  return [...list.filter((e) => e.date !== entry.date), merged].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function removeEntry(list: ReadonlyArray<JournalEntry>, date: IsoDate): JournalEntry[] {
  return list.filter((e) => e.date !== date);
}

/** Viết hoa chữ đầu, bỏ khoảng trắng thừa; dùng khi đặt câu trả lời thành việc. */
export function asTaskTitle(s: string, max = 120): string {
  const t = s.replace(/\s+/g, ' ').trim().slice(0, max).trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}
