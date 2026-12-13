import { SchedulePreference } from '../components/agent/SchedulePreference';
import { selectionConflict } from '../lib/agentOps';
import { memo, useEffect, useRef, useState } from 'react';
import { Answer, exampleCards, pickExample, useAssistantPulse, useStickToBottom } from '../components/agent/AgentChat';
import { EnableAssistant, SignInAssistant } from '../components/agent/AssistantIntro';
import { PlanInterestPrompt } from '../components/agent/PlanInterestPrompt';
import {
  APPROVE_HINT,
  CompactLine,
  GoneNote,
  NEWER_PROPOSAL_NOTE,
  ProposalRowBody,
  opLabelColor,
  useCardTone,
  ResultNote,
  RuleNote,
  approveLabel,
  dateOf,
  dayName,
  groupTitle,
  goneReason,
  groupPickable,
  groupByDay,
  hasNewerProposal,
  initialChoice,
  isMemoryOp,
  isSeriesOp,
  proposalHeading,
  startOf,
} from '../components/agent/proposalParts';
import { consentAndSendPending, decideProposal, hasConsent, sendToAgent, stopAgent } from '../lib/agentActions';
import { warmAgent, type AgentOp } from '../lib/agentClient';
import { snapshotVersion } from '../lib/agentSnapshot';
import { useGoogleBusy } from '../lib/googleCalendar';
import { isRealEnter } from '../lib/keys';
import { fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { UNSCHEDULED } from '../lib/labels';
import { useAssistant, type Msg, type Proposal } from '../store/assistant';
import { Link } from 'react-router-dom';
import { remainingCredits, trialQuotaShort, trialQuotaTiny, useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { MAX_MEMORIES } from '../store/types';
import { MemoryButton } from '../components/MemoryDialog';
import { MIcon } from './MobileIcons';
import './assistant.css';
import { Firefly } from '../components/agent/Firefly';
import { AttachButton, AttachPreview, UserBubble, useImageAttachment } from '../components/agent/ImageAttach';
import { markAskedAssistant } from '../lib/onboarding';

export function MobileAssistant() {
  return <MobileAssistantContent isSheet={false} />;
}

export function MobileAssistantContent({ isSheet }: { isSheet: boolean }) {
  const tone = useCardTone();
  const [consent, setConsent] = useState(hasConsent);
  const msgs = useAssistant((s) => s.msgs);
  const busy = useAssistant((s) => s.busy);
  const fallback = useAssistant((s) => s.fallback);
  const clear = useAssistant((s) => s.clear);
  const setPanel = useAssistant((s) => s.setPanel);
  const setFallback = useAssistant((s) => s.setFallback);
  const { today, now } = useClock();
  const configured = useAuth((s) => s.configured);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const [text, setText] = useState('');
  const attach = useImageAttachment();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pulse = useAssistantPulse(today);

  useEffect(() => {
    warmAgent();
  }, []);

  const onListScroll = useStickToBottom(listRef, msgs, busy);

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
  const icon = <Firefly size={56} />;

  return (
    <div className={`pg-ai m-ai ${tone === 'light' ? 'day' : ''}`}>
      <header className={'m-ai-head ' + (isSheet ? 'sheet' : 'm-topbar')}>
        <div className="m-ai-title">
          <Firefly size={30} />
          <h1 className={isSheet ? 'm-display m-ai-h1' : 'm-topbar-title'}>Trợ lý Nhịp</h1>
          {configured && user && (
            <span className="m-num m-ai-quota" title={trialQuotaShort(profile)} aria-label={trialQuotaShort(profile)}>
              {trialQuotaTiny(profile)}
            </span>
          )}
        </div>
        <div className="m-ai-tools">
          {/* trong sheet Trợ lý: đóng sheet trước để không chồng hai bảng (Back đóng cả hai) */}
          <MemoryButton mobile onBeforeOpen={isSheet ? () => useAssistant.getState().setPanel(false) : undefined} />
          {msgs.length > 0 && (
            <button type="button" className="m-btn m-ai-new" disabled={busy} onClick={clear}>
              Mới
            </button>
          )}
          {isSheet && (
            <button type="button" className="m-icon-btn" onClick={() => setPanel(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          )}
        </div>
      </header>

      {configured && !user ? (
        <div className="m-ai-center">
          <SignInAssistant icon={icon} buttonClass="m-btn m-btn--primary m-btn--tall" />
        </div>
      ) : !consent ? (
        <div className="m-ai-center">
          <EnableAssistant
            icon={icon}
            buttonClass="m-btn m-btn--primary m-btn--tall"
            onEnable={() => {
              setConsent(true);
              consentAndSendPending();
            }}
          />
        </div>
      ) : (
        <>
          <div ref={listRef} onScroll={onListScroll} className="m-ai-list m-no-sb" aria-live="polite">
            {msgs.length === 0 && (
              <div className="hello">
                <div className="ic">{icon}</div>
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
                        thói quen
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
                  {(isSheet ? exampleCards(now).slice(0, 3) : exampleCards(now)).map((e) => (
                    <button key={e.prompt} type="button" className="ex-card" onClick={() => pickExample(e, send, setText, inputRef.current)}>
                      <span className={`ex-ic ${e.tone}`} aria-hidden="true">
                        <MIcon name={e.icon} size={16} />
                      </span>
                      <span className="ex-txt">
                        <b>{e.title}</b>
                        <small>{e.sub}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {msgs.map((m, i) =>
              m.role === 'user' ? (
                <UserBubble key={m.id} m={m} />
              ) : (
                <Answer
                  key={m.id}
                  m={m}
                  onDecide={decideProposal}
                  canRetry={i === msgs.length - 1 && !busy}
                  renderProposal={renderMobileProposal}
                />
              ),
            )}

            {fallback && last?.error && last.id === fallback.msgId && !busy && (
              <button
                type="button"
                className="m-btn m-btn--primary m-ai-fb"
                onClick={() => {
                  fallback.run();
                  setFallback(null);
                }}
              >
                {fallback.label}
              </button>
            )}
            {!busy && <PlanInterestPrompt buttonClass="m-btn" />}
          </div>

          <div className={'m-ai-dock' + (isSheet ? ' sheet' : '')}>
            {outOfCredits ? (
              <div className="m-card m-ai-out compact" data-tour="ask">
                <div className="m-ai-out-row">
                  <b>Đã hết lượt Trợ lý</b>
                  <Link to="/goi" className="m-btn m-btn--primary" onClick={() => useAssistant.getState().setPanel(false)}>
                    Xem gói
                  </Link>
                </div>
                <div className="m-ai-out-sub">
                  <button type="button" onClick={openFeedback}>
                    Góp ý
                  </button>
                  <button type="button" onClick={() => void useAuth.getState().refreshProfile()}>
                    Kiểm tra lại lượt
                  </button>
                </div>
              </div>
            ) : (
              <>
                <AttachPreview image={attach.image} working={attach.working} error={attach.error} onRemove={attach.clear} disabled={busy} />
                <form
                  className="m-ai-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(text, attach.image);
                  }}
                >
                  <AttachButton className="m-ai-attach" onPick={(f) => void attach.pick(f)} disabled={busy || attach.working}>
                    <MIcon name="image" size={19} />
                  </AttachButton>
                  <input
                    data-tour="ask"
                    ref={inputRef}
                    value={text}
                    maxLength={2000}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (isRealEnter(e) && !e.shiftKey) {
                        e.preventDefault();
                        send(text, attach.image);
                      }
                    }}
                    placeholder="Nhắn Nhịp xếp việc, dời giờ..."
                    aria-label="Câu hỏi cho Trợ lý"
                  />
                  {busy ? (
                    <button type="button" className="m-btn" onClick={stopAgent}>
                      Dừng
                    </button>
                  ) : (
                    <button type="submit" className="m-btn m-btn--primary" disabled={(!text.trim() && !attach.image) || attach.working}>
                      Gửi
                    </button>
                  )}
                </form>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Dòng đề xuất không nhóm: luôn kèm ngày để người duyệt biết việc rơi vào hôm nào. */
function DatedLine({ o }: { o: AgentOp }) {
  const d = dateOf(o);
  const hasTime = startOf(o) >= 0 || isMemoryOp(o) || isSeriesOp(o);
  return (
    <span className="m-ln">
      {d && <span className="m-day">{dayName(d)}</span>}
      {hasTime ? <CompactLine o={o} /> : <span className="cl">{o.preview}</span>}
    </span>
  );
}

/** Hàm cố định (không tạo mới mỗi lần vẽ) để Answer memo bỏ qua các câu cũ khi chữ đang chảy về. */
const renderMobileProposal = (mm: Msg, p: Proposal) => <MobileProposalCard m={mm} p={p} />;

/** memo như ProposalCard: thẻ chỉ dùng `m.id` và `p`. */
const MobileProposalCard = memo(function MobileProposalCard({ m, p }: { m: Msg; p: Proposal }) {
  const tone = useCardTone();
  // đề xuất sau hạn chót, trái điều đã nhớ hoặc trùng giờ để trống sẵn, giống desktop
  const [picked, setChosen] = useState<Set<string>>(() => initialChoice(p));
  // mục bị thẻ mới thay hay bị rút lại: bỏ khỏi lựa chọn, không duyệt được nữa
  const chosen = new Set([...picked].filter((id) => !p.superseded?.[id]));
  const live = p.ops.filter((o) => !goneReason(p, o));
  const tasks = useStore((s) => s.data.tasks);
  const labels = useStore((s) => s.data.labels);
  const conflict = selectionConflict(p.ops, chosen, labels);
  const memories = useStore((s) => s.data.memories);
  const series = useStore((s) => s.data.taskSeries);
  const busyWindows = useGoogleBusy();
  const pending = p.state === 'pending';
  const stale = pending && snapshotVersion(tasks, memories.slice(0, MAX_MEMORIES), busyWindows, series) !== p.version;
  const newer = useAssistant((s) => hasNewerProposal(s.msgs, m));
  const colorOf = (o: AgentOp) => opLabelColor(o, tasks, labels);

  const toggleOp = (id: string) => {
    if (!pending || p.superseded?.[id]) return;
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleMany = (pickable: AgentOp[]) => {
    if (!pending || !pickable.length) return;
    setChosen((prev) => {
      const next = new Set(prev);
      const all = pickable.every((o) => next.has(o.id));
      pickable.forEach((o) => (all ? next.delete(o.id) : next.add(o.id)));
      return next;
    });
  };

  const groups = groupByDay(p.ops);
  return (
    <div className={`prop m-prop ${p.state} ${tone}`}>
      <div className="ph2">{proposalHeading(p)}</div>
      {newer && <div className="newer-note">{NEWER_PROPOSAL_NOTE}</div>}
      {stale && <div className="warn">Dữ liệu đã đổi từ lúc Trợ lý đọc. Mình sẽ kiểm lại từng đề xuất khi áp.</div>}
      {groups.map(([day, ops]) => {
        const pickable = groupPickable(p, ops);
        const allPicked = pickable.length > 0 && pickable.every((o) => chosen.has(o.id));
        const somePicked = pickable.some((o) => chosen.has(o.id));
        return (
          <div key={day || 'all'}>
            {day && ops.length === 1 && (
              // nhóm một mục: chỉ ghi tên nhóm, ô tích của chính mục đó là đủ
              <div className="m-pday solo">
                {groupTitle(day, ops)}
              </div>
            )}
            {day && ops.length > 1 && (
              <button
                type="button"
                role="checkbox"
                aria-checked={allPicked ? true : somePicked ? 'mixed' : false}
                aria-label={`Chọn mọi đề xuất ${dayName(day)}`}
                className="m-pday"
                disabled={!pending || pickable.length === 0}
                onClick={() => toggleMany(pickable)}
              >
                <span className={`m-chk${allPicked || somePicked ? ' on' : ''}`} aria-hidden="true">
                  <MIcon name="check" size={14} />
                </span>
                {groupTitle(day, ops)}
                <small>
                  {ops.length} {day === 'Ghi nhớ' ? 'điều' : 'việc'}
                </small>
              </button>
            )}
            <ul className={day ? 'grouped' : ''}>
              {ops.map((o) => {
                const checked = chosen.has(o.id);
                const dot = colorOf(o);
                const gone = Boolean(goneReason(p, o));
                return (
                  <li key={o.id} className={gone ? 'gone' : undefined}>
                    <button type="button" role="checkbox" aria-checked={checked} className="m-row" disabled={!pending || gone} onClick={() => toggleOp(o.id)}>
                      <span className={`m-chk${checked ? ' on' : ''}`} aria-hidden="true">
                        <MIcon name="check" size={14} />
                      </span>
                      <ProposalRowBody o={o} color={dot}>
                        {day || o.type === 'add_series' ? <CompactLine o={o} inGroup={Boolean(day)} /> : <DatedLine o={o} />}
                      </ProposalRowBody>
                    </button>
                    <GoneNote p={p} o={o} />
                    {!gone && <RuleNote o={o} />}
                    <ResultNote p={p} o={o} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {pending && live.length > 0 && (
        <div className="acts">
          {conflict && <span role="alert">{conflict}</span>}
          {chosen.size === 0 && <span className="acts-hint">{APPROVE_HINT}</span>}
          <button type="button" className="m-btn" onClick={() => decideProposal(m, new Set())}>
            Bỏ qua
          </button>
          <button type="button" className="m-btn m-btn--primary" disabled={chosen.size === 0 || Boolean(conflict)} onClick={() => decideProposal(m, chosen)}>
            {approveLabel(chosen.size, live.length)}
          </button>
        </div>
      )}
      <SchedulePreference proposal={p} />
    </div>
  );
}, (a, b) => a.p === b.p && a.m.id === b.m.id);
