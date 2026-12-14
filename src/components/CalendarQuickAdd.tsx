import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '../mobile/BottomSheet';
import { GRID_START, type CalendarSlot } from '../lib/calendar';
import { isRealEnter } from '../lib/keys';
import { DURATION_MIN, MAX_DURATION, TITLE_MAX } from '../lib/taskEdit';
import { displayLinkTitle, makeTaskLink, MAX_TASK_LINKS } from '../lib/taskLinks';
import { notifyOf, remindChip } from '../lib/reminders';
import { fmtClock, fmtDate, parseClock, type IsoDate } from '../lib/time';
import { REMIND_CHOICES, type Label, type RepeatRule, type Subtask, type TaskLink } from '../store/types';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { LabelChips } from './LabelChips';
import { RepeatRailRow, validRepeat } from './RepeatPicker';
import { dayOfMonth } from '../store/repeat';
import { ScheduleTimeFields } from './ScheduleTimeFields';
import { TaskMoreOptions } from './TaskMoreOptions';
import { useDialogFocus } from './useDialogFocus';
import './task-editor.css';

export interface NewTask {
  title: string;
  labelId: string;
  duration: number;
  slot?: CalendarSlot;
  repeat?: RepeatRule;
  note?: string;
  links?: TaskLink[];
  subtasks?: Subtask[];
  due?: IsoDate;
  dueTime?: number;
  urgent?: boolean;
  remind?: number;
}

/** Bản nháp giữ trong phiên: chạm ra ngoài hoặc Esc không làm mất chữ đã gõ; Hủy, nút đóng hoặc Lưu thì bỏ. */
interface Draft {
  inbox: boolean;
  title: string;
  labelId: string;
  duration: string;
  repeat?: RepeatRule;
  note: string;
  links: TaskLink[];
  subtasks: Subtask[];
  due: string;
  dueTime: string;
  urgent: boolean;
  remind: string;
}
let keptDraft: Draft | null = null;

interface Props {
  slot?: CalendarSlot;
  labels: Label[];
  variant: 'sheet' | 'dialog';
  onSlotPreview?: (slot: CalendarSlot | null) => void;
  /** điền sẵn từ câu đã gõ ở bảng Thêm việc; có thì bỏ qua bản nháp cũ */
  initial?: { title: string; labelId?: string; urgent?: boolean; due?: string };
  onSave: (task: NewTask) => void;
  onClose: () => void;
}

export function CalendarQuickAdd({ slot, labels, variant, onSlotPreview, initial, onSave, onClose }: Props) {
  const inbox = !slot;
  const [restored] = useState(() => (!initial && keptDraft && keptDraft.inbox === !slot ? keptDraft : null));
  const [title, setTitle] = useState(initial?.title ?? restored?.title ?? '');
  const [date, setDate] = useState(slot?.date ?? '');
  const [start, setStart] = useState(() => (slot ? fmtClock(slot.start) : ''));
  const [duration, setDuration] = useState(() => (slot ? String(slot.duration) : restored?.duration ?? '30'));
  const [labelId, setLabelId] = useState(
    () =>
      labels.find((label) => label.id === (initial?.labelId ?? restored?.labelId))?.id ??
      labels.find((label) => label.id === 'canhan')?.id ??
      labels[0]?.id ??
      'canhan',
  );
  const [repeat, setRepeat] = useState<RepeatRule | undefined>(restored?.repeat);
  const [note, setNote] = useState(restored?.note ?? '');
  const [links, setLinks] = useState<TaskLink[]>(restored?.links ?? []);
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState('');
  const [subtasks, setSubtasks] = useState<Subtask[]>(restored?.subtasks ?? []);
  const [subInput, setSubInput] = useState('');
  const [due, setDue] = useState(initial?.due ?? restored?.due ?? '');
  const [dueTime, setDueTime] = useState(restored?.dueTime ?? '');
  const [urgent, setUrgent] = useState(initial?.urgent ?? restored?.urgent ?? false);
  const [remind, setRemind] = useState(restored?.remind ?? '');
  const notify = notifyOf(useStore((s) => s.data));

  // Chỉ mở ô Ghi chú / Bước nhỏ / Đường dẫn khi người dùng bấm vào dòng tương ứng (hoặc đã có dữ liệu khôi phục)
  const [showNote, setShowNote] = useState(() => Boolean(restored?.note?.trim()));
  const [showSub, setShowSub] = useState(() => Boolean(restored?.subtasks?.length));
  const [showLink, setShowLink] = useState(() => Boolean(restored?.links?.length));
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const subRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);

  const discard = useRef(false);
  const latest = useRef<Draft>({ inbox: !slot, title, labelId, duration, repeat, note, links, subtasks, due, dueTime, urgent, remind });
  latest.current = { inbox: !slot, title, labelId, duration, repeat, note, links, subtasks, due, dueTime, urgent, remind };
  useEffect(
    () => () => {
      keptDraft = !discard.current && latest.current.title.trim() ? latest.current : null;
    },
    [],
  );
  const cancel = () => {
    discard.current = true;
    onClose();
  };
  const titleRef = useRef<HTMLInputElement>(null);
  const sheet = variant === 'sheet';
  const dialog = useDialogFocus(!sheet, onClose, titleRef);
  const startMinute = parseClock(start);
  const minutes = Number(duration);
  const validDuration = Number.isInteger(minutes) && minutes >= DURATION_MIN && minutes <= MAX_DURATION;
  const startError =
    startMinute === null
      ? 'Chọn giờ bắt đầu.'
      : startMinute < GRID_START
        ? `Giờ bắt đầu từ ${fmtClock(GRID_START)}.`
        : undefined;
  const durationError =
    startMinute !== null && duration !== '' && minutes < DURATION_MIN
      ? 'Giờ kết thúc phải sau giờ bắt đầu ít nhất 5 phút.'
      : !validDuration
        ? `Nhập từ ${DURATION_MIN} đến ${MAX_DURATION} phút.`
        : startMinute !== null && startMinute + minutes > 1440
          ? 'Việc phải kết thúc chậm nhất lúc 24:00.'
          : undefined;
  useEffect(() => {
    if (!inbox && onSlotPreview) {
      onSlotPreview(
        date && startMinute !== null && !startError && !durationError ? { date, start: startMinute, duration: minutes } : null,
      );
    }
  }, [date, durationError, inbox, minutes, onSlotPreview, startError, startMinute]);

  const canSave = Boolean(
    title.trim() &&
      validDuration &&
      (inbox || (date && startMinute !== null && !startError && !durationError && validRepeat(repeat, date))),
  );
  const button = sheet ? 'm-btn' : 'b';
  const heading = inbox ? 'Thêm vào Hộp việc' : 'Thêm lịch mới';
  const moreSummary =
    [
      due && `Hạn ${fmtDate(due)}${dueTime ? ' ' + dueTime : ''}`,
      remind !== '' && remindChip(Number(remind)),
      urgent && 'Gấp',
    ]
      .filter(Boolean)
      .join(' · ') || 'Hạn chót, nhắc nhở';

  const addLink = () => {
    if (!linkInput.trim()) return;
    if (links.length >= MAX_TASK_LINKS) {
      setLinkError(`Tối đa ${MAX_TASK_LINKS} đường dẫn cho mỗi việc.`);
      return;
    }
    const created = makeTaskLink(linkInput);
    if (!created) {
      setLinkError('Đường dẫn chưa hợp lệ (vd: https://docs.google.com/...).');
      return;
    }
    setLinks((prev) => [...prev, created]);
    setLinkInput('');
    setLinkError('');
  };

  const addSubtask = () => {
    const clean = subInput.trim();
    if (!clean) return;
    setSubtasks((prev) => [...prev, { id: makeId('s'), title: clean, done: false }]);
    setSubInput('');
  };

  const save = (toInbox: boolean) => {
    const clean = title.trim();
    if (!clean || !validDuration) return;
    const cleanNote = note.trim() || undefined;
    const cleanLinks = links.length ? links : undefined;
    const cleanSubs = subtasks.length ? subtasks : undefined;
    const cleanDue = due || undefined;
    const cleanDueTime = cleanDue && dueTime ? parseClock(dueTime) ?? undefined : undefined;
    const cleanUrgent = urgent || undefined;
    const cleanRemind = remind !== '' ? Number(remind) : undefined;
    if (toInbox) {
      discard.current = true;
      onSave({
        title: clean,
        labelId,
        duration: minutes,
        note: cleanNote,
        links: cleanLinks,
        subtasks: cleanSubs,
        due: cleanDue,
        dueTime: cleanDueTime,
        urgent: cleanUrgent,
        remind: cleanRemind,
      });
      return;
    }
    if (!date || startMinute === null || startError || durationError || !validRepeat(repeat, date)) return;
    const resolvedRepeat = repeat?.monthDay !== undefined ? { ...repeat, monthDay: dayOfMonth(date) } : repeat;
    discard.current = true;
    onSave({
      title: clean,
      labelId,
      duration: minutes,
      slot: { date, start: startMinute, duration: minutes },
      repeat: resolvedRepeat,
      note: cleanNote,
      links: cleanLinks,
      subtasks: cleanSubs,
      due: cleanDue,
      dueTime: cleanDueTime,
      urgent: cleanUrgent,
      remind: cleanRemind,
    });
  };

  const iconRailSection = (
    <>
      <div className="te-gcal-list">
        <LabelChips labels={labels} value={labelId} onChange={setLabelId} />

        {slot && date && (
          <RepeatRailRow
            date={date}
            start={startMinute ?? GRID_START}
            duration={validDuration ? minutes : slot.duration}
            rule={repeat}
            onChange={setRepeat}
          />
        )}

        <div className="te-rail-item">
          <button
            type="button"
            className={`te-rail-row${note.trim() ? ' filled' : ''}`}
            aria-expanded={showNote}
            onClick={() => {
              const next = !showNote;
              setShowNote(next);
              if (next) requestAnimationFrame(() => noteRef.current?.focus());
            }}
          >
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="note" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">{note.trim() && !showNote ? note.trim() : note.trim() ? 'Ghi chú' : 'Thêm ghi chú'}</span>
            </span>
          </button>
          {showNote && (
            <div className="te-rail-sub">
              <textarea
                ref={noteRef}
                className="te-input te-textarea"
                rows={2}
                maxLength={600}
                value={note}
                aria-label="Ghi chú"
                placeholder="Địa điểm, nội dung cần chuẩn bị..."
                onChange={(e) => setNote(e.currentTarget.value)}
              />
            </div>
          )}
        </div>

        <div className="te-rail-item">
          <button
            type="button"
            className={`te-rail-row${subtasks.length > 0 ? ' filled' : ''}`}
            aria-expanded={showSub}
            onClick={() => {
              const next = !showSub;
              setShowSub(next);
              if (next) requestAnimationFrame(() => subRef.current?.focus());
            }}
          >
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="checklist" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">{subtasks.length > 0 ? 'Các bước nhỏ' : 'Thêm bước nhỏ'}</span>
              {subtasks.length > 0 && <span className="te-field-meta">{subtasks.length}</span>}
            </span>
          </button>
          {showSub && (
            <div className="te-rail-sub">
              {subtasks.length > 0 && (
                <div className="te-sub-list">
                  {subtasks.map((s) => (
                    <div key={s.id} className="te-sub-row">
                      <span className="te-sub-text">{s.title}</span>
                      <button
                        type="button"
                        className="te-chip-x"
                        aria-label={`Xóa bước ${s.title}`}
                        onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== s.id))}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="te-add-row">
                <input
                  ref={subRef}
                  type="text"
                  className="te-input te-input-sm"
                  value={subInput}
                  maxLength={140}
                  placeholder="+ Thêm bước nhỏ rồi Enter..."
                  aria-label="Thêm bước nhỏ"
                  onChange={(e) => setSubInput(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      addSubtask();
                    }
                  }}
                />
                <button type="button" className="te-mini-btn" disabled={!subInput.trim()} onClick={addSubtask}>
                  Thêm
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="te-rail-item">
          <button
            type="button"
            className={`te-rail-row${links.length > 0 ? ' filled' : ''}`}
            aria-expanded={showLink}
            onClick={() => {
              const next = !showLink;
              setShowLink(next);
              if (next) requestAnimationFrame(() => linkRef.current?.focus());
            }}
          >
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="link" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">{links.length > 0 ? 'Đường dẫn đính kèm' : 'Thêm đường dẫn'}</span>
              {links.length > 0 && <span className="te-field-meta">{links.length}</span>}
            </span>
          </button>
          {showLink && (
            <div className="te-rail-sub">
              {links.length > 0 && (
                <div className="te-link-chips">
                  {links.map((lk, idx) => (
                    <span key={`${lk.url}-${idx}`} className="te-link-chip">
                      <span className="te-link-chip-t">{displayLinkTitle(lk)}</span>
                      <button
                        type="button"
                        className="te-chip-x"
                        aria-label={`Bỏ đường dẫn ${displayLinkTitle(lk)}`}
                        onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="te-add-row">
                <input
                  ref={linkRef}
                  type="url"
                  className="te-input te-input-sm"
                  value={linkInput}
                  placeholder="Dán link Google Docs, Meet, Figma..."
                  aria-label="Đường dẫn đính kèm"
                  onChange={(e) => {
                    setLinkInput(e.currentTarget.value);
                    if (linkError) setLinkError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      addLink();
                    }
                  }}
                />
                <button type="button" className="te-mini-btn" disabled={!linkInput.trim()} onClick={addLink}>
                  Gắn
                </button>
              </div>
              {linkError && (
                <p className="te-err" role="alert">
                  {linkError}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <TaskMoreOptions
        summary={moreSummary}
        due={due}
        dueTime={dueTime}
        onDue={(v) => {
          setDue(v);
          if (!v) setDueTime('');
        }}
        onDueTime={setDueTime}
        remind={remind}
        remindChoices={[...REMIND_CHOICES]}
        defaultLeadMinutes={notify.leadMinutes}
        notifyEnabled={notify.enabled}
        onRemind={setRemind}
        urgent={urgent}
        onUrgent={setUrgent}
      />
    </>
  );

  const form = (
    <form
      className="te-body te-quick"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(inbox);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !isRealEnter(e)) e.preventDefault();
      }}
    >
      <div className={sheet ? 'm-sheet-head te-sheet-head' : 'te-ghead'}>
        <div className="te-heading">
          <h3 className={sheet ? undefined : 'te-ghead-tag'}>{heading}</h3>
        </div>
        <button type="button" className={sheet ? 'm-icon-btn' : 'te-gx'} onClick={cancel} aria-label="Đóng">
          <Icon name="x" size={17} />
        </button>
      </div>
      <div className={sheet ? 'm-sheet-body te-sheet-body' : 'nmod-b te-dialog-body'}>
        <div className="te-form">
          <div className="te-hero-wrap">
            <input
              ref={titleRef}
              className="te-hero-title"
              value={title}
              maxLength={TITLE_MAX}
              aria-label="Tên việc mới"
              autoComplete="off"
              placeholder="Bạn cần làm gì?"
              onChange={(e) => setTitle(e.currentTarget.value)}
            />
          </div>
          {restored && (
            <p className="te-subtle" role="status">
              Đã khôi phục bản nháp lần trước.
            </p>
          )}
          {slot && (
            <ScheduleTimeFields
              date={date}
              onDate={setDate}
              start={start}
              duration={duration}
              onStart={setStart}
              onDuration={setDuration}
              startError={startError}
              durationError={durationError}
            />
          )}
          {iconRailSection}
        </div>
      </div>
      <div className={sheet ? 'te-sheet-foot' : 'nmod-f te-dialog-foot'}>
        <div className="te-foot">
          <button type="button" className={button} onClick={cancel}>
            Hủy
          </button>
          <button type="submit" className={sheet ? 'm-btn m-btn--primary m-btn--tall' : 'b w'} disabled={!canSave}>
            {inbox ? 'Lưu vào Hộp việc' : 'Lưu vào Lịch'}
          </button>
        </div>
      </div>
    </form>
  );

  if (sheet)
    return (
      <BottomSheet open label={heading} onClose={onClose} initialFocus={titleRef} surfaceClassName={slot ? 'calendar-quick-sheet' : undefined}>
        {form}
      </BottomSheet>
    );

  return createPortal(
    <div
      className={`nscrim show te-scrim${slot ? ' calendar-quick-scrim' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialog} className="nmod te-dialog" role="dialog" aria-label={heading} aria-modal="true" tabIndex={-1}>
        {form}
      </div>
    </div>,
    document.body,
  );
}
