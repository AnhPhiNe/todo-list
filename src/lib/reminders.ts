import { extendRepeatingTasks } from '../store/repeat';
import type { AppData, NotifySettings } from '../store/types';
import { addDays, fmtClock, fromIso, parseClock, toIso, type IsoDate } from './time';

/**
 * Tính lịch nhắc từ dữ liệu việc và thói quen. Hàm thuần: dùng chung cho nhắc trong app (mức A)
 * và đồng bộ lên máy chủ để đẩy khi đã đóng app (mức B).
 */

export interface Reminder {
  /** khóa ổn định, trùng khóa thì máy chủ coi là cùng một nhắc */
  key: string;
  /** thời điểm báo, ISO tuyệt đối */
  fire_at: string;
  title: string;
  body: string;
  url: string;
}

export const DEFAULT_NOTIFY: NotifySettings = { enabled: false, leadMinutes: 10, habits: true };
export const REMINDER_DAYS = 7;
export const MAX_REMINDERS = 200;
const MAX_TITLE = 120;
const MAX_BODY = 200;
const URL_TODAY = '/hom-nay';

/** Số phút báo trước hợp lệ (0..1440); không hợp lệ thì về mặc định. */
function validLead(minutes: unknown): number {
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440
    ? minutes
    : DEFAULT_NOTIFY.leadMinutes;
}

/** Cài đặt thông báo để ĐỌC dùng; giữ nguyên số phút hợp lệ (0..1440), chỉ dùng mặc định khi thiếu hoặc không hợp lệ. */
export function notifyOf(data: Pick<AppData, 'settings'>): NotifySettings {
  const stored = data.settings.notify;
  return {
    enabled: stored?.enabled ?? DEFAULT_NOTIFY.enabled,
    leadMinutes: validLead(stored?.leadMinutes),
    habits: stored?.habits ?? DEFAULT_NOTIFY.habits,
  };
}

/** Ngày giờ địa phương (ngày + số phút từ 0h) thành mili giây. */
function atMs(date: IsoDate, minutes: number): number {
  const d = fromIso(date);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d.getTime();
}

const cut = (text: string, max = MAX_TITLE) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * Danh sách nhắc cho `REMINDER_DAYS` ngày kể từ `now`, theo thứ tự thời gian, tối đa `MAX_REMINDERS`.
 * - Việc đã có ngày giờ, chưa xong: báo trước giờ bắt đầu `leadMinutes` phút. Buổi lặp của chuỗi cũng tính.
 * - Thói quen có giờ nhắc `at` (khi bật nhắc thói quen): báo đúng giờ đó, bỏ ngày đã tick.
 * - Mốc đã qua thì bỏ (`sinceMs` cho phép lùi mốc cắt, để bộ hẹn giờ trong app còn thấy nhắc vừa đến hạn).
 */
export function computeReminders(data: AppData, now: Date, notify: NotifySettings = notifyOf(data), sinceMs: number = now.getTime()): Reminder[] {
  const lead = validLead(notify.leadMinutes);
  const first = toIso(new Date(sinceMs));
  const last = addDays(toIso(now), REMINDER_DAYS - 1);
  const nowMs = sinceMs;
  const out: Reminder[] = [];

  const withRepeats = extendRepeatingTasks(data, first, last);
  // thói quen đã có khối riêng trên lịch hôm đó thì khối ấy tự nhắc, không nhắc đôi
  const habitBlocks = new Set<string>();
  for (const t of withRepeats.tasks) {
    if (t.habitId && t.date && t.start !== undefined && t.status !== 'done') habitBlocks.add(`${t.habitId}:${t.date}`);
  }

  for (const t of withRepeats.tasks) {
    if (t.status !== 'scheduled' || !t.date || t.start === undefined) continue;
    if (t.date < first || t.date > last) continue;
    const fire = atMs(t.date, t.start) - lead * 60000;
    if (fire <= nowMs) continue;
    out.push({
      key: `task:${t.id}:${t.date}:${t.start}`,
      fire_at: new Date(fire).toISOString(),
      title: cut(t.title),
      body: lead === 0 ? `Bắt đầu lúc ${fmtClock(t.start)}` : `Bắt đầu lúc ${fmtClock(t.start)} · còn ${lead} phút`,
      url: URL_TODAY,
    });
  }

  if (notify.habits) {
    for (const h of data.habits) {
      const at = h.at ? parseClock(h.at) : null;
      if (at === null) continue;
      for (let day = first; day <= last; day = addDays(day, 1)) {
        if (h.log[day] || habitBlocks.has(`${h.id}:${day}`)) continue;
        const fire = atMs(day, at);
        if (fire <= nowMs) continue;
        out.push({
          // khóa gồm cả giờ: đổi giờ nhắc sau khi nhắc cũ đã gửi thì máy chủ coi là nhắc mới
          key: `habit:${h.id}:${day}:${at}`,
          fire_at: new Date(fire).toISOString(),
          title: cut(h.name),
          body: cut(`Đến giờ ${h.name}`, MAX_BODY),
          url: URL_TODAY,
        });
      }
    }
  }

  out.sort((a, b) => (a.fire_at < b.fire_at ? -1 : a.fire_at > b.fire_at ? 1 : a.key < b.key ? -1 : 1));
  const seen = new Set<string>();
  const unique = out.filter((r) => (seen.has(r.key) ? false : (seen.add(r.key), true)));
  return unique.slice(0, MAX_REMINDERS);
}

/** Các nhắc đã đến hạn trong khoảng `windowMs` gần đây (cho bộ hẹn giờ trong app, không báo lại nhắc quá cũ). */
export function dueReminders(list: readonly Reminder[], now: number, fired: ReadonlySet<string>, windowMs = 5 * 60000): Reminder[] {
  return list.filter((r) => {
    const at = Date.parse(r.fire_at);
    return at <= now && now - at <= windowMs && !fired.has(r.key);
  });
}
