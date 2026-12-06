import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '../mobile/BottomSheet';
import { GRID_START, type CalendarSlot } from '../lib/calendar';
import { isRealEnter } from '../lib/keys';
import { DURATION_MIN, MAX_DURATION, TITLE_MAX } from '../lib/taskEdit';
import { fmtClock, fmtDayMonth, parseClock, today, WEEKDAY_LONG, WEEKDAY_SHORT, weekday } from '../lib/time';
import type { Label, RepeatRule } from '../store/types';
import { Disclosure } from './Disclosure';
import { Icon } from './Icon';
import { LabelChips } from './LabelChips';
import { RepeatPicker, validRepeat } from './RepeatPicker';
import { dayOfMonth, repeatSummary } from '../store/repeat';
import { ScheduleTimeFields } from './ScheduleTimeFields';
import { useDialogFocus } from './useDialogFocus';
import './task-editor.css';

interface NewTask {
  title: string;
  labelId: string;
  duration: number;
  slot?: CalendarSlot;
  repeat?: RepeatRule;
}

/** Bản nháp giữ trong phiên: chạm ra ngoài hoặc Esc không làm mất chữ đã gõ; Hủy, nút đóng hoặc Lưu thì bỏ. */
interface Draft { inbox: boolean; title: string; labelId: string; duration: string; repeat?: RepeatRule }
let keptDraft: Draft | null = null;

interface Props {
  slot?: CalendarSlot;
  labels: Label[];
  variant: 'sheet' | 'dialog';
  onSlotPreview?: (slot: CalendarSlot | null) => void;
  onSave: (task: NewTask) => void;
  onClose: () => void;
}

export function CalendarQuickAdd({ slot, labels, variant, onSlotPreview, onSave, onClose }: Props) {
  const inbox = !slot;
  const [restored] = useState(() => (keptDraft && keptDraft.inbox === !slot ? keptDraft : null));
  const [title, setTitle] = useState(restored?.title ?? '');
  const [date, setDate] = useState(slot?.date ?? '');
  const [start, setStart] = useState(() => slot ? fmtClock(slot.start) : '');
  const [duration, setDuration] = useState(() => (slot ? String(slot.duration) : restored?.duration ?? '30'));
  const [labelId, setLabelId] = useState(() => labels.find((label) => label.id === restored?.labelId)?.id
    ?? labels.find((label) => label.id === 'canhan')?.id ?? labels[0]?.id ?? 'canhan');
  const [repeat, setRepeat] = useState<RepeatRule | undefined>(restored?.repeat);
  const discard = useRef(false);
  const latest = useRef<Draft>({ inbox: !slot, title, labelId, duration, repeat });
  latest.current = { inbox: !slot, title, labelId, duration, repeat };
  useEffect(() => () => {
    keptDraft = !discard.current && latest.current.title.trim() ? latest.current : null;
  }, []);
  const cancel = () => { discard.current = true; onClose(); };
  const titleRef = useRef<HTMLInputElement>(null);
  const sheet = variant === 'sheet';
  const dialog = useDialogFocus(!sheet, onClose, titleRef);
  const startMinute = parseClock(start);
  const minutes = Number(duration);
  const validDuration = Number.isInteger(minutes) && minutes >= DURATION_MIN && minutes <= MAX_DURATION;
  const startError = startMinute === null ? 'Chọn giờ bắt đầu.' :
    startMinute < GRID_START ? 'Giờ bắt đầu từ 06:00.' : undefined;
  const durationError = startMinute !== null && duration !== '' && minutes < DURATION_MIN
    ? 'Giờ kết thúc phải sau giờ bắt đầu ít nhất 5 phút.'
    : !validDuration ? `Nhập từ ${DURATION_MIN} đến ${MAX_DURATION} phút.`
    : startMinute !== null && startMinute + minutes > 1440 ? 'Việc phải kết thúc chậm nhất lúc 24:00.' : undefined;
  useEffect(() => {
    if (!inbox && onSlotPreview) {
      onSlotPreview(date && startMinute !== null && !startError && !durationError
        ? { date, start: startMinute, duration: minutes }
        : null);
    }
  }, [date, durationError, inbox, minutes, onSlotPreview, startError, startMinute]);
  const canSave = Boolean(title.trim() && validDuration && (inbox ||
    (date && startMinute !== null && !startError && !durationError && validRepeat(repeat, date))));
  const button = sheet ? 'm-btn' : 'b';
  const heading = inbox ? 'Thêm vào Hộp việc' : 'Thêm lịch mới';
  const labelField = <LabelChips labels={labels} value={labelId} onChange={setLabelId} />;
  const optionsSummary = [
    !date ? '' : date === today() ? 'Hôm nay' : `${WEEKDAY_SHORT[weekday(date)]}, ${fmtDayMonth(date)}`,
    labels.find((label) => label.id === labelId)?.name,
    repeat ? repeatSummary(repeat.monthDay !== undefined && date ? { ...repeat, monthDay: dayOfMonth(date) } : repeat, date || undefined) : 'Không lặp',
  ].filter(Boolean).join(' · ');

  const save = (toInbox: boolean) => {
    const name = title.trim();
    if (!name || !validDuration) return;
    const chosenLabel = labels.find((label) => label.id === labelId)?.id ?? labels[0]?.id ?? 'canhan';
    if (toInbox) {
      discard.current = true;
      onSave({ title: name, labelId: chosenLabel, duration: minutes });
    } else if (canSave && startMinute !== null) {
      discard.current = true;
      onSave({ title: name, labelId: chosenLabel, duration: minutes, slot: { date, start: startMinute, duration: minutes }, repeat });
    }
  };

  const form = (
    <form className="te-body te-quick" noValidate onSubmit={(e) => { e.preventDefault(); save(inbox); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !isRealEnter(e)) e.preventDefault(); }}>
      <div className={sheet ? 'm-sheet-head te-sheet-head' : 'nmod-h'}>
        <div className="te-heading">
          <h3>{heading}</h3>
          {date && <p className="te-subtle">{WEEKDAY_LONG[weekday(date)]}, {fmtDayMonth(date)}</p>}
        </div>
        <button type="button" className={sheet ? 'm-icon-btn' : 'nx'} onClick={cancel} aria-label="Đóng">
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className={sheet ? 'm-sheet-body te-sheet-body' : 'nmod-b te-dialog-body'}>
        <div className="te-form">
          <label className="te-field">
            <span>Tên việc</span>
            <input ref={titleRef} className="te-input" value={title} maxLength={TITLE_MAX}
              aria-label="Tên việc mới" autoComplete="off" placeholder="Bạn cần làm gì?"
              onChange={(e) => setTitle(e.currentTarget.value)} />
          </label>
          {restored && <p className="te-subtle" role="status">Đã khôi phục bản nháp lần trước.</p>}
          {slot ? (
            <>
              <ScheduleTimeFields start={start} duration={duration} onStart={setStart} onDuration={setDuration}
                startError={startError} durationError={durationError} />
              <Disclosure title="Tùy chọn lịch" summary={optionsSummary}>
                  <label className="te-field">
                    <span>Ngày làm</span>
                    <input type="date" className="te-input" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
                  </label>
                  {labelField}
                  {date && <RepeatPicker date={date} start={startMinute ?? GRID_START}
                    duration={validDuration ? minutes : slot.duration} rule={repeat} onChange={setRepeat} />}
                  <button type="button" className="te-link" disabled={!title.trim() || !validDuration} onClick={() => save(true)}>
                    Lưu vào Hộp việc
                  </button>
              </Disclosure>
            </>
          ) : labelField}
        </div>
      </div>
      <div className={sheet ? 'te-sheet-foot' : 'nmod-f te-dialog-foot'}>
        <div className="te-foot">
          <button type="button" className={button} onClick={cancel}>Hủy</button>
          <button type="submit" className={sheet ? 'm-btn m-btn--primary m-btn--tall' : 'b w'} disabled={!canSave}>
            {inbox ? 'Lưu vào Hộp việc' : 'Lưu vào Lịch'}
          </button>
        </div>
      </div>
    </form>
  );

  if (sheet) return (
    <BottomSheet open label={heading} onClose={onClose} initialFocus={titleRef}
      surfaceClassName={slot ? 'calendar-quick-sheet' : undefined}>{form}</BottomSheet>
  );

  return createPortal(
    <div className={`nscrim show te-scrim${slot ? ' calendar-quick-scrim' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialog} className="nmod te-dialog" role="dialog" aria-label={heading} aria-modal="true" tabIndex={-1}>
        {form}
      </div>
    </div>,
    document.body,
  );
}
