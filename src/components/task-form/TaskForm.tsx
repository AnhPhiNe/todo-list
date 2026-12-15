import { isRealEnter } from '../../lib/keys';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { GRID_START, type CalendarSlot } from '../../lib/calendar';
import { useGoogleBusy } from '../../lib/googleCalendar';
import { useMedia, MOBILE_Q } from '../../lib/useMedia';
import { fmtDuration, fmtDate, fmtDateShort, fmtEndClock, addDays, fmtClock, parseClock, today, weekday, type IsoDate } from '../../lib/time';
import { notifyOf, remindChip, fmtRemind } from '../../lib/reminders';
import {
  clashesFor,
  draftFromTask,
  evaluateDraft,
  isTaskInActiveSeries,
  mergeTaskDraft,
  saveTaskEdit,
  seriesCoversOccurrence,
  seriesRemindOf,
  snapTimeText,
  TITLE_MAX,
  touchesSeriesFields,
  type EditScope,
  type TaskDraft,
} from '../../lib/taskEdit';
import { dayOfMonth, repeatSummary, stopSeriesFrom, validRemind } from '../../store/repeat';
import { useStore } from '../../store/store';
import { REMIND_CHOICES, type RepeatRule, type Subtask, type Task, type TaskLink } from '../../store/types';
import { Field, Textarea } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { Button } from '../../ui/Button';
import { validRepeat } from '../RepeatPicker';
import { ChoiceRow, DetailRow, DetailsFold, FormGroup, LabelSwatches, LinkList, StepList } from './parts';
import { RepeatSection } from './RepeatSection';
import { dmy, looseClock, parseDmy } from './text';
import './task-form.css';

/** Việc mới từ form: ngày/giờ có thì việc đã xếp lịch; không có ngày thì vào Hộp việc (hoặc Để sau). */
export interface NewTask {
  title: string;
  labelId: string;
  duration: number;
  date?: IsoDate;
  start?: number;
  later?: boolean;
  repeat?: RepeatRule;
  note?: string;
  links?: TaskLink[];
  subtasks?: Subtask[];
  due?: IsoDate;
  dueTime?: number;
  urgent?: boolean;
  remind?: number;
}

/** Điền sẵn khi mở từ câu đã gõ ở bảng Thêm việc. */
export interface NewInit {
  title: string;
  labelId?: string;
  urgent?: boolean;
  due?: string;
  /** phút; có khung giờ (slot) thì khung quyết định */
  duration?: number;
  /** ngày (và giờ) làm; có khung giờ (slot) thì khung quyết định */
  date?: string;
  start?: number;
}

/** Ghi việc mới vào kho (một bước hoàn tác). Trả về id việc (rỗng nếu chuỗi lặp không có buổi nào). */
/** Bỏ bản nháp việc mới còn giữ trong bộ nhớ (dùng cho test). */
export function clearTaskFormDraft() {
  keptDraft = null;
}

export function addTaskFromForm(n: NewTask): string {
  return useStore.getState().addTask(
    {
      title: n.title,
      labelId: n.labelId,
      duration: n.duration,
      ...(n.date ? { date: n.date, status: 'scheduled' as const, ...(n.start !== undefined ? { start: n.start } : {}) } : n.later ? { status: 'later' as const } : {}),
      ...(n.note ? { note: n.note } : {}),
      ...(n.links?.length ? { links: n.links } : {}),
      ...(n.subtasks?.length ? { subtasks: n.subtasks } : {}),
      ...(n.due ? { due: n.due } : {}),
      ...(n.due && n.dueTime !== undefined ? { dueTime: n.dueTime } : {}),
      ...(n.urgent ? { urgent: true } : {}),
      ...(n.remind !== undefined ? { remindBefore: n.remind } : {}),
    },
    n.repeat,
  );
}

type When = 'today' | 'tomorrow' | 'date' | 'later';
type DuePick = 'none' | 'today' | 'weekend' | 'date';

const WHEN_ALL = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'tomorrow', label: 'Ngày mai' },
  { key: 'date', label: 'Chọn ngày' },
  { key: 'later', label: 'Chưa xếp giờ' },
] as const;
const WHEN_DATED = WHEN_ALL.slice(0, 3);
/** Màn ≤360px: rút "Chưa xếp giờ" để bốn mục vừa một hàng. */
const WHEN_NARROW = [...WHEN_DATED, { key: 'later', label: 'Chưa xếp' }] as const;
const DURS = [
  { key: '15', label: '15 phút' },
  { key: '30', label: '30 phút' },
  { key: '60', label: '1 giờ' },
  { key: '120', label: '2 giờ' },
  { key: 'other', label: 'Khác…' },
] as const;
const DUES = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'weekend', label: 'Cuối tuần' },
  { key: 'date', label: 'Chọn ngày' },
] as const;
const URGENT = [
  { key: '0', label: 'Không' },
  { key: '1', label: 'Gấp' },
] as const;
const LATER = [
  { key: '0', label: 'Giữ ở Hộp việc' },
  { key: '1', label: 'Để sau' },
] as const;
const SCOPES = [
  { key: 'one', label: 'Chỉ buổi này' },
  { key: 'future', label: 'Buổi này và các buổi sau' },
] as const;

const whenOf = (date: string): When => {
  if (!date) return 'later';
  const t = today();
  return date === t ? 'today' : date === addDays(t, 1) ? 'tomorrow' : 'date';
};
/** Cuối tuần = thứ Bảy gần nhất (hôm nay nếu đang là thứ Bảy). Thứ trong tuần của app: 0 = T2. */
const weekendOf = () => addDays(today(), (5 - weekday(today()) + 7) % 7);
const dueOf = (due: string): DuePick => (!due ? 'none' : due === today() ? 'today' : due === weekendOf() ? 'weekend' : 'date');

/** Bản nháp tạo việc giữ trong phiên: chạm ra ngoài hoặc Esc không làm mất chữ đã gõ; Hủy, nút đóng hoặc Lưu thì bỏ. */
interface Kept {
  inbox: boolean;
  draft: TaskDraft;
  repeat?: RepeatRule;
}
let keptDraft: Kept | null = null;

interface Common {
  onClose: () => void;
}
interface EditProps extends Common {
  taskId: string;
  /** "Lên lịch": đặt ngày (và giờ) cho việc đang ở Hộp việc; cần có cả ngày lẫn giờ mới lưu được */
  schedule?: { date: string; start?: number };
  focusSchedule?: boolean;
  /** gọi ngay sau khi lưu thành công, trước onClose */
  onSaved?: () => void;
}
interface CreateProps extends Common {
  taskId?: undefined;
  /** khung giờ đã chọn trên Lịch; không có thì việc mặc định chưa xếp giờ */
  slot?: CalendarSlot;
  initial?: NewInit;
  /** xem trước khung giờ trên lưới Lịch khi ngày, giờ, thời lượng hợp lệ */
  onSlotPreview?: (slot: CalendarSlot | null) => void;
  /** gọi sau khi việc đã được thêm vào kho, trước onClose */
  onCreated?: (task: NewTask, id: string) => void;
}
export type TaskFormProps = EditProps | CreateProps;

/**
 * Form việc dùng chung của Nhịp: TẠO việc mới (không có taskId) và SỬA việc có sẵn (taskId), theo mockup form-viec.
 * Máy tính: ngăn kéo phải 480px; điện thoại: bảng trượt từ dưới. Lưu một bước, hoàn tác một lần.
 */
export function TaskForm(props: TaskFormProps) {
  if (props.taskId !== undefined) return <EditGate {...props} />;
  return <FormBody {...props} />;
}

function EditGate(props: EditProps) {
  const task = useStore((s) => s.data.tasks.find((t) => t.id === props.taskId));
  const { onClose } = props;
  useEffect(() => {
    if (!task) onClose();
  }, [task, onClose]);
  if (!task) return null;
  return <FormBody key={task.id} {...props} task={task} />;
}

const stableBlank = (labelId: string): Task => ({ id: '__new__', title: '', labelId, duration: 30, status: 'inbox', createdAt: today() });

function FormBody(props: (EditProps & { task: Task }) | CreateProps) {
  const edit = props.taskId !== undefined;
  const editProps = edit ? (props as EditProps & { task: Task }) : undefined;
  const createProps = edit ? undefined : (props as CreateProps);
  const schedule = editProps?.schedule;
  const { onClose } = props;

  const tasks = useStore((s) => s.data.tasks);
  const taskSeries = useStore((s) => s.data.taskSeries);
  const labels = useStore((s) => s.data.labels);
  const settings = useStore((s) => s.data.settings);
  const notify = useMemo(() => notifyOf({ settings }), [settings]);
  const busy = useGoogleBusy();
  const uid = useId();
  const mobile = useMedia(MOBILE_Q);

  // việc đang sửa (cập nhật theo kho); khi tạo mới: một việc rỗng để dùng chung evaluateDraft, clashesFor
  const initialLabel = useMemo(
    () => labels.find((l) => l.id === createProps?.initial?.labelId)?.id ?? labels.find((l) => l.id === 'canhan')?.id ?? labels[0]?.id ?? 'canhan',
    // chỉ lúc mở
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const blank = useMemo(() => stableBlank(initialLabel), [initialLabel]);
  const task: Task = editProps?.task ?? blank;

  const inActiveSeries = edit && isTaskInActiveSeries(task, taskSeries);
  const seriesRemind = inActiveSeries ? seriesRemindOf(taskSeries, task.repeatSeriesId) : undefined;
  const latest = useMemo(() => draftFromTask(task, seriesRemind), [task, seriesRemind]);

  const slot = createProps?.slot;
  const [restored] = useState(() => (createProps && !createProps.initial && keptDraft && keptDraft.inbox === !slot ? keptDraft : null));
  const [{ base, edited }, setEdit] = useState(() => {
    if (restored) return { base: latest, edited: restored.draft };
    if (schedule) {
      return { base: latest, edited: { ...latest, date: schedule.date, time: schedule.start === undefined ? '' : fmtClock(schedule.start), later: false } };
    }
    if (createProps) {
      const init = createProps.initial;
      return {
        base: latest,
        edited: {
          ...latest,
          title: init?.title ?? '',
          urgent: Boolean(init?.urgent),
          due: init?.due ?? '',
          ...(init?.duration ? { duration: String(init.duration) } : {}),
          ...(init?.date ? { date: init.date, time: init.start !== undefined ? fmtClock(init.start) : '', later: false } : {}),
          ...(slot ? { date: slot.date, time: fmtClock(slot.start), duration: String(slot.duration) } : {}),
        },
      };
    }
    return { base: latest, edited: latest };
  });
  const { draft, conflicts } = useMemo(() => mergeTaskDraft(base, edited, latest), [base, edited, latest]);
  const setDraft = (update: (current: TaskDraft) => TaskDraft) => {
    const next = update(draft);
    const nextBase = { ...latest };
    for (const field of Object.keys(edited) as Array<keyof TaskDraft>) {
      if (edited[field] !== base[field] && next[field] !== latest[field]) Object.assign(nextBase, { [field]: base[field] });
    }
    setEdit({ base: nextBase, edited: next });
  };
  const set = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const [newRepeat, setNewRepeat] = useState<RepeatRule | undefined>(restored?.repeat);
  const [untilText, setUntilText] = useState(() => restored?.repeat?.until ? dmy(restored.repeat.until) : '');
  const [when, setWhen] = useState<When>(() => whenOf(draft.date));
  const [dateText, setDateText] = useState(() => dmy(draft.date));
  const [otherDur, setOtherDur] = useState(false);
  const [duePick, setDuePick] = useState<DuePick>(() => dueOf(draft.due));
  const [dueText, setDueText] = useState(() => dmy(draft.due));
  const [scope, setScope] = useState<EditScope>('one');
  const [foot, setFoot] = useState<'main' | 'scope' | 'delete'>('main');
  const [submitted, setSubmitted] = useState(false);
  const [dateTouched, setDateTouched] = useState(false);
  const [open, setOpen] = useState(
    () =>
      Boolean(
        draft.due || draft.urgent || draft.later || draft.remind !== '' || draft.note.trim() || draft.subtasks.length || draft.links.length || restored?.repeat || inActiveSeries,
      ),
  );

  const [rows, setRows] = useState<Set<string>>(() => new Set([
    draft.due && 'due', draft.remind !== '' && 'remind', (restored?.repeat || inActiveSeries) && 'repeat', draft.urgent && 'urgent', draft.later && 'later',
    draft.note.trim() && 'note', draft.subtasks.length && 'steps', draft.links.length && 'links',
  ].filter((k): k is string => typeof k === 'string')));
  const toggleRow = (k: string) => setRows((r) => {
    const n = new Set(r);
    if (n.has(k)) n.delete(k);
    else {
      n.add(k);
      requestAnimationFrame(() => bodyRef.current?.querySelector(`[data-row="${k}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
    }
    return n;
  });
  const row = (k: string, label: string, value: string, on: boolean, body: ReactNode) => (
    <div data-row={k}>
      <DetailRow label={label} value={value} on={on} open={rows.has(k)} onToggle={() => toggleRow(k)}>{body}</DetailRow>
    </div>
  );

  const titleRef = useRef<HTMLTextAreaElement>(null);
  const narrow = useMedia('(max-width:420px)');
  const startRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const durRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const td = today();
  // giờ gõ dễ dãi ("9h", "2000") hiểu thành HH:MM trước khi kiểm tra
  const eff = useMemo(() => ({ ...draft, time: looseClock(draft.time), dueTime: looseClock(draft.dueTime) }), [draft]);
  const dateParsed = parseDmy(dateText);
  const dateInvalid = when === 'date' && !dateParsed;
  const dueTextOk = duePick !== 'date' || !dueText.trim() || parseDmy(dueText) !== null;
  const untilParsed = untilText.trim() ? parseDmy(untilText) : undefined;
  const untilInvalid = untilText.trim() !== '' && untilParsed === null;

  const canRepeat = !inActiveSeries && Boolean(eff.date) && !eff.done && when !== 'later';
  const effectiveRepeat = canRepeat ? newRepeat : undefined;
  const repeatOk = !effectiveRepeat || validRepeat(effectiveRepeat, eff.date);
  const result = useMemo(() => evaluateDraft(task, eff, inActiveSeries, seriesRemind), [task, eff, inActiveSeries, seriesRemind]);
  // khung giờ tính cả khi chưa đặt tên (để xem trước trên Lịch và cảnh báo trùng giờ sớm)
  const placing = useMemo(
    () => (eff.title.trim() ? result : evaluateDraft(task, { ...eff, title: '…' }, inActiveSeries, seriesRemind)),
    [result, task, eff, inActiveSeries, seriesRemind],
  );
  const placed = placing.placed;
  const placeErrors = Object.keys(placing.errors).length > 0;
  const clashes = useMemo(
    () => (placed && !eff.done ? clashesFor(task.id, placed, tasks, busy, taskSeries) : []),
    [placed, eff.done, task.id, tasks, busy, taskSeries],
  );
  const scheduleMissing = Boolean(schedule && !eff.time);
  const hasErrors = Object.keys(result.errors).length > 0 || !repeatOk || dateInvalid || !dueTextOk || untilInvalid || scheduleMissing;
  const timeError = result.errors.time ?? (scheduleMissing && submitted ? 'Chọn giờ bắt đầu để lên lịch.' : undefined);
  const askScope = Boolean(edit && inActiveSeries && seriesCoversOccurrence(task, taskSeries) && touchesSeriesFields(result.patch));
  const showScope = foot === 'scope' && askScope;
  // xem trước khung giờ trên lưới Lịch
  const preview = createProps?.onSlotPreview;
  const previewKey = placed ? `${placed.date}|${placed.start}|${placed.duration}` : '';
  useEffect(() => {
    if (!preview) return;
    preview(!placeErrors && placed ? { ...placed } : null);
    // chỉ đổi khi khóa khung giờ đổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, placeErrors, preview]);

  // bản nháp: giữ khi đóng bằng chạm ra ngoài/Esc, bỏ khi Hủy, ✕ hoặc Lưu
  const discard = useRef(false);
  const snapshot = useRef<Kept>({ inbox: !slot, draft, repeat: newRepeat });
  snapshot.current = { inbox: !slot, draft, repeat: newRepeat };
  useEffect(() => {
    if (edit) return;
    return () => {
      keptDraft = !discard.current && snapshot.current.draft.title.trim() ? snapshot.current : null;
    };
  }, [edit]);
  const cancel = () => {
    discard.current = true;
    onClose();
  };

  // ô tên việc tự giãn, tối đa 2 dòng
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || 26;
    const max = line * 2 + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 1;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  }, [draft.title, narrow]);

  // "Lên lịch" từ Lịch: nhảy vào ô giờ
  useEffect(() => {
    if (!editProps?.focusSchedule) return;
    const raf = requestAnimationFrame(() => {
      const el = startRef.current && !startRef.current.disabled ? startRef.current : titleRef.current;
      el?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [editProps?.focusSchedule]);

  const focusLater = (ref: React.RefObject<HTMLInputElement | null>) => requestAnimationFrame(() => ref.current?.focus());

  /* ---------- Khi nào ---------- */
  // việc được xếp lịch từ nơi khác trong lúc form đang mở ở "Chưa xếp giờ": theo ngày mới để hiện ô giờ
  useEffect(() => {
    if (when === 'later' && draft.date) {
      setWhen(whenOf(draft.date));
      setDateText(dmy(draft.date));
    }
  }, [when, draft.date]);
  const pickWhen = (w: When) => {
    setWhen(w);
    if (w === 'later') {
      setNewRepeat(undefined);
      setDraft((d) => ({ ...d, date: '', time: '' }));
      return;
    }
    if (w === 'date') {
      setDateText(dmy(draft.date));
      setDraft((d) => ({ ...d, later: false }));
      focusLater(dateRef);
      return;
    }
    const date = w === 'today' ? td : addDays(td, 1);
    setDateText(dmy(date));
    setDraft((d) => ({ ...d, date, later: false }));
  };
  const onDateText = (text: string) => {
    setDateText(text);
    const iso = parseDmy(text);
    if (iso) setDraft((d) => ({ ...d, date: iso, later: false }));
  };
  const startMinute = parseClock(eff.time);
  const durNumber = Number(eff.duration);
  const endText =
    startMinute !== null && eff.duration.trim() && Number.isInteger(durNumber) && durNumber > 0 && startMinute + durNumber <= 1440 ? `– ${fmtEndClock(startMinute + durNumber)}` : '';
  const [endEdit, setEndEdit] = useState<string | null>(null);
  const endValue = endEdit ?? (endText ? endText.replace(/^–\s*/, '') : '');
  const onEndText = (v: string) => {
    setEndEdit(v);
    const m = parseClock(looseClock(v));
    if (startMinute !== null && m !== null && m > startMinute) set('duration', String(m - startMinute));
  };
  const shownDate = when !== 'later' && eff.date && !dateInvalid ? eff.date : '';
  const dateLine = shownDate ? `→ ${fmtDateShort(shownDate)}${when === 'date' && shownDate.slice(0, 4) === td.slice(0, 4) ? ' ' + shownDate.slice(0, 4) : ''}` : '';

  /* ---------- Thời lượng ---------- */
  const durKey = otherDur || !DURS.some((d) => d.key === draft.duration) ? 'other' : draft.duration;
  const pickDur = (key: string) => {
    if (key === 'other') {
      setOtherDur(true);
      focusLater(durRef);
      return;
    }
    setOtherDur(false);
    set('duration', key);
  };

  /* ---------- Hạn chót ---------- */
  const pickDue = (k: DuePick) => {
    if (duePick === k) {
      setDuePick('none');
      setDueText('');
      setDraft((d) => ({ ...d, due: '', dueTime: '' }));
      return;
    }
    setDuePick(k);
    if (k === 'date') {
      setDueText(dmy(draft.due));
      focusLater(dueRef);
      return;
    }
    const due = k === 'today' ? td : weekendOf();
    setDueText(dmy(due));
    set('due', due);
  };
  const onDueText = (text: string) => {
    setDueText(text);
    const iso = parseDmy(text);
    if (iso) set('due', iso);
    else if (!text.trim()) setDraft((d) => ({ ...d, due: '', dueTime: '' }));
  };
  const dueDate = duePick !== 'none' && eff.due ? eff.due : '';

  /* ---------- Lặp lại ---------- */
  const onUntilText = (text: string) => {
    setUntilText(text);
    if (!newRepeat) return;
    const parsed = text.trim() ? parseDmy(text) : undefined;
    if (parsed !== null) setNewRepeat({ ...newRepeat, until: parsed });
  };

  /* ---------- Nhắc ---------- */
  const remindChoices = [...new Set([...REMIND_CHOICES, ...(draft.remind !== '' ? [Number(draft.remind)] : [])])].sort((a, b) => a - b);
  const remindItems = [{ key: 'def', label: 'Mặc định' }, ...remindChoices.map((m) => ({ key: String(m), label: fmtRemind(m) }))];
  const remindHint = [
    draft.remind === '' ? `Theo Cài đặt: ${notify.leadMinutes === 0 ? 'nhắc đúng giờ' : `nhắc trước ${fmtDuration(notify.leadMinutes)}`}.` : '',
    inActiveSeries ? 'Áp cho mọi buổi của chuỗi lặp.' : '',
    notify.enabled ? '' : 'Bật Thông báo trong Cài đặt để nhận nhắc.',
  ]
    .filter(Boolean)
    .join(' ');

  /* ---------- tóm tắt phần chi tiết khi gập ---------- */
  const summary = [
    dueDate && `Hạn ${fmtDateShort(dueDate)}${eff.dueTime ? ' ' + eff.dueTime : ''}`,
    draft.remind !== '' && remindChip(Number(draft.remind)),
    draft.urgent && 'Gấp',
    draft.later && 'Để sau',
    inActiveSeries ? 'Lặp lại' : effectiveRepeat && 'Lặp lại',
    draft.note.trim() && 'Ghi chú',
    draft.subtasks.length > 0 && `${draft.subtasks.length} bước`,
    draft.links.length > 0 && `${draft.links.length} link`,
  ]
    .filter(Boolean)
    .join(' · ');

  /* ---------- lưu ---------- */
  const focusFirstError = () =>
    requestAnimationFrame(() => {
      const el = bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (el) {
        if (el.closest('[hidden]')) setOpen(true);
        el.focus();
      }
    });

  const saveEdit = (chosen: EditScope) => {
    if (!editProps) return;
    const currentData = useStore.getState().data;
    const current = currentData.tasks.find((t) => t.id === editProps.taskId);
    if (!current) return;
    const currentInSeries = isTaskInActiveSeries(current, currentData.taskSeries);
    const currentSeriesRemind = currentInSeries ? seriesRemindOf(currentData.taskSeries, current.repeatSeriesId) : undefined;
    const merged = mergeTaskDraft(base, edited, draftFromTask(current, currentSeriesRemind));
    if (merged.conflicts.length) return;
    const mergedDraft = { ...merged.draft, time: looseClock(merged.draft.time), dueTime: looseClock(merged.draft.dueTime) };
    if (schedule && (!mergedDraft.date || !mergedDraft.time)) return;
    const checked = evaluateDraft(current, mergedDraft, currentInSeries, currentSeriesRemind);
    const rep = !currentInSeries && mergedDraft.date && !mergedDraft.done && when !== 'later' ? newRepeat : undefined;
    if (Object.keys(checked.errors).length > 0 || (rep && !validRepeat(rep, mergedDraft.date))) return;
    const patch = checked.patch ?? {};
    if (!checked.dirty && !rep) return;
    const future = chosen === 'future' && currentInSeries && seriesCoversOccurrence(current, currentData.taskSeries) && touchesSeriesFields(patch);
    const baseMsg = rep ? `Đã bật lặp lại cho “${mergedDraft.title.trim()}”` : checked.message ?? `Đã lưu “${mergedDraft.title.trim()}”`;
    saveTaskEdit(current.id, patch, future ? `${baseMsg} cho buổi này và các buổi sau` : baseMsg, currentInSeries ? current.repeatSeriesId : undefined, future ? 'future' : 'one', rep);
    editProps.onSaved?.();
    onClose();
  };

  const saveCreate = () => {
    const date = eff.date || undefined;
    const clock = date && eff.time ? snapTimeText(eff.time) : null;
    const start = clock ? parseClock(clock) ?? undefined : undefined;
    const dueTimeClock = eff.due && eff.dueTime ? snapTimeText(eff.dueTime) : null;
    const repeat = effectiveRepeat && date ? (effectiveRepeat.monthDay !== undefined ? { ...effectiveRepeat, monthDay: dayOfMonth(date) } : effectiveRepeat) : undefined;
    const note = eff.note.trim();
    const subtasks = eff.subtasks.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim() }));
    const links = eff.links.filter((l) => l.url.trim());
    const remind = eff.remind !== '' ? validRemind(Number(eff.remind)) : undefined;
    const created: NewTask = {
      title: eff.title.trim(),
      labelId: eff.labelId,
      duration: Number(eff.duration),
      ...(date ? { date, ...(start !== undefined ? { start } : {}) } : eff.later ? { later: true } : {}),
      ...(repeat ? { repeat } : {}),
      ...(note ? { note } : {}),
      ...(links.length ? { links } : {}),
      ...(subtasks.length ? { subtasks } : {}),
      ...(eff.due ? { due: eff.due } : {}),
      ...(eff.due && dueTimeClock ? { dueTime: parseClock(dueTimeClock) ?? undefined } : {}),
      ...(eff.urgent ? { urgent: true } : {}),
      ...(remind !== undefined ? { remind } : {}),
    };
    discard.current = true;
    const id = addTaskFromForm(created);
    createProps?.onCreated?.(created, id);
    onClose();
  };

  const submit = () => {
    if (hasErrors) {
      setSubmitted(true);
      focusFirstError();
      return;
    }
    if (!edit) {
      saveCreate();
      return;
    }
    if (conflicts.length > 0) {
      bodyRef.current?.querySelector('.tf-warn')?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    // chưa đổi gì: đóng như Hủy, không ghi gì và không thêm bước hoàn tác
    if (!result.dirty && !effectiveRepeat) {
      onClose();
      return;
    }
    if (askScope && !showScope) {
      setFoot('scope');
      return;
    }
    saveEdit(showScope ? scope : 'one');
  };

  /* ---------- xóa ---------- */
  const removeTask = (chosen: EditScope) => {
    const current = useStore.getState().data.tasks.find((t) => t.id === task.id);
    if (!current) return;
    if (chosen === 'future' && current.repeatSeriesId && current.repeatOn) {
      const seriesId = current.repeatSeriesId;
      const from = current.repeatOn;
      useStore.getState().change(`Đã xóa các buổi “${current.title}” từ ${fmtDate(from)}`, (d) => stopSeriesFrom(d, seriesId, from));
    } else {
      useStore.getState().removeTask(current.id);
    }
    onClose();
  };
  const askDeleteScope = inActiveSeries && task.status === 'scheduled' && Boolean(task.repeatOn);
  const onDelete = () => {
    if (askDeleteScope) {
      setScope('one');
      setFoot('delete');
    } else removeTask('one');
  };

  /* ---------- hiển thị ---------- */
  // sửa: lỗi tên hiện ngay (xóa hết chữ là cố ý); tạo mới: chỉ hiện sau khi bấm Thêm việc
  const titleError = edit || submitted ? result.errors.title : undefined;
  const dateError = dateInvalid && (submitted || (dateTouched && dateText.trim() !== '')) ? 'Nhập ngày dạng 16/12/2026' : result.errors.date;
  const heading = schedule ? 'Lên lịch' : edit ? 'Sửa việc' : 'Việc mới';
  const primary = !edit ? 'Thêm việc' : schedule ? 'Lưu vào Lịch' : 'Lưu thay đổi';
  const series = inActiveSeries ? taskSeries?.find((s) => s.id === task.repeatSeriesId) : undefined;
  const whenItems = schedule || inActiveSeries ? WHEN_DATED : narrow ? WHEN_NARROW : WHEN_ALL;
  const showLater = !inActiveSeries && !schedule && !eff.date && when === 'later';
  const errP = (id: string, text?: string) =>
    text ? (
      <p className="tf-err" id={`${uid}-${id}`} role="alert">
        {text}
      </p>
    ) : null;

  const body = (
    <form
      className="tf"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
      }}
    >
      {conflicts.length > 0 && (
        <div className="tf-warn">
          <p role="status">Việc này vừa được cập nhật ở nơi khác. Bạn muốn dùng giá trị nào cho các trường đã sửa ở cả hai nơi?</p>
          <div className="tf-warn-act">
            <button
              type="button"
              className="tf-tx acc"
              onClick={() => setEdit({ base: latest, edited: { ...draft, ...Object.fromEntries(conflicts.map((field) => [field, latest[field]])) } })}
            >
              Dùng bản mới
            </button>
            <button type="button" className="tf-tx acc" onClick={() => setEdit({ base: latest, edited: draft })}>
              Giữ phần đang sửa
            </button>
          </div>
        </div>
      )}

      <Field label="Tên việc" error={titleError}>
        {(c) => (
          <textarea
            {...c}
            ref={titleRef}
            className="u-input tf-title"
            rows={1}
            value={draft.title}
            maxLength={TITLE_MAX}
            aria-label="Tên việc"
            placeholder="Ví dụ: Ôn từ vựng"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => set('title', e.currentTarget.value.replace(/\s*[\r\n]+\s*/g, ' '))}
            onKeyDown={(e) => {
              if (isRealEnter(e) && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
        )}
      </Field>

      {restored && (
        <p className="tf-note" role="status">
          Đã khôi phục bản nháp lần trước.
        </p>
      )}
      {inActiveSeries && (
        <p className="tf-note tf-series-note" role="note">
          Đây là một buổi của việc lặp. Ngày và giờ bạn sửa chỉ áp dụng cho buổi này.
        </p>
      )}

      <FormGroup label="Khi nào">
        <ChoiceRow label="Khi nào" items={whenItems} value={when} onPick={pickWhen} />
        {when !== 'later' && (
          <>
            <div className={'tf-time tf-when' + (when === 'date' ? ' has-date' : '')}>
              {when === 'date' && (
                <input
                  ref={dateRef}
                  className="u-input tf-date"
                  inputMode="numeric"
                  aria-label="Ngày làm (ngày/tháng/năm)"
                  placeholder="16/12/2026"
                  value={dateText}
                  autoComplete="off"
                  aria-invalid={dateError ? true : undefined}
                  aria-describedby={dateError ? `${uid}-date` : undefined}
                  onChange={(e) => onDateText(e.currentTarget.value)}
                  onBlur={() => setDateTouched(true)}
                  onKeyDown={(e) => {
                    if (isRealEnter(e)) {
                      e.preventDefault();
                      submit();
                    }
                  }}
                />
              )}
              <input
                ref={startRef}
                className="u-input"
                inputMode="numeric"
                aria-label="Giờ bắt đầu"
                placeholder="20:00"
                value={draft.time}
                disabled={!draft.date}
                autoComplete="off"
                aria-invalid={timeError ? true : undefined}
                aria-describedby={timeError ? `${uid}-time` : undefined}
                onChange={(e) => set('time', e.currentTarget.value)}
                onBlur={(e) => {
                  const snapped = snapTimeText(looseClock(e.currentTarget.value), task.start);
                  if (snapped && snapped !== draft.time) set('time', snapped);
                }}
                onKeyDown={(e) => {
                  if (isRealEnter(e)) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <span className="tf-dash" aria-hidden="true">–</span>
              <input
                className="u-input"
                inputMode="numeric"
                aria-label="Giờ kết thúc"
                placeholder="20:30"
                value={endValue}
                disabled={!draft.date || startMinute === null}
                autoComplete="off"
                onChange={(e) => onEndText(e.currentTarget.value)}
                onBlur={() => setEndEdit(null)}
                onKeyDown={(e) => {
                  if (isRealEnter(e)) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              {dateLine && when !== 'date' && <span className="tf-day">{dateLine}</span>}
            </div>
            {when === 'date' && dateLine && <p className="tf-to">{dateLine}</p>}
            {when === 'date' && errP('date', dateError)}
            {errP('time', timeError)}
          </>
        )}
        {when === 'later' && <p className="tf-to">Việc vào Hộp việc, xếp giờ sau.</p>}
        {result.warnings.map((w) => (
          <p key={w} className="tf-warnline" role="status">
            {w}
          </p>
        ))}
        {clashes.length > 0 && (
          <p className="tf-warnline" role="status">
            Trùng giờ với {clashes.slice(0, 2).map((c) => `“${c.title}”`).join(', ')}
            {clashes.length > 2 ? ` và ${clashes.length - 2} việc khác` : ''}. Vẫn lưu được.
          </p>
        )}
      </FormGroup>

      <FormGroup label="Thời lượng">
        <div className="tf-durrow">
          <ChoiceRow label="Thời lượng" items={durKey === 'other' ? DURS.filter((d) => d.key !== 'other') : DURS} value={durKey} onPick={pickDur} />
          {durKey === 'other' && (
            <label className="tf-durin">
              <input
                ref={durRef}
                className="tf-num"
                style={{ width: `${Math.max(2, Math.min(4, draft.duration.length || 2))}ch` }}
                type="number"
                min={5}
                step={5}
                inputMode="numeric"
                aria-label="Thời lượng (phút)"
                placeholder="45"
                value={draft.duration}
                aria-invalid={result.errors.duration ? true : undefined}
                aria-describedby={result.errors.duration ? `${uid}-duration` : undefined}
                onChange={(e) => {
                  setOtherDur(true); // gõ trong ô thì giữ ô mở dù số phút trùng một mức có sẵn
                  set('duration', e.currentTarget.value);
                }}
                onBlur={(e) => {
                  // gõ đúng một mức có sẵn thì chọn lại nút đó, không để hai mục cùng nghĩa
                  const v = e.currentTarget.value.trim();
                  if (DURS.some((d) => d.key === v)) setOtherDur(false);
                }}
                onKeyDown={(e) => {
                  if (isRealEnter(e)) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <span>phút</span>
            </label>
          )}
        </div>
        {durKey === 'other' && errP('duration', result.errors.duration)}
      </FormGroup>

      <FormGroup label="Nhãn">
        <LabelSwatches labels={labels} value={draft.labelId} onChange={(id) => set('labelId', id)} />
      </FormGroup>

      <DetailsFold open={open} onToggle={() => {
        setOpen((v) => !v);
        if (!open) requestAnimationFrame(() => bodyRef.current?.querySelector('.tf-more')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }));
      }} summary={summary} empty="Hạn, nhắc, lặp lại, ghi chú">
        {row('due', 'Hạn chót', dueDate ? `${fmtDateShort(dueDate)}${eff.dueTime ? ' ' + eff.dueTime : ''}` : 'Không', Boolean(dueDate), <>
        <FormGroup label="Hạn chót" optional>
          <ChoiceRow label="Hạn chót" items={DUES} value={duePick === 'none' ? null : duePick} onPick={pickDue} />
          {duePick === 'date' && (
            <>
              <input
                ref={dueRef}
                className="u-input"
                inputMode="numeric"
                aria-label="Hạn chót (ngày/tháng/năm)"
                placeholder="vd 20/12/2026"
                value={dueText}
                autoComplete="off"
                aria-invalid={!dueTextOk || result.errors.due ? true : undefined}
                aria-describedby={!dueTextOk || result.errors.due ? `${uid}-due` : undefined}
                onChange={(e) => onDueText(e.currentTarget.value)}
              />
              {errP('due', !dueTextOk ? 'Nhập ngày dạng 20/12/2026' : result.errors.due)}
            </>
          )}
          {dueDate && <p className="tf-to">→ {fmtDateShort(dueDate)}{duePick === 'date' && dueDate.slice(0, 4) === td.slice(0, 4) ? ` ${dueDate.slice(0, 4)}` : ''}</p>}
          {duePick !== 'none' && (
            <>
              <div className="tf-time">
                <input
                  className="u-input"
                  inputMode="numeric"
                  aria-label="Giờ hạn"
                  placeholder="vd 17:00"
                  value={draft.dueTime}
                  autoComplete="off"
                  aria-invalid={result.errors.dueTime ? true : undefined}
                  aria-describedby={result.errors.dueTime ? `${uid}-dueTime` : undefined}
                  onChange={(e) => set('dueTime', e.currentTarget.value)}
                  onBlur={(e) => {
                    const snapped = snapTimeText(looseClock(e.currentTarget.value), task.dueTime);
                    if (snapped && snapped !== draft.dueTime) set('dueTime', snapped);
                  }}
                />
                <span className="tf-end">không bắt buộc</span>
              </div>
              {errP('dueTime', result.errors.dueTime)}
            </>
          )}
        </FormGroup>

        </>)}
        {row('remind', 'Nhắc', draft.remind === '' ? 'Mặc định' : fmtRemind(Number(draft.remind)), draft.remind !== '', <>
        <FormGroup label="Nhắc" tag="trước giờ bắt đầu" hint={remindHint}>
          <ChoiceRow label="Nhắc" items={remindItems} value={draft.remind === '' ? 'def' : draft.remind} onPick={(k) => set('remind', k === 'def' ? '' : k)} />
        </FormGroup>

        </>)}
        {((inActiveSeries && series) || (when !== 'later' && !schedule)) && row('repeat', 'Lặp lại', inActiveSeries && series ? repeatSummary(series, task.repeatOn) : effectiveRepeat ? 'Có lặp' : 'Không', Boolean(inActiveSeries || effectiveRepeat), <>
        {inActiveSeries && series ? (
          <FormGroup label="Lặp lại" optional hint="Muốn dời cả chuỗi, mở việc này trong Lịch.">
            <p className="tf-series">{repeatSummary(series, task.repeatOn)}{series.until ? ` · đến ${fmtDate(series.until)}` : ''}</p>
            {task.repeatSeriesId && (
              <button
                type="button"
                className="tf-tx danger tf-stop"
                onClick={() => {
                  useStore.getState().stopRepeat(task.repeatSeriesId!);
                  onClose();
                }}
              >
                Dừng lặp
              </button>
            )}
          </FormGroup>
        ) : (
          when !== 'later' &&
          !schedule && (
            <FormGroup label="Lặp lại" optional>
              {canRepeat ? (
                <RepeatSection
                  rule={newRepeat}
                  onChange={setNewRepeat}
                  date={eff.date}
                  start={startMinute ?? GRID_START}
                  duration={durNumber > 0 ? durNumber : task.duration}
                  untilText={untilText}
                  onUntilText={onUntilText}
                  untilError={untilInvalid ? 'Nhập ngày dạng 15/01/2027' : undefined}
                />
              ) : (
                <p className="tf-to">Chọn ngày để bật lặp lại.</p>
              )}
            </FormGroup>
          )
        )}

        </>)}
        {row('urgent', 'Gấp', draft.urgent ? 'Gấp' : 'Không', draft.urgent, <>
        <FormGroup label="Gấp">
          <ChoiceRow label="Gấp" items={URGENT} value={draft.urgent ? '1' : '0'} onPick={(k) => setDraft((d) => ({ ...d, urgent: k === '1', ...(k === '1' ? { later: false } : {}) }))} />
        </FormGroup>

        </>)}
        {showLater && row('later', 'Để sau', draft.later ? 'Có' : 'Không', draft.later, <>
          <FormGroup label="Để sau" optional hint="Việc để sau rời khỏi Hộp việc, vào lại khi bạn muốn.">
            <ChoiceRow label="Để sau" items={LATER} value={draft.later ? '1' : '0'} onPick={(k) => setDraft((d) => ({ ...d, later: k === '1', ...(k === '1' ? { urgent: false } : {}) }))} />
          </FormGroup>
        </>)}
        {row('note', 'Ghi chú', draft.note.trim() ? draft.note.trim() : 'Thêm', Boolean(draft.note.trim()), <>
        <FormGroup label="Ghi chú" optional>
          <Textarea
            rows={2}
            maxLength={600}
            value={draft.note}
            aria-label="Ghi chú"
            placeholder="Địa điểm, ý chính cần chuẩn bị…"
            onChange={(e) => set('note', e.currentTarget.value)}
            onEnter={submit}
          />
        </FormGroup>

        </>)}
        {row('steps', 'Các bước nhỏ', draft.subtasks.length ? `${draft.subtasks.filter((x) => x.done).length}/${draft.subtasks.length} bước` : 'Thêm', draft.subtasks.length > 0, <>
        <FormGroup
          label="Các bước nhỏ"
          optional
          tag={draft.subtasks.length ? `${draft.subtasks.filter((s) => s.done).length}/${draft.subtasks.length}` : undefined}
        >
          <StepList steps={draft.subtasks} onChange={(steps) => set('subtasks', steps)} />
        </FormGroup>

        </>)}
        {row('links', 'Đường dẫn', draft.links.length ? `${draft.links.length} link` : 'Thêm', draft.links.length > 0, <>
        <FormGroup label="Đường dẫn đính kèm" optional>
          <LinkList links={draft.links} onChange={(links) => set('links', links)} />
        </FormGroup>
        </>)}
      </DetailsFold>
    </form>
  );

  const footer = showScope ? (
    <div className="tf-foot tf-foot-q">
      <div>
        <p className="tf-q">Áp tên, thời lượng, nhãn cho</p>
        <ChoiceRow label="Phạm vi áp dụng" items={SCOPES} value={scope} onPick={setScope} />
        <small className="tf-hint">Buổi đã sửa riêng hoặc đã xong giữ nguyên.</small>
      </div>
      <div className="tf-foot-row">
        <Button onClick={submit}>Lưu</Button>
        <button type="button" className="tf-tx soft" onClick={() => setFoot('main')}>
          Quay lại
        </button>
      </div>
    </div>
  ) : foot === 'delete' ? (
    <div className="tf-foot tf-foot-q">
      <div>
        <p className="tf-q">Xóa “{task.title}” cho</p>
        <ChoiceRow label="Phạm vi xóa" items={SCOPES} value={scope} onPick={setScope} />
      </div>
      <div className="tf-foot-row">
        <Button className="tf-danger-btn" onClick={() => removeTask(scope)}>
          Xóa
        </Button>
        <button type="button" className="tf-tx soft" onClick={() => setFoot('main')}>
          Quay lại
        </button>
      </div>
    </div>
  ) : (
    <div className="tf-foot">
      <Button onClick={submit}>
        {primary}
      </Button>
      <button type="button" className="tf-tx soft" onClick={cancel}>
        Hủy
      </button>
      {edit && !schedule && (
        <button type="button" className="tf-tx danger tf-del" onClick={onDelete}>
          Xóa
        </button>
      )}
    </div>
  );

  return (
    <Sheet
      open
      tall
      title={heading}
      className={slot ? "tf-sheet tf-cal" : "tf-sheet"}
      onClose={onClose}
      onCloseButton={cancel}
      initialFocus={edit && mobile ? bodyRef : titleRef}
      footer={footer}
    >
      <div ref={bodyRef} className="tf-wrap" tabIndex={-1}>
        {body}
      </div>
    </Sheet>
  );
}
