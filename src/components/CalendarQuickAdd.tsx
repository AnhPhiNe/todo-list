import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '../mobile/BottomSheet';
import { GRID_START, type CalendarSlot } from '../lib/calendar';
import { isRealEnter } from '../lib/keys';
import { DURATION_MIN, MAX_DURATION, TITLE_MAX } from '../lib/taskEdit';
import { fmtClock, fmtDayMonth, parseClock, WEEKDAY_LONG, weekday } from '../lib/time';
import type { Label, RepeatRule } from '../store/types';
import { Icon } from './Icon';
import { RepeatPicker, validRepeat } from './RepeatPicker';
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
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(slot?.date ?? '');
  const [start, setStart] = useState(() => slot ? fmtClock(slot.start) : '');
  const [duration, setDuration] = useState(String(slot?.duration ?? 30));
  const [labelId, setLabelId] = useState(() => labels.find((label) => label.id === 'canhan')?.id ?? labels[0]?.id ?? 'canhan');
  const [repeat, setRepeat] = useState<RepeatRule>();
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
  const labelField = (
    <label className="te-field">
      <span>Nhãn</span>
      <select className="te-input" value={labelId} onChange={(e) => setLabelId(e.currentTarget.value)}>
        {labels.map((label) => <option key={label.id} value={label.id}>{label.name}</option>)}
      </select>
    </label>
  );

  const save = (toInbox: boolean) => {
    const name = title.trim();
    if (!name || !validDuration) return;
    const chosenLabel = labels.find((label) => label.id === labelId)?.id ?? labels[0]?.id ?? 'canhan';
    if (toInbox) {
      onSave({ title: name, labelId: chosenLabel, duration: minutes });
    } else if (canSave && startMinute !== null) {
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
        <button type="button" className={sheet ? 'm-icon-btn' : 'nx'} onClick={onClose} aria-label="Đóng">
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
          {slot ? (
            <>
              <ScheduleTimeFields start={start} duration={duration} onStart={setStart} onDuration={setDuration}
                startError={startError} durationError={durationError} />
              <details className="te-disclosure">
                <summary>Tùy chọn lịch</summary>
                <div className="te-disclosure-body">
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
                </div>
              </details>
            </>
          ) : labelField}
        </div>
      </div>
      <div className={sheet ? 'te-sheet-foot' : 'nmod-f te-dialog-foot'}>
        <div className="te-foot">
          <button type="button" className={button} onClick={onClose}>Hủy</button>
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
