import { useId, useRef, useState } from 'react';
import {
  LIMITS,
  MOODS,
  addChip,
  dayFull,
  draftDiffers,
  draftToEntry,
  emptyDraft,
  entryQuote,
  entryToDraft,
  greeting,
  journalDay,
  listEntries,
  moodDef,
  moodMatrix,
  streak,
  whisper,
} from '../lib/journal';
import { WEEKDAY_SHORT, fromIso } from '../lib/time';
import { useClock } from '../lib/useClock';
import { clearDraft, deleteEntry, findTomorrowTask, planForTomorrow, saveEntry, setDraft, useDrafts } from '../store/journal';
import { useStore } from '../store/store';
import { useAuth } from '../store/auth';
import type { JournalEntry } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { EmptyState } from '../components/EmptyState';
import { MIcon } from './MobileIcons';
import { useHorizontalSwipe } from './calendar/useTouchSchedule';

const QUESTIONS = [
  'Điều nhỏ nào hôm nay khiến bạn thấy vui hoặc tự hào?',
  'Có điều gì hôm nay làm bạn vướng bận muốn gác lại không?',
  'Sáng mai thức dậy, việc đầu tiên nào sẽ giúp ngày mới nhẹ nhàng?',
];

const PROMPT_CHIPS = [
  ['Hoàn thành một việc khó', 'Một cuộc trò chuyện dễ chịu'],
  ['Vẫn hơi vội buổi chiều', 'Ngủ trễ tối qua'],
  ['Bắt đầu bằng 10p đi bộ', 'Chọn 1 việc quan trọng nhất'],
];

const MOUTHS = [
  'M6 14.2q4-2.8 8 0',
  'M6.5 13.5q3.5-1.2 7 0',
  'M6.5 13h7',
  'M6 12q4 3 8 0',
  'M5.5 11.4q4.5 4.8 9 0',
];

function MoodOrb({ idx, size = 46, uid }: { idx: number; size?: number; uid: string }) {
  const m = moodDef(idx);
  const gid = `m-orb-${uid}-${idx}`;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
      <defs>
        <radialGradient id={gid} cx="33%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="48%" stopColor={m.color} />
          <stop offset="100%" stopColor={m.color2} />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="22" fill={`url(#${gid})`} />
      <g transform="translate(10,10) scale(1.4)">
        <circle cx="7" cy="8" r="1.25" fill="#1C2434" />
        <circle cx="13" cy="8" r="1.25" fill="#1C2434" />
        <path d={MOUTHS[idx] ?? MOUTHS[2]} stroke="#1C2434" strokeWidth="1.65" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function MobileJournal() {
  const { today: clockToday, now } = useClock();
  const today = journalDay(clockToday, now);
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
  const signedIn = useAuth((s) => Boolean(s.user));
  const drafts = useDrafts();
  const moods = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<'today' | 'memories'>('today');
  const [qStep, setQStep] = useState(0);
  const [writingDate, setWritingDate] = useState<string | null>(null);
  const [filterMood, setFilterMood] = useState<number | null>(null);
  const [readEntry, setReadEntry] = useState<JournalEntry | null>(null);
  const questionId = useId();
  const date = writingDate ?? today;
  const saved = data.journal.find((e) => e.date === date);
  const draft = drafts[date] ?? (saved ? entryToDraft(saved) : emptyDraft());
  const older = date !== today;

  const moodObj = draft.mood === null ? null : moodDef(draft.mood);
  const jStreak = streak(data.journal, today);
  const matrix = moodMatrix(data.journal, today);
  const entries = listEntries(data.journal, filterMood);
  const pastDrafts = Object.entries(drafts)
    .filter(([day, value]) => day < today && draftDiffers(value, data.journal.find((entry) => entry.date === day), day))
    .sort(([a], [b]) => b.localeCompare(a));

  const updateDraft = (patch: Partial<typeof draft>) => {
    setWritingDate(date);
    setDraft(date, { ...draft, ...patch });
  };

  const openDraft = (day: string | null) => {
    setWritingDate(day);
    setQStep(0);
    setTab('today');
  };
  const tabSwipeHandlers = useHorizontalSwipe({
    enabled: !readEntry,
    allowSelector: '.m-list-row',
    onSwipe: (dir) => {
      if (dir === 1 && tab === 'today') setTab('memories');
      else if (dir === -1 && tab === 'memories') openDraft(null);
    },
  });
  const setAnswer = (idx: number, val: string) => {
    const next: [string, string, string] = [...draft.answers] as [string, string, string];
    next[idx] = val.slice(0, LIMITS.answer);
    updateDraft({ answers: next });
  };

  const handleSaveToday = () => {
    const entry = draftToEntry(date, draft);
    if (draft.mood === null) {
      say(older ? 'Chọn cảm xúc của ngày này trước khi lưu nhé.' : 'Chọn cảm xúc hôm nay trước khi lưu nhé.');
      moods.current?.querySelector('button')?.focus();
      return;
    }
    if (!entry) return;
    saveEntry(entry, 'Đã lưu trang nhật ký');
    clearDraft(date);
    setQStep(0);
    setWritingDate(null);
    setTab('memories');
  };

  const tomorrowPlanTitle = draft.answers[2] ?? '';
  const tomorrowPlanned = Boolean(findTomorrowTask(data.tasks, tomorrowPlanTitle, today));

  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">Nhật ký</h1>
        <div className="m-seg">
          <button type="button" className={tab === 'today' ? 'on' : ''} onClick={() => openDraft(null)}>Hôm nay</button>
          <button type="button" className={tab === 'memories' ? 'on' : ''} onClick={() => setTab('memories')}>Ký ức ({data.journal.length})</button>
        </div>
      </header>

      {tab === 'today' ? (
        <div key="today" className="m-scroll-area m-no-sb m-view-anim" style={{ position: 'relative', gap: 16, touchAction: 'pan-y' }} {...tabSwipeHandlers}>
          {moodObj && <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 220, pointerEvents: 'none', background: `radial-gradient(ellipse at 50% 35%, ${moodObj.wash}, transparent 68%)` }} />}

          <div style={{ position: 'relative', paddingTop: 4 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'rgba(255,255,255,0.78)' }}>
              {dayFull(date)}{!older && ` · Chuỗi ${jStreak} ngày`}
            </div>
            <h2 className="m-display" style={{ margin: '6px 0 0', fontSize: 25, fontWeight: 700, lineHeight: 1.2, color: '#FBF7EE' }}>
              {older ? 'Tiếp tục trang đang viết' : greeting(now)}
            </h2>
            {older && <button type="button" className="m-btn" style={{ marginTop: 8 }} onClick={() => openDraft(null)}>Về hôm nay</button>}
          </div>

          <div ref={moods} role="group" aria-label={older ? 'Cảm xúc ngày đó' : 'Cảm xúc hôm nay'} style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
            {MOODS.map((item, idx) => {
              const selected = draft.mood === idx;
              return (
                <button
                  key={item.name}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateDraft({ mood: idx })}
                  style={{ minHeight: 68, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 16, opacity: selected || draft.mood === null ? 1 : 0.6 }}
                >
                  <span style={{ transform: selected ? 'scale(1.14)' : undefined, transition: 'transform 0.35s var(--spring)' }}>
                    <MoodOrb idx={idx} size={46} uid="today" />
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 600 }}>{item.name}</span>
                </button>
              );
            })}
          </div>

          <p style={{ margin: 0, textAlign: 'center', fontSize: 12.5, color: '#FFEECC', fontWeight: 500 }}>{draft.mood === null ? '' : whisper(draft.mood)}</p>

          <div className="m-card" style={{ borderRadius: 26, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {[0, 1, 2].map((i) => (
                <span key={i} style={{ height: 4, flex: 1, borderRadius: 999, background: i === qStep ? '#FFD27A' : i < qStep ? 'rgba(255,210,122,0.5)' : 'rgba(255,255,255,0.16)' }} />
              ))}
              <span className="m-num" aria-hidden="true" style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.7)', marginLeft: 4 }}>{qStep + 1}/3</span>
              <span className="sr-only">Câu {qStep + 1} trên 3</span>
            </div>

            <p id={questionId} style={{ margin: 0, fontSize: 19, fontWeight: 600, lineHeight: 1.35, color: '#FBF7EE' }}>{QUESTIONS[qStep]}</p>

            <textarea
              aria-labelledby={questionId}
              className="m-journal-answer"
              rows={4}
              value={draft.answers[qStep]}
              onChange={(e) => setAnswer(qStep, e.target.value)}
              placeholder="Viết vài dòng thật ngắn, chỉ mình bạn đọc..."
              style={{ width: '100%', borderRadius: 18, background: 'rgba(0,0,0,0.18)', border: '1px solid rgba(255,255,255,0.14)', padding: '13px 14px', fontFamily: "'Newsreader', Georgia, serif", fontSize: 16, lineHeight: 1.65, color: '#FBF7EE' }}
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {PROMPT_CHIPS[qStep].map((c) => (
                <button
                  key={c}
                  type="button"
                  className="m-btn m-glass-soft"
                  style={{ height: 'auto', minHeight: 44, padding: '8px 14px', fontWeight: 500, whiteSpace: 'normal', textAlign: 'left' }}
                  onClick={() => setAnswer(qStep, addChip(draft.answers[qStep], c))}
                >
                  + {c}
                </button>
              ))}
            </div>

            {!older && qStep === 2 && tomorrowPlanTitle.trim() && (
              <button
                type="button"
                className="m-btn m-slot-mint"
                style={{ color: '#CFFCE4' }}
                disabled={tomorrowPlanned}
                onClick={() => planForTomorrow(tomorrowPlanTitle, today)}
              >
                <MIcon name="cal" size={14} /> {tomorrowPlanned ? 'Đã đặt vào Lịch ngày mai' : 'Đặt việc này vào ngày mai'}
              </button>
            )}

            <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
              {qStep > 0 && (
                <button type="button" className="m-btn" onClick={() => setQStep((s) => s - 1)}>Quay lại</button>
              )}
              {qStep < 2 ? (
                <button type="button" className="m-btn m-btn--primary" style={{ flex: 1 }} onClick={() => setQStep((s) => s + 1)}>Tiếp tục →</button>
              ) : (
                <button type="button" className="m-btn m-btn--mint" style={{ flex: 1 }} onClick={handleSaveToday}>{older ? 'Lưu trang này' : 'Khép lại hôm nay ✓'}</button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 11.5, color: 'rgba(255,255,255,0.6)' }}>
            <MIcon name="lock" size={13} />
            <span>{signedIn ? 'Bài đã lưu đồng bộ theo tài khoản · bản nháp lưu trên máy' : 'Nhật ký lưu trên máy này'}</span>
          </div>
        </div>
      ) : (
        <div key="memories" className="m-scroll-area m-no-sb m-view-anim" style={{ touchAction: 'pan-y' }} {...tabSwipeHandlers}>
          {pastDrafts.length > 0 && (
            <section className="m-glass-list" aria-label="Nháp đang viết">
              {pastDrafts.map(([day]) => (
                <button key={day} type="button" className="m-list-row" onClick={() => openDraft(day)}>
                  <MIcon name="book" size={16} /> Tiếp tục nháp · {dayFull(day)}
                </button>
              ))}
            </section>
          )}
          <div className="m-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'rgba(255,255,255,0.78)' }}>Tâm trạng 4 tuần</span>
              {filterMood !== null && (
                <button type="button" style={{ fontSize: 12, fontWeight: 700, color: '#FFD27A' }} onClick={() => setFilterMood(null)}>Bỏ lọc</button>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', textAlign: 'center', fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.5)' }}>
              {WEEKDAY_SHORT.map((w) => <span key={w}>{w}</span>)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
              {matrix.map((cell) => {
                const dayNumText = fromIso(cell.date).getDate();
                if (cell.state !== 'mood') {
                  return (
                    <div key={cell.date} style={{ height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ width: 28, height: 28, borderRadius: 999, border: cell.isToday ? '1.5px solid #fff' : '1px dashed rgba(255,255,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: 'rgba(255,255,255,0.4)' }}>
                        {dayNumText}
                      </span>
                    </div>
                  );
                }
                const m = moodDef(cell.mood ?? 2);
                const active = filterMood === cell.mood;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => setFilterMood((cur) => (cur === cell.mood ? null : (cell.mood ?? null)))}
                    style={{ height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 12, background: active ? 'rgba(255,255,255,0.15)' : 'transparent' }}
                  >
                    <span className="m-num" style={{ width: 28, height: 28, borderRadius: 999, background: m.color, color: '#13221A', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: cell.isToday || active ? '0 0 0 2px #fff' : undefined }}>
                      {dayNumText}
                    </span>
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
              {MOODS.map((item, idx) => {
                const on = filterMood === idx;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setFilterMood((cur) => (cur === idx ? null : idx))}
                    style={{ height: 36, padding: '0 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, background: on ? '#fff' : 'rgba(255,255,255,0.06)', color: on ? '#13221A' : 'rgba(255,255,255,0.8)' }}
                  >
                    <i style={{ width: 8, height: 8, borderRadius: 999, background: item.color }} /> {item.name}
                  </button>
                );
              })}
            </div>
          </div>

          {entries.length === 0 ? (
            <div className="m-card">
              <EmptyState
                art="journal"
                title={filterMood === null ? 'Chưa có trang ký ức nào' : 'Không có trang nào khớp'}
                description={filterMood === null ? 'Trang đầu tiên bắt đầu từ hôm nay.' : 'Thử bỏ bộ lọc cảm xúc để xem lại tất cả.'}
              />
            </div>
          ) : (
            <div className="m-glass-list">
              {entries.map((e, i) => (
                <button
                  key={e.date}
                  type="button"
                  className="m-list-row"
                  style={{ alignItems: 'flex-start' }}
                  onClick={() => setReadEntry(e)}
                >
                  <MoodOrb idx={e.mood} size={28} uid={`mem-${i}`} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.62)' }}>{dayFull(e.date)} · {moodDef(e.mood).name}</div>
                    <p style={{ fontFamily: "'Newsreader', Georgia, serif", fontStyle: 'normal', margin: '4px 0 0', fontSize: 15.5, lineHeight: 1.5, color: '#FBF7EE' }}>“{entryQuote(e)}”</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Read / Delete Memory Sheet */}
      <BottomSheet open={Boolean(readEntry)} onClose={() => setReadEntry(null)} label="Trang nhật ký">
        {readEntry && (
          <div className="m-sheet-body" style={{ maxHeight: '72dvh' }}>
            <div className="m-sheet-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <MoodOrb idx={readEntry.mood} size={34} uid="read" />
                <div>
                  <div className="m-sheet-kicker">{moodDef(readEntry.mood).name}</div>
                  <h3 style={{ marginTop: 2 }}>{dayFull(readEntry.date)}</h3>
                </div>
              </div>
              <button type="button" className="m-icon-btn" onClick={() => setReadEntry(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
            </div>
            {QUESTIONS.map((q, idx) =>
              readEntry.answers[idx]?.trim() ? (
                <div key={idx} className="m-card" style={{ padding: 12 }}>
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>{q}</div>
                  <p style={{ fontFamily: "'Newsreader', Georgia, serif", fontStyle: 'normal', margin: 0, fontSize: 15, lineHeight: 1.5, color: '#FBF7EE' }}>{readEntry.answers[idx]}</p>
                </div>
              ) : null,
            )}
            <button
              type="button"
              className="m-btn m-btn--coral"
              onClick={() => {
                deleteEntry(readEntry.date, 'Đã xóa trang nhật ký');
                setReadEntry(null);
              }}
            >
              <MIcon name="trash" size={14} /> Xóa trang nhật ký này
            </button>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
