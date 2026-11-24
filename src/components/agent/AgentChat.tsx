import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import type { AgentOp } from '../../lib/agentClient';
import { consentAndSendPending, decideProposal, hasConsent, sendToAgent, stopAgent } from '../../lib/agentActions';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { isRealEnter } from '../../lib/keys';
import { WEEKDAY_SHORT, fromIso, weekday } from '../../lib/time';
import { useAssistant, type Msg, type Proposal } from '../../store/assistant';
import { useStore } from '../../store/store';
import { MAX_MEMORIES } from '../../store/types';
import '../../pages/assistant.css';

const EXAMPLES = ['Xếp giúp mình việc trong Hộp việc vào chiều nay', 'Tuần này mình tập trung được bao nhiêu?', 'Thêm việc gọi nha sĩ thứ 6 lúc 9h'];

const STEP_LABEL: Record<string, string> = {
  get_tasks: 'Xem danh sách việc',
  get_calendar: 'Xem lịch',
  find_free_slots: 'Tìm giờ trống',
  get_focus_stats: 'Xem số liệu tập trung',
  get_habits: 'Xem thói quen',
  get_goals: 'Xem mục tiêu',
  resolve_when: 'Hiểu ngày giờ',
  propose_schedule: 'Soạn đề xuất xếp lịch',
  propose_move: 'Soạn đề xuất dời việc',
  propose_add_task: 'Soạn đề xuất thêm việc',
  propose_complete: 'Soạn đề xuất đánh dấu xong',
  get_week_load: 'Xem tải các ngày',
  get_missed: 'Tìm việc bị lỡ',
  propose_week_plan: 'Lập kế hoạch nhiều ngày',
  propose_remember: 'Soạn đề xuất ghi nhớ',
  propose_forget: 'Soạn đề xuất quên điều đã nhớ',
  guard: 'Kiểm tra đề xuất',
};

/**
 * Phần chat của Trợ lý, dùng chung cho trang Trợ lý và khung trượt ở các trang khác.
 * `compact`: khung trượt hẹp, ví dụ gợi ý ít hơn.
 */
export function AgentChat({ compact = false }: { compact?: boolean }) {
  const [consent, setConsent] = useState(hasConsent);
  const { msgs, busy, fallback } = useAssistant();
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const wasBusy = useRef(busy);

  useEffect(() => {
    listRef.current?.scrollTo?.({ top: listRef.current.scrollHeight, behavior: busy ? 'auto' : 'smooth' });
  }, [msgs, busy]);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      const ae = document.activeElement;
      if (!ae || ae === document.body || ae.closest('.pg-ai')) requestAnimationFrame(() => inputRef.current?.focus());
    }
    wasBusy.current = busy;
  }, [busy]);

  const send = (raw: string) => {
    if (!raw.trim() || busy) return;
    setText('');
    void sendToAgent(raw);
  };
  const last = msgs[msgs.length - 1];

  if (!consent) {
    return (
      <div className="consent">
        <div className="ic">
          <Icon name="spark" size={28} />
        </div>
        <h2>Bật Trợ lý Nhịp</h2>
        <p>Hỏi bằng lời thường, Trợ lý xem việc, lịch, thói quen và đề xuất cách sắp xếp. Bạn duyệt trước khi có gì thay đổi, và luôn hoàn tác được.</p>
        <ul>
          <li>Mỗi lần hỏi, việc trong khoảng 2 tuần, thói quen, mục tiêu và số liệu tập trung được gửi tới máy chủ Trợ lý và OpenAI để trả lời.</li>
          <li>Nhật ký không bao giờ được gửi đi.</li>
          <li>Máy chủ không lưu dữ liệu của bạn.</li>
        </ul>
        <button
          className="b w"
          type="button"
          onClick={() => {
            setConsent(true);
            consentAndSendPending();
          }}
        >
          Bật Trợ lý
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="chat" ref={listRef} aria-live="polite">
        {msgs.length === 0 ? (
          <div className="hello">
            <div className="ic">
              <Icon name="spark" size={26} />
            </div>
            <h2>Hôm nay mình giúp gì cho bạn?</h2>
            <div className="ex">
              {(compact ? EXAMPLES.slice(0, 2) : EXAMPLES).map((e) => (
                <button key={e} type="button" onClick={() => send(e)}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        ) : (
          msgs.map((m) => (m.role === 'user' ? <div key={m.id} className="u">{m.text}</div> : <Answer key={m.id} m={m} onDecide={decideProposal} />))
        )}
        {fallback && last?.error && last.id === fallback.msgId && !busy && (
          <button
            className="b sm fb"
            type="button"
            onClick={() => {
              fallback.run();
              useAssistant.getState().setFallback(null);
            }}
          >
            {fallback.label}
          </button>
        )}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          maxLength={2000}
          placeholder="Hỏi Trợ lý, ví dụ: xếp giúp mình việc chiều nay"
          aria-label="Câu hỏi cho Trợ lý"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (isRealEnter(e) && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        {busy ? (
          <button className="b sm" type="button" onClick={stopAgent}>
            Dừng
          </button>
        ) : (
          <button className="b w sm" type="submit" disabled={!text.trim()}>
            Gửi
          </button>
        )}
      </form>
    </>
  );
}

function Answer({ m, onDecide }: { m: Msg; onDecide: (m: Msg, chosen: Set<string>) => void }) {
  const done = m.steps.filter((s) => s.done).length;
  return (
    <div className="a">
      {m.steps.length > 0 &&
        (m.streaming ? (
          <div className="steps">
            {m.steps.map((s, i) => (
              <span key={i} className={s.done ? (s.ok === false ? 'bad' : 'ok') : 'run'}>
                {STEP_LABEL[s.tool] ?? s.tool}
              </span>
            ))}
          </div>
        ) : (
          <details className="trace">
            <summary>
              Đã dùng {done} bước{m.meta ? ` · ${(m.meta.ms / 1000).toFixed(1).replace('.', ',')} giây` : ''}
            </summary>
            <ol>
              {m.steps.map((s, i) => (
                <li key={i} className={s.ok === false ? 'bad' : ''}>
                  {STEP_LABEL[s.tool] ?? s.tool}
                  {s.error ? `: ${s.error}` : ''}
                </li>
              ))}
            </ol>
          </details>
        ))}
      {m.text && <div className="tx">{m.text.replace(/\*\*(.+?)\*\*/g, '$1')}</div>}
      {m.streaming && !m.text && <div className="dots" aria-label="Đang nghĩ" />}
      {m.error && <div className="err">{m.error}</div>}
      {m.proposal && <ProposalCard m={m} p={m.proposal} onDecide={onDecide} />}
    </div>
  );
}

/** Hạn chót nếu đề xuất này xếp việc sau hạn (máy chủ gắn cờ after_due). */
export const afterDue = (o: AgentOp): string => (typeof o.args.after_due === 'string' ? o.args.after_due : '');
/** Điều đã nhớ mà đề xuất này trái (máy chủ gắn cờ breaks_rule khi người dùng chủ động chọn giờ đó). */
export const breaksRule = (o: AgentOp): string => (typeof o.args.breaks_rule === 'string' ? o.args.breaks_rule : '');
/** Đề xuất cần người dùng tự tích: sau hạn chót hoặc trái điều đã nhớ. */
const needsOptIn = (o: AgentOp) => Boolean(afterDue(o) || breaksRule(o));
const isMemoryOp = (o: AgentOp) => o.type === 'remember' || o.type === 'forget';

const dateOf = (o: AgentOp) => (typeof o.args.date === 'string' ? o.args.date : '');
const startOf = (o: AgentOp) => (typeof o.args.start === 'number' ? o.args.start : -1);

/** Từ 4 đề xuất trở lên thì nhóm theo ngày (sắp theo giờ) để dễ duyệt cả ngày một lúc. */
function groupByDay(ops: AgentOp[]): Array<[string, AgentOp[]]> {
  if (ops.length < 4) return [['', ops]];
  const map = new Map<string, AgentOp[]>();
  [...ops].sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || startOf(a) - startOf(b)).forEach((o) => {
    const k = isMemoryOp(o) ? 'Ghi nhớ' : dateOf(o) || 'Hộp việc';
    map.set(k, [...(map.get(k) ?? []), o]);
  });
  return [...map.entries()];
}

function dayName(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const d = fromIso(day);
  return `${WEEKDAY_SHORT[weekday(day)]} ${d.getDate()}/${d.getMonth() + 1}`;
}

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const VERB: Record<AgentOp['type'], string> = { schedule: 'Xếp', move: 'Dời', add_task: 'Thêm', complete: 'Xong', remember: 'Nhớ', forget: 'Quên' };

/** Dòng gọn trong nhóm theo ngày: ngày đã ở tiêu đề nhóm nên chỉ còn giờ, động từ và tên việc. */
function CompactLine({ o }: { o: AgentOp }) {
  if (isMemoryOp(o)) {
    return (
      <span className="cl">
        <span>{o.preview}</span>
      </span>
    );
  }
  const start = startOf(o);
  const dur = typeof o.args.duration === 'number' ? o.args.duration : 0;
  const label = o.type === 'move' ? o.preview : typeof o.args.title === 'string' ? o.args.title : o.preview;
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

function ProposalCard({ m, p, onDecide }: { m: Msg; p: Proposal; onDecide: (m: Msg, chosen: Set<string>) => void }) {
  // đề xuất sau hạn chót hoặc trái điều đã nhớ để trống sẵn: người dùng phải tự tích nếu muốn, không thể vô tình duyệt
  const [chosen, setChosen] = useState(() => new Set(p.ops.filter((o) => !needsOptIn(o)).map((o) => o.id)));
  const tasks = useStore((s) => s.data.tasks);
  const memories = useStore((s) => s.data.memories);
  const toggle = (o: AgentOp) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(o.id)) n.delete(o.id);
      else n.add(o.id);
      return n;
    });
  const stale = p.state === 'pending' && p.version !== snapshotVersion(tasks, memories.slice(0, MAX_MEMORIES));
  const resultOf = (o: AgentOp) => p.results?.find((r) => r.op.id === o.id);
  const toggleMany = (safeOps: AgentOp[]) => {
    if (!safeOps.length) return;
    setChosen((s) => {
      const n = new Set(s);
      const all = safeOps.every((o) => n.has(o.id));
      safeOps.forEach((o) => (all ? n.delete(o.id) : n.add(o.id)));
      return n;
    });
  };
  const groups = groupByDay(p.ops);
  return (
    <div className={'prop ' + p.state}>
      <div className="ph2">
        {p.state === 'pending' ? `${p.ops.length} đề xuất chờ bạn duyệt` : p.state === 'applied' ? 'Đã áp đề xuất' : 'Đã bỏ qua'}
      </div>
      {stale && <div className="warn">Dữ liệu đã đổi từ lúc Trợ lý đọc. Mình sẽ kiểm lại từng đề xuất khi áp.</div>}
      {groups.map(([day, ops]) => {
        const safeOps = ops.filter((o) => !needsOptIn(o));
        const allSafe = safeOps.length > 0 && safeOps.every((o) => chosen.has(o.id));
        const someSafe = safeOps.some((o) => chosen.has(o.id));
        return (
          <div key={day || 'all'}>
            {day && (
              <label className="pday">
                <input
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = someSafe && !allSafe;
                  }}
                  checked={allSafe}
                  disabled={p.state !== 'pending' || safeOps.length === 0}
                  onChange={() => toggleMany(safeOps)}
                  aria-label={`Chọn mọi đề xuất ${dayName(day)}`}
                />
                {dayName(day)}
                <small>
                  {ops.length} {day === 'Ghi nhớ' ? 'điều' : 'việc'}
                </small>
              </label>
            )}
            <ul className={day ? 'grouped' : ''}>
              {ops.map((o) => {
                const r = resultOf(o);
                const due = afterDue(o);
                const broke = breaksRule(o);
                const kindTag = o.type === 'move' ? 'dời lịch' : o.type === 'remember' ? 'ghi nhớ' : o.type === 'forget' ? 'quên' : '';
                return (
                  <li key={o.id}>
                    <label>
                      <input type="checkbox" checked={chosen.has(o.id)} disabled={p.state !== 'pending'} onChange={() => toggle(o)} />
                      {day ? <CompactLine o={o} /> : <span>{o.preview}</span>}
                      {(due || broke || kindTag) && (
                        <span className="tags">
                          {due && <em className="late">sau hạn {dayName(due)}</em>}
                          {broke && (
                            <em className="late" title={`Đã nhớ: ${broke}`}>
                              trái điều đã nhớ
                            </em>
                          )}
                          {!due && !broke && kindTag && <em>{kindTag}</em>}
                        </span>
                      )}
                    </label>
                    {broke && <small className="rule-note">Trái điều đã nhớ: {broke}</small>}
                    {r && <small className={r.ok ? 'ok' : 'bad'}>{r.ok ? 'Đã áp' : `Không áp: ${r.reason}`}</small>}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {p.state === 'pending' && (
        <div className="acts">
          <button className="b sm" type="button" onClick={() => onDecide(m, new Set())}>
            Bỏ qua
          </button>
          <button className="b w sm" type="button" disabled={chosen.size === 0} onClick={() => onDecide(m, chosen)}>
            {chosen.size === 0 ? 'Chưa chọn đề xuất nào' : chosen.size === p.ops.length ? 'Duyệt tất cả' : `Duyệt ${chosen.size} đề xuất`}
          </button>
        </div>
      )}
    </div>
  );
}
