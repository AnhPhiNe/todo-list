import type { AgentOp } from '../../lib/agentClient';
import { fmtRemind } from '../../lib/reminders';
import { WEEKDAY_SHORT, addDays, fmtClock, fmtDate, fmtDateShort, fmtDuration, today, weekday } from '../../lib/time';
import { ALREADY_DONE } from '../../lib/proposalLive';
import { MAX_SESSIONS, newSeriesDates, plannedOff } from '../../lib/seriesOp';
import { repeatSummary } from '../../store/repeat';
import type { Proposal } from '../../store/assistant';
import type { AppData } from '../../store/types';

/** Đọc một đề xuất thành chữ: nhóm nào, tên gì, cần người dùng để ý điều gì. */

/** Hạn chót nếu đề xuất này xếp việc sau hạn (máy chủ gắn cờ after_due). */
const afterDue = (o: AgentOp): string => (typeof o.args.after_due === 'string' ? o.args.after_due : '');
/** Điều đã nhớ mà đề xuất này trái (máy chủ gắn cờ breaks_rule khi người dùng chủ động chọn giờ đó). */
const breaksRule = (o: AgentOp): string => (typeof o.args.breaks_rule === 'string' ? o.args.breaks_rule : '');
interface Conflict {
  date?: string;
  title: string;
  time?: string;
}
/** Chỗ trùng giờ máy chủ gắn khi người dùng chủ động chọn giờ đó (chuỗi lặp: có ngày của từng buổi). */
export const conflictsOf = (o: AgentOp): Conflict[] =>
  Array.isArray(o.args.conflicts)
    ? o.args.conflicts.filter((c): c is Conflict => Boolean(c) && typeof c === 'object' && typeof (c as Conflict).title === 'string')
    : [];
/** Các việc chưa xong cùng tên với việc được chọn (máy chủ gắn peer_ids): dòng ghi thêm trường phân biệt. */
const peerIdsOf = (o: AgentOp): string[] =>
  Array.isArray(o.args.peer_ids) ? o.args.peer_ids.filter((x): x is string => typeof x === 'string') : [];
/** Mục nhắm một trong các việc cùng tên (hay một buổi của việc lặp) mà không phải chọn cả nhóm: người dùng tự tích sau khi xem. */
export const isTwinPick = (o: AgentOp) => peerIdsOf(o).length > 0 && o.args.group !== true;
/** Điều cần nhớ là luật giờ / ngày nghỉ: tự áp lên mọi lần xếp sau này. */
const isRuleMemory = (o: AgentOp) => o.type === 'remember' && Boolean(o.args.rule);

/**
 * Đề xuất cần người dùng tự tích: xóa (một việc, một buổi, dừng cả chuỗi hay nghỉ các buổi trong khoảng ngày), sau hạn chót,
 * trái điều đã nhớ, trùng giờ, giờ nằm ngoài buổi người dùng vừa nói, mọi điều cần nhớ (lưu lâu dài, kể cả khi đó là câu trả lời
 * ngắn kiểu "Có"/"Không"), hoặc mọi thao tác trên một trong các việc cùng tên (có peer_ids, trừ khi chọn cả nhóm "xếp tất cả":
 * group). Trợ lý tự chọn giữa các việc cùng tên nên người dùng xem ngày giờ, thời lượng rồi tự tích.
 * Xóa nhiều chuỗi một lần vẫn chỉ cần một chạm nhờ nút "Chọn cả nhóm" của nhóm Lịch lặp (xem `groupPickable`).
 */
export const needsOptIn = (o: AgentOp) => Boolean(
  (['schedule', 'move', 'add_task'].includes(o.type) && o.args.off_hours && !o.args.user_specified) ||
  o.args.incompatible_with ||
  (o.type === 'update_task' && (o.args.clear_time === true || o.args.discard != null))
    || (o.type === 'update_series' && (o.args.stop === true || o.args.skip_dates != null))
    || afterDue(o) || breaksRule(o) || conflictsOf(o).length
    || o.type === 'remember' || Boolean(o.args.outside_window)
    || isTwinPick(o),
);
/** Lý do mục không còn duyệt được (thẻ mới thay, Trợ lý rút lại, đã áp ở thẻ khác); rỗng nếu vẫn duyệt được. */
export const goneReason = (p: Proposal, o: AgentOp): string => p.superseded?.[o.id] ?? '';
/** Các mục được tích sẵn khi thẻ hiện ra: không gồm mục cần tự tích hay đã bị thay. */
export const initialChoice = (p: Proposal): Set<string> => new Set(p.ops.filter((o) => !needsOptIn(o) && !goneReason(p, o)).map((o) => o.id));

const hoursText = (m: number) => `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ''}`;
export const isMemoryOp = (o: AgentOp) => o.type === 'remember' || o.type === 'forget';
/** Đề xuất về cả một chuỗi lặp: hiển thị bằng câu preview của máy chủ (thứ, giờ, các buổi đầu). */
export const isSeriesOp = (o: AgentOp) =>
  o.type === 'add_series' || o.type === 'move_series' || o.type === 'reschedule_series' || o.type === 'update_series';

export const dateOf = (o: AgentOp) => (typeof o.args.date === 'string' ? o.args.date : '');
export const startOf = (o: AgentOp) => (typeof o.args.start === 'number' ? o.args.start : -1);

/** Nhóm các đề xuất về chuỗi lặp (tạo, dời, đổi lịch): không có một ngày cụ thể nên không xếp chung nhóm Hộp việc. */
export const SERIES_GROUP = 'Lịch lặp';
const weekdaysOf = (o: AgentOp): number[] =>
  Array.isArray(o.args.weekdays) ? [...new Set(o.args.weekdays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
/** Thứ đầu tiên của chuỗi để xếp thời khóa biểu theo thứ rồi theo giờ; việc thường xếp như cũ. */
const firstWeekday = (o: AgentOp) => (o.type === 'add_series' ? (weekdaysOf(o)[0] ?? 7) : 0);

export const INBOX_GROUP = 'Vào Hộp việc';
export const OTHER_GROUP = 'Thay đổi khác';
export const MEMORY_GROUP = 'Nhớ cho những lần sau?';

/** Nhóm theo ngày (sắp theo giờ), rồi tới Hộp việc, lịch lặp, thay đổi khác; điều cần nhớ để cuối vì là phần phụ. */
export function groupByDay(ops: readonly AgentOp[]): Array<[string, AgentOp[]]> {
  const map = new Map<string, AgentOp[]>();
  [...ops].sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || firstWeekday(a) - firstWeekday(b) || startOf(a) - startOf(b)).forEach((o) => {
    const k = o.type === 'remember' ? MEMORY_GROUP : isSeriesOp(o) ? SERIES_GROUP : dateOf(o) || (o.type === 'add_task' ? INBOX_GROUP : OTHER_GROUP);
    map.set(k, [...(map.get(k) ?? []), o]);
  });
  const rank = (k: string) => [INBOX_GROUP, SERIES_GROUP, OTHER_GROUP, MEMORY_GROUP].indexOf(k);
  return [...map.entries()].sort(([a], [b]) => rank(a) - rank(b));
}

/** Tên nhãn mới đề xuất tạo cho việc / chuỗi này (app tạo khi áp), hoặc rỗng. */
const newLabelOf = (o: AgentOp): string => (typeof o.args.new_label === 'string' ? o.args.new_label.trim() : '');

const untilOf = (o: AgentOp) => (typeof o.args.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.args.until) ? o.args.until : '');

interface Shared {
  end: string;
  label: string;
  rule: string;
}
/** Mẫu lặp, ngày kết thúc và nhãn mới giống nhau ở mọi chuỗi trong nhóm: ghi một lần ở tiêu đề thay vì lặp ở từng dòng. */
export function sharedOf(ops: readonly AgentOp[]): Shared {
  const one = (values: string[]) => (new Set(values).size === 1 ? values[0]! : '');
  return { end: one(ops.map(untilOf)), label: one(ops.map(newLabelOf)), rule: one(ops.map((o) => (o.type === 'add_series' && weekdaysOf(o).length ? seriesRuleText(o) : ''))) };
}

/** Tiêu đề nhóm: tên ngày, "Mỗi ngày · đến 28/2" khi mọi chuỗi cùng mẫu lặp, hoặc "Lịch lặp · đến 28/2". */
export function groupTitle(day: string, ops: readonly AgentOp[]): string {
  if (day !== SERIES_GROUP) return dayLabel(day);
  const { end, label, rule } = sharedOf(ops);
  return [rule ? rule.charAt(0).toUpperCase() + rule.slice(1) : SERIES_GROUP, end && `đến ${shortDate(end)}`, label && `nhãn mới “${label}”`].filter(Boolean).join(' · ');
}

export function dayName(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  return fmtDateShort(day);
}

/** "Hôm nay", "Ngày mai", "Thứ 4, 23/12". */
export function dayLabel(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const now = today();
  if (day === now) return 'Hôm nay';
  if (day === addDays(now, 1)) return 'Ngày mai';
  const w = weekday(day);
  return `${w === 6 ? 'Chủ nhật' : `Thứ ${w + 2}`}, ${fmtDate(day)}`;
}

const shortDate = (iso: string) => fmtDate(iso);
/** Mẫu lặp của đề xuất chuỗi mới: "T2, T4", "Cách tuần · T3", "Ngày 15 hằng tháng". */
export function seriesRuleText(o: AgentOp): string {
  const a = o.args;
  const monthDay = a.monthly === true && typeof a.first_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.first_date)
    ? (typeof a.month_day === 'number' ? a.month_day : Number(a.first_date.slice(8, 10)))
    : undefined;
  const interval = typeof a.every_weeks === 'number' ? a.every_weeks : 1;
  if (monthDay === undefined && interval <= 1 && weekdaysOf(o).length === 7) return 'mỗi ngày';
  if (monthDay === undefined && interval <= 1) return weekdaysOf(o).map((d) => WEEKDAY_SHORT[d]).join(', ');
  return repeatSummary({ cadence: 'weekly', weekdays: weekdaysOf(o), interval, monthDay });
}

/** " · nhắc 10′", " · nhắc đúng giờ" khi đề xuất đặt nhắc riêng; rỗng nếu theo cài đặt chung. */
export function remindText(o: AgentOp): string {
  const m = o.args.remind_before;
  if (typeof m !== 'number' || !Number.isInteger(m) || m < 0 || m > 1440) return '';
  if (m === 0) return ' · nhắc đúng giờ';
  return ` · nhắc ${m < 60 ? `${m}′` : fmtRemind(m)}`;
}

/** Việc có bản cùng tên: phần máy chủ ghi trong ngoặc sau tên (ngày giờ gốc, nhãn, hạn, ngày tạo) để nhận ra đúng việc; bỏ độ dài vì dòng đã có. */
function twinDetail(o: AgentOp, name: string): string {
  if (!peerIdsOf(o).length || !name) return '';
  const at = o.preview.indexOf(`“${name}” (`);
  if (at < 0) return '';
  const from = at + name.length + 4;
  const parts = o.preview.slice(from, o.preview.indexOf(')', from)).split(' · ');
  return parts.filter((x) => !/^\d+ phút$/.test(x)).join(' · ');
}

const iso = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

/** Dời hay đổi lịch cả chuỗi: "Đổi lịch “Yoga”" và "T2, T4 · từ 28/12 · trước là T2, T4 18:00". Rỗng nếu máy chủ không gửi đủ. */
function changedSeriesText(o: AgentOp, end: boolean, split = false): { title: string; sub: string; old: string; now: string } | null {
  const a = o.args;
  if ((o.type !== 'move_series' && o.type !== 'reschedule_series') || typeof a.title !== 'string' || !a.title || !weekdaysOf(o).length) return null;
  const move = o.type === 'move_series';
  const from = iso(move ? a.source_date : a.from_date);
  const oldRule = move
    ? iso(a.original_date) && WEEKDAY_SHORT[weekday(iso(a.original_date))]
    : Array.isArray(a.source_weekdays) ? seriesRuleText({ ...o, args: { weekdays: a.source_weekdays, every_weeks: a.source_every_weeks } }) : '';
  const oldStart = move ? a.original_start : a.source_start;
  const old = [a.source_month_day ? '' : oldRule, typeof oldStart === 'number' ? fmtClock(oldStart) : ''].filter(Boolean).join(' ');
  const now = `${seriesRuleText(o)} ${fmtClock(startOf(o))}`;
  const merged = o.preview.includes('gộp vào buổi đã có');
  const parts = [
    split && old ? '' : seriesRuleText(o),
    from && `từ ${shortDate(from)}`,
    merged ? 'gộp vào buổi đã có' : '',
    old && old !== now && !split ? `trước là ${old}` : '',
    end && untilOf(o) ? `đến ${shortDate(untilOf(o))}` : '',
    remindText(o).replace(/^ · /, '') || (a.remind_before === -1 ? 'nhắc theo cài đặt chung' : ''),
  ];
  return { title: `${move ? 'Dời' : 'Đổi lịch'} “${a.title}”`, sub: parts.filter(Boolean).join(' · '), old: old === now ? '' : old, now };
}

/** Một thay đổi trên thẻ: cũ → mới. Không có `label` khi nhìn là hiểu (giờ, độ dài); không có `old` khi giá trị cũ đã nằm ở tên. */
export interface Change {
  label?: string;
  old?: string;
  now: string;
}
export interface Changed {
  title: string;
  sub: string;
  changes: Change[];
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const clockOf = (v: unknown): string => (typeof v === 'number' ? fmtClock(v) : '');

/** Dời, sửa việc hay đổi lịch cả chuỗi: tách thành từng dòng cũ → mới. null: vẽ theo rowText. */
export function changedOf(o: AgentOp, labelName: (id: string) => string = () => '', inGroup?: Shared): Changed | null {
  const a = o.args;
  if (o.type === 'move' && typeof a.title === 'string' && iso(a.original_date) && startOf(o) >= 0) {
    const day = (d: string) => (a.original_date === dateOf(o) ? '' : `${dayName(d)} `);
    const changes: Change[] = [];
    if (a.original_date !== dateOf(o) || a.original_start !== startOf(o)) {
      changes.push({ old: `${day(iso(a.original_date))}${clockOf(a.original_start)}`.trim(), now: `${day(dateOf(o))}${clockOf(startOf(o))}` });
    }
    if (typeof a.set_duration === 'number' && typeof a.duration === 'number' && a.set_duration !== a.duration) {
      changes.push({ old: fmtDuration(a.duration), now: fmtDuration(a.set_duration) });
    }
    return changes.length ? { title: a.title, sub: [twinDetail(o, a.title), typeof a.edit_note === 'string' ? a.edit_note : ''].filter(Boolean).join(' · '), changes } : null;
  }
  if (o.type === 'move_series' || o.type === 'reschedule_series') {
    const c = changedSeriesText(o, !inGroup?.end, true);
    return c && c.old ? { title: String(a.title), sub: c.sub, changes: [{ old: c.old, now: c.now }] } : null;
  }
  const was = rec(a.original);
  if (o.type !== 'update_task' || typeof was.title !== 'string' || a.discard != null || a.clear_time === true || a.status != null) return null;
  const has = (k: string) => a[k] !== undefined && a[k] !== null;
  const remind = (v: unknown) => (typeof v !== 'number' ? 'Theo cài đặt' : v < 0 ? 'Theo cài đặt' : v === 0 ? 'Đúng giờ' : `Trước ${fmtRemind(v)}`);
  const changes: Change[] = [];
  if (has('title')) changes.push({ label: 'Tên mới', now: String(a.title) });
  if (typeof a.duration === 'number') changes.push({ label: 'Độ dài', old: typeof was.duration === 'number' ? fmtDuration(was.duration) : '', now: fmtDuration(a.duration) });
  if (has('due')) changes.push({ label: 'Hạn', old: iso(was.due) ? dayName(iso(was.due)) : 'Chưa có', now: iso(a.due) ? dayName(iso(a.due)) : 'Bỏ hạn' });
  if (typeof a.label_id === 'string') changes.push({ label: 'Nhãn', old: typeof was.label_id === 'string' ? labelName(was.label_id) : '', now: labelName(a.label_id) });
  if (typeof a.urgent === 'boolean') changes.push({ label: 'Gấp', old: a.urgent ? 'Không' : 'Có', now: a.urgent ? 'Có' : 'Không' });
  if (has('remind_before')) changes.push({ label: 'Nhắc', old: remind(was.remind_before), now: remind(a.remind_before) });
  // có gì đọc không ra thì dùng nguyên câu của máy chủ, không giấu bớt
  if (!changes.length || changes.some((c) => !c.now)) return null;
  const day = iso(was.date);
  const at = day ? `${dayLabel(day)}${clockOf(was.start) && `, ${clockOf(was.start)}`}` : '';
  return { title: was.title, sub: twinDetail(o, was.title) || at, changes };
}

/** Tên việc của mục, để nói trong câu. */
export const nameOf = (o: AgentOp): string => {
  const was = rec(o.args.original).title;
  // sửa cả chuỗi: args.title là tên mới, tên đang có chỉ nằm trong câu của máy chủ
  const name = o.type === 'update_series' ? /“(.+?)”/.exec(o.preview)?.[1] : typeof was === 'string' ? was : o.args.title;
  return typeof name === 'string' && name ? name : rowText(o).title;
};

const isAdding = (o: AgentOp) => o.type === 'add_task' || o.type === 'schedule' || o.type === 'add_series';

/** Tiêu đề thẻ nói thẳng sẽ làm gì: "Thêm 2 việc", "Dời 1 việc"; thẻ gồm nhiều kiểu thì "3 thay đổi". */
export function cardHeading(ops: readonly AgentOp[]): string {
  const n = ops.length;
  const all = (f: (o: AgentOp) => boolean) => n > 0 && ops.every(f);
  if (!n) return 'Không còn đề xuất chờ duyệt';
  if (all((o) => o.type === 'add_series')) return `Thêm ${n} lịch lặp`;
  if (all((o) => o.type === 'schedule')) return `Xếp giờ ${n} việc`;
  if (all(isAdding)) return `Thêm ${n} việc`;
  if (all((o) => o.type === 'move')) return `Dời ${n} việc`;
  if (all((o) => o.type === 'complete')) return `Đánh dấu xong ${n} việc`;
  if (all((o) => o.type === 'update_task' && o.args.discard === 'task')) return `Xóa ${n} việc`;
  if (all((o) => o.type === 'update_task' && o.args.discard === 'occurrence')) return `Bỏ ${n} buổi`;
  if (all((o) => o.type === 'update_task')) return `Sửa ${n} việc`;
  if (all((o) => isSeriesOp(o) && o.type !== 'add_series')) return `Đổi ${n} lịch lặp`;
  if (all((o) => o.type === 'remember')) return `Nhớ thêm ${n} điều`;
  if (all((o) => o.type === 'forget')) return `Quên ${n} điều`;
  return `${n} thay đổi`;
}

/** "nghỉ 1/1, 4/2 đến 10/2 (6 buổi)": nói từng khoảng ngày để người dùng thấy sai mà sửa. Năm đã có ở ngày bắt đầu, kết thúc. */
function offText(o: AgentOp, off: readonly string[]): string {
  if (!off.length || !Array.isArray(o.args.skip_dates)) return '';
  const dayMonth = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
  // chỉ nêu đợt nghỉ mà chuỗi thật sự có buổi
  const ranges = o.args.skip_dates.map((x) => String(x).split('/')).filter((r) => off.some((d) => d >= r[0]! && d <= r.at(-1)!)).map((r) => r.map(dayMonth).join(' đến '));
  return `nghỉ ${ranges.join(', ')} (${off.length} buổi)`;
}

/** Tên và dòng phụ của một mục. Khi sửa hay đánh dấu xong thì dùng nguyên câu máy chủ viết để nhận ra đúng việc. */
export function rowText(o: AgentOp, inGroup?: Shared): { title: string; sub: string } {
  const a = o.args;
  const name = typeof a.title === 'string' ? a.title : '';
  if (o.type === 'remember') {
    // sau tên là phần luật máy chủ hiểu (thứ, giờ, thời hạn)
    const rest = o.preview.replace(/^Ghi nhớ:? “[^”]*”\s*(?:—|·)?\s*/, '');
    return typeof a.text === 'string' ? { title: a.text, sub: rest === o.preview ? '' : rest } : { title: o.preview, sub: '' };
  }
  const label = newLabelOf(o) ? `nhãn mới “${newLabelOf(o)}”` : '';
  const join = (...parts: string[]) => parts.map((x) => x.replace(/^ · /, '')).filter(Boolean).join(' · ');
  if (o.type === 'add_series' && name && weekdaysOf(o).length) {
    // chuỗi bắt đầu xa hôm nay hay có buổi bị bỏ vì trùng thì nói ra: nhìn thứ và giờ không đoán được
    const first = typeof o.args.first_date === 'string' && o.args.first_date > addDays(today(), 7) ? `từ ${shortDate(o.args.first_date)}` : '';
    const off = plannedOff(o.args);
    const clashing = Array.isArray(o.args.skipped) ? o.args.skipped.length - off.length : 0;
    const skipped = join(offText(o, off), clashing ? `bỏ ${clashing} buổi trùng giờ` : '');
    return { title: name, sub: join(inGroup?.rule ? '' : seriesRuleText(o), first, untilOf(o) && !inGroup?.end ? `đến ${shortDate(untilOf(o))}` : '', skipped, remindText(o), inGroup?.label ? '' : label) };
  }
  const changed = changedSeriesText(o, !inGroup?.end);
  if (changed) return changed;
  if (!name || o.type === 'forget' || isSeriesOp(o) || o.type === 'update_task' || o.type === 'complete') return { title: o.preview, sub: '' };
  const twin = twinDetail(o, name);
  if (peerIdsOf(o).length && !twin) return { title: o.preview, sub: '' };
  const from = typeof a.original_date === 'string' ? dayName(a.original_date) : '';
  // thay đổi đi kèm chỗ mới: độ dài cũ để đối chiếu, và hạn, nhãn, tên… (máy chủ viết sẵn thành chữ)
  const old = typeof a.set_duration === 'number' && typeof a.duration === 'number' && a.set_duration !== a.duration ? `trước ${fmtDuration(a.duration)}` : '';
  const also = typeof a.edit_note === 'string' ? a.edit_note : '';
  if (o.type === 'move') return { title: name, sub: join(from ? `dời từ ${from}${typeof a.original_start === 'number' ? ` ${fmtClock(a.original_start)}` : ''}` : 'dời lịch', old, also) };
  if (twin && o.type === 'schedule') return { title: name, sub: join(twin, old, also) };
  if (o.type === 'schedule') return { title: name, sub: join(from ? `đang ở ${from}, chưa có giờ` : '', old, also) };
  // việc mới: hạn chót và việc chưa có giờ phải nói ra, nhìn ngày giờ trên thẻ không đoán được
  const timed = startOf(o) >= 0;
  const due = iso(a.due) && !afterDue(o) ? `hạn ${dayName(iso(a.due))}` : '';
  const loose = timed ? '' : join(typeof a.duration === 'number' ? fmtDuration(a.duration) : '', dateOf(o) ? 'chưa có giờ' : '');
  return { title: name, sub: join(loose, due, timed ? remindText(o) : '', label) };
}

/** Vì sao mục này để trống sẵn hay cần để ý; mỗi lý do một câu ngắn. `asking`: dòng đang có ô trống chờ người dùng tích. */
export function reasonsOf(o: AgentOp, asking = true): string[] {
  const a = o.args;
  const out: string[] = [];
  const left = o.type === 'update_task' ? /\(việc đang ở (.+), sau hạn mới\)$/.exec(o.preview)?.[1] : undefined;
  if (left) out.push(`Đang xếp ở ${left}, sau hạn mới.`);
  const due = afterDue(o);
  if (due) out.push(`Sau hạn chót ${dayName(due)}${typeof a.deadline_minute === 'number' ? ` ${fmtClock(a.deadline_minute)}` : ''}.`);
  if (breaksRule(o)) out.push(`Trái điều đã nhớ: ${breaksRule(o)}.`);
  if (conflictsOf(o).length) out.push(clashText(o));
  if (typeof a.outside_window === 'string' && a.outside_window) out.push(`Ngoài khung ${a.outside_window} bạn đã nói.`);
  if (isTwinPick(o)) out.push(`Còn ${peerIdsOf(o).length} việc hoặc buổi khác cùng tên.${asking ? ' Đúng việc này thì tích.' : ' Xem kỹ có đúng việc này không.'}`);
  if (a.incompatible_with) out.push('Trái với một luật trong cùng thẻ này.');
  if (isRuleMemory(o)) out.push('Áp cho mọi lần xếp sau.');
  if (Array.isArray(a.over_capacity) && a.over_capacity.length) out.push(`${a.over_capacity.length} ngày sẽ bận hơn 10 giờ.`);
  else if (typeof a.over_capacity === 'number') out.push(`Ngày này sẽ bận khoảng ${hoursText(a.over_capacity)}.`);
  const own = a.user_specified === true || isSeriesOp(o); // giờ người dùng tự nói thì không nhắc sớm, muộn
  if (a.off_hours === 'muộn' && !own) out.push('Giờ này khá muộn.');
  if (a.off_hours === 'sớm' && !own) out.push('Giờ này khá sớm.');
  if (typeof a.long_duration === 'number') out.push(`Dài ${hoursText(a.long_duration)}.`);
  return out;
}

/**
 * Câu báo trùng giờ của một mục. Chuỗi trùng một việc lặp thì nói rõ bao nhiêu buổi: "Trùng với Đi ngủ (22:30) ở mọi buổi."
 * Danh sách máy chủ gửi có thể bị cắt: dùng conflict_counts (số đếm đủ) khi có, không có thì nói "ít nhất".
 */
export function clashText(o: AgentOp): string {
  const clash = conflictsOf(o);
  const dated = clash.filter((c) => c.date);
  if (dated.length <= 2) return conflictText(clash);
  const full = Array.isArray(o.args.conflict_counts)
    ? o.args.conflict_counts.filter((c): c is { title: string; count: number } => Boolean(c) && typeof c.title === 'string' && Number.isInteger(c.count))
    : [];
  const byTitle = new Map<string, number>();
  if (full.length) full.forEach((c) => byTitle.set(c.title, c.count));
  else dated.forEach((c) => byTitle.set(c.title, (byTitle.get(c.title) ?? 0) + 1));
  const least = !full.length && o.args.conflicts_all === true ? 'ít nhất ' : '';
  const all = o.type === 'add_series' ? newSeriesDates(o.args).length - plannedOff(o.args).length : 0;
  const top = [...byTitle].sort((x, y) => y[1] - x[1]);
  if (top.length === 1) {
    const [title, n] = top[0]!;
    const times = new Set(dated.map((c) => c.time?.split('–')[0] ?? ''));
    const at = times.size === 1 && [...times][0] ? ` (${[...times][0]})` : '';
    const often = least || !all || all >= MAX_SESSIONS || n > all ? `${least}${n} buổi` : n === all ? 'mọi buổi' : `${n} trong ${all} buổi`;
    return `Trùng với ${title}${at} ở ${often}.`;
  }
  const named = top.slice(0, 2).map(([t, n]) => `${t} (${least}${n} buổi)`).join(', ') + (top.length > 2 ? `, và ${top.length - 2} việc khác` : '');
  return `Trùng giờ với ${named}.`;
}

/** Lý do trùng gọn cho ô chọn giờ: "Trùng Họp nhóm"; chuỗi hay nhiều việc thì nguyên câu. */
export function clashShort(o: AgentOp): string {
  const clash = conflictsOf(o);
  return new Set(clash.map((c) => c.title)).size === 1 && !clash.some((c) => c.date) ? `Trùng ${clash[0]!.title}` : clashText(o).replace(/\.$/, '');
}

/** Màu nhãn của việc trong mục, để dấu tích cùng màu với việc đó ở mọi trang; không có nhãn thì màu nhấn. */
export function labelColor(data: Pick<AppData, 'labels' | 'tasks' | 'taskSeries'>, o: AgentOp): string {
  const a = o.args;
  const sid = a.series_id ?? a.source_series_id;
  const id = rec(a.edits).label_id ?? a.label_id ?? data.tasks.find((t) => t.id === a.task_id)?.labelId ?? data.taskSeries?.find((s) => s.id === sid)?.labelId;
  return data.labels.find((l) => l.id === id)?.color ?? 'var(--acc)';
}

/** Nút đồng ý dù trùng giờ, đúng với việc mục này làm. */
export const keepLabel = (o: AgentOp): string => (startOf(o) < 0 ? 'Vẫn đổi' : `Vẫn để ${fmtClock(startOf(o))}`);

/** Thẻ chỉ còn một mục và mục đó trùng giờ: thẻ là một câu hỏi, mỗi nút là một câu trả lời, không cần nút duyệt. */
export function soloClash(p: Proposal): AgentOp | undefined {
  const live = p.ops.filter((o) => !goneReason(p, o));
  return p.state === 'pending' && live.length === 1 && openClashes(p).includes(live[0]!) ? live[0] : undefined;
}

/** Câu hỏi và chữ trên các nút của thẻ một mục trùng giờ. */
export function clashQuestion(o: AgentOp, free: boolean): { ask: string; move: (at: number) => string; keep: string; drop: string } {
  const at = clockOf(startOf(o));
  if (isAdding(o)) return { ask: free ? 'Bạn muốn thêm lúc nào?' : 'Bạn vẫn muốn thêm chứ?', move: (s) => `Thêm lúc ${fmtClock(s)}`, keep: `Vẫn thêm lúc ${at}`, drop: 'Không thêm' };
  if (startOf(o) < 0) return { ask: free ? 'Bạn muốn làm thế nào?' : 'Bạn vẫn muốn đổi chứ?', move: (s) => `Dời sang ${fmtClock(s)}`, keep: 'Vẫn đổi', drop: 'Không đổi' };
  return { ask: free ? 'Bạn muốn dời sang lúc nào?' : 'Bạn vẫn muốn dời chứ?', move: (s) => `Dời sang ${fmtClock(s)}`, keep: `Vẫn dời sang ${at}`, drop: 'Không dời' };
}

/** Tên thẻ một mục trùng giờ: "Đọc sách trùng giờ với Đi ngủ"; trùng nhiều việc thì không kể tên. */
export function clashHeading(o: AgentOp): string {
  const names = new Set(conflictsOf(o).map((c) => c.title));
  return names.size === 1 ? `${nameOf(o)} trùng giờ với ${[...names][0]}` : `${nameOf(o)} bị trùng giờ`;
}

/** "việc" khi mọi mục đều là việc, thẻ lẫn nhiều kiểu thì "mục". */
export const nounOf = (ops: readonly AgentOp[]): string => (cardHeading(ops).endsWith(' việc') ? 'việc' : 'mục');

/** Mục có cảnh báo hoặc phải tự tích: không được giấu sau "Xem N việc còn lại". */
export const needsLook = (o: AgentOp): boolean => o.type !== 'remember' && (needsOptIn(o) || reasonsOf(o).length > 0);

const LONG_CARD = 7;
/** Thẻ dài: mục cần người dùng chọn lên đầu, hiện thêm vài mục, còn lại thu gọn. Điều cần nhớ luôn hiện. */
export function foldRows(ops: readonly AgentOp[], pinned: (o: AgentOp) => boolean): { top: AgentOp[]; shown: AgentOp[]; hidden: AgentOp[] } {
  if (ops.length < LONG_CARD) return { top: [], shown: [...ops], hidden: [] };
  const top = groupByDay(ops.filter((o) => o.type !== 'remember' && pinned(o))).flatMap(([, x]) => x);
  const rest = groupByDay(ops.filter((o) => !top.includes(o) && o.type !== 'remember')).flatMap(([, x]) => x);
  const room = Math.max(3, 4 - top.length);
  const cut = rest.length - room > 1 ? room : rest.length; // giấu đúng một mục thì không gọn hơn
  return { top, shown: [...rest.slice(0, cut), ...ops.filter((o) => o.type === 'remember')], hidden: rest.slice(cut) };
}

/** Mục trùng giờ người dùng chưa quyết. */
export const openClashes = (p: Proposal): AgentOp[] => p.ops.filter((o) => conflictsOf(o).length > 0 && !goneReason(p, o) && !p.settled?.includes(o.id));

/** Chữ thay cho dòng phụ khi mục bị bỏ tích. */
export const leftText = (o: AgentOp): string => (o.type === 'add_task' || o.type === 'add_series' || o.type === 'schedule' ? 'Không thêm' : 'Giữ nguyên');

/** "Trùng giờ với Họp nhóm 10:00–11:00" hoặc, với chuỗi lặp, "Trùng 3 buổi: T2 30/11 Họp phụ huynh, …". */
export function conflictText(clash: Conflict[]): string {
  const dated = clash.filter((c) => c.date);
  if (!dated.length) return `Trùng giờ với ${clash.map((c) => `${c.title}${c.time ? ` ${c.time}` : ''}`).join(', ')}.`;
  const days = [...new Set(dated.map((c) => c.date!))];
  if (dated.length <= 2) return `Trùng ${days.length} buổi: ${dated.map((c) => `${dayName(c.date!)} ${c.title}`).join(', ')}.`;
  // nhiều buổi thường trùng cùng một việc lặp (Thức dậy mỗi sáng): gom theo tên thay vì kể từng ngày
  const byTitle = new Map<string, number>();
  dated.forEach((c) => byTitle.set(c.title, (byTitle.get(c.title) ?? 0) + 1));
  const top = [...byTitle].sort((x, y) => y[1] - x[1]);
  const named = top.slice(0, 2).map(([t, n]) => `${t} (${n} buổi)`).join(', ') + (top.length > 2 ? `, và ${top.length - 2} việc khác` : '');
  return `Trùng giờ với ${named}.`;
}

export const STALE_NOTE = 'Lịch vừa thay đổi, mình sẽ kiểm lại khi bạn duyệt.';

/** Nhãn nút duyệt nói rõ số mục; chưa tích mục nào thì nút tắt và nói cần làm gì trước. */
export const approveLabel = (chosen: number, total = 0, noun = 'mục'): string =>
  chosen ? (total === 1 ? 'Duyệt' : `Duyệt ${chosen} ${noun}`) : 'Tích mục muốn duyệt';

/** Tóm tắt sau khi duyệt: "Đã thêm 3 việc vào lịch", "Đã nhớ thêm 1 điều", những mục không thêm kèm lý do. */
export function resultSummary(p: Proposal): { heading: string; lines: string[]; day: string } {
  const ok = (p.results ?? []).filter((r) => r.ok).map((r) => r.op);
  const plan = ok.filter((o) => !isMemoryOp(o));
  const memory = ok.filter(isMemoryOp);
  const added = plan.filter((o) => o.type === 'schedule' || o.type === 'add_series' || (o.type === 'add_task' && startOf(o) >= 0));
  const boxed = plan.filter((o) => o.type === 'add_task' && !dateOf(o));
  const moved = plan.filter((o) => o.type === 'move');
  const remembered = memory.length ? (memory.every((o) => o.type === 'remember') ? `Đã nhớ thêm ${memory.length} điều` : `Đã đổi ${memory.length} điều ghi nhớ`) : '';
  const heading = !ok.length ? 'Chưa thay đổi được gì'
    : !plan.length ? remembered
      : plan.every((o) => o.type === 'add_series') ? `Đã thêm ${plan.length} lịch lặp`
      : added.length === plan.length ? `Đã thêm ${plan.length} việc vào lịch`
        : boxed.length === plan.length ? `Đã thêm ${plan.length} việc vào Hộp việc`
          : plan.every((o) => o.type === 'add_task' || added.includes(o)) ? `Đã thêm ${plan.length} việc`
          : moved.length === plan.length ? `Đã dời ${plan.length} việc`
            : `Đã làm ${plan.length} thay đổi`;
  // thẻ một mục có giờ: nói luôn việc gì, lúc nào, để người vừa chọn giờ thấy đúng giờ mình chọn
  const one = p.ops.length === 1 && plan.length === 1 && startOf(plan[0]!) >= 0 && plan[0]!.type !== 'update_task' ? plan[0]! : undefined;
  if (one) {
    const when = isSeriesOp(one) ? seriesRuleText(one) : dayLabel(dateOf(one));
    return {
      heading: `Đã ${isAdding(one) ? 'thêm' : one.type === 'reschedule_series' ? 'đổi lịch' : 'dời'} “${nameOf(one)}”`,
      lines: [`${when ? `${when.charAt(0).toUpperCase()}${when.slice(1)} lúc` : 'Lúc'} ${fmtClock(startOf(one))}.`],
      day: dateOf(one) || (typeof one.args.first_date === 'string' ? one.args.first_date : ''),
    };
  }
  const lines = plan.length && remembered ? [`${remembered}.`] : [];
  for (const r of p.results ?? []) if (!r.ok) lines.push(`Chưa làm được “${rowText(r.op).title}”: ${r.reason ?? ''}.`);
  const done = new Set((p.results ?? []).map((r) => r.op.id));
  const byHand = p.ops.filter((o) => !done.has(o.id) && goneReason(p, o) === ALREADY_DONE).map((o) => `“${rowText(o).title}”`);
  if (byHand.length) lines.push(`Đã xong từ trước: ${byHand.slice(0, 3).join(', ')}${byHand.length > 3 ? ` và ${byHand.length - 3} mục khác` : ''}.`);
  const left = p.ops.filter((o) => !done.has(o.id) && !goneReason(p, o)).map((o) => `“${rowText(o).title}”`);
  if (left.length) lines.push(`Không chọn: ${left.slice(0, 3).join(', ')}${left.length > 3 ? ` và ${left.length - 3} mục khác` : ''}.`);
  return { heading, lines, day: plan.map((o) => dateOf(o) || (typeof o.args.first_date === 'string' ? o.args.first_date : '')).filter(Boolean).sort()[0] ?? '' };
}

/** Mục có cảnh báo về chỗ xếp (sau hạn chót, trái điều đã nhớ, trùng giờ): người dùng phải xem và tích riêng từng mục. */
const hasSlotWarning = (o: AgentOp) => Boolean(afterDue(o) || breaksRule(o) || conflictsOf(o).length);
/**
 * Mục ô "Chọn mọi đề xuất" của một nhóm chọn được: mọi mục còn duyệt được trừ mục cần kiểm tra giờ hoặc ý định riêng. Mục xóa, dừng hay
 * nghỉ chuỗi vẫn để trống sẵn, nhưng tích ô nhóm là một lần đồng ý chủ động cho cả nhóm người dùng vừa yêu cầu.
 */
export const groupPickable = (p: Proposal, ops: readonly AgentOp[]) => ops.filter((o) => !goneReason(p, o) && !hasSlotWarning(o)
  && !o.args.outside_window && !(o.args.off_hours && !o.args.user_specified));
