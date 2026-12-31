import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { addChip, dayLabel, draftDiffers, draftToEntry, entryToDraft, LIMITS, MOODS, whisper, type Draft } from '../../lib/journal';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, type IsoDate } from '../../lib/time';
import { autoSaveEntry, clearDraft, deleteEntry, findTomorrowTask, getDrafts, planForTomorrow, saveEntry, setDraft, tomorrowStart, useDrafts } from '../../store/journal';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { useStore } from '../../store/store';
import { anMung } from '../../ui/anMung';
import type { JournalEntry } from '../../store/types';
import { BACK, CAL, Face, Glyph, NEXT } from './parts';

interface Props {
  date: IsoDate;
  isToday: boolean;
  entry: JournalEntry | undefined;
  streakDays: number;
  /** "Hôm nay · CN 13/12" hoặc "Sửa T6 11/12" */
  title: string;
  /** dòng "3 việc · 1g20 · 3/5 thói quen" (chỉ hôm nay) */
  summary: string | null;
  /** lưu xong một ngày đã qua, hoặc rời chế độ sửa */
  onLeave: () => void;
  /** quay về trang hôm nay (từ ngày cũ) */
  onBack: () => void;
}

const CHIPS: ReadonlyArray<readonly string[]> = [['Xong việc đúng hạn', 'Giữ trọn sự tập trung', 'Dành thời gian cho bản thân'], ['Tin nhắn làm gián đoạn', 'Ôm hơi nhiều việc', 'Ngủ hơi muộn'], []];
/** ngừng gõ chừng này (ms) là tự lưu */
const CHO_LUU = 2000;
const LABELS = ['Điều vui', 'Điều vướng', 'Việc đầu tiên mai'] as const;

/** Phần viết của một ngày: chọn cảm xúc, ba vùng chữ Vui/Vướng/Mai, "Viết thêm" gập. Chữ được giữ thành nháp ngay khi gõ. */
export function Compose({ date, isToday, entry, streakDays, title, summary, onLeave, onBack }: Props) {
  const drafts = useDrafts();
  const tasks = useStore((s) => s.data.tasks);
  const say = useStore((s) => s.say);

  const draft: Draft = drafts[date] ?? entryToDraft(entry);
  const dirty = draftDiffers(draft, entry, date);

  const [more, setMore] = useState(() => Boolean(draft.free.trim()));
  const [nudge, setNudge] = useState(0);
  const [armed, setArmed] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  /** ô gõ gần nhất: gợi ý ở lại dưới ô này cả khi rời ô, kẻo hàng gợi ý biến mất làm nút bên dưới nhảy chỗ và cú bấm bị hụt */
  const [goiY, setGoiY] = useState<number | null>(null);
  /* ô Vướng và Mai gập thành nút, bấm mới mở; gợi ý chỉ hiện dưới ô vừa gõ */
  const [openF, setOpenF] = useState<Record<number, boolean>>({});
  const focusOpen = useRef<number | null>(null);
  // máy cảm ứng không có bàn phím: không gợi ý phím tắt
  const [touch] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches);
  // máy tính đủ chỗ: ba ý mở sẵn như một trang giấy; điện thoại gập bớt cho gọn
  const rong = !useMedia(MOBILE_Q);
  const refs = useRef<Array<HTMLTextAreaElement | null>>([]);
  const moodsRef = useRef<HTMLDivElement>(null);
  const focusMore = useRef(false);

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

  // ô viết tự cao theo chữ
  useLayoutEffect(() => {
    for (const t of refs.current) {
      if (!t) continue;
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight}px`;
    }
  });

  useEffect(() => {
    const i = focusOpen.current;
    if (i !== null && openF[i]) {
      focusOpen.current = null;
      refs.current[i]?.focus();
    }
  }, [openF]);

  useEffect(() => {
    if (more && focusMore.current) {
      focusMore.current = false;
      refs.current[3]?.focus();
    }
  }, [more]);

  // Trang ngày cũ đã có sẵn: sửa lại là việc có chủ ý, giữ nút Lưu và Bỏ chỉnh sửa. Còn lại thì tự lưu.
  const [tuLuu] = useState(() => isToday || !entry);
  const [dangCho, setDangCho] = useState(false);
  const hen = useRef<{ id: ReturnType<typeof setTimeout>; goc: JournalEntry | undefined } | null>(null);
  const boHen = () => {
    if (hen.current) clearTimeout(hen.current.id);
    hen.current = null;
    setDangCho(false);
  };
  const luuNgay = () => {
    const h = hen.current;
    if (!h) return;
    boHen();
    autoSaveEntry(date, h.goc);
  };
  /** Gọi trước khi ghi nháp. Nháp vốn đã khác trang đã lưu (vừa hoàn tác, máy khác vừa sửa) thì không tự lưu đè. */
  const henLuu = (truoc: Draft) => {
    if (!tuLuu) return;
    const goc = hen.current ? hen.current.goc : entry;
    if (!hen.current && entry && draftDiffers(truoc, entry, date)) return;
    if (hen.current) clearTimeout(hen.current.id);
    hen.current = { goc, id: setTimeout(luuNgay, CHO_LUU) };
    setDangCho(true);
  };
  const luuRef = useRef(luuNgay);
  luuRef.current = luuNgay;
  // rời trang hoặc cất app khi vừa gõ xong: lưu luôn, không chờ
  useEffect(() => {
    const an = () => {
      if (document.visibilityState === 'hidden') luuRef.current();
    };
    const di = () => luuRef.current();
    document.addEventListener('visibilitychange', an);
    window.addEventListener('pagehide', di);
    return () => {
      document.removeEventListener('visibilitychange', an);
      window.removeEventListener('pagehide', di);
      luuRef.current();
    };
  }, []);

  /** Ghi nháp. Đọc lại từ kho để không dùng bản cũ khi gõ nhanh. */
  const update = (patch: Partial<Draft>) => {
    const base = getDrafts()[date] ?? entryToDraft(entry);
    henLuu(base);
    setDraft(date, { ...base, ...patch });
  };
  const setAnswer = (i: number, v: string) => {
    const base = getDrafts()[date] ?? entryToDraft(entry);
    const answers = [...base.answers] as Draft['answers'];
    answers[i] = v;
    henLuu(base);
    setDraft(date, { ...base, answers });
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
    boHen();
    const label = dayLabel(date);
    const msg = entry
      ? isToday
        ? 'Đã cập nhật nhật ký hôm nay'
        : `Đã cập nhật trang ${label}`
      : isToday
        ? 'Đã khép lại hôm nay. Nghỉ ngơi nhé!'
        : `Đã lưu trang ${label}`;
    saveEntry(e, msg);
    if (isToday && !entry) anMung(1);
    // giữ nháp ở cả hôm nay lẫn ngày đã qua để Hoàn tác không làm mất chữ; ngày đã qua thì về trang ký ức
    if (!isToday) onLeave();
  };

  const discard = () => {
    if (dirty && !armed) {
      setArmed(true);
      return;
    }
    boHen();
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

  const onFieldKey = (i: number) => (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isRealEnter(e)) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      finish();
      return;
    }
    if (i === 3 || e.shiftKey) return; // "Viết thêm" và Shift+Enter: xuống dòng
    e.preventDefault();
    if (i < 2) {
      if (refs.current[i + 1]) refs.current[i + 1]?.focus();
      else openField(i + 1);
    }
    else finish();
  };

  const day = isToday ? 'hôm nay' : 'hôm đó';
  const PH = [`Điều nhỏ ${day} khiến bạn vui…`, 'Điều gì làm bạn chững lại?', isToday ? 'Việc đầu tiên ngày mai?' : 'Việc đầu tiên hôm sau?'];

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
      refs.current[2]?.focus();
      say('Viết việc quan trọng nhất ngày mai trước đã nhé');
    } else if (r === 'exists') say('Việc này đã được đặt cho ngày mai rồi');
  };

  const saved = Boolean(entry);
  const noMood = draft.mood === null;
  const daLuu = isToday && saved && !dirty && !noMood;
  /** trang đã lưu, đang gõ thêm: sẽ tự lưu nên không hiện lại nút */
  const sapLuu = saved && dirty && dangCho && !noMood;
  const lock = noMood || (saved && !dirty);
  const label = noMood ? 'Chọn cảm xúc để lưu' : saved ? (isToday ? 'Lưu cập nhật' : 'Lưu trang này') : isToday ? 'Lưu nhật ký' : 'Lưu trang này';
  const why = noMood ? (dirty ? 'Đang là nháp, chỉ có trên máy này' : '') : sapLuu ? 'Đang lưu…' : saved && !dirty ? (tuLuu ? '✓ Đã lưu' : 'Chưa có gì thay đổi') : saved ? 'Có thay đổi chưa lưu, nháp đã được giữ' : 'Tự lưu khi bạn ngừng viết';

  /** gợi ý đã có trong ô thì thôi, khỏi hiện hai lần cùng một câu */
  const conGoiY = (i: number) => CHIPS[i].filter((t) => !draft.answers[i].toLowerCase().includes(t.toLowerCase()));

  const field = (i: number, extra?: ReactNode) => (
    <div className="nkF" key={i}>
      <div className="nkLb">
        <label htmlFor={`nkI${i}`}>{LABELS[i]}</label>
        {extra}
      </div>
      <textarea
        id={`nkI${i}`}
        ref={(el) => {
          refs.current[i] = el;
        }}
        className="nkTa"
        rows={2}
        value={draft.answers[i]}
        maxLength={LIMITS.answer}
        placeholder={PH[i]}
        onChange={(e) => setAnswer(i, e.target.value)}
        onKeyDown={onFieldKey(i)}
        onFocus={() => {
          setFocus(i);
          setGoiY(i);
        }}
        onBlur={() => setFocus((f) => (f === i ? null : f))}
      />
      {goiY === i && conGoiY(i).length > 0 && (
        <div className="nkChips" role="group" aria-label={`Gợi ý cho ${LABELS[i]}`}>
          {conGoiY(i).map((t) => (
            <button
              key={t}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setAnswer(i, addChip(draft.answers[i], t));
                // máy cảm ứng: không bật bàn phím lên che chữ vừa thêm
                if (!touch) refs.current[i]?.focus();
              }}
            >
              <span aria-hidden="true">+</span> {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  /** ô 1, 2 trên điện thoại chỉ hiện khi đã mở hoặc đã có chữ */
  const shownF = (i: number) => rong || openF[i] || Boolean(draft.answers[i].trim());
  const openField = (i: number) => {
    focusOpen.current = i;
    setOpenF((o) => ({ ...o, [i]: true }));
  };

  return (
    <article className="nkCompose">
      {!isToday && (
        <button type="button" className="nkBack" onClick={onBack}>
          <Glyph d={BACK} />
          Hôm nay
        </button>
      )}
      <div className="nkTitle">
        <h2>{title}</h2>
      </div>
      {summary && (
        <Link className="nkSum" to="/nhin-lai?k=ngay" aria-label={`${summary}. Mở Nhìn lại ngày`}>
          {summary}
          {isToday && streakDays > 1 ? ` · viết ${streakDays} ngày liền` : ''}
          <Glyph d={NEXT} size={15} />
        </Link>
      )}

      <p className="nkQ" id={`nkQ-${date}`}>
        {isToday ? 'Hôm nay bạn thấy thế nào?' : 'Hôm đó bạn thấy thế nào?'}
      </p>
      <div ref={moodsRef} className={'nkMood' + (nudge ? ' nudge' : '')} role="radiogroup" aria-label={isToday ? 'Cảm xúc hôm nay' : 'Cảm xúc hôm đó'} onKeyDown={onMoodKey}>
        {MOODS.map((m, i) => (
          <button
            key={m.name}
            type="button"
            role="radio"
            aria-checked={draft.mood === i}
            aria-label={m.name}
            title={m.name}
            style={{ '--mc': m.color } as CSSProperties}
            onClick={() => update({ mood: i })}
          >
            <Face mood={i} />
            <span className="nkMn" aria-hidden="true">
              {m.name}
            </span>
          </button>
        ))}
      </div>
      <p className="nkWh" aria-live="polite">
        {draft.mood === null ? '' : whisper(draft.mood)}
      </p>

      <div className="nkFs">
        {field(0)}
        {shownF(1) && field(1)}
        {shownF(2) &&
          field(
            2,
            isToday && (sent || draft.answers[2].trim()) ? (
              <button type="button" className="nkCal" aria-pressed={Boolean(sent)} onClick={toCal}>
                <Glyph d={CAL} size={16} />
                {calLabel}
              </button>
            ) : undefined,
          )}
        {(!shownF(1) || !shownF(2) || !more) && (
          <div className="nkAdd" role="group" aria-label="Viết thêm ý">
            {!shownF(1) && (
              <button type="button" onClick={() => openField(1)}>
                <span aria-hidden="true">+</span> Điều vướng
              </button>
            )}
            {!shownF(2) && (
              <button type="button" aria-label="Việc đầu tiên ngày mai" onClick={() => openField(2)}>
                <span aria-hidden="true">+</span> Việc mai
              </button>
            )}
            {!more && (
              <button
                type="button"
                onClick={() => {
                  focusMore.current = true;
                  setMore(true);
                }}
              >
                <span aria-hidden="true">+</span> Viết thêm
              </button>
            )}
          </div>
        )}
        {more ? (
          <div className="nkF">
            <div className="nkLb">
              <label htmlFor="nkI3">Viết thêm</label>
            </div>
            <textarea
              id="nkI3"
              ref={(el) => {
                refs.current[3] = el;
              }}
              className="nkTa"
              rows={3}
              value={draft.free}
              maxLength={LIMITS.free}
              placeholder="Điều bạn muốn nhớ về ngày này"
              onChange={(e) => update({ free: e.target.value })}
              onKeyDown={onFieldKey(3)}
              onFocus={() => setFocus(3)}
              onBlur={() => setFocus((f) => (f === 3 ? null : f))}
            />
          </div>
        ) : null}
        <p className="nkHint">{focus !== null && !touch ? (focus === 3 ? 'Ctrl+Enter để lưu' : 'Enter qua ô tiếp · Ctrl+Enter lưu') : ''}</p>
      </div>

      <div className={'nkAct' + (daLuu ? ' xong' : '')}>
        {/* đã lưu và chưa sửa gì: chỉ báo đã lưu, sửa chữ nào thì nút Lưu mới hiện lại */}
        {!daLuu && !sapLuu && (
          <button type="button" className="vCta" disabled={lock} onClick={finish}>
            {label}
          </button>
        )}
        <span className="nkWhy" role="status">
          {daLuu ? <b>✓ Đã lưu</b> : why}
        </span>
        {isToday && entry && (
          <button type="button" className="nkDel" onClick={() => {
              boHen();
              deleteEntry(date, 'Đã xóa nhật ký hôm nay');
            }}>
            Xóa trang này
          </button>
        )}
        {!isToday && (
          <button type="button" className="nkDel dimmed" onClick={discard}>
            {armed ? 'Bấm lần nữa để bỏ' : dirty ? (entry ? 'Bỏ chỉnh sửa' : 'Bỏ nháp') : 'Quay lại'}
          </button>
        )}
      </div>
    </article>
  );
}
