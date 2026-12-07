import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  addChip,
  dayFull,
  dayLabel,
  draftDiffers,
  draftToEntry,
  entryToDraft,
  greeting,
  LIMITS,
  MOOD_IDLE_WASH,
  MOODS,
  moodDef,
  whisper,
  type Draft,
  type WriteMode,
} from '../../lib/journal';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, type IsoDate } from '../../lib/time';
import { clearDraft, deleteEntry, findTomorrowTask, getDrafts, planForTomorrow, saveEntry, setDraft, tomorrowStart, useDrafts } from '../../store/journal';
import { useStore } from '../../store/store';
import type { JournalEntry } from '../../store/types';
import { CAL, Glyph, MoodFace } from './parts';

interface Props {
  date: IsoDate;
  isToday: boolean;
  entry: JournalEntry | undefined;
  /** giờ hiện tại, phút từ 0h (để chọn lời chào) */
  now: number;
  streakDays: number;
  /** lưu xong một ngày đã qua, hoặc rời chế độ sửa */
  onLeave: () => void;
}

const CHIPS_A = ['Xong việc đúng hạn', 'Giữ trọn sự tập trung', 'Dành thời gian cho bản thân'];
const CHIPS_B = ['Tin nhắn làm gián đoạn', 'Ôm hơi nhiều việc', 'Ngủ hơi muộn'];

const FIELD_ID = 'nk-field';

/** Chọn bước để quay lại khi tải lại trang giữa chừng: câu cuối cùng đã có chữ. */
function resumeStep(d: Draft): number {
  for (let i = 2; i >= 0; i--) if (d.answers[i].trim()) return i;
  return 0;
}

/** Phần viết của một ngày: chọn cảm xúc, ba câu hỏi lần lượt hoặc viết tự do. Chữ được giữ thành nháp ngay khi gõ. */
export function Compose({ date, isToday, entry, now, streakDays, onLeave }: Props) {
  const drafts = useDrafts();
  const tasks = useStore((s) => s.data.tasks);
  const say = useStore((s) => s.say);

  const draft: Draft = drafts[date] ?? entryToDraft(entry);
  const dirty = draftDiffers(draft, entry, date);

  const [mode, setMode] = useState<WriteMode>(() => (draft.free.trim() && !draft.answers.some((a) => a.trim()) ? 'free' : 'guided'));
  const [step, setStep] = useState(() => (drafts[date] ? resumeStep(draft) : 0));
  const [nudge, setNudge] = useState(0);
  const [armed, setArmed] = useState(false);
  const [focused, setFocused] = useState(false);
  // máy cảm ứng không có bàn phím: không gợi ý phím tắt
  const [touch] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const moodsRef = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);

  // sau khi chuyển câu hoặc chuyển chế độ bằng thao tác của người dùng, đưa con trỏ vào ô gõ
  useEffect(() => {
    if (refocus.current) {
      refocus.current = false;
      fieldRef.current?.focus();
    }
    setFocused(document.activeElement === fieldRef.current);
  }, [step, mode]);

  useEffect(() => {
    if (!nudge) return;
    const id = setTimeout(() => setNudge(0), 520);
    return () => clearTimeout(id);
  }, [nudge]);

  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);

  /** Ghi nháp. Đọc lại từ kho để không dùng bản cũ khi gõ nhanh. */
  const update = (patch: Partial<Draft>) => {
    const base = getDrafts()[date] ?? entryToDraft(entry);
    setDraft(date, { ...base, ...patch });
  };
  const setAnswer = (i: number, v: string) => {
    const base = getDrafts()[date] ?? entryToDraft(entry);
    const answers = [...base.answers] as Draft['answers'];
    answers[i] = v;
    setDraft(date, { ...base, answers });
  };

  const goStep = (n: number) => {
    refocus.current = true;
    setStep(Math.max(0, Math.min(2, n)));
  };
  const switchMode = () => {
    refocus.current = true;
    setStep(0);
    setMode(mode === 'free' ? 'guided' : 'free');
  };

  const finish = () => {
    const e = draftToEntry(date, draft);
    if (!e) {
      say('Chọn một gương mặt trước nhé');
      setNudge((n) => n + 1);
      moodsRef.current?.querySelector('button')?.focus();
      return;
    }
    if (entry && !dirty) {
      say('Chưa có gì thay đổi');
      return;
    }
    const label = dayLabel(date);
    const msg = entry
      ? isToday
        ? 'Đã cập nhật nhật ký hôm nay'
        : `Đã cập nhật trang ${label}`
      : isToday
        ? 'Đã khép lại hôm nay. Nghỉ ngơi nhé!'
        : `Đã lưu trang ${label}`;
    saveEntry(e, msg);
    // giữ nháp ở cả hôm nay lẫn ngày đã qua để Hoàn tác không làm mất chữ; ngày đã qua thì về trang ký ức
    if (!isToday) onLeave();
  };

  const discard = () => {
    if (dirty && !armed) {
      setArmed(true);
      return;
    }
    clearDraft(date);
    onLeave();
  };

  const onMoodKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-5]$/.test(e.key)) {
      e.preventDefault();
      update({ mood: Number(e.key) - 1 });
    }
  };

  const onFieldKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isRealEnter(e)) return;
    if (mode === 'free') {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        finish();
      }
      return;
    }
    if (e.shiftKey) return; // Shift+Enter xuống dòng
    e.preventDefault();
    if (step < 2) goStep(step + 1);
    else finish();
  };

  const day = isToday ? 'hôm nay' : 'hôm đó';
  const QS = [
    { t: `Điều nhỏ nào ${day} khiến bạn thấy vui hoặc tự hào?`, ph: 'Một việc xong trọn vẹn, một lời khen, hay chỉ là giữ đúng lời hứa với mình…', chips: CHIPS_A },
    { t: `Có điều gì ${day} làm bạn chững lại không?`, ph: 'Ghi nhẹ lại để thả xuống, ngày mai không cần mang theo nữa…', chips: CHIPS_B },
    {
      t: isToday ? 'Một việc quan trọng nhất bạn muốn làm đầu tiên ngày mai?' : 'Một việc quan trọng nhất bạn định làm đầu tiên hôm sau?',
      ph: 'Ví dụ: ôn chương 4 Giải tích hoặc gửi bản chốt thiết kế…',
      chips: undefined,
    },
  ];
  const q = QS[step];

  // nút "Đặt vào ngày mai" chỉ cho trang hôm nay
  const sent = isToday ? findTomorrowTask(tasks, draft.answers[2], date) : undefined;
  const tStart = tomorrowStart(tasks, date);
  const calLabel = sent
    ? sent.status === 'inbox' || sent.start === undefined
      ? 'Đã để trong Hộp việc ✓'
      : `Đã đặt vào ${fmtClock(sent.start)} ngày mai ✓`
    : tStart === null
      ? 'Để vào Hộp việc'
      : `Đặt vào ${fmtClock(tStart)} ${tStart < 720 ? 'sáng ' : ''}mai`;
  const toCal = () => {
    const r = planForTomorrow(draft.answers[2], date);
    if (r === 'empty') {
      fieldRef.current?.focus();
      say('Viết việc quan trọng nhất ngày mai trước đã nhé');
    } else if (r === 'exists') say('Việc này đã được đặt cho ngày mai rồi');
  };

  const lastStep = mode === 'free' || step === 2;
  const showSave = lastStep || !!entry || !isToday;
  const md = draft.mood !== null ? moodDef(draft.mood) : null;
  const closed = isToday && !!entry && !dirty;
  const status = !entry ? (dirty ? ['Nháp tự lưu trên máy', true] : null) : dirty ? ['Có thay đổi chưa lưu, nháp đã được giữ', true] : ['Đã lưu ✓', false];

  const title = isToday ? (
    greeting(now)
  ) : (
    <>
      {entry ? 'Sửa trang' : 'Viết cho ngày'} <em>{dayLabel(date)}</em>
    </>
  );

  return (
    <article className="sheet" style={{ '--wash': md ? md.wash : MOOD_IDLE_WASH } as CSSProperties}>
      <div className="sh-top">
        <div>
          <div className="sh-date">
            {dayFull(date)}
            {isToday && streakDays > 0 ? ` · chuỗi ${streakDays} ngày` : ''}
          </div>
          <h2 className="sh-title">{title}</h2>
        </div>
      </div>

      <div className="mwrap">
        <div
          ref={moodsRef}
          className={'moods' + (nudge ? ' nudge' : '')}
          role="group"
          aria-label={isToday ? 'Cảm xúc hôm nay' : 'Cảm xúc hôm đó'}
          aria-describedby="nk-mood-desc"
          onKeyDown={onMoodKey}
        >
          {MOODS.map((m, i) => (
            <button
              key={m.name}
              type="button"
              className={(draft.mood === i ? 'on' : '') + (draft.mood !== null && draft.mood !== i ? ' dim' : '')}
              style={{ '--mc': m.color, '--mc2': m.color2, '--mbg': m.bg } as CSSProperties}
              aria-pressed={draft.mood === i}
              onClick={() => update({ mood: i })}
            >
              <span className="morb">
                <MoodFace mood={i} />
              </span>
              {m.name}
            </button>
          ))}
        </div>
        <span id="nk-mood-desc" className="sr-only">
          Chọn gương mặt giống cảm giác của bạn nhất. Phím 1 đến 5 cũng chọn được.
        </span>
        <div className="mwhisper" aria-live="polite">
          {draft.mood === null ? '' : whisper(draft.mood)}
        </div>
      </div>

      {mode === 'free' ? (
        <div className="freewrap">
          <textarea
            key="free"
            ref={fieldRef}
            aria-label="Viết tự do"
            value={draft.free}
            maxLength={LIMITS.free}
            onChange={(e) => update({ free: e.target.value })}
            onKeyDown={onFieldKey}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Viết bất cứ điều gì đang nằm trong tâm trí bạn… không cần đúng cấu trúc, không ai khác đọc ngoài bạn."
          />
          <div className="qhint">{focused && !touch ? 'Ctrl+Enter để lưu' : ''}</div>
        </div>
      ) : (
        <div className="qstep">
          <div className="qdots">
            {QS.map((_, i) => (
              <i key={i} className={i === step ? 'on' : i < step ? 'dn' : ''} aria-hidden="true" />
            ))}
            <span aria-hidden="true">{step + 1}/3</span>
            <span className="sr-only">Câu {step + 1} trên 3</span>
          </div>
          <label className="qq" htmlFor={FIELD_ID}>
            {q.t}
          </label>
          <textarea
            key={step}
            id={FIELD_ID}
            ref={fieldRef}
            rows={step === 2 ? 2 : 3}
            value={draft.answers[step]}
            maxLength={LIMITS.answer}
            onChange={(e) => setAnswer(step, e.target.value)}
            onKeyDown={onFieldKey}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={q.ph}
          />
          {q.chips && (
            <div className="qchips">
              {q.chips.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setAnswer(step, addChip(draft.answers[step], t));
                    fieldRef.current?.focus();
                  }}
                >
                  + {t}
                </button>
              ))}
            </div>
          )}
          {step === 2 && isToday && (
            <div className="qa">
              <button type="button" className={'b sm' + (sent ? '' : ' w')} onClick={toCal}>
                <Glyph d={CAL} />
                {calLabel}
              </button>
            </div>
          )}
          <div className="qhint">{focused && !touch ? (step < 2 ? 'Enter để qua câu tiếp, Shift+Enter để xuống dòng' : 'Enter để lưu, Shift+Enter để xuống dòng') : ''}</div>
        </div>
      )}

      <div className="foot">
        <div className="foot-l">
          {mode === 'guided' && step > 0 && (
            <button type="button" className="b sm" onClick={() => goStep(step - 1)}>
              ← Câu trước
            </button>
          )}
          <button type="button" className="wm" onClick={switchMode}>
            {mode === 'free' ? '← Trả lời 3 câu hỏi' : 'Muốn viết tự do?'}
          </button>
          {!isToday && (
            <button type="button" className="wm del" onClick={discard}>
              {armed ? 'Bấm lần nữa để bỏ' : dirty ? (entry ? 'Bỏ chỉnh sửa' : 'Bỏ nháp') : 'Quay lại'}
            </button>
          )}
          {isToday && entry && (
            <button type="button" className="wm del" onClick={() => deleteEntry(date, 'Đã xóa nhật ký hôm nay')}>
              Xóa trang này
            </button>
          )}
        </div>
        <div className="foot-r">
          <span className={'saved' + (status && status[1] ? ' draft' : '')} role="status">
            {status ? status[0] : ''}
          </span>
          {mode === 'guided' && step < 2 ? (
            <>
              {showSave && (
                <button type="button" className="b sm" onClick={finish}>
                  {entry ? (isToday ? 'Lưu cập nhật' : 'Lưu trang này') : 'Lưu trang này'}
                </button>
              )}
              <button type="button" className="b w" onClick={() => goStep(step + 1)}>
                Tiếp tục →
              </button>
            </>
          ) : (
            <button type="button" className="b w" onClick={finish}>
              {entry ? (isToday ? 'Lưu cập nhật' : 'Lưu trang này') : isToday ? 'Khép lại hôm nay' : 'Lưu trang này'}
            </button>
          )}
        </div>
      </div>

      {closed && (
        <div className="closed">
          <b>Ngày đã khép lại êm đềm.</b>
          <span>{sent ? 'Việc quan trọng nhất đã nằm chờ bạn ngày mai.' : 'Ngày mai sẽ là một trang mới.'}</span>
        </div>
      )}
    </article>
  );
}
