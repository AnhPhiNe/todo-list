import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { chat, resume, type AgentOp, type ChatTurn } from '../lib/agentClient';
import { applyOps } from '../lib/agentOps';
import { buildSnapshot, snapshotVersion } from '../lib/agentSnapshot';
import { isRealEnter } from '../lib/keys';
import { WEEKDAY_SHORT, fromIso, nowMinutes, today, weekday } from '../lib/time';
import { useAssistant, type Msg, type Proposal } from '../store/assistant';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';
import './assistant.css';

export const CONSENT_KEY = 'nhip-agent-consent';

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
  guard: 'Kiểm tra đề xuất',
};

/** Ghi chú kết quả duyệt gửi kèm lượt trước, để Trợ lý biết đề xuất cũ đã được áp hay bị bỏ qua. */
export function outcomeNote(m: Msg): string {
  const p = m.proposal;
  if (!p) return '';
  if (p.state === 'pending') return '\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]';
  if (p.state === 'dismissed') return '\n\n[Kết quả: người dùng đã bỏ qua các đề xuất của lượt này]';
  const ok = p.results?.filter((r) => r.ok).length ?? 0;
  return `\n\n[Kết quả: người dùng đã duyệt ${ok}/${p.ops.length} đề xuất]`;
}

const readConsent = () => {
  try {
    return localStorage.getItem(CONSENT_KEY) === '1';
  } catch {
    return false;
  }
};

/** Trợ lý Nhịp: hỏi bằng lời thường, Trợ lý đọc dữ liệu qua công cụ và đề xuất thay đổi để bạn duyệt. */
export function AssistantPage() {
  const [consent, setConsent] = useState(readConsent);
  const { msgs, busy, push, patch, setBusy, clear } = useAssistant();
  const [text, setText] = useState('');
  const abort = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs]);
  useEffect(() => () => abort.current?.abort(), []);

  const send = async (raw: string) => {
    const message = raw.trim();
    if (!message || busy) return;
    setText('');
    const history: ChatTurn[] = msgs.filter((m) => m.text && !m.error).map((m) => ({ role: m.role, content: (m.text + outcomeNote(m)).slice(0, 4000) }));
    push({ role: 'user', text: message, steps: [] });
    const id = push({ role: 'assistant', text: '', steps: [], streaming: true });
    const data = useStore.getState().data;
    const snapshot = buildSnapshot(data, today(), nowMinutes());
    setBusy(true);
    abort.current = new AbortController();
    try {
      for await (const ev of chat(message, history.slice(-10), snapshot, abort.current.signal)) {
        if (ev.type === 'token') patch(id, (m) => ({ ...m, text: m.text + ev.text }));
        else if (ev.type === 'step') {
          patch(id, (m) => {
            const steps = [...m.steps];
            if (ev.phase === 'start') steps.push({ tool: ev.tool, done: false });
            else {
              const i = steps.findIndex((s) => s.tool === ev.tool && !s.done);
              if (i >= 0) steps[i] = { ...steps[i], done: true, ok: ev.ok, error: ev.error };
              else steps.push({ tool: ev.tool, done: true, ok: ev.ok, error: ev.error ?? ev.notes?.join('; ') });
            }
            return { ...m, steps };
          });
        } else if (ev.type === 'proposal') {
          patch(id, (m) => ({ ...m, proposal: { threadId: ev.thread_id, ops: ev.ops, version: snapshot.version, state: 'pending' } }));
        } else if (ev.type === 'final') {
          patch(id, (m) => ({ ...m, text: ev.text || m.text, streaming: false, meta: { tokens: ev.tokens, ms: ev.ms } }));
        } else if (ev.type === 'error') {
          patch(id, (m) => ({ ...m, error: ev.message, streaming: false }));
        }
      }
    } catch (e) {
      // luồng bị đứt giữa chừng: bấm Dừng thì im lặng, còn lại báo rõ để người dùng biết thử lại
      if ((e as Error).name === 'AbortError') patch(id, (m) => ({ ...m, text: m.text || 'Đã dừng.' }));
      else patch(id, (m) => ({ ...m, error: 'Mất kết nối với Trợ lý giữa chừng. Bạn thử lại nhé.' }));
    } finally {
      patch(id, (m) => ({ ...m, streaming: false }));
      setBusy(false);
      abort.current = null;
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const decide = (m: Msg, chosen: Set<string>) => {
    const p = m.proposal;
    if (!p || p.state !== 'pending') return; // một đề xuất chỉ áp một lần
    const accepted = p.ops.filter((o) => chosen.has(o.id));
    let results: Proposal['results'] = [];
    if (accepted.length) {
      const st = useStore.getState();
      const out = applyOps(st.data, accepted, today(), () => makeId('t'));
      results = out.results;
      const ok = results.filter((r) => r.ok).length;
      if (ok) st.change(`Trợ lý đã áp ${ok} đề xuất. Ctrl Z để hoàn tác.`, () => out.data);
      else st.say('Không áp được đề xuất nào vì dữ liệu đã đổi.');
    }
    patch(m.id, (x) => ({ ...x, proposal: { ...p, state: accepted.length ? 'applied' : 'dismissed', results } }));
    void resume(p.threadId, p.ops.map((o) => ({ op_id: o.id, accept: chosen.has(o.id) })));
  };

  if (!consent) {
    return (
      <div className="pg-ai" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <PageHeader title="Trợ lý Nhịp" />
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
              try {
                localStorage.setItem(CONSENT_KEY, '1');
              } catch {
                /* bỏ qua */
              }
              setConsent(true);
            }}
          >
            Bật Trợ lý
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pg-ai" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Trợ lý Nhịp" sub="đề xuất, bạn duyệt">
        {msgs.length > 0 && (
          <button className="b sm" type="button" disabled={busy} onClick={clear}>
            Cuộc trò chuyện mới
          </button>
        )}
      </PageHeader>
      <div className="chat" ref={listRef} aria-live="polite">
        {msgs.length === 0 ? (
          <div className="hello">
            <div className="ic">
              <Icon name="spark" size={26} />
            </div>
            <h2>Hôm nay mình giúp gì cho bạn?</h2>
            <div className="ex">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => void send(e)}>
                  {e}
                </button>
              ))}
            </div>
          </div>
        ) : (
          msgs.map((m) => (m.role === 'user' ? <div key={m.id} className="u">{m.text}</div> : <Answer key={m.id} m={m} onDecide={decide} />))
        )}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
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
              void send(text);
            }
          }}
        />
        {busy ? (
          <button className="b sm" type="button" onClick={() => abort.current?.abort()}>
            Dừng
          </button>
        ) : (
          <button className="b w sm" type="submit" disabled={!text.trim()}>
            Gửi
          </button>
        )}
      </form>
    </div>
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

const dateOf = (o: AgentOp) => (typeof o.args.date === 'string' ? o.args.date : '');
const startOf = (o: AgentOp) => (typeof o.args.start === 'number' ? o.args.start : -1);

/** Từ 4 đề xuất trở lên thì nhóm theo ngày (sắp theo giờ) để dễ duyệt cả ngày một lúc. */
function groupByDay(ops: AgentOp[]): Array<[string, AgentOp[]]> {
  if (ops.length < 4) return [['', ops]];
  const map = new Map<string, AgentOp[]>();
  [...ops].sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || startOf(a) - startOf(b)).forEach((o) => {
    const k = dateOf(o) || 'Hộp việc';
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
const VERB: Record<AgentOp['type'], string> = { schedule: 'Xếp', move: 'Dời', add_task: 'Thêm', complete: 'Xong' };

/** Dòng gọn trong nhóm theo ngày: ngày đã ở tiêu đề nhóm nên chỉ còn giờ, động từ và tên việc. */
function CompactLine({ o }: { o: AgentOp }) {
  const start = startOf(o);
  const dur = typeof o.args.duration === 'number' ? o.args.duration : 0;
  const title = typeof o.args.title === 'string' ? o.args.title : o.preview;
  return (
    <span className="cl">
      <b>{start >= 0 ? `${clock(start)}–${clock(start + dur)}` : '—'}</b>
      <span>
        {o.type !== 'schedule' && <i>{VERB[o.type]} </i>}
        {title}
      </span>
    </span>
  );
}

function ProposalCard({ m, p, onDecide }: { m: Msg; p: Proposal; onDecide: (m: Msg, chosen: Set<string>) => void }) {
  // đề xuất sau hạn chót để trống sẵn: người dùng phải tự tích nếu muốn, không thể vô tình duyệt
  const [chosen, setChosen] = useState(() => new Set(p.ops.filter((o) => !afterDue(o)).map((o) => o.id)));
  const toggle = (o: AgentOp) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(o.id)) n.delete(o.id);
      else n.add(o.id);
      return n;
    });
  const stale = p.state === 'pending' && p.version !== snapshotVersion(useStore.getState().data.tasks);
  const resultOf = (o: AgentOp) => p.results?.find((r) => r.op.id === o.id);
  const toggleMany = (ops: AgentOp[]) =>
    setChosen((s) => {
      const n = new Set(s);
      const all = ops.every((o) => n.has(o.id));
      ops.forEach((o) => (all ? n.delete(o.id) : n.add(o.id)));
      return n;
    });
  const groups = groupByDay(p.ops);
  return (
    <div className={'prop ' + p.state}>
      <div className="ph2">
        {p.state === 'pending' ? `${p.ops.length} đề xuất chờ bạn duyệt` : p.state === 'applied' ? 'Đã áp đề xuất' : 'Đã bỏ qua'}
      </div>
      {stale && <div className="warn">Dữ liệu đã đổi từ lúc Trợ lý đọc. Mình sẽ kiểm lại từng đề xuất khi áp.</div>}
      {groups.map(([day, ops]) => (
        <div key={day || 'all'}>
          {day && (
            <label className="pday">
              <input
                type="checkbox"
                checked={ops.every((o) => chosen.has(o.id))}
                disabled={p.state !== 'pending'}
                onChange={() => toggleMany(ops)}
                aria-label={`Chọn mọi đề xuất ${dayName(day)}`}
              />
              {dayName(day)}
              <small>{ops.length} việc</small>
            </label>
          )}
          <ul className={day ? 'grouped' : ''}>
            {ops.map((o) => {
              const r = resultOf(o);
              const due = afterDue(o);
              const tag = due ? `sau hạn ${dayName(due)}` : o.type === 'move' ? 'dời lịch' : '';
              return (
                <li key={o.id}>
                  <label>
                    <input type="checkbox" checked={chosen.has(o.id)} disabled={p.state !== 'pending'} onChange={() => toggle(o)} />
                    {day ? <CompactLine o={o} /> : <span>{o.preview}</span>}
                    {tag && <em className={due ? 'late' : ''}>{tag}</em>}
                  </label>
                  {r && <small className={r.ok ? 'ok' : 'bad'}>{r.ok ? 'Đã áp' : `Không áp: ${r.reason}`}</small>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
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
