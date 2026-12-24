import { extendRepeatingTasks, validRemind } from '../store/repeat';
import type { AppData, NotifySettings, Task } from '../store/types';
import { focusUrl } from './focus';
import { addDays, fmtClock, fmtDuration, fmtDurationShort, fromIso, parseClock, toIso, type IsoDate } from './time';

/**
 * Tính lịch nhắc từ dữ liệu việc và thói quen. Hàm thuần: dùng chung cho nhắc trong app (mức A)
 * và đồng bộ lên máy chủ để đẩy khi đã đóng app (mức B).
 */

/** `phong`: tới giờ hẹn học của phòng (lib/henPhong.ts) */
export type ReminderKind = 'task' | 'habit' | 'digest' | 'phong';

export interface Reminder {
  /** khóa ổn định, trùng khóa thì máy chủ coi là cùng một nhắc */
  key: string;
  /** thời điểm báo, ISO tuyệt đối */
  fire_at: string;
  title: string;
  body: string;
  url: string;
  /** loại nhắc để hiển thị thẻ online và thông báo PWA giàu ngữ cảnh */
  kind?: ReminderKind;
  /** đường dẫn gửi lên Web Push kèm tham số ngữ cảnh (?n=...&p=...&m=...) trong giới hạn 200 ký tự */
  pushUrl?: string;
  icon?: string;
  taskId?: string;
  habitId?: string;
  date?: IsoDate;
  start?: number;
  duration?: number;
  labelId?: string;
  labelName?: string;
  labelColor?: string;
}

export const DEFAULT_NOTIFY: NotifySettings = { enabled: false, leadMinutes: 10, habits: true };
export const DEFAULT_DIGEST_MINUTES = 450;
export const REMINDER_DAYS = 7;
export const MAX_REMINDERS = 200;
const MAX_TITLE = 120;
const MAX_BODY = 200;
const URL_TODAY = '/hom-nay';

export function iconSlugForLabel(labelId?: string): 'hoc' | 'viec' | 'sk' | 'canhan' {
  if (labelId === 'hoc') return 'hoc';
  if (labelId === 'viec') return 'viec';
  if (labelId === 'sk' || labelId === 'suckhoe') return 'sk';
  return 'canhan';
}

export function reminderIconFor(kind: ReminderKind | 'focus', labelId?: string): string {
  if (kind === 'digest' || kind === 'focus') return '/notify/icon-sun.png';
  if (kind === 'habit') return '/notify/icon-habit.png';
  return `/notify/icon-${iconSlugForLabel(labelId)}.png`;
}

export function skyBannerForHour(hour: number): string {
  if (hour >= 5 && hour < 10) return '/notify/sky-morning.png';
  if (hour >= 10 && hour < 16) return '/notify/sky-day.png';
  if (hour >= 16 && hour < 19) return '/notify/sky-sunset.png';
  return '/notify/sky-night.png';
}

/** Số phút báo trước hợp lệ (0..1440); không hợp lệ thì về mặc định. */
function validLead(minutes: unknown): number {
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440
    ? minutes
    : DEFAULT_NOTIFY.leadMinutes;
}

/** Giờ gửi tóm tắt sáng hợp lệ (0..1439); không hợp lệ thì về 07:30 (450). */
export function validDigestMinutes(minutes: unknown): number {
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 0 && minutes <= 1439
    ? minutes
    : DEFAULT_DIGEST_MINUTES;
}

/** "Đúng giờ", "10 phút", "1 giờ", "1 giờ 30 phút", "1 ngày": số phút nhắc trước để hiện cho người dùng. */
export function fmtRemind(minutes: number): string {
  if (minutes === 0) return 'Đúng giờ';
  if (minutes === 1440) return '1 ngày';
  return fmtDuration(minutes);
}

/** Nhãn ngắn của nhắc riêng trên thẻ và chip: "Nhắc đúng giờ", "Nhắc trước 10 phút". */
export function remindChip(minutes: number): string {
  return minutes === 0 ? 'Nhắc đúng giờ' : `Nhắc trước ${fmtRemind(minutes)}`;
}

export function taskReminderBody(start: number, lead: number): string {
  const clock = fmtClock(start);
  return lead === 0 ? `Đến giờ bắt đầu · ${clock}` : `Bắt đầu ${clock} · còn ${fmtDuration(lead)}`;
}

/** Cài đặt thông báo để ĐỌC dùng; giữ nguyên số phút hợp lệ (0..1440), chỉ dùng mặc định khi thiếu hoặc không hợp lệ. */
export function notifyOf(data: Pick<AppData, 'settings'>): NotifySettings {
  const stored = data.settings.notify;
  return {
    enabled: stored?.enabled ?? DEFAULT_NOTIFY.enabled,
    leadMinutes: validLead(stored?.leadMinutes),
    habits: stored?.habits ?? DEFAULT_NOTIFY.habits,
    ...(stored?.morningDigest !== undefined ? { morningDigest: Boolean(stored.morningDigest) } : {}),
    ...(stored?.digestMinutes !== undefined ? { digestMinutes: validDigestMinutes(stored.digestMinutes) } : {}),
  };
}

/** Ngày giờ địa phương (ngày + số phút từ 0h) thành mili giây. */
function atMs(date: IsoDate, minutes: number): number {
  const d = fromIso(date);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d.getTime();
}

const cut = (text: string, max = MAX_TITLE) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Thời lượng gọn trong thông báo: cùng bộ định dạng với cả app, tối thiểu 1 phút. */
const fmtShortDur = (min: number) => fmtDurationShort(Math.max(1, min));

/** Dựng nội dung thẻ "Bản tin nhịp sáng" cho một ngày (tối đa 120 ký tự tiêu đề, 200 ký tự nội dung nhiều dòng). */
export function buildMorningDigest(withRepeats: AppData, day: IsoDate): { title: string; body: string } | null {
  const timed = withRepeats.tasks
    .filter((t) => t.status === 'scheduled' && t.date === day && t.start !== undefined)
    .sort((a, b) => (a.start as number) - (b.start as number) || a.duration - b.duration);
  const untimed = withRepeats.tasks.filter((t) => t.status === 'scheduled' && t.date === day && t.start === undefined);
  const undoneHabits = withRepeats.habits.filter((h) => !h.log[day]);
  const taskTotal = timed.length + untimed.length;
  if (taskTotal === 0 && undoneHabits.length === 0) return null;

  const title =
    taskTotal > 0 && undoneHabits.length > 0
      ? `Hôm nay · ${taskTotal} việc · ${undoneHabits.length} thói quen`
      : taskTotal > 0
        ? `Hôm nay · ${taskTotal} việc`
        : `Hôm nay · ${undoneHabits.length} thói quen chưa làm`;

  const lines: string[] = [];
  for (const t of timed.slice(0, 3)) {
    lines.push(`${fmtClock(t.start as number)} ${cut(t.title, 40)}`);
  }
  if (timed.length === 0 && untimed.length > 0) {
    for (const t of untimed.slice(0, 2)) lines.push(`• ${cut(t.title, 40)}`);
  }
  if (timed.length > 3) {
    lines.push(`+${timed.length - 3} việc khác trên lịch`);
  } else if (timed.length > 0 && untimed.length > 0 && lines.length < 3) {
    lines.push(`+${untimed.length} việc chưa gán giờ`);
  }
  if (undoneHabits.length > 0 && lines.length < 3) {
    const names = cut(undoneHabits.slice(0, 2).map((h) => h.name).join(', '), 38);
    lines.push(`Mầm hôm nay: ${names}${undoneHabits.length > 2 ? ` (+${undoneHabits.length - 2})` : ''}`);
  }
  return { title: cut(title, MAX_TITLE), body: cut(lines.join('\n'), MAX_BODY) };
}

/**
 * Danh sách nhắc cho `REMINDER_DAYS` ngày kể từ `now`, theo thứ tự thời gian, tối đa `MAX_REMINDERS`.
 * - Việc đã có ngày giờ, chưa xong: báo trước giờ bắt đầu theo nhắc riêng của việc (`remindBefore`), của chuỗi lặp,
 *   hoặc `leadMinutes` của cài đặt chung. Buổi lặp của chuỗi cũng tính. Chỉ gửi khi người dùng bật Thông báo (người gọi kiểm).
 * - Thói quen có giờ nhắc `at` (khi bật nhắc thói quen): báo đúng giờ đó, bỏ ngày đã tick.
 * - Tóm tắt buổi sáng (khi bật `morningDigest`): báo lịch trình trong ngày vào giờ đã chọn, 1 thẻ duy nhất.
 * - Mốc đã qua thì bỏ (`sinceMs` cho phép lùi mốc cắt, để bộ hẹn giờ trong app còn thấy nhắc vừa đến hạn).
 */
export function computeReminders(data: AppData, now: Date, notify: NotifySettings = notifyOf(data), sinceMs: number = now.getTime()): Reminder[] {
  const globalLead = validLead(notify.leadMinutes);
  const seriesRemind = new Map((data.taskSeries ?? []).map((s) => [s.id, validRemind(s.remindBefore)]));
  /** Nhắc riêng của việc, rồi của chuỗi (buổi do bản cũ tạo chưa chép nhắc của chuỗi), rồi cài đặt chung. */
  const leadOf = (t: Task) => validRemind(t.remindBefore) ?? (t.repeatSeriesId ? seriesRemind.get(t.repeatSeriesId) : undefined) ?? globalLead;
  const first = toIso(new Date(sinceMs));
  const last = addDays(toIso(now), REMINDER_DAYS - 1);
  /** hết ngày `last`: nhắc báo trong cửa sổ, kể cả nhắc của việc ở ngày sau đó (nhắc trước tới 1440 phút) */
  const windowEndMs = atMs(addDays(last, 1), 0);
  // reduce thay vì Math.max(...): danh sách việc rất dài không làm tràn ngăn xếp đối số
  let maxLead = globalLead;
  for (const m of seriesRemind.values()) maxLead = Math.max(maxLead, m ?? 0);
  for (const t of data.tasks) maxLead = Math.max(maxLead, validRemind(t.remindBefore) ?? 0);
  const lastTaskDay = addDays(last, Math.ceil(maxLead / 1440));
  const nowMs = sinceMs;
  const out: Reminder[] = [];
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));

  const withRepeats = extendRepeatingTasks(data, first, lastTaskDay);
  // thói quen đã có khối riêng trên lịch hôm đó thì khối ấy tự nhắc, không nhắc đôi
  const habitBlocks = new Set<string>();
  for (const t of withRepeats.tasks) {
    if (t.habitId && t.date && t.start !== undefined && t.status !== 'done') habitBlocks.add(`${t.habitId}:${t.date}`);
  }

  for (const t of withRepeats.tasks) {
    if (t.status !== 'scheduled' || !t.date || t.start === undefined) continue;
    if (t.date < first || t.date > lastTaskDay) continue;
    const lead = leadOf(t);
    const fire = atMs(t.date, t.start) - lead * 60000;
    if (fire <= nowMs || fire >= windowEndMs) continue;
    const lb = labelsById.get(t.labelId);
    const slug = iconSlugForLabel(t.labelId);
    out.push({
      key: `task:${t.id}:${t.date}:${t.start}`,
      fire_at: new Date(fire).toISOString(),
      title: cut(t.title),
      body: taskReminderBody(t.start, lead),
      url: URL_TODAY,
      kind: 'task',
      pushUrl: `/hom-nay?n=task&p=${slug}&m=${Math.max(5, Math.min(720, Math.round(t.duration)))}`,
      icon: reminderIconFor('task', t.labelId),
      taskId: t.id,
      date: t.date,
      start: t.start,
      duration: t.duration,
      labelId: t.labelId,
      labelName: lb?.name,
      labelColor: lb?.color,
    });
  }

  if (notify.habits) {
    for (const h of data.habits) {
      const at = h.at ? parseClock(h.at) : null;
      if (at === null) continue;
      const lb = labelsById.get(h.labelId);
      for (let day = first; day <= last; day = addDays(day, 1)) {
        if (h.log[day] || habitBlocks.has(`${h.id}:${day}`)) continue;
        const fire = atMs(day, at);
        if (fire <= nowMs) continue;
        out.push({
          // khóa gồm cả giờ: đổi giờ nhắc sau khi nhắc cũ đã gửi thì máy chủ coi là nhắc mới
          key: `habit:${h.id}:${day}:${at}`,
          fire_at: new Date(fire).toISOString(),
          title: cut(h.name),
          body: `Đến giờ thực hiện · ${fmtClock(at)}`,
          url: URL_TODAY,
          kind: 'habit',
          pushUrl: '/hom-nay?n=habit',
          icon: reminderIconFor('habit', h.labelId),
          habitId: h.id,
          date: day,
          start: at,
          labelId: h.labelId,
          labelName: lb?.name,
          labelColor: lb?.color ?? '#7CE3B0',
        });
      }
    }
  }

  if (notify.morningDigest) {
    const digestMin = validDigestMinutes(notify.digestMinutes);
    for (let day = first; day <= last; day = addDays(day, 1)) {
      const fire = atMs(day, digestMin);
      if (fire <= nowMs) continue;
      const digest = buildMorningDigest(withRepeats, day);
      if (!digest) continue;
      out.push({
        key: `digest:${day}:${digestMin}`,
        fire_at: new Date(fire).toISOString(),
        title: digest.title,
        body: digest.body,
        url: URL_TODAY,
        kind: 'digest',
        pushUrl: '/hom-nay?n=digest',
        icon: reminderIconFor('digest'),
        date: day,
        start: digestMin,
        labelColor: '#FFD2A1',
      });
    }
  }

  out.sort((a, b) => (a.fire_at < b.fire_at ? -1 : a.fire_at > b.fire_at ? 1 : a.key < b.key ? -1 : 1));
  const seen = new Set<string>();
  const unique = out.filter((r) => (seen.has(r.key) ? false : (seen.add(r.key), true)));
  return unique.slice(0, MAX_REMINDERS);
}

/**
 * Chữ trên thông báo của hệ thống (thông báo trên máy và thông báo đẩy): giờ đứng đầu để không bị cắt, rồi tên việc;
 * dòng phụ chỉ có khi còn thông tin chưa nói ("còn 15 phút", "Nhắc lại"). Thẻ nhắc trong app vẫn dùng title/body gốc
 * (title là tên việc: nút Tập trung, lời "Đã xong" đều đọc từ đó).
 */
export function notificationText(r: Reminder): { title: string; body: string } {
  const kind: ReminderKind = r.kind ?? (r.key.startsWith('digest:') ? 'digest' : r.key.startsWith('habit:') ? 'habit' : 'task');
  if (kind === 'digest' || r.start === undefined) return { title: r.title, body: r.body };
  let rest = '';
  if (kind === 'task' && r.date) {
    const left = Math.round((atMs(r.date, r.start) - Date.parse(r.fire_at)) / 60000);
    if (left > 0) rest = `còn ${fmtDuration(left)}`;
  }
  const again = r.body.startsWith('Nhắc lại');
  return { title: cut(`${fmtClock(r.start)} · ${r.title}`), body: again ? (rest ? `Nhắc lại · ${rest}` : 'Nhắc lại') : rest };
}

/** Dựng cấu hình thông báo cục bộ giàu hình ảnh & nút thao tác nhanh từ một `Reminder` (khớp logic `public/sw.js`). */
export function noticePayloadForReminder(
  r: Reminder,
  hour: number = new Date().getHours(),
): {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon: string;
  image?: string;
  actions: Array<{ action: string; title: string }>;
  actionUrls: Record<string, string>;
} {
  const kind: ReminderKind = r.kind ?? (r.key.startsWith('digest:') ? 'digest' : r.key.startsWith('habit:') ? 'habit' : 'task');
  const icon = r.icon ?? reminderIconFor(kind, r.labelId);
  const text = notificationText(r);
  if (kind === 'habit') {
    return {
      ...text,
      url: r.url || URL_TODAY,
      tag: r.key,
      icon,
      actions: [
        { action: 'habits', title: 'Mở Thói quen' },
        { action: 'today', title: 'Mở Hôm nay' },
      ],
      actionUrls: { habits: '/thoi-quen', today: '/hom-nay' },
    };
  }
  if (kind === 'digest') {
    return {
      ...text,
      url: r.url || URL_TODAY,
      tag: 'nhip-today-digest',
      icon,
      image: skyBannerForHour(hour),
      actions: [
        { action: 'today', title: 'Mở Hôm nay' },
        { action: 'calendar', title: 'Xem Lịch ngày' },
      ],
      actionUrls: { today: '/hom-nay', calendar: '/lich' },
    };
  }
  if (kind === 'phong') {
    return { ...text, url: r.url, tag: r.key, icon, actions: [{ action: 'phong', title: 'Vào phòng' }], actionUrls: { phong: r.url } };
  }
  const durLabel = r.duration && r.duration >= 5 ? `Tập trung ${fmtShortDur(r.duration)}` : 'Bắt đầu tập trung';
  return {
    ...text,
    url: r.url || URL_TODAY,
    tag: r.key,
    icon,
    actions: [
      { action: 'focus', title: durLabel },
      { action: 'calendar', title: 'Xem Lịch' },
    ],
    actionUrls: { focus: focusUrl({ title: r.title, taskId: r.taskId, minutes: r.duration, labelId: r.labelId }), calendar: '/lich' },
  };
}

/** Các nhắc đã đến hạn trong khoảng `windowMs` gần đây (cho bộ hẹn giờ trong app, không báo lại nhắc quá cũ). */
export function dueReminders(list: readonly Reminder[], now: number, fired: ReadonlySet<string>, windowMs = 5 * 60000): Reminder[] {
  return list.filter((r) => {
    const at = Date.parse(r.fire_at);
    return at <= now && now - at <= windowMs && !fired.has(r.key);
  });
}
