import { createContext, useContext, type ReactNode } from 'react';
import { dayAt } from '../../lib/sky';
import { useClock } from '../../lib/useClock';
import type { AgentOp } from '../../lib/agentClient';
import { fmtRemind } from '../../lib/reminders';
import { WEEKDAY_SHORT, fmtDate, fmtDateShort, fromIso, weekday } from '../../lib/time';
import { fold } from '../../lib/quickadd';
import { nextLabelColor } from '../../store/labelColors';
import { repeatSummary } from '../../store/repeat';
import type { Msg, Proposal } from '../../store/assistant';
import { friendlyError, isConnectionError, retryAgent } from './agentErrors';

/** Phần hiển thị đề xuất dùng chung cho Trợ lý desktop và mobile; mỗi bản chỉ khác cách trình bày. */

/** Hạn chót nếu đề xuất này xếp việc sau hạn (máy chủ gắn cờ after_due). */
export const afterDue = (o: AgentOp): string => (typeof o.args.after_due === 'string' ? o.args.after_due : '');
/** Điều đã nhớ mà đề xuất này trái (máy chủ gắn cờ breaks_rule khi người dùng chủ động chọn giờ đó). */
export const breaksRule = (o: AgentOp): string => (typeof o.args.breaks_rule === 'string' ? o.args.breaks_rule : '');
export interface Conflict {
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
export const peerIdsOf = (o: AgentOp): string[] =>
  Array.isArray(o.args.peer_ids) ? o.args.peer_ids.filter((x): x is string => typeof x === 'string') : [];
/** Việc khác tên mà lời người dùng khớp ngang việc được chọn (máy chủ gắn also_matches). */
export const alsoMatchesOf = (o: AgentOp): string[] =>
  Array.isArray(o.args.also_matches)
    ? o.args.also_matches.flatMap((m) => (m && typeof m === 'object' && typeof (m as { title?: unknown }).title === 'string' ? [(m as { title: string }).title] : []))
    : [];
/** Người dùng không gọi tên việc này (máy chủ gắn unnamed): Trợ lý chọn theo ngữ cảnh. */
export const isUnnamed = (o: AgentOp) => o.args.unnamed === true;
/** Lời người dùng có vẻ khác đề xuất (máy chủ gắn recheck, đọc câu có thể sai nên chỉ nhắc): lý do ngắn, rỗng nếu không có. */
export const recheckOf = (o: AgentOp): string => (typeof o.args.recheck === 'string' ? o.args.recheck : '');
/** Điều cần nhớ là luật giờ / ngày nghỉ: tự áp lên mọi lần xếp sau này. */
export const isRuleMemory = (o: AgentOp) => o.type === 'remember' && Boolean(o.args.rule);

/**
 * Đề xuất cần người dùng tự tích: xóa (một việc, một buổi, dừng cả chuỗi hay nghỉ các buổi trong khoảng ngày), sau hạn chót,
 * trái điều đã nhớ, trùng giờ, luật mới cần nhớ, đánh dấu xong hay xóa một trong các việc cùng tên, hoặc việc mà lời người
 * dùng cũng khớp với việc khác.
 * Xóa nhiều chuỗi một lần vẫn chỉ cần một chạm nhờ ô "Chọn mọi đề xuất" của nhóm Lịch lặp (xem `groupPickable`).
 */
export const needsOptIn = (o: AgentOp) => Boolean(
  (['schedule', 'move', 'add_task'].includes(o.type) && o.args.off_hours && !o.args.user_specified) ||
  o.args.incompatible_with ||
  (o.type === 'update_task' && (o.args.clear_time === true || o.args.discard != null))
    || (o.type === 'update_series' && (o.args.stop === true || o.args.skip_dates != null))
    || afterDue(o) || breaksRule(o) || conflictsOf(o).length
    || isRuleMemory(o)
    || ((o.type === 'complete' || (o.type === 'update_task' && o.args.discard != null)) && peerIdsOf(o).length > 0)
    || alsoMatchesOf(o).length > 0 || isUnnamed(o) || Boolean(recheckOf(o)),
);
/** Lý do mục không còn duyệt được (thẻ mới thay, Trợ lý rút lại, đã áp ở thẻ khác); rỗng nếu vẫn duyệt được. */
export const goneReason = (p: Proposal, o: AgentOp): string => p.superseded?.[o.id] ?? '';
/** Các mục được tích sẵn khi thẻ hiện ra: không gồm mục cần tự tích hay đã bị thay. */
export const initialChoice = (p: Proposal): Set<string> => new Set(p.ops.filter((o) => !needsOptIn(o) && !goneReason(p, o)).map((o) => o.id));

/** Cảnh báo không cần bỏ tích: ngày quá tải, giờ ngoài khung thường, thời lượng dài. */
function warnings(o: AgentOp): string[] {
  const a = o.args;
  const out: string[] = [];
  if (Array.isArray(a.over_capacity) ? a.over_capacity.length : typeof a.over_capacity === 'number') out.push('ngày quá tải');
  // giờ người dùng tự nói (lịch dạy 7:00) thì không cần nhắc "khá sớm"
  const own = a.user_specified === true || o.type === 'add_series';
  if (a.off_hours === 'muộn' && !own) out.push('khá muộn');
  if (a.off_hours === 'sớm' && !own) out.push('khá sớm');
  if (typeof a.long_duration === 'number') out.push(`dài ${hoursText(a.long_duration)}`);
  return out;
}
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

/** Từ 4 đề xuất trở lên thì nhóm theo ngày (sắp theo giờ) để dễ duyệt cả ngày một lúc. */
export function groupByDay(ops: AgentOp[]): Array<[string, AgentOp[]]> {
  if (ops.length < 4) return [['', ops]];
  const map = new Map<string, AgentOp[]>();
  [...ops].sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || firstWeekday(a) - firstWeekday(b) || startOf(a) - startOf(b)).forEach((o) => {
    const k = isMemoryOp(o) ? 'Ghi nhớ' : isSeriesOp(o) ? SERIES_GROUP : dateOf(o) || 'Hộp việc';
    map.set(k, [...(map.get(k) ?? []), o]);
  });
  // điều cần nhớ để cuối (nhóm "Ghi nhớ" đã nói rõ loại, nên dòng nhớ không cần thẻ "ghi nhớ"): người dùng duyệt lịch trước, phần ghi nhớ là phụ
  return [...map.entries()].sort(([a], [b]) => Number(a === 'Ghi nhớ') - Number(b === 'Ghi nhớ'));
}

/** Tên nhãn mới đề xuất tạo cho việc / chuỗi này (app tạo khi áp), hoặc rỗng. */
export const newLabelOf = (o: AgentOp): string => (typeof o.args.new_label === 'string' ? o.args.new_label.trim() : '');
const newLabelText = (name: string) => (name ? ` · nhãn mới “${name}”` : '');

const untilOf = (o: AgentOp) => (typeof o.args.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.args.until) ? o.args.until : '');

/** Tiêu đề nhóm: tên ngày, hoặc với nhóm chuỗi lặp thì kèm ngày kết thúc chung một lần thay vì lặp ở mọi dòng. */
export function groupTitle(day: string, ops: AgentOp[]): string {
  if (day !== SERIES_GROUP) return dayName(day);
  const ends = new Set(ops.map(untilOf));
  const [end] = [...ends];
  const names = new Set(ops.map(newLabelOf));
  const [name] = [...names];
  return (ends.size === 1 && end ? `${SERIES_GROUP} · đến ${shortDate(end)}` : SERIES_GROUP) + (names.size === 1 ? newLabelText(name) : '');
}

export function dayName(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  return fmtDateShort(day);
}

const shortDate = (iso: string) => fmtDate(iso);
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const VERB: Record<AgentOp['type'], string> = {
  schedule: 'Xếp',
  move: 'Dời',
  add_task: 'Thêm',
  complete: 'Xong',
  update_task: 'Sửa',
  add_series: 'Tạo chuỗi',
  move_series: 'Dời chuỗi',
  reschedule_series: 'Đổi lịch chuỗi',
  update_series: 'Sửa chuỗi',
  remember: 'Nhớ',
  forget: 'Quên',
};

/** Mẫu lặp của đề xuất chuỗi mới: "T2, T4", "Cách tuần · T3", "Ngày 15 hằng tháng". */
export function seriesRuleText(o: AgentOp): string {
  const a = o.args;
  const monthDay = a.monthly === true && typeof a.first_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.first_date)
    ? (typeof a.month_day === 'number' ? a.month_day : Number(a.first_date.slice(8, 10)))
    : undefined;
  const interval = typeof a.every_weeks === 'number' ? a.every_weeks : 1;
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

/** " (T3 24/11, chưa có giờ)" khi xếp giờ cho việc đã có ngày (máy chủ ghi `original_date`), để nhận ra đúng việc; rỗng nếu không. */
export function originalDayText(o: AgentOp): string {
  const d = o.type === 'schedule' && typeof o.args.original_date === 'string' ? o.args.original_date : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? ` (${dayName(d)}, chưa có giờ)` : '';
}

/** Dòng gọn trong nhóm theo ngày: ngày đã ở tiêu đề nhóm nên chỉ còn giờ, động từ và tên việc. */
export function CompactLine({ o, inGroup = false }: { o: AgentOp; inGroup?: boolean }) {
  // chuỗi mới: giờ ở trên, dưới là tên kèm các thứ lặp (T2, T4), giống một dòng thời khóa biểu
  if (o.type === 'add_series' && startOf(o) >= 0 && typeof o.args.title === 'string' && weekdaysOf(o).length) {
    const start = startOf(o);
    const dur = typeof o.args.duration === 'number' ? o.args.duration : 0;
    return (
      <span className="cl">
        <b>
          {clock(start)}
          <span>–{clock(start + dur)}</span>
        </b>
        <span>
          {o.args.title}{' '}
          <i className="rep">
            · {seriesRuleText(o)}
            {/* trong nhóm, ngày kết thúc chung đã ở tiêu đề nhóm (xem groupTitle) */}
            {!inGroup && untilOf(o) ? ` · đến ${shortDate(untilOf(o))}` : ''}
            {remindText(o)}
            {/* trong nhóm, nhãn mới chung cũng ghi ở tiêu đề nhóm */}
            {!inGroup && newLabelText(newLabelOf(o))}
          </i>
        </span>
      </span>
    );
  }
  if (isMemoryOp(o) || isSeriesOp(o)) {
    return (
      <span className="cl">
        <span>{o.preview}</span>
      </span>
    );
  }
  const start = startOf(o);
  const dur = typeof o.args.duration === 'number' ? o.args.duration : 0;
  // dời, sửa, đánh dấu xong, hay chọn một trong các việc cùng tên: câu preview của máy chủ ghi tên việc kèm ngày giờ gốc
  // (và thời lượng, nhãn, hạn khi có việc cùng tên) để người duyệt nhận ra đúng việc
  const usesPreview = o.type === 'move' || o.type === 'update_task' || o.type === 'complete' || peerIdsOf(o).length > 0;
  const label = usesPreview ? o.preview : typeof o.args.title === 'string' ? o.args.title + originalDayText(o) : o.preview;
  return (
    <span className="cl">
      <b>
        {start >= 0 ? (
          <>
            {clock(start)}
            <span>–{clock(start + dur)}</span>
          </>
        ) : (
          o.type === 'add_task' ? 'Chưa xếp giờ' : '—'
        )}
      </b>
      <span>
        {o.type !== 'schedule' && !usesPreview && <i>{VERB[o.type]} </i>}
        {label}
        {o.type === 'add_task' && (remindText(o) || newLabelOf(o)) && <i className="rep">{start >= 0 && remindText(o)}{newLabelText(newLabelOf(o))}</i>}
      </span>
    </span>
  );
}

/** Thẻ đề xuất đổi theo trời như đom đóm: trời sáng là tờ giấy kem, trời tối (khoảng 18h45 đến 6h30) là thẻ xanh đêm để không chói giữa khung tối. */
/** Trang Trợ lý toàn màn hình nằm trên lớp kính tối như các trang khác nên luôn dùng tông tối; khung trượt và điện thoại vẫn theo trời. */
export const CardToneOverride = createContext<'light' | 'dark' | null>(null);

export function useCardTone(): 'light' | 'dark' {
  const forced = useContext(CardToneOverride);
  const { now } = useClock();
  return forced ?? (dayAt(now) < 0.5 ? 'dark' : 'light');
}

/** Màu nhãn của một đề xuất: nhãn ghi trong đề xuất, hoặc nhãn của việc có sẵn. Việc mới không ghi nhãn được lưu là
 *  Cá nhân (giống máy chủ và các chỗ tạo việc khác), nên tô màu Cá nhân. Ghi nhớ không có nhãn. */
export function opLabelColor(o: AgentOp, tasks: readonly { id: string; labelId: string }[], labels: readonly { id: string; color: string; name?: string }[]): string | null {
  if (isMemoryOp(o)) return null;
  const a = o.args;
  // nhãn mới: màu của nhãn cùng tên nếu đã có, không thì màu app sẽ chọn cho nhãn mới
  const fresh = newLabelOf(o);
  if (fresh) return labels.find((l) => l.name !== undefined && fold(l.name.trim()) === fold(fresh))?.color ?? nextLabelColor(labels);
  const direct = typeof a.labelId === 'string' ? a.labelId : typeof a.label_id === 'string' ? a.label_id : '';
  const taskId = typeof a.task_id === 'string' ? a.task_id : '';
  const lid = direct || tasks.find((t) => t.id === taskId)?.labelId || '';
  const color = labels.find((l) => l.id === lid)?.color;
  if (color) return color;
  // việc mới với nhãn trống hoặc nhãn không có thật đều được lưu là Cá nhân (xem agentOps)
  return o.type === 'add_task' || o.type === 'add_series' ? (labels.find((l) => l.id === 'canhan')?.color ?? null) : null;
}

/** Vạch màu nhãn bên trái và phần chữ của một dòng đề xuất (giờ trên, tên dưới, thẻ cảnh báo cuối). Việc không có nhãn dùng vạch xám nhạt. */
export function ProposalRowBody({ o, color, children }: { o: AgentOp; color: string | null; children: ReactNode }) {
  return (
    <>
      <i className={'pbar' + (isMemoryOp(o) ? ' mem' : '')} style={color ? { background: color } : undefined} aria-hidden="true" />
      <span className="pbody">
        {children}
        <ProposalTags o={o} />
      </span>
    </>
  );
}

/** Thẻ nhỏ cuối dòng: sau hạn, trái điều đã nhớ, trùng giờ (cần tự tích), cảnh báo, hoặc loại thao tác. */
export function ProposalTags({ o }: { o: AgentOp }) {
  const due = afterDue(o);
  const broke = breaksRule(o);
  const clash = conflictsOf(o);
  const warn = warnings(o);
  const kindTag = o.type === 'move' ? 'dời lịch' : o.type === 'forget' ? 'quên'
    : o.type === 'update_series' && o.args.stop === true ? 'dừng lặp' : o.type === 'update_series' && o.args.skip_dates != null ? 'nghỉ' : '';
  const also = alsoMatchesOf(o);
  const recheck = recheckOf(o);
  const optIn = Boolean(due || broke || clash.length || also.length || isUnnamed(o) || recheck);
  if (!optIn && !warn.length && !kindTag) return null;
  const clashDays = new Set(clash.map((c) => c.date).filter(Boolean)).size;
  return (
    <span className="tags">
      {due && <em className="late">sau hạn {dayName(due)}{typeof o.args.deadline_minute === 'number' && ' ' + clock(o.args.deadline_minute)}</em>}
      {broke && (
        <em className="late" title={`Đã nhớ: ${broke}`}>
          trái điều đã nhớ
        </em>
      )}
      {clash.length > 0 && <em className="late">{clashDays > 0 ? `trùng ${clashDays} buổi` : 'trùng giờ'}</em>}
      {(also.length > 0 || isUnnamed(o)) && <em className="late">chưa rõ việc nào</em>}
      {recheck && !also.length && !isUnnamed(o) && <em className="late">kiểm tra lại</em>}
      {warn.map((w) => (
        <em key={w}>{w}</em>
      ))}
      {!optIn && !warn.length && kindTag && <em>{kindTag}</em>}
    </span>
  );
}

/** Dòng giải thích dưới đề xuất (cho bàn phím và cảm ứng, không chỉ tooltip): vì sao cần tự tích, và cảnh báo nhẹ. */
export function RuleNote({ o }: { o: AgentOp }) {
  const broke = breaksRule(o);
  const due = afterDue(o);
  const clash = conflictsOf(o);
  const a = o.args;
  const overDays = Array.isArray(a.over_capacity) ? a.over_capacity.length : 0;
  const notes: string[] = [];
  if (overDays) notes.push(`${overDays} ngày sẽ bận hơn 10 giờ.`);
  else if (typeof a.over_capacity === 'number') notes.push(`Ngày này sẽ bận khoảng ${hoursText(a.over_capacity)}.`);
  if (o.args.incompatible_with) notes.push('Mục này trái với một luật đang chờ duyệt trong cùng lượt.');
  const also = alsoMatchesOf(o);
  const checks: string[] = [];
  if (also.length) checks.push(`Lời bạn cũng khớp ${also.map((t) => `“${t}”`).join(', ')}: tích nếu đúng việc này.`);
  else if (isUnnamed(o)) checks.push('Bạn chưa gọi tên việc này: tích nếu đúng việc.');
  const recheck = recheckOf(o);
  if (recheck) checks.push(`Kiểm tra lại: ${recheck} Tích nếu đề xuất vẫn đúng ý bạn.`);
  if (isRuleMemory(o)) checks.push('Luật này tự áp cho mọi lần xếp sau: xem khoảng giờ bị chặn rồi tích.');
  if ((o.type === 'complete' || o.args.discard != null) && peerIdsOf(o).length) checks.push('Có việc cùng tên: xem ngày giờ, thời lượng rồi tích.');
  if (!broke && !due && !clash.length && !notes.length && !checks.length) return null;
  return (
    <>
      {checks.map((c) => (
        <small key={c} className="rule-note">{c}</small>
      ))}
      {due && <small className="rule-note">{AFTER_DUE_NOTE}</small>}
      {broke && <small className="rule-note">Trái điều đã nhớ: {broke}</small>}
      {clash.length > 0 && <small className="rule-note">{conflictText(clash)}</small>}
      {notes.length > 0 && <small className="warn-note">{notes.join(' ')}</small>}
    </>
  );
}

export const AFTER_DUE_NOTE = 'Giờ này nằm sau hạn chót, tích nếu bạn vẫn muốn xếp vào đây.';

/** "Trùng giờ với Họp nhóm 10:00–11:00" hoặc, với chuỗi lặp, "Trùng 3 buổi: T2 30/11 Họp phụ huynh, …". */
export function conflictText(clash: Conflict[]): string {
  const dated = clash.filter((c) => c.date);
  if (!dated.length) return `Trùng giờ với ${clash.map((c) => `${c.title}${c.time ? ` ${c.time}` : ''}`).join(', ')}. Tích nếu bạn vẫn muốn.`;
  const days = [...new Set(dated.map((c) => c.date!))];
  if (dated.length <= 2) return `Trùng ${days.length} buổi: ${dated.map((c) => `${dayName(c.date!)} ${c.title}`).join(', ')}. Tích nếu bạn vẫn muốn.`;
  // nhiều buổi thường trùng cùng một việc lặp (Thức dậy mỗi sáng): gom theo tên thay vì kể từng ngày
  const byTitle = new Map<string, number>();
  dated.forEach((c) => byTitle.set(c.title, (byTitle.get(c.title) ?? 0) + 1));
  const top = [...byTitle].sort((x, y) => y[1] - x[1]);
  const named = top.slice(0, 2).map(([t, n]) => `${t} (${n} buổi)`).join(', ') + (top.length > 2 ? `, và ${top.length - 2} việc khác` : '');
  return `Trùng giờ với ${named}. Tích nếu bạn vẫn muốn.`;
}

/** Mục không còn duyệt được ở thẻ cũ. */
export function GoneNote({ p, o }: { p: Proposal; o: AgentOp }) {
  const why = goneReason(p, o);
  return why && p.state === 'pending' ? <small className="gone-note">Không duyệt được: {why}.</small> : null;
}

/** "· 2,4 giây" hoặc rỗng khi dưới 1 giây (tránh hiện "0,0 giây"). */
export function elapsedLabel(ms: number): string {
  return ms < 1000 ? '' : ` · ${(ms / 1000).toFixed(1).replace('.', ',')} giây`;
}

/** Kết quả từng dòng sau khi áp. */
export function ResultNote({ p, o }: { p: Proposal; o: AgentOp }) {
  const r = p.results?.find((x) => x.op.id === o.id);
  if (!r) return p.state !== 'pending' ? <small>Bỏ qua</small> : null;
  if (p.state === 'undone' && r.ok) return <small>Đã hoàn tác</small>;
  return <small className={r.ok ? 'ok' : 'bad'}>{r.ok ? 'Đã áp' : `Không áp: ${r.reason}`}</small>;
}

export const NEWER_PROPOSAL_NOTE = 'Có đề xuất mới bên dưới';

/** Thẻ còn chờ duyệt mà sau nó trong cuộc trò chuyện đã có thẻ đề xuất mới (thường gồm cả các mục của thẻ này). */
export function hasNewerProposal(msgs: readonly Msg[], m: Msg): boolean {
  return m.proposal?.state === 'pending' && msgs.some((x) => x.id > m.id && x.proposal);
}

/** Tiêu đề thẻ đề xuất theo trạng thái; sau khi áp báo đúng số đã áp. */
export function proposalHeading(p: Proposal): string {
  const gone = p.ops.filter((o) => goneReason(p, o)).length;
  if (p.state === 'pending' && gone === p.ops.length) return 'Không còn đề xuất chờ duyệt';
  if (p.state === 'pending') return `${p.ops.length - gone} đề xuất chờ bạn duyệt`;
  if (p.state === 'undone') return 'Đã hoàn tác';
  if (p.state === 'dismissed') return 'Đã bỏ qua';
  const ok = p.results?.filter((r) => r.ok).length ?? 0;
  return `Đã áp ${ok}/${p.ops.length}`;
}

/** Nhãn nút duyệt: giữ "Duyệt" khi chưa chọn (nút tắt), lời gợi ý nằm riêng cạnh nút. */
export function approveLabel(chosen: number, total: number): string {
  if (chosen === 0) return 'Duyệt';
  return chosen === total ? 'Duyệt tất cả' : `Duyệt ${chosen} đề xuất`;
}

export const APPROVE_HINT = 'Chọn ít nhất một đề xuất';

/** Báo lỗi của một câu trả lời; mất kết nối thì có nút Thử lại gửi lại đúng câu cũ. */
export function ErrorNote({ m, canRetry }: { m: Msg; canRetry: boolean }) {
  const msg = m.error ?? '';
  const conn = isConnectionError(msg);
  return (
    <div className="ai-err" role="alert">
      <span>{conn ? 'Nhịp đang mất kết nối.' : friendlyError(msg)}</span>
      {conn && canRetry && (
        <button type="button" className="ai-retry" onClick={() => retryAgent(m.id)}>
          Thử lại
        </button>
      )}
    </div>
  );
}

/** Mục có cảnh báo về chỗ xếp (sau hạn chót, trái điều đã nhớ, trùng giờ): người dùng phải xem và tích riêng từng mục. */
export const hasSlotWarning = (o: AgentOp) => Boolean(afterDue(o) || breaksRule(o) || conflictsOf(o).length);
/**
 * Mục ô "Chọn mọi đề xuất" của một nhóm chọn được: mọi mục còn duyệt được trừ mục cần kiểm tra giờ hoặc ý định riêng. Mục xóa, dừng hay
 * nghỉ chuỗi vẫn để trống sẵn, nhưng tích ô nhóm là một lần đồng ý chủ động cho cả nhóm người dùng vừa yêu cầu.
 */
export const groupPickable = (p: Proposal, ops: readonly AgentOp[]) => ops.filter((o) => !goneReason(p, o) && !hasSlotWarning(o)
  && !recheckOf(o) && !(o.args.off_hours && !o.args.user_specified));
