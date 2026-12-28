import { useCoGoc } from '../../lib/coGoc';
import { useBanPhim } from '../../lib/banPhim';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Duck } from '../duck/Duck';
import { consentAndSendPending, hasConsent, sendToAgent, stopAgent } from '../../lib/agentActions';
import { warmAgent } from '../../lib/agentClient';
import { unscheduledTasks } from '../../lib/agentViews';
import { liveMsg } from '../../lib/proposalLive';
import { isMergeOnly, isOpen, waitingOf } from '../../lib/proposalMerge';
import { isRealEnter } from '../../lib/keys';
import { markAskedAssistant } from '../../lib/onboarding';
import { fmtClock, toIso, today } from '../../lib/time';
import { nextFrame } from '../../lib/tokenBuffer';
import { useAssistant, type Msg } from '../../store/assistant';
import { dailyLimit, remainingCredits, turnsLine, useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { anMung } from '../../ui/anMung';
import { EnableAssistant, SignInAssistant } from './AssistantIntro';
import { errorText, retryAgent } from './agentErrors';
import { BanNhap, DangNghi, dangViet } from './BanNhap';
import { parseChoices } from './choices';
import { MeoNhan } from './MeoNhan';
import { DoanThuyen, LoiChao } from './MoDau';
import { OverLimitNote, isOverLimit } from './OverLimitNote';
import { DecidedCard, WaitingCard, movedText } from './ProposalCard';
import { dayLabel } from './proposalParts';
import { RichText } from './RichText';
import './tro-ly.css';

/** page: trang Trợ lý trên máy tính; panel: khung bên phải; mobile: trang trên điện thoại; sheet: bảng trượt trên điện thoại. */
export type ChatVariant = 'page' | 'panel' | 'mobile' | 'sheet';

/** Câu mẫu trong ô nhắn, tự đổi ở màn mở đầu để người dùng thấy nhắn được những gì. */
const MAU = ['Ví dụ: mai 9h nộp hồ sơ', 'Ví dụ: dời việc sang mai', 'Ví dụ: tìm 2 tiếng ôn thi', 'Ví dụ: đừng xếp sau 21h'];
const MAU_MS = 3800;
const CAU_KE = 'Ví dụ: ôn thi 2 tiếng, mua quà';
/** Vịt vẫy cánh trong chừng này sau khi duyệt xong. */
const HAPPY_MS = 4000;
const UNDO_NEW_MS = 8000;
/** Chạm Gửi hai lần liền: nút đã thành Dừng, lần chạm thừa trong chừng này không được hủy câu vừa gửi. */
const CHAM_THUA_MS = 700;
/** Cách đáy bao nhiêu px thì vẫn coi là đang ở cuối cuộc trò chuyện. */
const NEAR_BOTTOM = 80;

/**
 * Theo cuộc trò chuyện: có chữ mới thì xuống cuối nếu người dùng đang ở gần cuối; có thẻ đề xuất thì dừng ở đầu thẻ
 * để đọc từ trên xuống. Có bản nháp thì dừng ở đầu câu trả lời để vừa thấy trạng thái vừa thấy việc hiện dần. Tích, sửa giờ trên thẻ không làm danh sách nhảy.
 */
function useFollow(listRef: RefObject<HTMLElement | null>, msgs: readonly Msg[]) {
  const last = msgs.at(-1);
  const stick = useRef(true);
  const seen = useRef({ count: 0, card: 0, nhap: 0, first: true });
  const cancel = useRef<(() => void) | null>(null);
  const card = last?.proposal ? last.id : 0;
  const nhap = last?.draft?.length ?? 0;
  useEffect(() => {
    const was = seen.current;
    const grew = msgs.length > was.count;
    const newCard = card !== 0 && card !== was.card && last?.proposal?.state === 'pending';
    seen.current = { count: msgs.length, card, nhap, first: false };
    if (grew) stick.current = true;
    const theoNhap = stick.current && (nhap > 0 || (newCard && Boolean(last?.tuNhap)));
    if (newCard) stick.current = false;
    if (!theoNhap && (newCard ? last?.tuNhap : !stick.current)) return; // thẻ thay bản nháp tại chỗ: người dùng đang đọc đâu thì yên đó
    cancel.current?.();
    cancel.current = nextFrame(() => {
      cancel.current = null;
      const el = listRef.current;
      if (!el) return;
      // câu trả lời không có thẻ mà bên dưới còn thẻ đang chờ: dừng ở đầu câu trả lời, đừng cuộn quá nó
      const tren = !newCard && !last?.streaming && !last?.proposal && last?.role === 'assistant' && Boolean(el.querySelector('.tro-decide'));
      const target = el.querySelector<HTMLElement>(theoNhap || tren ? `[data-dau="${last?.id}"]` : newCard ? `[data-msg="${card}"]` : '[data-khong]');
      const top = target ? target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 10 : el.scrollHeight;
      el.scrollTo?.({ top, behavior: was.first || (last?.streaming && nhap === was.nhap) ? 'auto' : 'smooth' });
    });
    // chỉ theo nội dung câu cuối, không theo mọi thay đổi của thẻ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs.length, last?.text, last?.steps, last?.streaming, last?.error, last?.draft, card, listRef]);
  useEffect(() => () => cancel.current?.(), []);
  return useCallback(() => {
    const el = listRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
  }, [listRef]);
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

/** Câu mẫu đang hiện; đứng yên khi ô nhắn đang được dùng. */
function useCauMau(chay: boolean): string {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!chay) return;
    const id = setInterval(() => {
      if (!document.activeElement?.matches('.tro textarea')) setI((x) => (x + 1) % MAU.length);
    }, MAU_MS);
    return () => clearInterval(id);
  }, [chay]);
  return MAU[i]!;
}

/** Màn mở đầu của trang Trợ lý: báo cho tranh nền (SceneArt) để cảnh sáng lên. */
function useMoCanh(kieu: '' | 'chao' | 'gioi-thieu') {
  useLayoutEffect(() => {
    if (!kieu) return;
    document.documentElement.dataset.troMo = kieu;
    return () => {
      delete document.documentElement.dataset.troMo;
    };
  }, [kieu]);
}

export function AgentChat({ variant = 'page' }: { variant?: ChatVariant }) {
  const [consent, setConsent] = useState(hasConsent);
  const stored = useAssistant((s) => s.msgs);
  const data = useStore((s) => s.data);
  const msgs = useMemo(() => stored.map((m) => liveMsg(data, m)), [stored, data]);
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
  const guiLuc = useRef(0);

  const signedOut = configured && !user;
  const ready = !signedOut && consent;
  const out = configured && Boolean(user) && remainingCredits(profile) <= 0;
  const last = msgs.at(-1);
  // mọi mục còn chờ nằm chung một thẻ sau câu trả lời cuối; đang trả lời câu mới thì thẻ đứng yên trên câu vừa hỏi
  const settled = busy && msgs.some((m) => m.role === 'user') ? msgs.slice(0, msgs.map((m) => m.role).lastIndexOf('user')) : msgs;
  const { fresh, older } = waitingOf(settled);
  const end = settled.at(-1);
  const waitingCard = Boolean(fresh || older.length);
  const done = !fresh && older.length && end?.proposal && end.proposal.state !== 'pending' ? end : undefined;
  const said = msgs.filter((m) => !isMergeOnly(m)).at(-1); // câu Trợ lý nói sau cùng, bỏ qua thẻ kết quả tự sinh khi duyệt mục cũ
  const choices = !busy && !out && said?.role === 'assistant' && !said.error && !said.proposal ? parseChoices(said.text) : null;
  const happy = useJustDone(last);
  const vit = busy || out ? undefined : happy ? 'done' : 'idle';
  const trang = variant === 'page' || variant === 'mobile';
  const opening = ready && !out && !busy && msgs.length === 0;
  const canh = trang && (opening || !ready);
  useMoCanh(!canh ? '' : ready ? 'chao' : 'gioi-thieu');
  const [meo, setMeo] = useState(false);
  const [ke, setKe] = useState('');
  const mau = useCauMau(opening && !draft);
  const keyboard = useBanPhim((s) => s.phim === 'trang') && variant === 'mobile';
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

  // duyệt xong: chiều tối thả đèn trời theo số việc vừa thêm, bay phía sau cuộc trò chuyện
  const duyetLuc = last?.proposal?.state === 'applied' ? (last.proposal.decidedAt ?? 0) : 0;
  useEffect(() => {
    if (!trang || Date.now() - duyetLuc > 1500) return;
    anMung(useAssistant.getState().msgs.at(-1)?.proposal?.results?.filter((r) => r.ok).length ?? 0, { sau: true });
  }, [duyetLuc, trang]);

  // ô nhập cao theo chữ
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '44px';
    el.style.height = `${Math.min(140, Math.max(44, el.scrollHeight))}px`;
  }, [draft, ready, out]);

  const send = (text: string) => {
    if (!text.trim() || isOverLimit(text) || busy || out) return;
    guiLuc.current = Date.now();
    markAskedAssistant(); // bước "Hỏi Trợ lý một câu" trong Bắt đầu với Nhịp
    void sendToAgent(text);
  };
  const submit = () => {
    if (!draft.trim() || isOverLimit(draft) || busy || out) return;
    setDraft('');
    send(draft);
  };
  /** Điền câu vào ô nhắn để người dùng viết tiếp; `moi`: câu mẫu mờ hiện khi ô trống. */
  const fill = (text: string, moi?: string) => {
    if (moi) setKe(moi);
    setDraft(text);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(text.length, text.length);
    });
  };

  const answer = (m: Msg) => {
    if (m.role === 'user') {
      return (
        <div key={m.id} className="tro-me">
          {m.text}
        </div>
      );
    }
    const below = older.includes(m);
    const moved = m.proposal?.state === 'pending' && m !== fresh && (below || !isOpen(m)) ? movedText(msgs, m, below) : '';
    return (
      <Answer
        key={m.id}
        m={m}
        text={m === said && choices ? choices.body : m.text}
        canRetry={m === last && !busy}
        out={out}
        moved={moved}
        card={m === fresh || m === done || moved ? 'an' : m === last ? 'cuoi' : 'cu'}
        vit={m === last && !waitingCard ? vit : undefined}
      />
    );
  };

  useCoGoc('co-tro', variant === 'mobile');
  useCoGoc('co-tro-trang', variant === 'page');
  return (
    <div className={`tro pg-ai tro--${variant}${keyboard ? ' is-typing' : ''}${canh ? ' tro--mo' : ''}`}>
      {canh && <DoanThuyen viec={ready ? waiting : 0} />}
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
                  <LoiChao waiting={waiting} gui={send} keViec={() => fill('', CAU_KE)} xemMeo={() => setMeo(true)} />
                )
              ) : (
                <>
                  {restoredAt !== null && <p className="tro-mark">Cuộc trò chuyện {whenText(restoredAt)}</p>}
                  {settled.map(answer)}
                  {waitingCard && <WaitingCard key={fresh?.id ?? 'truoc'} fresh={fresh} older={older} done={done} vit={vit} locked={busy && !fresh} />}
                  {msgs.slice(settled.length).map(answer)}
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
            {!busy && !(canh && opening) && !(vit && (waitingCard || last?.proposal)) && (
              <div className={'tro-shore' + (msgs.length ? '' : ' swim')}>
                <Duck state={happy ? 'done' : 'idle'} size={60} className={out ? 'sleepy' : undefined} />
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
                    placeholder={opening ? ke || mau : 'Ví dụ: mai 9h nộp hồ sơ'}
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
                    <button key="dung" type="button" className="u-btn u-btn--quiet" onClick={() => Date.now() - guiLuc.current >= CHAM_THUA_MS && stopAgent()}>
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
          <MeoNhan
            open={meo}
            onClose={() => setMeo(false)}
            onDung={(cau) => {
              setMeo(false);
              fill(cau);
            }}
          />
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
      {limit && <p>Lượt mới có lúc 0 giờ.</p>}
      <div className="tro-start-acts">
        <Link to="/goi" className="u-btn u-btn--primary" onClick={() => useAssistant.getState().setPanel(false)}>
          Xin thêm lượt
        </Link>
      </div>
    </div>
  );
}

const NONE: readonly Msg[] = [];

/**
 * Một câu trả lời. memo: khi chữ đang chảy về chỉ câu đang trả lời vẽ lại. `card`: thẻ của câu này đã hiện ở chỗ khác, là thẻ cuối, hay
 * thẻ cũ. `moved`: câu thay cho thẻ khi các mục đã nằm ở thẻ bên dưới.
 */
const Answer = memo(function Answer({ m, text, canRetry, out, moved, card, vit }: {
  m: Msg; text: string; canRetry: boolean; out: boolean; moved: string; card: 'an' | 'cuoi' | 'cu'; vit?: 'idle' | 'done';
}) {
  const p = m.proposal;
  const drafting = Boolean(m.streaming && m.draft?.length);
  // lời của thẻ đang chờ nằm ngay trong thẻ
  const inCard = p?.state === 'pending' && !moved && isOpen(m);
  return (
    <>
      {m.note && <p className="tro-mark">{m.note}</p>}
      {(text || moved) && !drafting && !inCard && (
        <div className="tro-say" data-dau={m.id}>
          {text && <RichText text={text} />}
          {moved && <p className="tro-chuyen">{moved}</p>}
        </div>
      )}
      {/* có bản nháp thì chữ trả lời thế chỗ dòng trạng thái, để danh sách bên dưới không nhảy hai lần */}
      {m.streaming && !(m.draft?.length && dangViet(m)) && (
        <div className="tro-cho" data-dau={text && !drafting ? undefined : m.id}>
          <DangNghi m={m} />
        </div>
      )}
      {drafting && <BanNhap ops={m.draft!} loi={dangViet(m) ? text : ''} id={dangViet(m) ? m.id : undefined} />}
      {m.error && (
        <div className="tro-card small" role="alert">
          <p>{errorText(m.error, m.refunded)}</p>
          {canRetry && !out && (
            <div className="tro-links">
              <button type="button" className="tro-link" onClick={() => retryAgent(m.id)}>
                Thử lại
              </button>
            </div>
          )}
        </div>
      )}
      {p && card !== 'an' && (p.state === 'pending' ? <WaitingCard fresh={m} older={NONE} vit={vit} /> : <DecidedCard m={m} last={card === 'cuoi'} vit={vit} />)}
    </>
  );
});
