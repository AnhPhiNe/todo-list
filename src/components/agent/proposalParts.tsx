import type { AgentOp } from '../../lib/agentClient';
import { fmtRemind } from '../../lib/reminders';
import { WEEKDAY_SHORT, addDays, fmtClock, fmtDate, fmtDateShort, fmtDuration, today, weekday } from '../../lib/time';
import { MAX_SESSIONS, newSeriesDates } from '../../lib/seriesOp';
import { repeatSummary } from '../../store/repeat';
import type { Msg, Proposal } from '../../store/assistant';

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

/** Ngày kết thúc và nhãn mới giống nhau ở mọi chuỗi trong nhóm: ghi một lần ở tiêu đề thay vì lặp ở từng dòng. */
export function sharedOf(ops: readonly AgentOp[]): { end: string; label: string } {
  const one = (values: string[]) => (new Set(values).size === 1 ? values[0]! : '');
  return { end: one(ops.map(untilOf)), label: one(ops.map(newLabelOf)) };
}

/** Tiêu đề nhóm: tên ngày, hoặc "Lịch lặp · đến 28/2". */
export function groupTitle(day: string, ops: readonly AgentOp[]): string {
  if (day !== SERIES_GROUP) return dayLabel(day);
  const { end, label } = sharedOf(ops);
  return [SERIES_GROUP, end && `đến ${shortDate(end)}`, label && `nhãn mới “${label}”`].filter(Boolean).join(' · ');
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
function changedSeriesText(o: AgentOp, end: boolean): { title: string; sub: string } | null {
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
    seriesRuleText(o),
    from && `từ ${shortDate(from)}`,
    merged ? 'gộp vào buổi đã có' : '',
    old && old !== now ? `trước là ${old}` : '',
    end && untilOf(o) ? `đến ${shortDate(untilOf(o))}` : '',
    remindText(o).replace(/^ · /, '') || (a.remind_before === -1 ? 'nhắc theo cài đặt chung' : ''),
  ];
  return { title: `${move ? 'Dời' : 'Đổi lịch'} “${a.title}”`, sub: parts.filter(Boolean).join(' · ') };
}

/** Tên và dòng phụ của một mục. Khi sửa hay đánh dấu xong thì dùng nguyên câu máy chủ viết để nhận ra đúng việc. */
export function rowText(o: AgentOp, inGroup?: { end: string; label: string }): { title: string; sub: string } {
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
    const skipped = Array.isArray(o.args.skipped) && o.args.skipped.length ? `bỏ ${o.args.skipped.length} buổi trùng giờ` : '';
    return { title: name, sub: join(seriesRuleText(o), first, untilOf(o) && !inGroup?.end ? `đến ${shortDate(untilOf(o))}` : '', skipped, remindText(o), inGroup?.label ? '' : label) };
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
 * Câu báo trùng giờ của một mục. Chuỗi trùng một việc lặp thì nói rõ bao nhiêu buổi: "Trùng với Đi ngủ (22:30) ở cả 84 buổi."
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
  const all = o.type === 'add_series' ? newSeriesDates(o.args).length : 0;
  const top = [...byTitle].sort((x, y) => y[1] - x[1]);
  if (top.length === 1) {
    const [title, n] = top[0]!;
    const times = new Set(dated.map((c) => c.time?.split('–')[0] ?? ''));
    const at = times.size === 1 && [...times][0] ? ` (${[...times][0]})` : '';
    const often = least || !all || all >= MAX_SESSIONS || n > all ? `${least}${n} buổi` : n === all ? `cả ${n} buổi` : `${n} trong ${all} buổi`;
    return `Trùng với ${title}${at} ở ${often}.`;
  }
  const named = top.slice(0, 2).map(([t, n]) => `${t} (${least}${n} buổi)`).join(', ') + (top.length > 2 ? `, và ${top.length - 2} việc khác` : '');
  return `Trùng giờ với ${named}.`;
}

/** Nút đồng ý dù trùng giờ, đúng với việc mục này làm. */
export const keepLabel = (o: AgentOp): string =>
  o.type === 'move_series' ? 'Vẫn dời'
    : (isSeriesOp(o) && o.type !== 'add_series') || startOf(o) < 0 ? 'Vẫn đổi'
      : `Giữ ${fmtClock(startOf(o))}`;

/** Mục trùng giờ người dùng chưa quyết: đứng riêng ở đầu thẻ. */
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

export const STALE_NOTE = 'Lịch đã đổi từ lúc Trợ lý đọc. Mình sẽ kiểm lại từng mục khi bạn duyệt.';
export const NEWER_PROPOSAL_NOTE = 'Có đề xuất mới hơn ở bên dưới.';

/** Thẻ còn chờ duyệt mà sau nó trong cuộc trò chuyện đã có thẻ đề xuất mới (thường gồm cả các mục của thẻ này). */
export function hasNewerProposal(msgs: readonly Msg[], m: Msg): boolean {
  return m.proposal?.state === 'pending' && msgs.some((x) => x.id > m.id && x.proposal);
}

/** Nhãn nút duyệt nói rõ số mục; chưa tích mục nào thì nút tắt và nói cần làm gì trước. */
export const approveLabel = (chosen: number, clashes = 0): string =>
  chosen ? `Duyệt ${chosen} mục` : clashes ? 'Xử lý mục trùng' : 'Tích mục muốn duyệt';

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
  const lines = plan.length && remembered ? [`${remembered}.`] : [];
  for (const r of p.results ?? []) if (!r.ok) lines.push(`Chưa làm được “${rowText(r.op).title}”: ${r.reason ?? ''}.`);
  const done = new Set((p.results ?? []).map((r) => r.op.id));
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
