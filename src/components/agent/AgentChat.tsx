import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Duck } from '../duck/Duck';
import { consentAndSendPending, hasConsent, sendToAgent, stopAgent } from '../../lib/agentActions';
import { warmAgent } from '../../lib/agentClient';
import { unscheduledTasks } from '../../lib/agentViews';
import { isRealEnter } from '../../lib/keys';
import { markAskedAssistant } from '../../lib/onboarding';
import { quickProposal } from '../../lib/proposalEdit';
import { fmtClock, toIso, today } from '../../lib/time';
import { nextFrame } from '../../lib/tokenBuffer';
import { useAssistant, type Msg } from '../../store/assistant';
import { dailyLimit, remainingCredits, turnsLine, useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { EnableAssistant, SignInAssistant } from './AssistantIntro';
import { errorText, retryAgent } from './agentErrors';
import { parseChoices } from './choices';
import { OverLimitNote, isOverLimit } from './OverLimitNote';
import { DecideButtons, ProposalCard, isOpen } from './ProposalCard';
import { dayLabel } from './proposalParts';
import { RichText } from './RichText';
import { runningLabel, UNKNOWN_RUNNING } from './stepLabels';
import './tro-ly.css';

/** page: trang Trợ lý trên máy tính; panel: khung bên phải; mobile: trang trên điện thoại; sheet: bảng trượt trên điện thoại. */
export type ChatVariant = 'page' | 'panel' | 'mobile' | 'sheet';

/** Vịt vẫy cánh trong chừng này sau khi duyệt xong. */
const HAPPY_MS = 4000;
const UNDO_NEW_MS = 8000;
/** Cách đáy bao nhiêu px thì vẫn coi là đang ở cuối cuộc trò chuyện. */
const NEAR_BOTTOM = 80;

interface Suggestion {
  title: string;
  sub: string;
  prompt: string;
  /** câu cần viết tiếp: điền vào ô nhập thay vì gửi ngay */
  fill?: boolean;
}

function suggestions(waiting: number): Suggestion[] {
  return [
    ...(waiting ? [{ title: 'Xếp Hộp việc vào giờ trống', sub: `${waiting} việc chưa có giờ`, prompt: 'Xếp giúp mình các việc trong Hộp việc vào giờ trống mấy ngày tới' }] : []),
    { title: 'Chuẩn bị cho ngày mai', sub: 'Xem lịch và việc cần xếp sớm', prompt: 'Chuẩn bị cho ngày mai' },
    { title: 'Nhập thời khóa biểu', sub: 'Dán lịch học hoặc lịch ca, Nhịp tạo lịch lặp', prompt: 'Thêm lịch lặp hằng tuần từ tuần sau, nhắc trước 10 phút: ', fill: true },
    { title: 'Thêm việc bằng một câu', sub: '“Gọi nha sĩ thứ 6 lúc 9h”', prompt: 'Gọi nha sĩ thứ 6 lúc 9h', fill: true },
  ];
}

/** Trợ lý đang làm gì, nói bằng chữ thường. */
function thinkingLabel(m: Msg): string {
  const running = m.steps.find((s) => !s.done);
  if (running) return runningLabel(running.tool);
  if (m.text) return 'Đang trả lời…';
  return m.steps.length ? UNKNOWN_RUNNING : 'Đang xem lịch của bạn…';
}

/**
 * Theo cuộc trò chuyện: có chữ mới thì xuống cuối nếu người dùng đang ở gần cuối; có thẻ đề xuất thì dừng ở đầu thẻ
 * để đọc từ trên xuống. Tích, sửa giờ trên thẻ không làm danh sách nhảy.
 */
function useFollow(listRef: RefObject<HTMLElement | null>, msgs: readonly Msg[]) {
  const last = msgs.at(-1);
  const stick = useRef(true);
  const seen = useRef({ count: 0, card: 0, first: true });
  const cancel = useRef<(() => void) | null>(null);
  const card = last?.proposal ? last.id : 0;
  useEffect(() => {
    const was = seen.current;
    const grew = msgs.length > was.count;
    const newCard = card !== 0 && card !== was.card && last?.proposal?.state === 'pending';
    seen.current = { count: msgs.length, card, first: false };
    if (grew) stick.current = true;
    if (newCard) stick.current = false;
    if (!newCard && !stick.current) return;
    cancel.current?.();
    cancel.current = nextFrame(() => {
      cancel.current = null;
      const el = listRef.current;
      if (!el) return;
      const target = newCard ? el.querySelector<HTMLElement>(`[data-msg="${card}"]`) : null;
      const top = target ? target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 10 : el.scrollHeight;
      el.scrollTo?.({ top, behavior: was.first || last?.streaming ? 'auto' : 'smooth' });
    });
    // chỉ theo nội dung câu cuối, không theo mọi thay đổi của thẻ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs.length, last?.text, last?.steps, last?.streaming, last?.error, card, listRef]);
  useEffect(() => () => cancel.current?.(), []);
  return useCallback(() => {
    const el = listRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
  }, [listRef]);
}

/** Bàn phím điện thoại đang mở: nhường chỗ cho cuộc trò chuyện, ẩn thanh dưới và đầu trang. */
function useKeyboardOpen(active: boolean): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    let tallest = vv.height;
    const check = () => {
      tallest = Math.max(tallest, vv.height);
      const typing = document.activeElement?.matches('.tro textarea, .tro input') ?? false;
      setOpen(typing && tallest - vv.height > 120);
    };
    vv.addEventListener('resize', check);
    return () => vv.removeEventListener('resize', check);
  }, [active]);
  useEffect(() => {
    if (!open) return;
    document.documentElement.dataset.phim = '1';
    return () => {
      delete document.documentElement.dataset.phim;
    };
  }, [open]);
  return open;
}

/** Vừa duyệt xong thì true trong vài giây. */
function useJustDone(last: Msg | undefined): boolean {
  const at = last?.proposal?.state === 'applied' && last.proposal.results?.some((r) => r.ok) ? (last.proposal.decidedAt ?? 0) : 0;
  const [, tick] = useState(0);
  const left = at + HAPPY_MS - Date.now();
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => tick((n) => n + 1), left);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  return left > 0;
}

export function AgentChat({ variant = 'page' }: { variant?: ChatVariant }) {
  const [consent, setConsent] = useState(hasConsent);
  const msgs = useAssistant((s) => s.msgs);
  const busy = useAssistant((s) => s.busy);
  const draft = useAssistant((s) => s.draft);
  const setDraft = useAssistant((s) => s.setDraft);
  const restoredAt = useAssistant((s) => s.restoredAt);
  const configured = useAuth((s) => s.configured);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const waiting = useStore((s) => unscheduledTasks(s.data.tasks).length);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const wasBusy = useRef(busy);

  const signedOut = configured && !user;
  const ready = !signedOut && consent;
  const out = configured && Boolean(user) && remainingCredits(profile) <= 0;
  const last = msgs.at(-1);
  const newest = msgs.filter((m) => m.proposal).at(-1);
  const deciding = ready && !busy && isOpen(newest) ? newest : undefined;
  const choices = !busy && !out && last?.role === 'assistant' && !last.error && !last.proposal ? parseChoices(last.text) : null;
  const happy = useJustDone(last);
  const keyboard = useKeyboardOpen(variant === 'mobile');
  const onScroll = useFollow(listRef, msgs);

  useEffect(() => {
    warmAgent();
  }, []);

  // trả lời xong thì trả con trỏ về ô nhập; trên điện thoại thì không, vì bàn phím sẽ bật lên che câu trả lời
  useEffect(() => {
    if (wasBusy.current && !busy && (variant === 'page' || variant === 'panel')) {
      const at = document.activeElement;
      if (!at || at === document.body || at.closest('.tro')) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }
    wasBusy.current = busy;
  }, [busy, variant]);

  // ô nhập cao theo chữ
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '44px';
    el.style.height = `${Math.min(140, Math.max(44, el.scrollHeight))}px`;
  }, [draft, ready, out]);

  const send = (text: string) => {
    if (!text.trim() || isOverLimit(text) || busy || out) return;
    markAskedAssistant(); // bước "Hỏi Trợ lý một câu" trong Bắt đầu với Nhịp
    void sendToAgent(text);
  };
  const submit = () => {
    if (!draft.trim() || isOverLimit(draft) || busy || out) return;
    setDraft('');
    send(draft);
  };
  const pick = (s: Suggestion) => {
    if (!s.fill) return send(s.prompt);
    setDraft(s.prompt);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(s.prompt.length, s.prompt.length);
    });
  };

  return (
    <div className={`tro pg-ai tro--${variant}${keyboard ? ' is-typing' : ''}`}>
      <Head variant={variant} ready={ready} />
      {!ready ? (
        <div className="tro-list">
          <div>
            {signedOut ? (
              <SignInAssistant />
            ) : (
              <EnableAssistant
                onEnable={() => {
                  setConsent(true);
                  consentAndSendPending();
                }}
              />
            )}
          </div>
        </div>
      ) : (
        <>
          <NewChatNote />
          <div ref={listRef} onScroll={onScroll} className="tro-list" aria-live="polite" aria-relevant="additions">
            <div>
              {msgs.length === 0 ? (
                out ? (
                  <OutOfTurns />
                ) : (
                  <div className="tro-start">
                    <h2>Hôm nay mình giúp gì?</h2>
                    <div className="tro-ideas">
                      {suggestions(waiting).map((s) => (
                        <button key={s.title} type="button" onClick={() => pick(s)}>
                          <b>{s.title}</b>
                          <small>{s.sub}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )
              ) : (
                <>
                  {restoredAt !== null && <p className="tro-mark">Cuộc trò chuyện {whenText(restoredAt)}</p>}
                  {msgs.map((m) =>
                    m.role === 'user' ? (
                      <div key={m.id} className="tro-me">
                        {m.text}
                      </div>
                    ) : (
                      <Answer key={m.id} m={m} text={m === last && choices ? choices.body : m.text} canRetry={m === last && !busy} out={out} inline={isOpen(m) && m !== deciding} />
                    ),
                  )}
                  {choices && (
                    <div className="tro-choices" role="group" aria-label="Chọn câu trả lời">
                      {choices.options.map((o) => (
                        <button key={o} type="button" onClick={() => send(o)}>
                          {o}
                        </button>
                      ))}
                    </div>
                  )}
                  {out && !busy && <OutOfTurns small />}
                </>
              )}
            </div>
          </div>
          <div className="tro-dock">
            {!busy && (
              <div className={'tro-shore' + (msgs.length || deciding ? '' : ' swim')}>
                <Duck state={happy ? 'done' : 'idle'} size={60} className={out ? 'sleepy' : undefined} />
                {deciding && <DecideButtons m={deciding} />}
              </div>
            )}
            {!out && (
              <>
                <OverLimitNote text={draft} />
                <form
                  className="tro-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                  }}
                >
                  <textarea
                    data-tour="ask"
                    ref={inputRef}
                    rows={1}
                    value={draft}
                    placeholder="Ví dụ: mai 9h họp nhóm"
                    aria-label="Nhắn Trợ lý"
                    enterKeyHint="send"
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (isRealEnter(e) && !e.shiftKey) {
                        e.preventDefault();
                        submit();
                      }
                    }}
                  />
                  {/* key khác nhau: nếu dùng lại một nút, bấm Dừng xong nó thành nút Gửi và gửi lại ngay câu vừa trả về */}
                  {busy ? (
                    <button key="dung" type="button" className="u-btn u-btn--quiet" onClick={stopAgent}>
                      Dừng
                    </button>
                  ) : (
                    <button key="gui" type="submit" className="u-btn u-btn--primary" disabled={!draft.trim() || isOverLimit(draft)}>
                      Gửi
                    </button>
                  )}
                </form>
              </>
            )}
            {variant === 'page' && <p className="tro-private">Nhật ký không bao giờ được gửi cho AI.</p>}
          </div>
        </>
      )}
    </div>
  );
}

/** "lúc 9:32"; khác hôm nay thì kèm ngày. */
function whenText(ms: number): string {
  const d = new Date(ms);
  const day = toIso(d);
  const clock = fmtClock(d.getHours() * 60 + d.getMinutes());
  return day === today() ? `lúc ${clock}` : `${dayLabel(day)} lúc ${clock}`;
}

function Head({ variant, ready }: { variant: ChatVariant; ready: boolean }) {
  const hasMsgs = useAssistant((s) => s.msgs.length > 0);
  const busy = useAssistant((s) => s.busy);
  const newChat = useAssistant((s) => s.newChat);
  const setPanel = useAssistant((s) => s.setPanel);
  const setMemory = useAssistant((s) => s.setMemoryOpen);
  const signedIn = useAuth((s) => s.configured && Boolean(s.user));
  const profile = useAuth((s) => s.profile);
  const floating = variant === 'panel' || variant === 'sheet';
  return (
    <header className="tro-head">
      <div>
        <h1>Trợ lý</h1>
        {ready && signedIn && <p>{turnsLine(profile)}</p>}
      </div>
      {ready && (
        <button
          type="button"
          className="tro-link"
          onClick={() => {
            // bảng trượt đóng trước để không chồng hai bảng
            if (variant === 'sheet') setPanel(false);
            setMemory(true);
          }}
        >
          Điều đã nhớ
        </button>
      )}
      {ready && hasMsgs && (
        <button type="button" className="tro-link" disabled={busy} onClick={newChat}>
          Chat mới
        </button>
      )}
      {floating && (
        <button type="button" className="tro-link" onClick={() => setPanel(false)}>
          Đóng
        </button>
      )}
    </header>
  );
}

/** Vừa mở cuộc mới: cho lấy lại cuộc cũ trong vài giây. */
function NewChatNote() {
  const prev = useAssistant((s) => s.prev);
  const restore = useAssistant((s) => s.restoreChat);
  const forget = useAssistant((s) => s.forgetPrev);
  useEffect(() => {
    if (!prev) return;
    const id = setTimeout(forget, UNDO_NEW_MS);
    return () => clearTimeout(id);
  }, [prev, forget]);
  if (!prev) return null;
  return (
    <div className="tro-note" role="status">
      Đã mở cuộc trò chuyện mới
      <button type="button" className="tro-link" onClick={restore}>
        Hoàn tác
      </button>
    </div>
  );
}

function OutOfTurns({ small = false }: { small?: boolean }) {
  const profile = useAuth((s) => s.profile);
  const limit = dailyLimit(profile);
  return (
    <div className={small ? 'tro-card small' : 'tro-start'} data-tour="ask">
      <h2>{limit ? `Bạn đã dùng hết ${limit} lượt hôm nay` : 'Bạn đã dùng hết lượt'}</h2>
      <p>{limit ? 'Lượt mới có lúc 0 giờ. ' : ''}Trong lúc chờ, Xếp nhanh vẫn tìm giờ trống cho việc của bạn, không giới hạn.</p>
      <div className="tro-start-acts">
        <button type="button" className="u-btn u-btn--primary" onClick={quickProposal}>
          Xếp nhanh không cần AI
        </button>
        <Link to="/goi" className="tro-link" onClick={() => useAssistant.getState().setPanel(false)}>
          Xin thêm lượt
        </Link>
      </div>
    </div>
  );
}

/** Một câu trả lời. memo: khi chữ đang chảy về chỉ câu đang trả lời vẽ lại. */
const Answer = memo(function Answer({ m, text, canRetry, out, inline }: { m: Msg; text: string; canRetry: boolean; out: boolean; inline: boolean }) {
  return (
    <>
      {m.note && <p className="tro-mark">{m.note}</p>}
      {text && (
        <div className="tro-say">
          <RichText text={text} />
        </div>
      )}
      {m.streaming && (
        <div className="tro-say tro-think" role="status">
          <Duck state="think" size={52} />
          <span>{thinkingLabel(m)}</span>
        </div>
      )}
      {m.error && (
        <div className="tro-card small" role="alert">
          <p>{errorText(m.error, m.refunded)}</p>
          {canRetry && !out && (
            <div className="tro-links">
              <button type="button" className="tro-link" onClick={() => retryAgent(m.id)}>
                Thử lại
              </button>
              <button type="button" className="tro-link" onClick={quickProposal}>
                Xếp nhanh không cần AI
              </button>
            </div>
          )}
        </div>
      )}
      {m.proposal && (
        <div data-msg={m.id} className="tro-slot">
          <ProposalCard m={m} inline={inline} />
        </div>
      )}
    </>
  );
});
