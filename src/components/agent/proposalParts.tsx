import type { ReactNode } from 'react';
import { dayAt } from '../../lib/sky';
import { useClock } from '../../lib/useClock';
import type { AgentOp } from '../../lib/agentClient';
import { WEEKDAY_SHORT, fromIso, weekday } from '../../lib/time';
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
/** Đề xuất cần người dùng tự tích: sau hạn chót, trái điều đã nhớ, hoặc trùng giờ việc khác. */
export const needsOptIn = (o: AgentOp) => Boolean(
  (o.type === 'update_task' && (o.args.clear_time === true || o.args.discard != null)) || afterDue(o) || breaksRule(o) || conflictsOf(o).length,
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
  if (a.off_hours === 'muộn') out.push('khá muộn');
  if (a.off_hours === 'sớm') out.push('khá sớm');
  if (typeof a.long_duration === 'number') out.push(`dài ${hoursText(a.long_duration)}`);
  return out;
}
const hoursText = (m: number) => `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ''}`;
export const isMemoryOp = (o: AgentOp) => o.type === 'remember' || o.type === 'forget';
/** Đề xuất về cả một chuỗi lặp: hiển thị bằng câu preview của máy chủ (thứ, giờ, các buổi đầu). */
export const isSeriesOp = (o: AgentOp) => o.type === 'add_series' || o.type === 'move_series' || o.type === 'reschedule_series';

export const dateOf = (o: AgentOp) => (typeof o.args.date === 'string' ? o.args.date : '');
export const startOf = (o: AgentOp) => (typeof o.args.start === 'number' ? o.args.start : -1);

/** Từ 4 đề xuất trở lên thì nhóm theo ngày (sắp theo giờ) để dễ duyệt cả ngày một lúc. */
export function groupByDay(ops: AgentOp[]): Array<[string, AgentOp[]]> {
  if (ops.length < 4) return [['', ops]];
  const map = new Map<string, AgentOp[]>();
  [...ops].sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || startOf(a) - startOf(b)).forEach((o) => {
    const k = isMemoryOp(o) ? 'Ghi nhớ' : dateOf(o) || 'Hộp việc';
    map.set(k, [...(map.get(k) ?? []), o]);
  });
  // điều cần nhớ để cuối (nhóm "Ghi nhớ" đã nói rõ loại, nên dòng nhớ không cần thẻ "ghi nhớ"): người dùng duyệt lịch trước, phần ghi nhớ là phụ
  return [...map.entries()].sort(([a], [b]) => Number(a === 'Ghi nhớ') - Number(b === 'Ghi nhớ'));
}

export function dayName(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const d = fromIso(day);
  return `${WEEKDAY_SHORT[weekday(day)]} ${d.getDate()}/${d.getMonth() + 1}`;
}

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
  remember: 'Nhớ',
  forget: 'Quên',
};

/** Dòng gọn trong nhóm theo ngày: ngày đã ở tiêu đề nhóm nên chỉ còn giờ, động từ và tên việc. */
export function CompactLine({ o }: { o: AgentOp }) {
  if (isMemoryOp(o) || isSeriesOp(o)) {
    return (
      <span className="cl">
        <span>{o.preview}</span>
      </span>
    );
  }
  const start = startOf(o);
  const dur = typeof o.args.duration === 'number' ? o.args.duration : 0;
  const label = o.type === 'move' || o.type === 'update_task' ? o.preview : typeof o.args.title === 'string' ? o.args.title : o.preview;
  return (
    <span className="cl">
      <b>
        {start >= 0 ? (
          <>
            {clock(start)}
            <span>–{clock(start + dur)}</span>
          </>
        ) : (
          '—'
        )}
      </b>
      <span>
        {o.type !== 'schedule' && o.type !== 'move' && <i>{VERB[o.type]} </i>}
        {label}
      </span>
    </span>
  );
}

/** Thẻ đề xuất đổi theo trời như đom đóm: trời sáng là tờ giấy kem, trời tối (khoảng 18h45 đến 6h30) là thẻ xanh đêm để không chói giữa khung tối. */
export function useCardTone(): 'light' | 'dark' {
  const { now } = useClock();
  return dayAt(now) < 0.5 ? 'dark' : 'light';
}

/** Màu nhãn của một đề xuất: nhãn ghi trong đề xuất, hoặc nhãn của việc có sẵn. Việc mới không ghi nhãn được lưu là
 *  Cá nhân (giống máy chủ và các chỗ tạo việc khác), nên tô màu Cá nhân. Ghi nhớ không có nhãn. */
export function opLabelColor(o: AgentOp, tasks: readonly { id: string; labelId: string }[], labels: readonly { id: string; color: string }[]): string | null {
  if (isMemoryOp(o)) return null;
  const a = o.args;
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
  const kindTag = o.type === 'move' ? 'dời lịch' : o.type === 'forget' ? 'quên' : '';
  const optIn = Boolean(due || broke || clash.length);
  if (!optIn && !warn.length && !kindTag) return null;
  const clashDays = new Set(clash.map((c) => c.date).filter(Boolean)).size;
  return (
    <span className="tags">
      {due && <em className="late">sau hạn {dayName(due)}</em>}
      {broke && (
        <em className="late" title={`Đã nhớ: ${broke}`}>
          trái điều đã nhớ
        </em>
      )}
      {clash.length > 0 && <em className="late">{clashDays > 0 ? `trùng ${clashDays} buổi` : 'trùng giờ'}</em>}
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
  if (!broke && !due && !clash.length && !notes.length) return null;
  return (
    <>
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
  const shown = dated.slice(0, 3).map((c) => `${dayName(c.date!)} ${c.title}`);
  const more = dated.length > 3 ? `, và ${dated.length - 3} chỗ khác` : '';
  return `Trùng ${days.length} buổi: ${shown.join(', ')}${more}. Tích nếu bạn vẫn muốn tạo chuỗi.`;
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
  if (!r) return null;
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
