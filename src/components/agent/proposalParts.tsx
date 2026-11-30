import type { AgentOp } from '../../lib/agentClient';
import { WEEKDAY_SHORT, fromIso, weekday } from '../../lib/time';
import type { Msg, Proposal } from '../../store/assistant';
import { friendlyError, isConnectionError, retryAgent } from './agentErrors';

/** Phần hiển thị đề xuất dùng chung cho Trợ lý desktop và mobile; mỗi bản chỉ khác cách trình bày. */

/** Hạn chót nếu đề xuất này xếp việc sau hạn (máy chủ gắn cờ after_due). */
export const afterDue = (o: AgentOp): string => (typeof o.args.after_due === 'string' ? o.args.after_due : '');
/** Điều đã nhớ mà đề xuất này trái (máy chủ gắn cờ breaks_rule khi người dùng chủ động chọn giờ đó). */
export const breaksRule = (o: AgentOp): string => (typeof o.args.breaks_rule === 'string' ? o.args.breaks_rule : '');
/** Đề xuất cần người dùng tự tích: sau hạn chót hoặc trái điều đã nhớ. */
export const needsOptIn = (o: AgentOp) => Boolean(afterDue(o) || breaksRule(o));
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
  return [...map.entries()];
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
      <b>{start >= 0 ? `${clock(start)}–${clock(start + dur)}` : '—'}</b>
      <span>
        {o.type !== 'schedule' && o.type !== 'move' && <i>{VERB[o.type]} </i>}
        {label}
      </span>
    </span>
  );
}

/** Thẻ nhỏ cuối dòng: sau hạn, trái điều đã nhớ, hoặc loại thao tác. */
export function ProposalTags({ o }: { o: AgentOp }) {
  const due = afterDue(o);
  const broke = breaksRule(o);
  const kindTag = o.type === 'move' ? 'dời lịch' : o.type === 'remember' ? 'ghi nhớ' : o.type === 'forget' ? 'quên' : '';
  if (!due && !broke && !kindTag) return null;
  return (
    <span className="tags">
      {due && <em className="late">sau hạn {dayName(due)}</em>}
      {broke && (
        <em className="late" title={`Đã nhớ: ${broke}`}>
          trái điều đã nhớ
        </em>
      )}
      {!due && !broke && kindTag && <em>{kindTag}</em>}
    </span>
  );
}

/** Dòng giải thích vì sao đề xuất cần tự tích: sau hạn chót hoặc trái điều đã nhớ (cho bàn phím và cảm ứng, không chỉ tooltip). */
export function RuleNote({ o }: { o: AgentOp }) {
  const broke = breaksRule(o);
  const due = afterDue(o);
  if (!broke && !due) return null;
  return (
    <>
      {due && <small className="rule-note">{AFTER_DUE_NOTE}</small>}
      {broke && <small className="rule-note">Trái điều đã nhớ: {broke}</small>}
    </>
  );
}

export const AFTER_DUE_NOTE = 'Giờ này nằm sau hạn chót, tích nếu bạn vẫn muốn xếp vào đây.';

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
  if (p.state === 'pending') return `${p.ops.length} đề xuất chờ bạn duyệt`;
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
