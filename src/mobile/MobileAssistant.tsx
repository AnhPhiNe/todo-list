import { useEffect, useMemo, useRef, useState } from 'react';
import { GoogleMark } from '../components/AuthModal';
import { RichText, STEP_LABEL, afterDue, breaksRule } from '../components/agent/AgentChat';
import { AssistantDataNotice } from '../components/agent/AssistantDataNotice';
import { consentAndSendPending, decideProposal, hasConsent, sendToAgent, stopAgent } from '../lib/agentActions';
import { warmAgent, type AgentOp } from '../lib/agentClient';
import { snapshotVersion } from '../lib/agentSnapshot';
import { useGoogleBusy } from '../lib/googleCalendar';
import { PlanInterestPrompt } from '../components/agent/PlanInterestPrompt';
import { isRealEnter } from '../lib/keys';
import { fmtClock, fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useAssistant, type Msg, type Proposal } from '../store/assistant';
import { FREE_BETA_CREDITS, remainingCredits, trialQuotaLabel, useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { MIcon } from './MobileIcons';

const CHIPS = [
  'Chuẩn bị cho ngày mai',
  'Dời việc tối sang sáng mai',
  'Hôm nay còn mấy giờ trống?',
  'Xếp giúp việc Hộp việc vào chiều nay',
];

const isMemoryOp = (o: AgentOp) => o.type === 'remember' || o.type === 'forget';
const needsOptIn = (o: AgentOp) => Boolean(afterDue(o) || breaksRule(o));

export function MobileAssistant() {
  return <MobileAssistantContent isSheet={false} />;
}

export function MobileAssistantContent({ isSheet }: { isSheet: boolean }) {
  const [consent, setConsent] = useState(hasConsent);
  const { msgs, busy, fallback, clear, setPanel, setFallback } = useAssistant();
  const data = useStore((s) => s.data);
  const { today } = useClock();
  const configured = useAuth((s) => s.configured);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const openAuth = useAuth((s) => s.openAuthModal);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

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

  const left = remainingCredits(profile);
  const outOfCredits = configured && Boolean(user) && left <= 0;

  const send = (raw: string) => {
    if (!raw.trim() || busy || outOfCredits) return;
    setText('');
    void sendToAgent(raw);
  };

  const last = msgs[msgs.length - 1];

  return (
    <>
      <header
        className={isSheet ? undefined : 'm-topbar'}
        style={{
          ...(isSheet ? { padding: '4px 16px 10px' } : { paddingBottom: 10 }),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <MIcon name="spark" size={18} style={{ color: '#FFD27A' }} />
          <h1 className={isSheet ? 'm-display' : 'm-topbar-title'} style={isSheet ? { margin: 0, fontSize: 17, fontWeight: 800 } : undefined}>Trợ lý Nhịp</h1>
          {configured && user && (
            <span className="m-num" style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(255,210,122,0.16)', color: '#FFE5A6' }}>
              {trialQuotaLabel(profile)}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="m-btn" style={{ padding: '0 14px' }} onClick={clear}>Mới</button>
          {isSheet && (
            <button type="button" className="m-icon-btn" onClick={() => setPanel(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          )}
        </div>
      </header>

      {configured && !user ? (
        <div style={{ flex: 1, padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
          <div style={{ width: 48, height: 48, borderRadius: 16, background: 'rgba(255,210,122,0.16)', color: '#FFD27A', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <MIcon name="spark" size={24} />
          </div>
          <h2 className="m-display" style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Đăng nhập để dùng Trợ lý Nhịp</h2>
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'rgba(255,255,255,0.82)' }}>
            Đăng nhập Google 1 chạm để nhận ngay <b>{FREE_BETA_CREDITS} lượt Trợ lý AI miễn phí</b> và đồng bộ lịch giữa máy tính & điện thoại.
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6, color: 'rgba(255,255,255,0.68)' }}>
            <li>Bạn luôn duyệt trước khi lịch có thay đổi.</li>
            <li>Nhật ký không bao giờ được gửi tới AI.</li>
          </ul>
          <button
            type="button"
            className="m-btn m-btn--primary m-btn--tall"
            onClick={openAuth}
          >
            <GoogleMark />
            Tiếp tục với Google
          </button>
        </div>
      ) : !consent ? (
        <div style={{ flex: 1, padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14 }}>
          <div style={{ width: 48, height: 48, borderRadius: 16, background: 'rgba(255,210,122,0.16)', color: '#FFD27A', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <MIcon name="spark" size={24} />
          </div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Bật Trợ lý Nhịp</h2>
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'rgba(255,255,255,0.82)' }}>
            Hỏi bằng lời thường, Trợ lý xem việc, lịch, thói quen và đề xuất cách sắp xếp. Bạn luôn duyệt trước khi có gì thay đổi.
          </p>
          <AssistantDataNotice style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.5, color: 'rgba(255,255,255,0.86)' }} />
          <button
            type="button"
            className="m-btn m-btn--primary m-btn--tall"
            onClick={() => {
              setConsent(true);
              consentAndSendPending();
            }}
          >
            Bật Trợ lý
          </button>
        </div>
      ) : (
        <>
          <div ref={listRef} className="m-no-sb" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }} aria-live="polite">
            {msgs.length === 0 && (
              <div style={{ padding: '24px 8px', textAlign: 'center', color: 'rgba(255,255,255,0.78)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 48, height: 48, borderRadius: 16, background: 'linear-gradient(135deg, rgba(154,135,255,0.32), rgba(255,210,122,0.22))', border: '1px solid rgba(196,184,255,0.35)', color: '#FFD27A', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <MIcon name="spark" size={24} />
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#fff' }}>Hôm nay mình giúp gì cho bạn?</div>
                {(pulse.inbox > 0 || pulse.habitsTotal > 0 || pulse.focusMin > 0) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 2 }}>
                    {pulse.inbox > 0 && <span className="m-num" style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11.5, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}><b style={{ color: '#FF9C80' }}>{pulse.inbox}</b> việc chưa xếp</span>}
                    {pulse.habitsTotal > 0 && <span className="m-num" style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11.5, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}><b style={{ color: '#7CE3B0' }}>{pulse.habitsDone}/{pulse.habitsTotal}</b> thói quen</span>}
                    {pulse.focusMin > 0 && <span className="m-num" style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11.5, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}><b style={{ color: '#FFD27A' }}>{fmtDuration(pulse.focusMin)}</b> tập trung</span>}
                  </div>
                )}
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,0.62)' }}>Chạm một gợi ý ngay phía dưới hoặc nhắn câu của bạn.</p>
              </div>
            )}

            {msgs.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} style={{ marginLeft: 'auto', maxWidth: '84%', borderRadius: '18px 18px 4px 18px', background: 'linear-gradient(135deg, rgba(143,123,255,0.34), rgba(108,140,255,0.22))', border: '1px solid rgba(190,178,255,0.32)', padding: '10px 14px', fontSize: 14, lineHeight: 1.45 }}>
                  {m.text}
                </div>
              ) : (
                <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {m.streaming && m.steps.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {m.steps.map((s, si) => (
                        <span key={si} style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: s.done ? 'rgba(124,227,176,0.14)' : 'rgba(143,123,255,0.2)', border: `1px solid ${s.done ? 'rgba(124,227,176,0.28)' : 'rgba(180,168,255,0.3)'}`, color: s.done ? '#9BF0C6' : '#E8E2FF' }}>
                          {s.done ? '✓ ' : ''}{STEP_LABEL[s.tool] ?? s.tool}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.text && <div className="m-ai-rich" style={{ fontSize: 14, lineHeight: 1.58, color: 'rgba(255,255,255,0.92)' }}><RichText text={m.text} /></div>}
                  {m.streaming && !m.text && <span style={{ fontSize: 12.5, color: '#DDD5FF', background: 'rgba(143,123,255,0.14)', border: '1px solid rgba(180,168,255,0.24)', borderRadius: 999, padding: '5px 11px', alignSelf: 'flex-start' }}>Đang xem dữ liệu của bạn…</span>}
                  {m.error && <div className="m-slot-coral" style={{ borderRadius: 12, padding: '8px 12px', fontSize: 12.5, color: '#FFB4A4' }}>{m.error}</div>}
                  {m.proposal && <MobileProposalCard m={m} p={m.proposal} />}
                </div>
              ),
            )}

            {fallback && last?.error && last.id === fallback.msgId && !busy && (
              <button
                type="button"
                className="m-btn m-btn--primary"
                style={{ alignSelf: 'flex-start' }}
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

          {/* Composer + Docked Quick Chips */}
          <div style={{ padding: isSheet ? '8px 12px 14px' : '4px 12px calc(max(10px, env(safe-area-inset-bottom)) + 72px)', borderTop: isSheet ? '1px solid rgba(255,255,255,0.1)' : undefined, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {outOfCredits ? (
              <div className="m-card" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ fontSize: 12.5, lineHeight: 1.45, color: 'rgba(255,255,255,0.85)' }}>
                  <b style={{ display: 'block', color: '#fff' }}>Đã hết {profile?.aiCredits ?? FREE_BETA_CREDITS} lượt trải nghiệm AI</b>
                  Bạn vẫn dùng được các tính năng khác của Nhịp.
                </div>
                <div style={{ display: 'grid', gap: 6, flexShrink: 0 }}>
                  <button type="button" className="m-btn m-btn--primary" onClick={openFeedback}>
                    Góp ý
                  </button>
                  <button type="button" className="m-btn" onClick={() => void useAuth.getState().refreshProfile()}>
                    Kiểm tra lại lượt
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="m-no-sb m-scroll-fade-r" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingRight: 24 }}>
                  {CHIPS.map((c) => (
                    <button key={c} type="button" className="m-btn m-glass" style={{ padding: '0 14px', fontWeight: 600 }} onClick={() => send(c)}>
                      {c}
                    </button>
                  ))}
                </div>
            <form
              style={{ display: 'flex', alignItems: 'center', gap: 8, borderRadius: 999, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', padding: '4px 6px 4px 16px' }}
              onSubmit={(e) => {
                e.preventDefault();
                send(text);
              }}
            >
              <input
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (isRealEnter(e) && !e.shiftKey) {
                    e.preventDefault();
                    send(text);
                  }
                }}
                placeholder="Nhắn Nhịp xếp việc, dời giờ..."
                aria-label="Câu hỏi cho Trợ lý"
                style={{ flex: 1, height: 44, background: 'transparent', border: 0, outline: 'none', fontSize: 14 }}
              />
              {busy ? (
                <button type="button" className="m-btn" onClick={stopAgent}>Dừng</button>
              ) : (
                <button type="submit" className="m-btn m-btn--primary" disabled={!text.trim()}>Gửi</button>
              )}
            </form>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}

function MobileProposalCard({ m, p }: { m: Msg; p: Proposal }) {
  const data = useStore((s) => s.data);
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(p.ops.filter((o) => !needsOptIn(o)).map((o) => o.id)));
  const pending = p.state === 'pending';
  const busyWindows = useGoogleBusy();
  const stale = pending && snapshotVersion(data.tasks, data.memories, busyWindows, data.taskSeries) !== p.version;

  const toggleOp = (id: string) => {
    if (!pending) return;
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="m-ai-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#DDD5FF' }}>
        Đề xuất của Nhịp
      </div>
      {stale && <div style={{ fontSize: 11.5, color: '#FFD27A' }}>Dữ liệu vừa thay đổi, kiểm tra lại trước khi duyệt.</div>}
      {p.ops.map((o) => {
        const checked = chosen.has(o.id);
        const start = typeof o.args.start === 'number' ? o.args.start : null;
        const dur = typeof o.args.duration === 'number' ? o.args.duration : 0;
        const col = labelsById.get(String(o.args.labelId ?? ''))?.color ?? '#7CE3B0';
        const line = isMemoryOp(o) || o.type === 'add_series' || o.type === 'move_series'
          ? o.preview
          : start !== null
            ? `${fmtClock(start)}${dur ? ` (${dur}p)` : ''} · ${typeof o.args.title === 'string' ? o.args.title : o.preview}`
            : o.preview;
        return (
          <button
            key={o.id}
            type="button"
            disabled={!pending}
            onClick={() => toggleOp(o.id)}
            style={{ width: '100%', minHeight: 48, padding: '8px 12px', borderRadius: 18, background: 'rgba(255,255,255,0.09)', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', fontSize: 12.5, fontWeight: 600 }}
          >
            <span className={`m-chk${checked ? ' on' : ''}`}><MIcon name="check" size={14} /></span>
            <i style={{ width: 8, height: 8, borderRadius: 999, background: col, flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{line}</span>
          </button>
        );
      })}
      {pending ? (
        <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
          <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => decideProposal(m, new Set())}>Bỏ qua</button>
          <button type="button" className="m-btn m-btn--primary" style={{ flex: 2 }} disabled={chosen.size === 0} onClick={() => decideProposal(m, chosen)}>
            Duyệt đề xuất
          </button>
        </div>
      ) : (
        <div style={{ fontSize: 12, fontWeight: 700, color: p.state === 'applied' ? '#9BF0C6' : 'rgba(255,255,255,0.6)' }}>
          {p.state === 'applied' ? 'Đã áp dụng vào Lịch ✓' : 'Đã bỏ qua'}
        </div>
      )}
    </div>
  );
}
