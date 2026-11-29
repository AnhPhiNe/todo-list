import { useEffect, useMemo, useRef, useState } from 'react';
import { GoogleMark } from '../AuthModal';
import { Icon } from '../Icon';
import type { IconName } from '../icons';
import { warmAgent, type AgentOp } from '../../lib/agentClient';
import { consentAndSendPending, decideProposal, hasConsent, sendToAgent, stopAgent } from '../../lib/agentActions';
import { snapshotVersion } from '../../lib/agentSnapshot';
import { useGoogleBusy } from '../../lib/googleCalendar';
import { PlanInterestPrompt } from './PlanInterestPrompt';
import { AssistantDataNotice } from './AssistantDataNotice';
import { isRealEnter } from '../../lib/keys';
import { WEEKDAY_SHORT, fmtDuration, fromIso, weekday } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { useAssistant, type Msg, type Proposal } from '../../store/assistant';
import { FREE_BETA_CREDITS, remainingCredits, trialQuotaLabel, useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { MAX_MEMORIES } from '../../store/types';
import '../../pages/assistant.css';

interface ExampleCard {
  icon: IconName;
  tone: 'ai' | 'gold' | 'mint' | 'rose';
  title: string;
  sub: string;
  prompt: string;
}

const EXAMPLE_CARDS: ExampleCard[] = [
  {
    icon: 'moon',
    tone: 'ai',
    title: 'Chuẩn bị cho ngày mai',
    sub: 'Gom lịch, hạn chót & việc cần xếp sớm',
    prompt: 'Chuẩn bị cho ngày mai',
  },
  {
    icon: 'spark',
    tone: 'gold',
    title: 'Xếp việc Hộp việc vào chiều nay',
    sub: 'Tự tìm khung giờ trống không trùng lịch',
    prompt: 'Xếp giúp mình việc trong Hộp việc vào chiều nay',
  },
  {
    icon: 'chart',
    tone: 'mint',
    title: 'Nhìn lại tập trung tuần này',
    sub: 'Xem tổng giờ làm & nhịp các ngày',
    prompt: 'Tuần này mình tập trung được bao nhiêu?',
  },
  {
    icon: 'plus',
    tone: 'rose',
    title: 'Thêm việc bằng lời nói',
    sub: '“Thêm việc gọi nha sĩ thứ 6 lúc 9h”',
    prompt: 'Thêm việc gọi nha sĩ thứ 6 lúc 9h',
  },
];

export const STEP_LABEL: Record<string, string> = {
  get_tasks: 'Xem danh sách việc',
  get_calendar: 'Xem lịch',
  get_day_brief: 'Xem tổng quan ngày',
  find_free_slots: 'Tìm giờ trống',
  get_focus_stats: 'Xem số liệu tập trung',
  get_habits: 'Xem thói quen',
  get_goals: 'Xem mục tiêu',
  resolve_when: 'Hiểu ngày giờ',
  propose_schedule: 'Soạn đề xuất xếp lịch',
  propose_move: 'Soạn đề xuất dời việc',
  propose_add_task: 'Soạn đề xuất thêm việc',
  propose_complete: 'Soạn đề xuất đánh dấu xong',
  propose_update_task: 'Soạn đề xuất sửa việc',
  get_week_load: 'Xem tải các ngày',
  get_missed: 'Tìm việc bị lỡ',
  propose_week_plan: 'Lập kế hoạch nhiều ngày',
  propose_remember: 'Soạn đề xuất ghi nhớ',
  propose_forget: 'Soạn đề xuất quên điều đã nhớ',
  guard: 'Kiểm tra đề xuất',
};

function renderInlineBold(line: string) {
  return line.split(/(\*\*[^*]+?\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      part
    ),
  );
}

/** Hiển thị đoạn văn, danh sách gạch đầu dòng và chữ in đậm (**...**) gọn gàng dùng chung cho Desktop và Mobile. */
export function RichText({ text }: { text: string }) {
  const blocks: Array<{ kind: 'p'; lines: string[] } | { kind: 'ul'; items: string[] }> = [];
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed) {
      blocks.push({ kind: 'p', lines: [] });
      continue;
    }
    const bullet = trimmed.match(/^(?:[-•*])\s+(.*)$/);
    if (bullet) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === 'ul') prev.items.push(bullet[1]);
      else blocks.push({ kind: 'ul', items: [bullet[1]] });
    } else {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === 'p' && prev.lines.length > 0) prev.lines.push(trimmed);
      else blocks.push({ kind: 'p', lines: [trimmed] });
    }
  }
  return (
    <>
      {blocks.map((b, i) => {
        if (b.kind === 'ul') {
          return (
            <ul key={i}>
              {b.items.map((it, j) => (
                <li key={j}>{renderInlineBold(it)}</li>
              ))}
            </ul>
          );
        }
        if (!b.lines.length) return null;
        return (
          <p key={i}>
            {b.lines.map((ln, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {renderInlineBold(ln)}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}

/**
 * Phần chat của Trợ lý, dùng chung cho trang Trợ lý và khung trượt ở các trang khác.
 * `compact`: khung trượt hẹp, ví dụ gợi ý ít hơn.
 */
export function AgentChat({ compact = false }: { compact?: boolean }) {
  const [consent, setConsent] = useState(hasConsent);
  const { msgs, busy, fallback } = useAssistant();
  const data = useStore((s) => s.data);
  const { today } = useClock();
  const configured = useAuth((s) => s.configured);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const openAuth = useAuth((s) => s.openAuthModal);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const wasBusy = useRef(busy);

  const pulse = useMemo(() => {
    const inbox = data.tasks.filter((t) => t.status === 'inbox').length;
    const habitsTotal = data.habits.length;
    const habitsDone = data.habits.filter((h) => h.log[today]).length;
    const focusMin = data.focus.filter((f) => f.date === today).reduce((a, f) => a + f.minutes, 0);
    return { inbox, habitsTotal, habitsDone, focusMin };
  }, [data.tasks, data.habits, data.focus, today]);

  useEffect(() => {
    warmAgent();
  }, []);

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

  const left = remainingCredits(profile);
  const outOfCredits = configured && Boolean(user) && left <= 0;

  const send = (raw: string) => {
    if (!raw.trim() || busy || outOfCredits) return;
    setText('');
    void sendToAgent(raw);
  };
  const last = msgs[msgs.length - 1];

  if (configured && !user) {
    return (
      <div className="consent">
        <div className="ic">
          <Icon name="spark" size={28} />
        </div>
        <h2>Đăng nhập để dùng Trợ lý Nhịp</h2>
        <p>Đăng nhập Google 1 chạm để nhận ngay <b>{FREE_BETA_CREDITS} lượt trải nghiệm AI miễn phí</b> và đồng bộ dữ liệu giữa máy tính & điện thoại.</p>
        <ul>
          <li>Trợ lý đọc việc, lịch, thói quen và đề xuất sắp xếp — bạn luôn duyệt trước khi thay đổi.</li>
          <li>Nhật ký không bao giờ được gửi tới AI.</li>
          <li>Các tính năng Lịch, Hộp việc, Tập trung, Thói quen, Nhật ký vẫn miễn phí hoàn toàn.</li>
        </ul>
        <button className="b w" type="button" onClick={openAuth}>
          <GoogleMark />
          Tiếp tục với Google
        </button>
      </div>
    );
  }

  if (!consent) {
    return (
      <div className="consent">
        <div className="ic">
          <Icon name="spark" size={28} />
        </div>
        <h2>Bật Trợ lý Nhịp</h2>
        <p>Hỏi bằng lời thường, Trợ lý xem việc, lịch, thói quen và đề xuất cách sắp xếp. Bạn duyệt trước khi có gì thay đổi, và luôn hoàn tác được.</p>
        <AssistantDataNotice />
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
            {(pulse.inbox > 0 || pulse.habitsTotal > 0 || pulse.focusMin > 0) && (
              <div className="ai-pulse" aria-label="Tóm tắt hôm nay">
                {pulse.inbox > 0 && (
                  <span>
                    <b className="c-warn">{pulse.inbox}</b> việc chưa có giờ
                  </span>
                )}
                {pulse.habitsTotal > 0 && (
                  <span>
                    <b className="c-mint">
                      {pulse.habitsDone}/{pulse.habitsTotal}
                    </b>{' '}
                    thói quen xong
                  </span>
                )}
                {pulse.focusMin > 0 && (
                  <span>
                    <b className="c-gold">{fmtDuration(pulse.focusMin)}</b> tập trung
                  </span>
                )}
              </div>
            )}
            <div className="ex">
              {(compact ? EXAMPLE_CARDS.slice(0, 2) : EXAMPLE_CARDS).map((e) => (
                <button key={e.prompt} type="button" className="ex-card" onClick={() => send(e.prompt)}>
                  <span className={`ex-ic ${e.tone}`} aria-hidden="true">
                    <Icon name={e.icon} size={16} />
                  </span>
                  <span className="ex-txt">
                    <b>{e.title}</b>
                    <small>{e.sub}</small>
                  </span>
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
        {!busy && <PlanInterestPrompt buttonClass="b sm" />}
      </div>
      {configured && user && (
        <div className="ai-qbar">
          <span>✦ {trialQuotaLabel(profile)}</span>
          <button type="button" className="ai-qlk" onClick={openFeedback}>
            Góp ý
          </button>
        </div>
      )}
      {outOfCredits ? (
        <div className="ai-out">
          <div>
            <b>Bạn đã dùng hết {profile?.aiCredits ?? FREE_BETA_CREDITS} lượt trải nghiệm Trợ lý Nhịp.</b>
            <span>Bạn vẫn dùng được Lịch, Hộp việc, Tập trung, Thói quen và Nhật ký.</span>
          </div>
          <button type="button" className="b w sm" onClick={openFeedback}>
            Góp ý cho Nhịp
          </button>
          <button type="button" className="b sm" onClick={() => void useAuth.getState().refreshProfile()}>
            Kiểm tra lại lượt
          </button>
        </div>
      ) : (
        <div className="composer-wrap">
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
              placeholder="Hỏi Trợ lý, ví dụ: dời việc tối sang sáng mai…"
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
              <button className="b sm stop-btn" type="button" onClick={stopAgent}>
                <Icon name="stop" size={12} />
                Dừng
              </button>
            ) : (
              <button className="b w send-btn" type="submit" disabled={!text.trim()} aria-label="Gửi" title="Gửi (Enter)">
                <Icon name="send" size={16} />
              </button>
            )}
          </form>
          {!compact && (
            <div className="ai-foot">
              <span>Enter để gửi · Shift+Enter xuống dòng</span>
              <span className="ai-priv">✦ Nhật ký luôn được giữ kín, không gửi tới AI</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function Answer({ m, onDecide }: { m: Msg; onDecide: (m: Msg, chosen: Set<string>) => void }) {
  const done = m.steps.filter((s) => s.done).length;
  return (
    <div className="a">
      <div className="a-av" aria-hidden="true">
        <Icon name="spark" size={15} />
      </div>
      <div className="a-body">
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
        {m.text && (
          <div className="tx">
            <RichText text={m.text} />
          </div>
        )}
        {m.streaming && !m.text && (
          <div className="thinking" aria-label="Đang nghĩ">
            <span className="dots" aria-hidden="true" />
            <span>Đang xem dữ liệu của bạn…</span>
          </div>
        )}
        {m.error && <div className="err">{m.error}</div>}
        {m.proposal && <ProposalCard m={m} p={m.proposal} onDecide={onDecide} />}
      </div>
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
const VERB: Record<AgentOp['type'], string> = {
  schedule: 'Xếp',
  move: 'Dời',
  add_task: 'Thêm',
  complete: 'Xong',
  update_task: 'Sửa',
  add_series: 'Tạo chuỗi',
  move_series: 'Dời chuỗi',
  remember: 'Nhớ',
  forget: 'Quên',
};

/** Dòng gọn trong nhóm theo ngày: ngày đã ở tiêu đề nhóm nên chỉ còn giờ, động từ và tên việc. */
function CompactLine({ o }: { o: AgentOp }) {
  if (isMemoryOp(o) || o.type === 'add_series' || o.type === 'move_series') {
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

function ProposalCard({ m, p, onDecide }: { m: Msg; p: Proposal; onDecide: (m: Msg, chosen: Set<string>) => void }) {
  // đề xuất sau hạn chót hoặc trái điều đã nhớ để trống sẵn: người dùng phải tự tích nếu muốn, không thể vô tình duyệt
  const [chosen, setChosen] = useState(() => new Set(p.ops.filter((o) => !needsOptIn(o)).map((o) => o.id)));
  const tasks = useStore((s) => s.data.tasks);
  const labels = useStore((s) => s.data.labels);
  const memories = useStore((s) => s.data.memories);
  const series = useStore((s) => s.data.taskSeries);
  const labelColorOf = (o: AgentOp): string | null => {
    if (isMemoryOp(o)) return null;
    const direct = typeof o.args.labelId === 'string' ? o.args.labelId : typeof o.args.label_id === 'string' ? o.args.label_id : '';
    const taskId = typeof o.args.task_id === 'string' ? o.args.task_id : '';
    const lid = direct || tasks.find((t) => t.id === taskId)?.labelId || '';
    return labels.find((l) => l.id === lid)?.color ?? null;
  };
  const toggle = (o: AgentOp) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(o.id)) n.delete(o.id);
      else n.add(o.id);
      return n;
    });
  const busy = useGoogleBusy();
  const stale = p.state === 'pending' && p.version !== snapshotVersion(tasks, memories.slice(0, MAX_MEMORIES), busy, series);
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
                const dotColor = labelColorOf(o);
                return (
                  <li key={o.id}>
                    <label>
                      <input type="checkbox" checked={chosen.has(o.id)} disabled={p.state !== 'pending'} onChange={() => toggle(o)} />
                      {dotColor && <i className="pdot" style={{ background: dotColor }} aria-hidden="true" />}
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
