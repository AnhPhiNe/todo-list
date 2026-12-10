import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '../mobile/BottomSheet';
import { Icon } from './Icon';
import { LabelChips } from './LabelChips';
import { RepeatRailRow, validRepeat } from './RepeatPicker';
import { ScheduleTimeFields } from './ScheduleTimeFields';
import { TaskMoreOptions } from './TaskMoreOptions';
import { useDialogFocus } from './useDialogFocus';
import { GRID_START } from '../lib/calendar';
import { useGoogleBusy } from '../lib/googleCalendar';
import { isRealEnter } from '../lib/keys';
import {
  clashesFor,
  draftFromTask,
  evaluateDraft,
  isTaskInActiveSeries,
  seriesCoversOccurrence,
  mergeTaskDraft,
  saveTaskEdit,
  seriesRemindOf,
  snapTimeText,
  TITLE_MAX,
  touchesSeriesFields,
  type DraftField,
  type EditScope,
  type TaskDraft,
} from '../lib/taskEdit';
import { displayLinkTitle, makeTaskLink, MAX_TASK_LINKS } from '../lib/taskLinks';
import { notifyOf, remindChip } from '../lib/reminders';
import { fmtClock, fmtDate, parseClock } from '../lib/time';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';
import { REMIND_CHOICES, type RepeatRule } from '../store/types';
import './task-editor.css';

export type TaskEditorVariant = 'dialog' | 'sheet';

interface Props {
  taskId: string;
  /** dialog: hộp thoại giữa màn hình (máy tính); sheet: bảng trượt từ đáy (điện thoại) */
  variant: TaskEditorVariant;
  onClose: () => void;
  schedule?: { date: string; start?: number };
  /** gọi ngay sau khi lưu thành công, trước onClose */
  onSaved?: () => void;
  /** chỉ với variant sheet: chỉ vẽ phần ruột, người gọi tự có BottomSheet bao ngoài (để không chồng hai bảng) */
  embedded?: boolean;
  focusSchedule?: boolean;
}

/** Trình sửa việc dùng chung: tên, ngày, giờ, thời lượng, bước nhỏ, ghi chú, đường dẫn, lặp lại, hạn chót, nhãn, trạng thái. Lưu một lần, hoàn tác một lần. */
export function TaskEditor({ taskId, variant, onClose, onSaved, embedded, schedule, focusSchedule }: Props) {
  const task = useStore((s) => s.data.tasks.find((t) => t.id === taskId));
  useEffect(() => {
    if (!task) onClose();
  }, [task, onClose]);
  if (!task) return null;
  if (variant === 'sheet' && embedded) {
    return (
      <EditorBody
        key={task.id}
        taskId={task.id}
        variant="sheet"
        embedded
        focusSchedule={focusSchedule}
        onClose={onClose}
        onSaved={onSaved}
        schedule={schedule}
      />
    );
  }
  return variant === 'sheet' ? (
    <SheetEditor taskId={task.id} onClose={onClose} onSaved={onSaved} schedule={schedule} focusSchedule={focusSchedule} />
  ) : (
    <DialogEditor taskId={task.id} onClose={onClose} onSaved={onSaved} schedule={schedule} focusSchedule={focusSchedule} />
  );
}

function DialogEditor({ taskId, onClose, onSaved, schedule, focusSchedule }: Omit<Props, 'variant' | 'embedded'>) {
  const titleRef = useRef<HTMLInputElement>(null);
  const dialog = useDialogFocus(true, onClose, titleRef);
  return createPortal(
    <div
      className="nscrim show te-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialog} className="nmod te-dialog" role="dialog" tabIndex={-1} aria-modal="true" aria-label={schedule ? 'Lên lịch' : 'Sửa việc'}>
        <EditorBody key={taskId} taskId={taskId} variant="dialog" onClose={onClose} onSaved={onSaved} titleRef={titleRef} schedule={schedule} focusSchedule={focusSchedule} />
      </div>
    </div>,
    document.body,
  );
}

function SheetEditor({ taskId, onClose, onSaved, schedule, focusSchedule }: Omit<Props, 'variant' | 'embedded'>) {
  const titleRef = useRef<HTMLInputElement>(null);
  return (
    <BottomSheet open onClose={onClose} label={schedule ? 'Lên lịch' : 'Sửa việc'} initialFocus={titleRef}>
      <EditorBody key={taskId} taskId={taskId} variant="sheet" onClose={onClose} onSaved={onSaved} titleRef={titleRef} schedule={schedule} focusSchedule={focusSchedule} />
    </BottomSheet>
  );
}

function EditorBody({ taskId, variant, onClose, onSaved, embedded, titleRef, schedule, focusSchedule }: Props & { titleRef?: React.RefObject<HTMLInputElement | null> }) {
  const task = useStore((s) => s.data.tasks.find((t) => t.id === taskId))!;
  const tasks = useStore((s) => s.data.tasks);
  const taskSeries = useStore((s) => s.data.taskSeries);
  const labels = useStore((s) => s.data.labels);
  const settings = useStore((s) => s.data.settings);
  const notify = useMemo(() => notifyOf({ settings }), [settings]);
  const busy = useGoogleBusy();
  const uid = useId();
  const ownTitleRef = useRef<HTMLInputElement>(null);
  const resolvedTitleRef = titleRef ?? ownTitleRef;
  const startRef = useRef<HTMLInputElement>(null);

  const [subInput, setSubInput] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState('');
  const [newRepeat, setNewRepeat] = useState<RepeatRule | undefined>(undefined);
  const [openNote, setOpenNote] = useState(() => Boolean(task.note?.trim()));
  const [openSub, setOpenSub] = useState(() => Boolean(task.subtasks?.length));
  const [openLink, setOpenLink] = useState(() => Boolean(task.links?.length));
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const subRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const target = focusSchedule && startRef.current && !startRef.current.disabled ? startRef.current : resolvedTitleRef.current;
    if (!embedded && document.activeElement === target) return;
    const raf = requestAnimationFrame(() => target?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, [embedded, focusSchedule, resolvedTitleRef]);

  const seriesRemind = isTaskInActiveSeries(task, taskSeries) ? seriesRemindOf(taskSeries, task.repeatSeriesId) : undefined;
  const latest = useMemo(() => draftFromTask(task, seriesRemind), [task, seriesRemind]);
  const [{ base, edited }, setEdit] = useState(() => ({
    base: latest,
    edited: schedule ? { ...latest, date: schedule.date, time: schedule.start === undefined ? '' : fmtClock(schedule.start), later: false } : latest,
  }));
  const { draft, conflicts } = useMemo(() => mergeTaskDraft(base, edited, latest), [base, edited, latest]);
  const setDraft = (update: (current: TaskDraft) => TaskDraft) => {
    const next = update(draft);
    const nextBase = { ...latest };
    for (const field of Object.keys(edited) as Array<keyof TaskDraft>) {
      if (edited[field] !== base[field] && next[field] !== latest[field]) {
        Object.assign(nextBase, { [field]: base[field] });
      }
    }
    setEdit({ base: nextBase, edited: next });
  };
  const [scope, setScope] = useState<EditScope>('one');
  const set = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const inActiveSeries = isTaskInActiveSeries(task, taskSeries);
  const canRepeat = !inActiveSeries && Boolean(draft.date) && !draft.done;
  const effectiveRepeat = canRepeat ? newRepeat : undefined;
  const repeatOk = !effectiveRepeat || validRepeat(effectiveRepeat, draft.date);

  const moreSummary =
    [
      draft.due && `Hạn ${fmtDate(draft.due)}${draft.dueTime ? ' ' + draft.dueTime : ''}`,
      draft.remind !== '' && remindChip(Number(draft.remind)),
      draft.urgent && 'Gấp',
      draft.later && 'Để sau',
    ]
      .filter(Boolean)
      .join(' · ') || 'Hạn chót, nhắc nhở';

  const remindChoices = [...new Set([...REMIND_CHOICES, ...(draft.remind !== '' ? [Number(draft.remind)] : [])])].sort((a, b) => a - b);
  const result = useMemo(() => evaluateDraft(task, draft, inActiveSeries, seriesRemind), [task, draft, inActiveSeries, seriesRemind]);
  const clashes = useMemo(
    () => (result.placed && !draft.done ? clashesFor(task.id, result.placed, tasks, busy, taskSeries) : []),
    [result.placed, draft.done, task.id, tasks, busy, taskSeries],
  );
  const hasErrors = Object.keys(result.errors).length > 0 || !repeatOk;
  // tên, thời lượng, nhãn của một buổi lặp: hỏi áp cho riêng buổi này hay cả các buổi sau
  const askScope = inActiveSeries && seriesCoversOccurrence(task, taskSeries) && touchesSeriesFields(result.patch);
  const canSave = !hasErrors && conflicts.length === 0 && (result.dirty || Boolean(effectiveRepeat)) && (!schedule || Boolean(draft.date && draft.time));
  const sheet = variant === 'sheet';
  const btn = sheet ? 'm-btn' : 'b sm';
  const btnPrimary = sheet ? 'm-btn m-btn--primary m-btn--tall' : 'b sm w';

  const save = () => {
    if (!canSave) return;
    const currentData = useStore.getState().data;
    const current = currentData.tasks.find((t) => t.id === taskId);
    if (!current) return;
    const currentInSeries = isTaskInActiveSeries(current, currentData.taskSeries);
    const currentSeriesRemind = currentInSeries ? seriesRemindOf(currentData.taskSeries, current.repeatSeriesId) : undefined;
    const merged = mergeTaskDraft(base, edited, draftFromTask(current, currentSeriesRemind));
    if (merged.conflicts.length) return;
    if (schedule && (!merged.draft.date || !merged.draft.time)) return;
    const checked = evaluateDraft(current, merged.draft, currentInSeries, currentSeriesRemind);
    const rep = !currentInSeries && merged.draft.date && !merged.draft.done ? newRepeat : undefined;
    if (Object.keys(checked.errors).length > 0 || (rep && !validRepeat(rep, merged.draft.date))) return;
    const patch = checked.patch ?? {};
    if (!checked.dirty && !rep) return;
    const future = scope === 'future' && currentInSeries && seriesCoversOccurrence(current, currentData.taskSeries) && touchesSeriesFields(patch);
    const baseMsg = rep ? `Đã bật lặp lại cho “${merged.draft.title.trim()}”` : checked.message ?? `Đã lưu “${merged.draft.title.trim()}”`;
    const message = future ? `${baseMsg} cho buổi này và các buổi sau` : baseMsg;
    saveTaskEdit(current.id, patch, message, currentInSeries ? current.repeatSeriesId : undefined, future ? 'future' : 'one', rep);
    onSaved?.();
    onClose();
  };

  const addSubtask = () => {
    const clean = subInput.trim();
    if (!clean) return;
    set('subtasks', [...draft.subtasks, { id: makeId('sub'), title: clean, done: false }]);
    setSubInput('');
  };

  const toggleSubtask = (id: string) => {
    set(
      'subtasks',
      draft.subtasks.map((s) => (s.id === id ? { ...s, done: !s.done } : s)),
    );
  };

  const removeSubtask = (id: string) => {
    set(
      'subtasks',
      draft.subtasks.filter((s) => s.id !== id),
    );
  };

  const addLink = () => {
    if (!linkInput.trim()) return;
    if (draft.links.length >= MAX_TASK_LINKS) {
      setLinkError(`Tối đa ${MAX_TASK_LINKS} đường dẫn.`);
      return;
    }
    const created = makeTaskLink(linkInput);
    if (!created) {
      setLinkError('Đường dẫn chưa hợp lệ (vd: meet.google.com/... hoặc https://...).');
      return;
    }
    set('links', [...draft.links, created]);
    setLinkInput('');
    setLinkError('');
  };

  const err = (f: DraftField) =>
    result.errors[f] ? (
      <p className="te-err" id={`${uid}-${f}`} role="alert">
        {result.errors[f]}
      </p>
    ) : null;
  const ariaFor = (f: DraftField) => (result.errors[f] ? { 'aria-invalid': true, 'aria-describedby': `${uid}-${f}` } : {});
  const subDoneCount = draft.subtasks.filter((s) => s.done).length;
  const startMinute = parseClock(draft.time) ?? task.start ?? GRID_START;
  const durMinute = Number(draft.duration) || task.duration;

  const body = (
    <div className="te-form">
      {conflicts.length > 0 && (
        <div className="te-warn">
          <p role="status">Việc này vừa được cập nhật ở nơi khác. Bạn muốn dùng giá trị nào cho các trường đã sửa ở cả hai nơi?</p>
          <div className="te-links">
            <button
              type="button"
              className="te-link"
              onClick={() =>
                setEdit({
                  base: latest,
                  edited: {
                    ...draft,
                    ...Object.fromEntries(conflicts.map((field) => [field, latest[field]])),
                  },
                })
              }
            >
              Dùng bản mới
            </button>
            <button type="button" className="te-link" onClick={() => setEdit({ base: latest, edited: draft })}>
              Giữ phần đang sửa
            </button>
          </div>
        </div>
      )}
      <div className="te-hero-wrap">
        <input
          ref={resolvedTitleRef}
          className="te-hero-title"
          value={draft.title}
          maxLength={TITLE_MAX}
          aria-label="Tên việc"
          placeholder="Tên việc..."
          autoComplete="off"
          onChange={(e) => set('title', e.target.value)}
          {...ariaFor('title')}
        />
      </div>
      {err('title')}

      {inActiveSeries && (
        <p className="te-hint" role="note">
          Đây là một buổi của việc lặp. Ngày và giờ bạn sửa chỉ áp dụng cho buổi này. Muốn dời cả chuỗi, mở việc này trong Lịch; hoặc bấm Dừng lặp bên dưới.
        </p>
      )}

      <ScheduleTimeFields
        date={draft.date}
        onDate={(v) => setDraft((d) => ({ ...d, date: v, time: v ? d.time : '', later: v ? false : d.later }))}
        dateError={result.errors.date}
        start={draft.time}
        duration={draft.duration}
        disabled={!draft.date}
        startRef={startRef}
        onStart={(value) => set('time', value)}
        onDuration={(value) => set('duration', value)}
        onStartBlur={(value) => {
          const snapped = snapTimeText(value, task.start);
          if (snapped && snapped !== value) set('time', snapped);
        }}
        startError={result.errors.time}
        durationError={result.errors.duration}
      />

      <div className="te-gcal-list">
        <LabelChips labels={labels} value={draft.labelId} onChange={(id) => set('labelId', id)} />

        {canRepeat && (
          <RepeatRailRow date={draft.date} start={startMinute} duration={durMinute} rule={newRepeat} onChange={setNewRepeat} />
        )}

        <div className="te-rail-item">
          <button
            type="button"
            className={`te-rail-row${draft.note.trim() ? ' filled' : ''}`}
            aria-expanded={openNote}
            onClick={() => {
              const next = !openNote;
              setOpenNote(next);
              if (next) requestAnimationFrame(() => noteRef.current?.focus());
            }}
          >
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="note" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">
                {draft.note.trim() && !openNote ? draft.note.trim() : draft.note.trim() ? 'Ghi chú' : 'Thêm ghi chú'}
              </span>
            </span>
          </button>
          {openNote && (
            <div className="te-rail-sub">
              <textarea
                ref={noteRef}
                className="te-input te-textarea"
                rows={2}
                maxLength={600}
                value={draft.note}
                aria-label="Ghi chú"
                placeholder="Địa điểm, ý chính cần chuẩn bị..."
                onChange={(e) => set('note', e.currentTarget.value)}
              />
            </div>
          )}
        </div>

        <div className="te-rail-item">
          <button
            type="button"
            className={`te-rail-row${draft.subtasks.length > 0 ? ' filled' : ''}`}
            aria-expanded={openSub}
            onClick={() => {
              const next = !openSub;
              setOpenSub(next);
              if (next) requestAnimationFrame(() => subRef.current?.focus());
            }}
          >
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="checklist" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">{draft.subtasks.length > 0 ? 'Các bước nhỏ' : 'Thêm bước nhỏ'}</span>
              {draft.subtasks.length > 0 && (
                <span className="te-field-meta">
                  {subDoneCount}/{draft.subtasks.length}
                </span>
              )}
            </span>
          </button>
          {openSub && (
            <div className="te-rail-sub">
              {draft.subtasks.length > 0 && (
                <div className="te-sub-list">
                  {draft.subtasks.map((s) => (
                    <div key={s.id} className={`te-sub-row${s.done ? ' done' : ''}`}>
                      <button
                        type="button"
                        className="te-sub-chk"
                        role="checkbox"
                        aria-checked={s.done}
                        aria-label={s.done ? `Đánh dấu chưa xong bước ${s.title}` : `Đánh dấu xong bước ${s.title}`}
                        onClick={() => toggleSubtask(s.id)}
                      >
                        {s.done ? '✓' : ''}
                      </button>
                      <span className="te-sub-text">{s.title}</span>
                      <button type="button" className="te-chip-x" aria-label={`Xóa bước ${s.title}`} onClick={() => removeSubtask(s.id)}>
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
            className={`te-rail-row${draft.links.length > 0 ? ' filled' : ''}`}
            aria-expanded={openLink}
            onClick={() => {
              const next = !openLink;
              setOpenLink(next);
              if (next) requestAnimationFrame(() => linkRef.current?.focus());
            }}
          >
            <span className="te-rail-row-ic" aria-hidden="true">
              <Icon name="link" size={15} />
            </span>
            <span className="te-rail-row-main">
              <span className="te-rail-row-txt">{draft.links.length > 0 ? 'Đường dẫn đính kèm' : 'Thêm đường dẫn'}</span>
              {draft.links.length > 0 && <span className="te-field-meta">{draft.links.length}</span>}
            </span>
          </button>
          {openLink && (
            <div className="te-rail-sub">
              {draft.links.length > 0 && (
                <div className="te-link-chips">
                  {draft.links.map((lk, idx) => (
                    <span key={`${lk.url}-${idx}`} className="te-link-chip">
                      <a href={lk.url} target="_blank" rel="noopener noreferrer">
                        {displayLinkTitle(lk)} ↗
                      </a>
                      <button
                        type="button"
                        className="te-chip-x"
                        aria-label={`Bỏ đường dẫn ${displayLinkTitle(lk)}`}
                        onClick={() =>
                          set(
                            'links',
                            draft.links.filter((_, i) => i !== idx),
                          )
                        }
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
        due={draft.due}
        dueTime={draft.dueTime}
        onDue={(v) => setDraft((d) => ({ ...d, due: v, dueTime: v ? d.dueTime : '' }))}
        onDueTime={(v) => set('dueTime', v)}
        onDueTimeBlur={(val) => {
          const snapped = snapTimeText(val, task.dueTime);
          if (snapped && snapped !== val) set('dueTime', snapped);
        }}
        dueError={result.errors.due}
        dueTimeError={result.errors.dueTime}
        dueErrorId={`${uid}-due`}
        dueTimeErrorId={`${uid}-dueTime`}
        remind={draft.remind}
        remindChoices={remindChoices}
        defaultLeadMinutes={notify.leadMinutes}
        notifyEnabled={notify.enabled}
        onRemind={(v) => set('remind', v)}
        inActiveSeries={inActiveSeries}
        urgent={draft.urgent}
        onUrgent={(checked) => setDraft((d) => ({ ...d, urgent: checked, ...(checked ? { later: false } : {}) }))}
        showLater={!inActiveSeries && !schedule && (!draft.date || draft.later)}
        later={draft.later}
        onLater={(checked) => {
          if (checked) setNewRepeat(undefined);
          setDraft((d) => ({ ...d, later: checked, ...(checked ? { date: '', time: '', done: false, urgent: false } : {}) }));
        }}
        onStopRepeat={
          inActiveSeries && task.repeatSeriesId
            ? () => {
                useStore.getState().stopRepeat(task.repeatSeriesId!);
                onClose();
              }
            : undefined
        }
      />

      {askScope && (
        <fieldset className="te-scope">
          <legend>Áp tên, thời lượng, nhãn cho</legend>
          <div className="te-checks">
            <label className="te-check">
              <input type="radio" name={`${uid}-scope`} checked={scope === 'one'} onChange={() => setScope('one')} />
              <span>Chỉ buổi này</span>
            </label>
            <label className="te-check">
              <input type="radio" name={`${uid}-scope`} checked={scope === 'future'} onChange={() => setScope('future')} />
              <span>Buổi này và các buổi sau</span>
            </label>
          </div>
          {scope === 'future' && <small className="te-subtle">Buổi đã sửa riêng hoặc đã xong giữ nguyên.</small>}
        </fieldset>
      )}
      {result.warnings.map((w) => (
        <p key={w} className="te-warn" role="status">
          {w}
        </p>
      ))}
      {clashes.length > 0 && (
        <p className="te-warn" role="status">
          Trùng giờ với {clashes.slice(0, 2).map((c) => `“${c.title}”`).join(', ')}
          {clashes.length > 2 ? ` và ${clashes.length - 2} việc khác` : ''}. Vẫn lưu được.
        </p>
      )}
    </div>
  );

  const footer = (
    <div className="te-foot">
      <button type="button" className={btn} onClick={onClose}>
        Hủy
      </button>
      <button type="submit" className={btnPrimary} disabled={!canSave}>
        {schedule ? 'Lưu vào Lịch' : 'Lưu'}
      </button>
    </div>
  );

  const onFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    // Bộ gõ tiếng Việt đang tổ hợp: chặn Enter để không nộp biểu mẫu sớm
    if (e.key === 'Enter' && !isRealEnter(e)) e.preventDefault();
  };

  const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    save();
  };

  if (sheet) {
    return (
      <form className="te-body" noValidate onKeyDown={onFormKeyDown} onSubmit={onFormSubmit}>
        <div className="m-sheet-head te-sheet-head">
          <h3>{schedule ? 'Lên lịch' : 'Sửa việc'}</h3>
          <button type="button" className="m-icon-btn" onClick={onClose} aria-label="Đóng">
            <Icon name="x" size={17} />
          </button>
        </div>
        <div className="m-sheet-body te-sheet-body">{body}</div>
        <div className="te-sheet-foot">{footer}</div>
      </form>
    );
  }
  return (
    <form className="te-body" noValidate onKeyDown={onFormKeyDown} onSubmit={onFormSubmit}>
      <div className="te-ghead">
        <h3 className="te-ghead-tag">{schedule ? 'Lên lịch' : 'Sửa việc'}</h3>
        <button type="button" className="te-gx" onClick={onClose} aria-label="Đóng">
          <Icon name="x" size={17} />
        </button>
      </div>
      <div className="nmod-b te-dialog-body">{body}</div>
      <div className="nmod-f te-dialog-foot">{footer}</div>
    </form>
  );
}
