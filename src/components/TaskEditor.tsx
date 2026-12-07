import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '../mobile/BottomSheet';
import { Disclosure } from './Disclosure';
import { Icon } from './Icon';
import { LabelChips } from './LabelChips';
import { ScheduleTimeFields } from './ScheduleTimeFields';
import { useDialogFocus } from './useDialogFocus';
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
import { fmtRemind, notifyOf, remindChip } from '../lib/reminders';
import { fmtClock, fmtDayMonth } from '../lib/time';
import { useStore } from '../store/store';
import { REMIND_CHOICES } from '../store/types';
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

/** Trình sửa việc dùng chung: tên, ngày, giờ, thời lượng, hạn chót, nhãn, gấp, để sau, xong. Lưu một lần, hoàn tác một lần. */
export function TaskEditor({ taskId, variant, onClose, onSaved, embedded, schedule, focusSchedule }: Props) {
  const task = useStore((s) => s.data.tasks.find((t) => t.id === taskId));
  useEffect(() => {
    if (!task) onClose();
  }, [task, onClose]);
  if (!task) return null;
  if (variant === 'sheet' && embedded) {
    return <EditorBody key={task.id} taskId={task.id} variant="sheet" embedded focusSchedule={focusSchedule} onClose={onClose} onSaved={onSaved} schedule={schedule} />;
  }
  return variant === 'sheet' ? (
    <SheetEditor taskId={task.id} onClose={onClose} onSaved={onSaved} schedule={schedule} />
  ) : (
    <DialogEditor taskId={task.id} onClose={onClose} onSaved={onSaved} schedule={schedule} />
  );
}

function DialogEditor({ taskId, onClose, onSaved, schedule }: Omit<Props, 'variant' | 'embedded'>) {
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
        <EditorBody key={taskId} taskId={taskId} variant="dialog" onClose={onClose} onSaved={onSaved} titleRef={titleRef} schedule={schedule} />
      </div>
    </div>,
    document.body,
  );
}

function SheetEditor({ taskId, onClose, onSaved, schedule }: Omit<Props, 'variant' | 'embedded'>) {
  const titleRef = useRef<HTMLInputElement>(null);
  return (
    <BottomSheet open onClose={onClose} label={schedule ? 'Lên lịch' : 'Sửa việc'} tall initialFocus={titleRef}>
      <EditorBody key={taskId} taskId={taskId} variant="sheet" onClose={onClose} onSaved={onSaved} titleRef={titleRef} schedule={schedule} />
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

  const moreSummary = [
    draft.due && `Hạn ${fmtDayMonth(draft.due)}${draft.dueTime ? ' ' + draft.dueTime : ''}`,
    draft.remind !== '' && remindChip(Number(draft.remind)),
    draft.urgent && 'Gấp', draft.later && 'Để sau', draft.done && 'Đã xong',
  ].filter(Boolean).join(' · ');
  const inActiveSeries = isTaskInActiveSeries(task, taskSeries);
  const remindChoices = [...new Set([...REMIND_CHOICES, ...(draft.remind !== '' ? [Number(draft.remind)] : [])])].sort((a, b) => a - b);
  const result = useMemo(() => evaluateDraft(task, draft, inActiveSeries, seriesRemind), [task, draft, inActiveSeries, seriesRemind]);
  const clashes = useMemo(
    () => (result.placed && !draft.done ? clashesFor(task.id, result.placed, tasks, busy, taskSeries) : []),
    [result.placed, draft.done, task.id, tasks, busy, taskSeries],
  );
  const hasErrors = Object.keys(result.errors).length > 0;
  // tên, thời lượng, nhãn của một buổi lặp: hỏi áp cho riêng buổi này hay cả các buổi sau
  const askScope = inActiveSeries && seriesCoversOccurrence(task, taskSeries) && touchesSeriesFields(result.patch);
  const canSave = !hasErrors && conflicts.length === 0 && result.dirty && (!schedule || Boolean(draft.date && draft.time));
  const sheet = variant === 'sheet';
  const inp = sheet ? 'te-input m-input' : 'te-input';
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
    if (!checked.patch || !checked.message) return;
    const future = scope === 'future' && currentInSeries && seriesCoversOccurrence(current, currentData.taskSeries) && touchesSeriesFields(checked.patch);
    const message = future ? `${checked.message} cho buổi này và các buổi sau` : checked.message;
    saveTaskEdit(current.id, checked.patch, message, currentInSeries ? current.repeatSeriesId : undefined, future ? 'future' : 'one');
    onSaved?.();
    onClose();
  };

  const err = (f: DraftField) =>
    result.errors[f] ? (
      <p className="te-err" id={`${uid}-${f}`} role="alert">
        {result.errors[f]}
      </p>
    ) : null;
  const ariaFor = (f: DraftField) => (result.errors[f] ? { 'aria-invalid': true, 'aria-describedby': `${uid}-${f}` } : {});

  const body = (
    <div className="te-form">
      {conflicts.length > 0 && (
        <div className="te-warn">
          <p role="status">Việc này vừa được cập nhật ở nơi khác. Bạn muốn dùng giá trị nào cho các trường đã sửa ở cả hai nơi?</p>
          <div className="te-links">
            <button type="button" className="te-link" onClick={() => setEdit({ base: latest, edited: {
              ...draft,
              ...Object.fromEntries(conflicts.map((field) => [field, latest[field]])),
            } })}>Dùng bản mới</button>
            <button type="button" className="te-link" onClick={() => setEdit({ base: latest, edited: draft })}>
              Giữ phần đang sửa
            </button>
          </div>
        </div>
      )}
      <label className="te-field">
        <span>Tên việc</span>
        <input
          ref={resolvedTitleRef}
          className={inp}
          value={draft.title}
          maxLength={TITLE_MAX}
          autoComplete="off"
          onChange={(e) => set('title', e.target.value)}
          {...ariaFor('title')}
        />
        {err('title')}
      </label>

      {inActiveSeries && (
        <p className="te-hint" role="note">
          Đây là một buổi của việc lặp. Ngày và giờ bạn sửa chỉ áp dụng cho buổi này. Muốn dời cả chuỗi, mở việc này trong Lịch; hoặc bấm Dừng lặp bên dưới.
        </p>
      )}

      <label className="te-field">
        <span>Ngày làm</span>
        <input type="date" className={inp} value={draft.date}
          onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value, time: e.target.value ? d.time : '', later: e.target.value ? false : d.later }))}
          {...ariaFor('date')} />
        {err('date')}
      </label>
      <ScheduleTimeFields
        start={draft.time} duration={draft.duration} disabled={!draft.date} startRef={startRef}
        onStart={(value) => set('time', value)} onDuration={(value) => set('duration', value)}
        onStartBlur={(value) => {
          const snapped = snapTimeText(value, task.start);
          if (snapped && snapped !== value) set('time', snapped);
        }}
        startError={result.errors.time} durationError={result.errors.duration}
      />
      <div className="te-links">
        {draft.date && !inActiveSeries && !schedule && (
          <button type="button" className="te-link" onClick={() => setDraft((d) => ({ ...d, date: '', time: '', later: false }))}>
            Đưa về Hộp việc
          </button>
        )}
        {draft.time && !schedule && (
          <button type="button" className="te-link" onClick={() => set('time', '')}>
            Bỏ giờ, giữ ngày
          </button>
        )}
        {inActiveSeries && task.repeatSeriesId && (
          <button
            type="button"
            className="te-link"
            onClick={() => {
              useStore.getState().stopRepeat(task.repeatSeriesId!);
              onClose();
            }}
          >
            Dừng lặp
          </button>
        )}
      </div>

      <LabelChips labels={labels} value={draft.labelId} onChange={(id) => set('labelId', id)} />

      <Disclosure title={draft.due ? 'Hạn chót và trạng thái' : 'Tùy chọn khác'} summary={moreSummary}>
          <div className="te-row">
            <label className="te-field">
              <span>Hạn chót</span>
              <input type="date" className={inp} value={draft.due} onChange={(e) => setDraft((d) => ({ ...d, due: e.target.value, dueTime: e.target.value ? d.dueTime : '' }))} {...ariaFor('due')} />
              {err('due')}
            </label>
            <label className="te-field">
              <span>Giờ hạn</span>
              <input
                type="time"
                step={300}
                className={inp}
                value={draft.dueTime}
                disabled={!draft.due}
                onChange={(e) => set('dueTime', e.target.value)}
                onBlur={(e) => {
                  const snapped = snapTimeText(e.currentTarget.value, task.dueTime);
                  if (snapped && snapped !== e.currentTarget.value) set('dueTime', snapped);
                }}
                {...ariaFor('dueTime')}
              />
              {err('dueTime')}
            </label>
          </div>
          <div className="te-links">
            {draft.due && (
              <button type="button" className="te-link" onClick={() => setDraft((d) => ({ ...d, due: '', dueTime: '' }))}>
                Bỏ hạn
              </button>
            )}
            {draft.dueTime && (
              <button type="button" className="te-link" onClick={() => set('dueTime', '')}>
                Bỏ giờ hạn
              </button>
            )}
          </div>

          <label className="te-field">
            <span>Nhắc trước</span>
            <select className={inp} value={draft.remind} onChange={(e) => set('remind', e.target.value)}>
              <option value="">Theo cài đặt chung ({fmtRemind(notify.leadMinutes).toLowerCase()})</option>
              {remindChoices.map((m) => <option key={m} value={String(m)}>{fmtRemind(m)}</option>)}
            </select>
            {(inActiveSeries || !notify.enabled) && (
              <small className="te-subtle">
                {inActiveSeries ? 'Áp cho mọi buổi của chuỗi lặp. ' : ''}
                {notify.enabled ? '' : 'Bật Thông báo trong Cài đặt để nhận nhắc.'}
              </small>
            )}
          </label>

          <div className="te-checks">
            <label className="te-check">
              <input type="checkbox" checked={draft.urgent} onChange={(e) => set('urgent', e.target.checked)} />
              <span>Gấp</span>
            </label>
            {!inActiveSeries && !schedule && (
              <label className="te-check">
                <input
                  type="checkbox"
                  checked={draft.later}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDraft((d) => ({ ...d, later: checked, ...(checked ? { date: '', time: '', done: false } : {}) }));
                  }}
                />
                <span>Để sau</span>
              </label>
            )}
            {!schedule && <label className="te-check">
              <input
                type="checkbox"
                checked={draft.done}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setDraft((d) => ({ ...d, done: checked, ...(checked ? { later: false } : {}) }));
                }}
              />
              <span>Đã xong</span>
            </label>}
          </div>
      </Disclosure>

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
      <div className="nmod-h">
        <h3>{schedule ? 'Lên lịch' : 'Sửa việc'}</h3>
        <button type="button" className="nx" onClick={onClose} aria-label="Đóng">
          <Icon name="x" />
        </button>
      </div>
      <div className="nmod-b te-dialog-body">{body}</div>
      <div className="nmod-f te-dialog-foot">{footer}</div>
    </form>
  );
}
