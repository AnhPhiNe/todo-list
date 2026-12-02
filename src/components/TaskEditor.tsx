import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '../mobile/BottomSheet';
import { Icon } from './Icon';
import { useDialogFocus } from './useDialogFocus';
import { useGoogleBusy } from '../lib/googleCalendar';
import { isRealEnter } from '../lib/keys';
import {
  clashesFor,
  draftFromTask,
  evaluateDraft,
  isTaskInActiveSeries,
  mergeTaskDraft,
  MAX_DURATION,
  saveTaskEdit,
  snapTimeText,
  TITLE_MAX,
  type DraftField,
  type TaskDraft,
} from '../lib/taskEdit';
import { fmtDuration } from '../lib/time';
import { useStore } from '../store/store';
import './task-editor.css';

export type TaskEditorVariant = 'dialog' | 'sheet';

interface Props {
  taskId: string;
  /** dialog: hộp thoại giữa màn hình (máy tính); sheet: bảng trượt từ đáy (điện thoại) */
  variant: TaskEditorVariant;
  onClose: () => void;
  /** gọi ngay sau khi lưu thành công, trước onClose */
  onSaved?: () => void;
  /** chỉ với variant sheet: chỉ vẽ phần ruột, người gọi tự có BottomSheet bao ngoài (để không chồng hai bảng) */
  embedded?: boolean;
}

const DURATION_CHIPS = [15, 30, 45, 60, 90, 120];

/** Trình sửa việc dùng chung: tên, ngày, giờ, thời lượng, hạn chót, nhãn, gấp, để sau, xong. Lưu một lần, hoàn tác một lần. */
export function TaskEditor({ taskId, variant, onClose, onSaved, embedded }: Props) {
  const task = useStore((s) => s.data.tasks.find((t) => t.id === taskId));
  useEffect(() => {
    if (!task) onClose();
  }, [task, onClose]);
  if (!task) return null;
  if (variant === 'sheet' && embedded) {
    return <EditorBody key={task.id} taskId={task.id} variant="sheet" embedded onClose={onClose} onSaved={onSaved} />;
  }
  return variant === 'sheet' ? (
    <SheetEditor taskId={task.id} onClose={onClose} onSaved={onSaved} />
  ) : (
    <DialogEditor taskId={task.id} onClose={onClose} onSaved={onSaved} />
  );
}

function DialogEditor({ taskId, onClose, onSaved }: Omit<Props, 'variant' | 'embedded'>) {
  const titleRef = useRef<HTMLInputElement>(null);
  const dialog = useDialogFocus(true, onClose, titleRef);
  return createPortal(
    <div
      className="nscrim show te-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialog} className="nmod te-dialog" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Sửa việc">
        <EditorBody key={taskId} taskId={taskId} variant="dialog" onClose={onClose} onSaved={onSaved} titleRef={titleRef} />
      </div>
    </div>,
    document.body,
  );
}

function SheetEditor({ taskId, onClose, onSaved }: Omit<Props, 'variant' | 'embedded'>) {
  const titleRef = useRef<HTMLInputElement>(null);
  return (
    <BottomSheet open onClose={onClose} label="Sửa việc" tall initialFocus={titleRef}>
      <EditorBody key={taskId} taskId={taskId} variant="sheet" onClose={onClose} onSaved={onSaved} titleRef={titleRef} />
    </BottomSheet>
  );
}

function EditorBody({ taskId, variant, onClose, onSaved, embedded, titleRef }: Props & { titleRef?: React.RefObject<HTMLInputElement | null> }) {
  const task = useStore((s) => s.data.tasks.find((t) => t.id === taskId))!;
  const tasks = useStore((s) => s.data.tasks);
  const taskSeries = useStore((s) => s.data.taskSeries);
  const labels = useStore((s) => s.data.labels);
  const busy = useGoogleBusy();
  const uid = useId();
  const ownTitleRef = useRef<HTMLInputElement>(null);
  const resolvedTitleRef = titleRef ?? ownTitleRef;

  useEffect(() => {
    if (!embedded && document.activeElement === resolvedTitleRef.current) return;
    const raf = requestAnimationFrame(() => resolvedTitleRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, [embedded, resolvedTitleRef]);

  const latest = useMemo(() => draftFromTask(task), [task]);
  const [{ base, edited }, setEdit] = useState(() => ({ base: latest, edited: latest }));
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
  const set = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const inActiveSeries = isTaskInActiveSeries(task, taskSeries);
  const result = useMemo(() => evaluateDraft(task, draft, inActiveSeries), [task, draft, inActiveSeries]);
  const clashes = useMemo(
    () => (result.placed && !draft.done ? clashesFor(task.id, result.placed, tasks, busy, taskSeries) : []),
    [result.placed, draft.done, task.id, tasks, busy, taskSeries],
  );
  const hasErrors = Object.keys(result.errors).length > 0;
  const canSave = !hasErrors && conflicts.length === 0 && result.dirty;
  const sheet = variant === 'sheet';
  const inp = sheet ? 'te-input m-input' : 'te-input';
  const btn = sheet ? 'm-btn' : 'b sm';
  const btnPrimary = sheet ? 'm-btn m-btn--primary m-btn--tall' : 'b sm w';

  const save = () => {
    if (!canSave) return;
    const currentData = useStore.getState().data;
    const current = currentData.tasks.find((t) => t.id === taskId);
    if (!current) return;
    const merged = mergeTaskDraft(base, edited, draftFromTask(current));
    if (merged.conflicts.length) return;
    const checked = evaluateDraft(current, merged.draft, isTaskInActiveSeries(current, currentData.taskSeries));
    if (!checked.patch || !checked.message) return;
    saveTaskEdit(current.id, checked.patch, checked.message);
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
          Đây là một buổi của việc lặp. Tên, nhãn, ngày và giờ bạn sửa chỉ áp dụng cho buổi này. Muốn dời cả chuỗi, mở việc này trong Lịch; hoặc bấm Dừng lặp bên dưới.
        </p>
      )}

      <div className="te-row">
        <label className="te-field">
          <span>Ngày làm</span>
          <input
            type="date"
            className={inp}
            value={draft.date}
            onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value, time: e.target.value ? d.time : '', later: e.target.value ? false : d.later }))}
            {...ariaFor('date')}
          />
          {err('date')}
        </label>
        <label className="te-field">
          <span>Giờ bắt đầu</span>
          <input
            type="time"
            step={300}
            className={inp}
            value={draft.time}
            disabled={!draft.date}
            onChange={(e) => set('time', e.target.value)}
            onBlur={(e) => {
              // làm tròn theo 5 phút khi rời ô, để người dùng thấy đúng giờ sẽ lưu
              const snapped = snapTimeText(e.currentTarget.value, task.start);
              if (snapped && snapped !== e.currentTarget.value) set('time', snapped);
            }}
            {...ariaFor('time')}
          />
          {err('time')}
        </label>
      </div>
      <div className="te-links">
        {draft.date && !inActiveSeries && (
          <button type="button" className="te-link" onClick={() => setDraft((d) => ({ ...d, date: '', time: '', later: false }))}>
            Bỏ ngày (về Hộp việc)
          </button>
        )}
        {draft.time && (
          <button type="button" className="te-link" onClick={() => set('time', '')}>
            Bỏ giờ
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

      <div className="te-field">
        <span id={`${uid}-dur`}>Thời lượng</span>
        <div className="te-chips" role="group" aria-labelledby={`${uid}-dur`}>
          {DURATION_CHIPS.map((m) => (
            <button key={m} type="button" className={`te-chip${draft.duration === String(m) ? ' on' : ''}`} aria-pressed={draft.duration === String(m)} onClick={() => set('duration', String(m))}>
              {fmtDuration(m)}
            </button>
          ))}
        </div>
        <div className="te-inline">
          <input
            type="number"
            inputMode="numeric"
            min={5}
            max={MAX_DURATION}
            step={5}
            className={inp}
            value={draft.duration}
            aria-label="Thời lượng, tính bằng phút"
            onChange={(e) => set('duration', e.target.value)}
            {...ariaFor('duration')}
          />
          <span className="te-unit">phút</span>
        </div>
        {err('duration')}
      </div>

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

      <div className="te-field">
        <span id={`${uid}-lb`}>Nhãn</span>
        <div className="te-chips" role="group" aria-labelledby={`${uid}-lb`}>
          {labels.map((l) => (
            <button key={l.id} type="button" className={`te-chip${draft.labelId === l.id ? ' on' : ''}`} aria-pressed={draft.labelId === l.id} onClick={() => set('labelId', l.id)}>
              <i style={{ background: l.color }} />
              {l.name}
            </button>
          ))}
        </div>
      </div>

      <div className="te-checks">
        <label className="te-check">
          <input type="checkbox" checked={draft.urgent} onChange={(e) => set('urgent', e.target.checked)} />
          <span>Gấp</span>
        </label>
        {!inActiveSeries && (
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
        <label className="te-check">
          <input
            type="checkbox"
            checked={draft.done}
            onChange={(e) => {
              const checked = e.target.checked;
              setDraft((d) => ({ ...d, done: checked, ...(checked ? { later: false } : {}) }));
            }}
          />
          <span>Đã xong</span>
        </label>
      </div>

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
        Lưu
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
          <h3>Sửa việc</h3>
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
        <h3>Sửa việc</h3>
        <button type="button" className="nx" onClick={onClose} aria-label="Đóng">
          <Icon name="x" />
        </button>
      </div>
      <div className="nmod-b te-dialog-body">{body}</div>
      <div className="nmod-f te-dialog-foot">{footer}</div>
    </form>
  );
}
