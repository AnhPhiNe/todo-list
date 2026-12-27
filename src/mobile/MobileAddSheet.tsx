import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { chiO } from '../ui/chiO';
import { create } from 'zustand';
import { NewLabelSheet } from '../components/NewLabelSheet';
import { ClockPair } from '../components/ClockPair';
import {
  DUR_CHOICES,
  NO_PICKS,
  durChipText,
  effectiveTask,
  rebase,
  resolveChips,
  type Picks,
} from '../lib/addSheet';
import { splitLines } from '../lib/hopViec';
import { isRealEnter } from '../lib/keys';
import { fold, parseQuickAdd, quickTaskSchedule, type QuickAddResult } from '../lib/quickadd';
import { remindChip } from '../lib/reminders';
import { addDays, fmtClock, fmtDateShort, weekday, WEEKDAY_NAME, WEEKDAY_SHORT, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import { repeatSummary } from '../store/repeat';
import { addManyParsed } from '../store/hopViec';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';
import { Icon } from '../components/Icon';
import { Duck } from '../components/duck/Duck';
import { isWinToast } from '../components/Toast';
import './them-viec-m.css';

/** Báo cho khung ứng dụng biết bảng đang mở để ẩn thông báo nổi (bảng có thông báo riêng ngay trên nó). */
export const useAddSheetOpen = create<{ open: number }>()(() => ({ open: 0 }));

/** Việc điền sẵn vào form đầy đủ khi bấm "Chi tiết ›". */
export interface AddDetails {
  title: string;
  labelId?: string;
  urgent?: boolean;
  due?: string;
  duration?: number;
  date?: IsoDate;
  start?: number;
}

/** Khung Lịch: bảng mở từ một ô giờ. Lịch quyết định ngày, giờ; bảng chỉ cần hỏi tên, thời lượng, nhãn, gấp. */
export interface AddSlot {
  date: IsoDate;
  start: number;
  /** thời lượng của khoảng đã kéo (câu không ghi thì dùng nó) */
  duration?: number;
}

interface Props {
  today: IsoDate;
  /** 'today': việc mới mặc định rơi vào Hôm nay (mở từ trang Hôm nay) */
  destination?: 'today' | 'inbox';
  /** có thì bảng mở từ Lịch: ẩn chip ngày, nút "Thêm lúc 08:30" */
  slot?: AddSlot;
  /** chữ điền sẵn (ví dụ chạm một câu mẫu ở Hộp việc trống) */
  initialText?: string;
  onClose: () => void;
  /** Lịch: thêm một câu ở (date, start, dur); trả về true nếu thành công. Thiếu thì dùng store.addQuickTask. */
  onAddAt?: (parsed: QuickAddResult, date: IsoDate, start: number, duration: number) => boolean;
  /** "Chi tiết ›": cha mở form đầy đủ; bảng tự đóng sau đó */
  onDetails: (init: AddDetails) => void;
  /** Lịch: cảnh báo trùng giờ cho khung đang chọn */
  clash?: (date: IsoDate, start: number, duration: number) => string | null;
}

const dm = (d: IsoDate) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const MAX_LINES = 3;

/**
 * Bảng đáy "Thêm việc" DÙNG CHUNG cho mọi lối thêm việc trên điện thoại (nút Thêm ở dock, dòng "+ Thêm việc…" của Hộp việc,
 * lưới và khoảng trống của Lịch, event `nhip:add`). Mockup them-mobile (15/12/2026).
 *
 * - Ô gõ tự giãn tối đa 3 dòng; Enter = Thêm, chỉ xuống dòng khi dán nhiều dòng (mỗi dòng một việc, MỘT bước hoàn tác).
 * - Hàng chip [thời lượng] [nhãn] [ngày] [Gấp]; chạm chip mở hàng lựa chọn ngay bên dưới. Ngày ẩn khi mở từ Lịch.
 * - Câu gõ đọc bằng parseQuickAdd và cập nhật chip; chip đã chạm thì thắng (xem lib/addSheet.ts).
 * - Thêm xong bảng KHÔNG đóng: ô xóa trống, giữ focus (bàn phím không tụt), thông báo "Đã thêm … · Hoàn tác" ngay trên bảng.
 *   Các chip đã chọn được NHỚ trong lúc bảng còn mở; đóng bảng thì mọi thứ về mặc định (30 phút, không nhãn, chưa xếp, không gấp).
 *   Trên Lịch giờ không được nhớ: mỗi lần mở là một giờ, và các việc thêm liền nhau nối đuôi nhau (việc sau bắt đầu khi việc trước kết thúc).
 */
export function MobileAddSheet({ today, destination = 'inbox', slot, initialText = '', onClose, onAddAt, onDetails, clash }: Props) {
  const { now } = useClock();
  const labels = useStore((s) => s.data.labels);
  const addQuickTask = useStore((s) => s.addQuickTask);
  const undo = useStore((s) => s.undo);
  const fromLich = Boolean(slot);
  const ta = useRef<HTMLTextAreaElement>(null);
  const customRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initialText);
  const [row, setRow] = useState<null | 'dur' | 'lab' | 'day'>(null);
  const [picks, setPicks] = useState<Picks>(NO_PICKS);
  const [custom, setCustom] = useState(false);
  const [newLabel, setNewLabel] = useState(false);
  const [done, setDone] = useState<{ id: number; text: string; undoable: boolean } | null>(null);
  const [slotStart, setSlotStart] = useState(slot?.start ?? 0);
  const doneSeq = useRef(0);

  useEffect(() => {
    useAddSheetOpen.setState((s) => ({ open: s.open + 1 }));
    return () => useAddSheetOpen.setState((s) => ({ open: Math.max(0, s.open - 1) }));
  }, []);
  // thông báo nhỏ tự tắt sau 4 giây
  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => setDone((d) => (d && d.id === doneSeq.current ? null : d)), 4000);
    return () => window.clearTimeout(id);
  }, [done]);

  const lines = useMemo(() => splitLines(text), [text]);
  const many = lines.length > 1;
  const parsed = useMemo(
    () => (lines.length === 1 ? parseQuickAdd(lines[0], { today, now, labels }) : null),
    [lines, today, now, labels],
  );
  const slotDur = slot ? Math.max(5, Math.min(slot.duration ?? 30, 1440 - slotStart)) : 30;
  const def = useMemo(
    () => ({ duration: slotDur, day: destination === 'today' && !fromLich ? today : null }),
    [slotDur, destination, fromLich, today],
  );
  const chips = resolveChips(parsed, picks, def);
  const label = chips.labelId ? labels.find((l) => l.id === chips.labelId) : undefined;

  // Lịch: ngày, giờ của khung (câu có ngày, giờ riêng thì theo câu; câu chỉ có giờ mà khung ở ngày khác thì giữ ngày của khung)
  const at: IsoDate = slot
    ? parsed?.date && (parsed.date !== today || slot.date === today || /\bhom nay\b/.test(fold(text))) ? parsed.date : slot.date
    : today;
  const from = slot ? (parsed?.start ?? slotStart) : 0;

  const eff = useMemo(
    () => (parsed?.title ? effectiveTask(parsed, picks, def, !fromLich) : null),
    [parsed, picks, def, fromLich],
  );
  const issue = useMemo(() => {
    if (!eff) return undefined;
    return fromLich ? quickTaskSchedule(eff, at, from).issue : quickTaskSchedule(eff).issue;
  }, [eff, fromLich, at, from]);
  const clashMsg = fromLich && eff && !issue && !eff.repeat && clash ? clash(at, from, eff.duration ?? 30) : null;
  const canAdd = many ? lines.length > 0 : Boolean(eff) && !issue;
  const extras = !many && eff
    ? [
        !fromLich && eff.start !== undefined && `Lúc ${fmtClock(eff.start)}`,
        eff.repeat && repeatSummary(eff.repeat),
        eff.due && `Hạn ${fmtDateShort(eff.due, today)}`,
        eff.dueTime !== undefined && `Hạn lúc ${fmtClock(eff.dueTime)}`,
        eff.remindBefore !== undefined && remindChip(eff.remindBefore),
      ].filter(Boolean)
    : [];

  // ô gõ tự giãn tới 3 dòng
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || 25;
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_LINES)}px`;
  }, [text]);

  const refocus = () => requestAnimationFrame(() => ta.current?.focus());
  const say = (t: string, undoable = true) => {
    doneSeq.current += 1;
    setDone({ id: doneSeq.current, text: t, undoable });
  };

  const add = () => {
    if (!canAdd) {
      chiO(ta.current);
      return;
    }
    let ok = false;
    let msg = '';
    let used = 0;
    if (many) {
      const list = lines.map((l) => {
        const p = parseQuickAdd(l, { today, now, labels });
        return effectiveTask(p, picks, def, !fromLich);
      });
      const res = addManyParsed(list, today);
      // Lịch: dán nhiều dòng thì mỗi dòng theo ngày, giờ ghi trong dòng (không ép chung một giờ của khung)
      ok = res.added > 0;
      msg = `${res.added} việc`;
    } else if (eff) {
      msg = eff.title;
      if (fromLich && onAddAt) {
        const dur = Math.max(1, Math.min(1440, Math.round(eff.duration ?? 30)));
        ok = onAddAt(eff, at, from, dur);
        used = dur;
      } else {
        ok = Boolean(addQuickTask(eff));
      }
    }
    if (!ok) return;
    setText('');
    setRow(null);
    setCustom(false);
    setPicks((p) => rebase(p));
    if (fromLich && used) setSlotStart(Math.min(from + used, 1435));
    say(`Đã thêm “${msg}”`);
    refocus();
  };

  const details = () => {
    const base = parsed ?? { title: '' };
    const title = (eff?.title || base.title || text.trim()).slice(0, 300);
    const init: AddDetails = { title };
    if (eff) {
      if (eff.labelId) init.labelId = eff.labelId;
      if (eff.urgent) init.urgent = true;
      if (eff.due) init.due = eff.due;
      if (eff.duration !== undefined) init.duration = eff.duration;
      if (!fromLich && eff.date) {
        init.date = eff.date;
        if (eff.start !== undefined) init.start = eff.start;
      }
    } else if (!many) {
      init.duration = chips.duration;
      if (chips.labelId) init.labelId = chips.labelId;
      if (chips.urgent) init.urgent = true;
      if (!fromLich && chips.day) init.date = chips.day;
    }
    onDetails(init);
  };

  const touch = <K extends keyof Picks>(k: K, v: NonNullable<Picks[K]>['v']) => {
    const over = (k === 'dur' ? parsed?.duration : k === 'lab' ? parsed?.labelId : k === 'day' ? parsed?.date : parsed?.urgent) as unknown;
    setPicks((p) => ({ ...p, [k]: { v, over } }));
  };
  const toggleRow = (r: 'dur' | 'lab' | 'day') => {
    setRow((cur) => (cur === r ? null : r));
    setCustom(false);
  };

  // chạm nút trong bảng không làm ô gõ mất focus (bàn phím giữ nguyên)
  const keep = (e: ReactMouseEvent | ReactPointerEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('button') && !t.closest('input')) e.preventDefault();
  };

  const onText = (e: ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value);

  const weekdays = [2, 3, 4, 5, 6].map((n) => addDays(today, n));
  const dayText = (d: IsoDate | null) => (d === null ? 'Chưa xếp' : d === today ? 'Hôm nay' : d === addDays(today, 1) ? 'Mai' : fmtDateShort(d, today));
  const goLabel = many
    ? `Thêm ${lines.length} việc`
    : fromLich
      ? at !== slot!.date
        ? `Thêm vào ${WEEKDAY_SHORT[weekday(at)]} ${dm(at)} ${fmtClock(from)}`
        : `Thêm lúc ${fmtClock(from)}`
      : 'Thêm';

  return (
    <>
      <BottomSheet open onClose={onClose} label="Thêm việc" surfaceClassName="m-add" initialFocus={ta}>
        <div className="tmWrap" onMouseDown={keep} onPointerDown={keep}>
          {done && (
            <div className="tmToast" role="status" aria-live="polite">
              {isWinToast(done.text) && <Duck key={done.id} state="done" size={40} className="toast-duck" />}
              <span>{done.text}</span>
              {done.undoable && (
                <button
                  type="button"
                  onClick={() => {
                    undo();
                    setDone({ id: ++doneSeq.current, text: 'Đã hoàn tác', undoable: false });
                    refocus();
                  }}
                >
                  Hoàn tác
                </button>
              )}
            </div>
          )}
          <div className="tmSheet">
            <header className="tmHd">
              <h2>Thêm việc</h2>
              <button type="button" className="tmX" aria-label="Đóng" onClick={onClose}>
                <MIcon name="x" size={22} />
              </button>
            </header>
            {slot && (
              <div className="tmCtx tmWhen">
                <span>
                  {WEEKDAY_NAME[weekday(at)]} {dm(at)}
                </span>
                <ClockPair
                  live
                  from={from}
                  dur={chips.duration}
                  onChange={(s0, d0) => {
                    setSlotStart(s0);
                    if (d0 !== chips.duration) touch('dur', d0);
                  }}
                />
              </div>
            )}
            <div className="tmInBox">
              <textarea
                ref={ta}
                className="tmIn"
                rows={1}
                value={text}
                onChange={onText}
                onKeyDown={(e) => {
                  // Enter = Thêm; chỉ dán mới xuống dòng (Shift+Enter không dùng để khỏi gửi nhầm câu nửa vời)
                  if (e.key === 'Enter' && isRealEnter(e)) {
                    e.preventDefault();
                    add();
                  }
                }}
                enterKeyHint="send"
                autoComplete="off"
                autoCapitalize="sentences"
                maxLength={many ? 6000 : 300}
                aria-label="Tên việc"
                placeholder="Ôn từ vựng 30 phút #học mai"
                aria-invalid={issue ? true : undefined}
              />
            </div>
            {many ? (
              <p className="tmCount">{lines.length} việc, mỗi dòng một việc</p>
            ) : (
              <>
                {extras.length > 0 && <p className="tmCount">{extras.join(' · ')}</p>}
                {issue && (
                  <p className="tmCount tmWarn" role="alert">
                    {issue}
                  </p>
                )}
                {clashMsg && <p className="tmCount tmWarn">{clashMsg}</p>}
              </>
            )}
            {/* nhãn luôn hiện sẵn: chạm là chọn, chạm lại là bỏ */}
              <div className="tmOpts tmLabs" role="group" aria-label="Nhãn" data-ten={labels.find((l) => l.id === chips.labelId)?.name}>
                {labels.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={chips.labelId === l.id}
                    className="tmLab"
                    style={{ ['--c' as string]: l.color }}
                    onClick={() => {
                      touch('lab', chips.labelId === l.id ? null : l.id);
                    }}
                  >
                    <i className="tmDot" style={{ ['--c' as string]: l.color }} />
                    <span className="lname">{l.name}</span>
                    {chips.labelId === l.id && (
                      <svg className="tmTick" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M5 12.5l4.5 4.5L19 7" />
                      </svg>
                    )}
                  </button>
                ))}
                {slot && (
                  <button type="button" className="tmLab urg" style={{ ['--c' as string]: '#ff9f8a' }} aria-pressed={chips.urgent} data-c="urgent" onClick={() => touch('urgent', !chips.urgent)}>
                    <span className="lname">Gấp</span>
                  </button>
                )}
                <button type="button" className="acc" aria-label="Nhãn mới" onClick={() => setNewLabel(true)}>
                  + Nhãn
                </button>
              </div>
            {!slot && (
            <div className="tmChips" role="group" aria-label="Thuộc tính việc">
              {/* mở từ Lịch: thời lượng đã nằm ở hai ô giờ phía trên */}
              {!slot && (
                <button
                  type="button"
                  className={'tmCh' + (chips.durationSet ? ' set' : '')}
                  aria-expanded={row === 'dur'}
                  aria-label={`Thời lượng ${durChipText(chips.duration)}, chạm để đổi`}
                  data-c="dur"
                  onClick={() => toggleRow('dur')}
                >
                  <Icon name="clock" />
                  <span>{durChipText(chips.duration)}</span>
                </button>
              )}
              {!fromLich && (
                <button
                  type="button"
                  className={'tmCh' + (chips.daySet ? ' set' : '')}
                  aria-expanded={row === 'day'}
                  aria-label={`Ngày: ${dayText(chips.day)}, chạm để đổi`}
                  data-c="day"
                  onClick={() => toggleRow('day')}
                >
                  <Icon name="cal" />
                  <span>{dayText(chips.day)}</span>
                </button>
              )}
              <button
                type="button"
                className={'tmCh urg' + (chips.urgent ? ' set' : '')}
                aria-pressed={chips.urgent}
                data-c="urgent"
                onClick={() => touch('urgent', !chips.urgent)}
              >
                <Icon name="flag" />
                <span>Gấp</span>
              </button>
            </div>
            )}
            {row === 'dur' && (
              <div className="tmOpts" role="group" aria-label="Thời lượng">
                {DUR_CHOICES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={chips.duration === d && !custom}
                    onClick={() => {
                      touch('dur', d);
                      setRow(null);
                      setCustom(false);
                    }}
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={custom || !(DUR_CHOICES as readonly number[]).includes(chips.duration)}
                  onClick={() => {
                    setCustom(true);
                    requestAnimationFrame(() => customRef.current?.focus());
                  }}
                >
                  Khác
                </button>
                {custom || !(DUR_CHOICES as readonly number[]).includes(chips.duration) ? (
                  <label className="tmNum">
                    <input
                      ref={customRef}
                      type="number"
                      inputMode="numeric"
                      min={5}
                      max={720}
                      value={chips.duration}
                      aria-label="Số phút"
                      onChange={(e) => {
                        const n = Math.round(Number(e.target.value));
                        if (n >= 1 && n <= 1440) touch('dur', n);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && isRealEnter(e)) {
                          e.preventDefault();
                          e.stopPropagation();
                          setRow(null);
                          setCustom(false);
                          refocus();
                        }
                      }}
                    />
                    <span>phút</span>
                  </label>
                ) : (
                  <span className="tmUnit">phút</span>
                )}
              </div>
            )}
            {row === 'day' && !fromLich && (
              <div className="tmOpts" role="group" aria-label="Ngày">
                {([[null, 'Chưa xếp'], [today, 'Hôm nay'], [addDays(today, 1), 'Mai']] as Array<[IsoDate | null, string]>).map(([d, t]) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={chips.day === d}
                    onClick={() => {
                      touch('day', d);
                      setRow(null);
                    }}
                  >
                    {t}
                  </button>
                ))}
                {weekdays.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={chips.day === d}
                    aria-label={fmtDateShort(d, today)}
                    onClick={() => {
                      touch('day', d);
                      setRow(null);
                    }}
                  >
                    {WEEKDAY_SHORT[weekday(d)]}
                  </button>
                ))}
                <span className="tmPickDate acc">
                  <span aria-hidden="true">Chọn ngày ›</span>
                  <input
                    type="date"
                    aria-label="Chọn ngày"
                    min={today}
                    value={chips.day && !weekdays.includes(chips.day) && chips.day !== today && chips.day !== addDays(today, 1) ? chips.day : ''}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      touch('day', e.target.value);
                      setRow(null);
                      refocus();
                    }}
                  />
                </span>
              </div>
            )}
            <footer className="tmFt">
              <button type="button" className="tmGo" aria-disabled={!canAdd || undefined} onClick={add}>
                {canAdd || issue ? goLabel : 'Đặt tên trước'}
              </button>
              <button type="button" className="tmMore" aria-label="Chi tiết: mở form đầy đủ" onClick={details}>
                Chi tiết
              </button>
            </footer>
          </div>
        </div>
      </BottomSheet>
      {newLabel && (
        <NewLabelSheet
          onClose={() => {
            setNewLabel(false);
            refocus();
          }}
          onCreated={(id) => {
            touch('lab', id);
            setRow(null);
          }}
        />
      )}
    </>
  );
}
