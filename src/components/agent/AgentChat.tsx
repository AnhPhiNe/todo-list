import { memo, useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Icon } from '../Icon';
import type { IconName } from '../icons';
import { warmAgent } from '../../lib/agentClient';
import { consentAndSendPending, decideProposal, hasConsent, sendToAgent, stopAgent } from '../../lib/agentActions';
import { PlanInterestPrompt } from './PlanInterestPrompt';
import { runningLabel, UNKNOWN_RUNNING } from './stepLabels';
import { isRealEnter } from '../../lib/keys';
import { fmtDuration } from '../../lib/time';
import { nextFrame } from '../../lib/tokenBuffer';
import type { AppData } from '../../store/types';
import { useClock } from '../../lib/useClock';
import { SCHEDULE_LABEL, UNSCHEDULED } from '../../lib/labels';
import { useAssistant, type Msg, type Proposal } from '../../store/assistant';
import { Link } from 'react-router-dom';
import { remainingCredits, trialQuotaShort, useAuth } from '../../store/auth';
import { unscheduledTasks } from '../../lib/agentViews';
import { useStore } from '../../store/store';
import { EnableAssistant, SignInAssistant } from './AssistantIntro';
import { ProposalCard } from './ProposalCard';
import { ErrorNote, elapsedLabel } from './proposalParts';
import '../../pages/assistant.css';
import { Firefly } from './Firefly';
import { AttachButton, AttachPreview, pastedImage, UserBubble, useImageAttachment } from './ImageAttach';
import { markAskedAssistant } from '../../lib/onboarding';

export interface ExampleCard {
  icon: IconName;
  tone: 'ai' | 'gold' | 'mint' | 'rose';
  title: string;
  sub: string;
  prompt: string;
  /** Câu mở đầu cần người dùng viết tiếp (dán lịch, kèm ảnh): điền vào ô nhập thay vì gửi ngay. */
  fill?: boolean;
}

/** Thẻ gợi ý ở màn chào; thứ tự là thứ tự ưu tiên khi khung hẹp chỉ hiện vài thẻ đầu. Giữ 4 thẻ cho đủ 2 hàng chẵn
 *  (xem tập trung tuần đã có ở trang Thống kê). */
export const EXAMPLE_CARDS: ExampleCard[] = [
  {
    icon: 'moon',
    tone: 'ai',
    title: 'Chuẩn bị cho ngày mai',
    sub: 'Gom lịch, hạn chót & việc cần xếp sớm',
    prompt: 'Chuẩn bị cho ngày mai',
  },
  {
    icon: 'image',
    tone: 'mint',
    title: 'Nhập thời khóa biểu, lịch ca',
    sub: 'Dán lịch hoặc gửi ảnh, mình tạo lịch lặp',
    prompt: 'Thêm lịch lặp hằng tuần từ tuần sau, nhắc trước 10 phút: ',
    fill: true,
  },
  {
    icon: 'plus',
    tone: 'rose',
    title: 'Thêm việc bằng lời nói',
    sub: '“Gọi nha sĩ thứ 6 lúc 9h, nhắc trước 30 phút”',
    prompt: 'Thêm việc gọi nha sĩ thứ 6 lúc 9h, nhắc trước 30 phút',
  },
  {
    icon: 'firefly',
    tone: 'gold',
    title: `${SCHEDULE_LABEL} Hộp việc vào chiều nay`,
    sub: 'Tự tìm khung giờ trống không trùng lịch',
    prompt: 'Xếp giúp mình việc trong Hộp việc vào chiều nay',
  },
];

/** Buổi còn kịp để xếp việc, theo giờ hiện tại: chiều nay (trước 17:00), tối nay (trước 21:00), sau đó là ngày mai. */
export function scheduleWhen(now: number): string {
  if (now < 17 * 60) return 'chiều nay';
  if (now < 21 * 60) return 'tối nay';
  return 'ngày mai';
}

/** Thẻ gợi ý theo giờ hiện tại (lúc 19:30 không gợi ý "chiều nay"). */
export function exampleCards(now: number): ExampleCard[] {
  const when = scheduleWhen(now);
  return EXAMPLE_CARDS.map((e) =>
    e.icon === 'firefly'
      ? { ...e, title: `${SCHEDULE_LABEL} Hộp việc vào ${when}`, prompt: `Xếp giúp mình việc trong Hộp việc vào ${when}` }
      : e,
  );
}

/** Bấm thẻ gợi ý: thẻ cần viết tiếp thì điền vào ô nhập và đặt con trỏ cuối câu, còn lại gửi ngay. */
export function pickExample(
  e: ExampleCard,
  send: (prompt: string) => void,
  fill: (prompt: string) => void,
  input: HTMLTextAreaElement | HTMLInputElement | null,
): void {
  if (!e.fill) return send(e.prompt);
  fill(e.prompt);
  requestAnimationFrame(() => {
    input?.focus();
    input?.setSelectionRange?.(e.prompt.length, e.prompt.length);
  });
}

export const STEP_LABEL: Record<string, string> = {
  get_tasks: 'Xem danh sách việc',
  get_calendar: 'Xem lịch',
  get_day_brief: 'Xem tổng quan ngày',
  find_free_slots: 'Tìm giờ trống',
  get_focus_stats: 'Xem số liệu tập trung',
  get_habits: 'Xem thói quen',
  get_goals: 'Xem mục tiêu',
  resolve_when: 'Tính ngày giờ',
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
  propose_add_series: 'Soạn đề xuất lịch lặp',
  propose_move_series: 'Soạn đề xuất dời lịch lặp',
  propose_reschedule_series: 'Soạn đề xuất đổi lịch lặp',
  propose_update_series: 'Soạn đề xuất sửa cả chuỗi lặp',
  withdraw_pending: 'Rút lại đề xuất chưa duyệt',
  declare_requests: 'Xác định yêu cầu',
  finalize_plan: 'Chốt các mục chờ duyệt',
  guard: 'Kiểm tra đề xuất',
};

/** Bước hiện ở hàng chip khi đang chạy: chưa có chữ thì bỏ bước đang chạy, vì dòng "đang nghĩ" đã nói bước đó. */
const visibleSteps = (m: Msg) => (m.text ? m.steps : m.steps.filter((s) => s.done));
/** Gom các bước cùng công cụ thành một chip (xếp thời khóa biểu gọi cùng công cụ 15 lần), giữ thứ tự xuất hiện. */
export function groupSteps(steps: Msg['steps']) {
  const groups: { tool: string; total: number; done: number; bad: number; errors: string[] }[] = [];
  for (const s of steps) {
    let g = groups.find((x) => x.tool === s.tool);
    if (!g) groups.push((g = { tool: s.tool, total: 0, done: 0, bad: 0, errors: [] }));
    g.total += 1;
    if (s.done) g.done += 1;
    if (s.ok === false) {
      g.bad += 1;
      if (s.error && !g.errors.includes(s.error)) g.errors.push(s.error);
    }
  }
  return groups;
}

/** Tên bước đã xong; công cụ lạ thì không lộ tên kỹ thuật. */
const stepLabel = (tool: string) => (Object.prototype.hasOwnProperty.call(STEP_LABEL, tool) ? STEP_LABEL[tool]! : 'Một bước xử lý');

/** Dòng chờ khi chưa có chữ trả lời: nói bước đang chạy, chưa có bước nào thì nói đang xem dữ liệu. */
function thinkingLabel(steps: Msg['steps']): string {
  const running = steps.find((s) => !s.done);
  if (running) return runningLabel(running.tool);
  return steps.length > 0 ? UNKNOWN_RUNNING : 'Đang xem dữ liệu của bạn…';
}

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

/** Tóm tắt hôm nay ở màn chào. */
export function pulseOf(data: AppData, today: string) {
  return {
    inbox: unscheduledTasks(data.tasks).length,
    habitsTotal: data.habits.length,
    habitsDone: data.habits.filter((h) => h.log[today]).length,
    focusMin: data.focus.filter((f) => f.date === today).reduce((a, f) => a + f.minutes, 0),
  };
}
/** Chỉ vẽ lại khi các con số đổi, không theo mọi thay đổi của dữ liệu. */
export function useAssistantPulse(today: string) {
  return useStore(useShallow((s) => pulseOf(s.data, today)));
}

/** Cách đáy bao nhiêu px thì vẫn coi là đang ở cuối cuộc trò chuyện. */
const NEAR_BOTTOM = 80;

/**
 * Tự cuộn xuống cuối khi có chữ mới, nhưng chỉ khi người dùng đang ở gần cuối (đang kéo lên đọc lại thì để yên),
 * tối đa một lần mỗi khung hình. Có câu mới (vừa hỏi) thì luôn kéo xuống cuối. Trả về hàm gắn vào onScroll của danh sách.
 */
export function useStickToBottom(listRef: RefObject<HTMLElement | null>, msgs: readonly Msg[], busy: boolean) {
  const stick = useRef(true);
  const count = useRef(msgs.length);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => {
    const grew = msgs.length > count.current;
    count.current = msgs.length;
    if (grew) stick.current = true;
    // đã hẹn cuộn ở khung hình tới thì thôi: lúc cuộn sẽ đọc chiều cao mới nhất
    if (!stick.current || cancel.current) return;
    cancel.current = nextFrame(() => {
      cancel.current = null;
      const el = listRef.current;
      el?.scrollTo?.({ top: el.scrollHeight, behavior: busyRef.current ? 'auto' : 'smooth' });
    });
  }, [msgs, busy, listRef]);
  useEffect(() => () => cancel.current?.(), []);
  return useCallback(() => {
    const el = listRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
  }, [listRef]);
}

/**
 * Phần chat của Trợ lý, dùng chung cho trang Trợ lý và khung trượt ở các trang khác.
 * `compact`: khung trượt hẹp, ví dụ gợi ý ít hơn.
 */
export function AgentChat({ compact = false }: { compact?: boolean }) {
  const [consent, setConsent] = useState(hasConsent);
  const msgs = useAssistant((s) => s.msgs);
  const busy = useAssistant((s) => s.busy);
  const fallback = useAssistant((s) => s.fallback);
  const { today, now } = useClock();
  const configured = useAuth((s) => s.configured);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const [text, setText] = useState('');
  const attach = useImageAttachment();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const wasBusy = useRef(busy);

  const pulse = useAssistantPulse(today);

  useEffect(() => {
    warmAgent();
  }, []);

  const onListScroll = useStickToBottom(listRef, msgs, busy);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      const ae = document.activeElement;
      if (!ae || ae === document.body || ae.closest('.pg-ai')) requestAnimationFrame(() => inputRef.current?.focus());
    }
    wasBusy.current = busy;
  }, [busy]);

  const left = remainingCredits(profile);
  const outOfCredits = configured && Boolean(user) && left <= 0;

  const send = (raw: string, image?: string | null) => {
    if ((!raw.trim() && !image) || busy || outOfCredits || attach.working) return;
    markAskedAssistant(); // bước "Hỏi Trợ lý một câu" trong Bắt đầu với Nhịp
    setText('');
    if (image) {
      attach.clear();
      void sendToAgent(raw, image);
    } else void sendToAgent(raw);
  };
  const last = msgs[msgs.length - 1];

  if (configured && !user) {
    return (
      <div className="consent">
        <SignInAssistant icon={<Firefly size={56} />} buttonClass="b w" />
      </div>
    );
  }

  if (!consent) {
    return (
      <div className="consent">
        <EnableAssistant
          icon={<Firefly size={56} />}
          buttonClass="b w"
          onEnable={() => {
            setConsent(true);
            consentAndSendPending();
          }}
        />
      </div>
    );
  }

  return (
    <>
      <div className="chat" ref={listRef} onScroll={onListScroll} aria-live="polite">
        {msgs.length === 0 ? (
          <div className="hello">
            <div className="ic ff">
              <Firefly size={84} />
            </div>
            <h2>Hôm nay mình giúp gì cho bạn?</h2>
            {(pulse.inbox > 0 || pulse.habitsTotal > 0 || pulse.focusMin > 0) && (
              <div className="ai-pulse" aria-label="Tóm tắt hôm nay">
                {pulse.inbox > 0 && (
                  <span>
                    <b className="c-warn">{pulse.inbox}</b> việc {UNSCHEDULED}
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
              {(compact ? exampleCards(now).slice(0, 2) : exampleCards(now)).map((e) => (
                <button key={e.prompt} type="button" className="ex-card" onClick={() => pickExample(e, send, setText, inputRef.current)}>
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
          msgs.map((m, i) =>
            m.role === 'user' ? (
              <UserBubble key={m.id} m={m} />
            ) : (
              <Answer key={m.id} m={m} onDecide={decideProposal} canRetry={i === msgs.length - 1 && !busy} />
            ),
          )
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
          <span>✦ {trialQuotaShort(profile)}</span>
          <button type="button" className="ai-qlk" onClick={openFeedback}>
            Góp ý
          </button>
        </div>
      )}
      {outOfCredits ? (
        // hết lượt thì không còn ô hỏi: bước "Hỏi Trợ lý" của hướng dẫn Bắt đầu chỉ vào khung này (có nút Xem gói)
        <div className="ai-out" data-tour="ask">
          <div>
            <b>Bạn đã dùng hết lượt Trợ lý Nhịp.</b>
            <span>Bạn vẫn dùng được Lịch, Hộp việc, Tập trung, Thói quen và Nhật ký.</span>
          </div>
          <div className="po-acts">
            <Link to="/goi" className="b w sm" onClick={() => useAssistant.getState().setPanel(false)}>
              Xem gói
            </Link>
            <button type="button" className="b sm" onClick={openFeedback}>
              Góp ý cho Nhịp
            </button>
            <button type="button" className="b sm" onClick={() => void useAuth.getState().refreshProfile()}>
              Kiểm tra lại lượt
            </button>
          </div>
        </div>
      ) : (
        <div className="composer-wrap">
          <AttachPreview image={attach.image} working={attach.working} error={attach.error} onRemove={attach.clear} disabled={busy} />
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              send(text, attach.image);
            }}
          >
            <AttachButton className="attach-btn" onPick={(f) => void attach.pick(f)} disabled={busy || attach.working}>
              <Icon name="image" size={18} />
            </AttachButton>
            <textarea
            data-tour="ask"
              ref={inputRef}
              rows={1}
              value={text}
              maxLength={2000}
              placeholder="Hỏi Trợ lý, ví dụ: dời việc tối sang sáng mai…"
              aria-label="Câu hỏi cho Trợ lý"
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const file = busy ? undefined : pastedImage(e);
                if (file) void attach.pick(file);
              }}
              onKeyDown={(e) => {
                if (isRealEnter(e) && !e.shiftKey) {
                  e.preventDefault();
                  send(text, attach.image);
                }
              }}
            />
            {busy ? (
              <button className="b sm stop-btn" type="button" onClick={stopAgent}>
                <Icon name="stop" size={12} />
                Dừng
              </button>
            ) : (
              <button
                className="b w send-btn"
                type="submit"
                disabled={(!text.trim() && !attach.image) || attach.working}
                aria-label="Gửi"
                title="Gửi (Enter)"
              >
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

/**
 * Một câu trả lời của Trợ lý. Bản mobile dùng lại và chỉ thay thẻ đề xuất qua `renderProposal` (truyền hàm cố định để memo có tác dụng).
 * memo: khi chữ đang chảy về chỉ câu đang trả lời vẽ lại, các câu cũ giữ nguyên.
 */
export const Answer = memo(function Answer({
  m,
  onDecide,
  canRetry,
  renderProposal,
}: {
  m: Msg;
  onDecide: (m: Msg, chosen: Set<string>) => void;
  canRetry: boolean;
  renderProposal?: (m: Msg, p: Proposal) => ReactNode;
}) {
  const done = m.steps.filter((s) => s.done).length;
  return (
    <div className="a">
      <div className="a-av ff" aria-hidden="true">
        <Firefly size={30} thinking={m.streaming} />
      </div>
      <div className="a-body">
        {m.steps.length > 0 &&
          (m.streaming ? (
            // bước đang chạy đã hiện ở dòng "đang nghĩ" bên dưới khi chưa có chữ, nên ở đây chỉ còn các bước đã xong
            visibleSteps(m).length > 0 && (
            <div className="steps">
              {groupSteps(visibleSteps(m)).map((g) => {
                const running = g.done < g.total;
                return (
                  <span key={g.tool} className={running ? 'run' : g.bad === g.total ? 'bad' : 'ok'}>
                    {running ? runningLabel(g.tool) : stepLabel(g.tool)}
                    {g.total > 1 && <em className="n">{running ? `${g.done}/${g.total}` : `×${g.total}`}</em>}
                  </span>
                );
              })}
            </div>
            )
          ) : (
            <details className="trace">
              <summary>
                Đã dùng {done} bước{m.meta ? elapsedLabel(m.meta.ms) : ''}
              </summary>
              <ol>
                {groupSteps(m.steps).map((g) => (
                  <li key={g.tool} className={g.bad === g.total ? 'bad' : ''}>
                    {stepLabel(g.tool)}
                    {g.total > 1 ? ` ×${g.total}` : ''}
                    {g.bad > 0 && g.bad < g.total ? ` (${g.bad} lỗi)` : ''}
                    {g.errors.length ? `: ${g.errors.join('; ')}` : ''}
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
            <span>{thinkingLabel(m.steps)}</span>
          </div>
        )}
        {m.error && <ErrorNote m={m} canRetry={canRetry} />}
        {m.proposal && (renderProposal ? renderProposal(m, m.proposal) : <ProposalCard m={m} p={m.proposal} onDecide={onDecide} />)}
      </div>
    </div>
  );
});

