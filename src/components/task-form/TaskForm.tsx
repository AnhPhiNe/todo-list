import { isRealEnter } from '../../lib/keys';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { DAY_PREF_START, GRID_START, nextFreeStart, SNAP, type CalendarSlot } from '../../lib/calendar';
import { trongLuc } from './ChonLuc';
import { splitLines } from '../../lib/hopViec';
import { fold, parseQuickAdd, type QuickAddResult } from '../../lib/quickadd';
import { useClock } from '../../lib/useClock';
import { useMedia, MOBILE_Q } from '../../lib/useMedia';
import { fmtDuration, fmtDate, fmtDateShort, fmtEndClock, addDays, fmtClock, nowMinutes, parseClock, today, weekday, type IsoDate, toIso } from '../../lib/time';
import { datKinViec, laKin, useKin, xinKin } from '../../lib/nhacKin';
import { notifyOf, remindChip, fmtRemind } from '../../lib/reminders';
import { ghiHenNhac } from '../../lib/install';
import {
  clashesFor,
  draftFromTask,
  evaluateDraft,
  isTaskInActiveSeries,
  mergeTaskDraft,
  occupiedOn,
  saveTaskEdit,
  seriesCoversOccurrence,
  seriesRemindOf,
  snapTimeText,
  TITLE_MAX,
  touchesSeriesFields,
  type EditScope,
  type TaskDraft,
} from '../../lib/taskEdit';
import { addManyParsed } from '../../store/hopViec';
import { dayOfMonth, repeatSummary, stopSeriesFrom, validRemind } from '../../store/repeat';
import { useStore } from '../../store/store';
import { LABEL_SWATCHES } from '../../store/labelColors';
import { REMIND_CHOICES, type RepeatRule, type Subtask, type Task, type TaskLink } from '../../store/types';
import { Textarea } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { Button } from '../../ui/Button';
import { validRepeat } from '../RepeatPicker';
import { DateInput } from '../DateTimeFields';
import { NutGio, useCham } from '../../ui/GioXoay';
import { ChoiceRow, DetailRow, DetailsFold, FormGroup, LabelSwatches, LinkList, StepList } from './parts';
import { CauViec, cuonToiPhan, dong as chuyen, HangNgay, LichThang, ngayGan, phanDaHieu, rungVat, thaXuongHo, useCaoEm, useKhiDoi, VatForm } from './moi';
import { chiO } from '../../ui/chiO';
import { RepeatSection } from './RepeatSection';
import { dmy, looseClock, parseDmy } from './text';
import './task-form.css';
import './form-moi.css';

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
  /** câu gõ dở cần đọc ngày, giờ, nhãn (thay cho title) */
  text?: string;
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
  suaDo.clear();
}

export function addTaskFromForm(n: NewTask): string {
  if (n.date && n.start !== undefined) {
    // vừa hẹn giờ một việc: lúc hợp để mời cài app, vì cài rồi mới nhắc được khi đã đóng trang
    const luc = new Date();
    const truoc = n.remind ?? notifyOf(useStore.getState().data).leadMinutes;
    ghiHenNhac({ ten: n.title, ngay: n.date, gio: n.start, nhac: Math.max(0, n.start - truoc) }, toIso(luc), luc.getHours() * 60 + luc.getMinutes());
  }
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

/** Trường người dùng đã tự chọn: thắng giá trị đọc từ câu gõ. */
type Tay = Partial<Record<'date' | 'time' | 'dur' | 'lab' | 'due' | 'remind' | 'urgent' | 'repeat', true>>;

/** Bản nháp tạo việc giữ trong phiên: chạm ra ngoài hoặc Esc không làm mất chữ đã gõ; Hủy, nút đóng hoặc Lưu thì bỏ. */
interface Kept {
  inbox: boolean;
  raw: string;
  tay: Tay;
  draft: TaskDraft;
  repeat?: RepeatRule;
  kin: boolean;
}
let keptDraft: Kept | null = null;
/** Phần đang sửa dở của từng việc; mở lại thì trộn với bản mới nhất trong kho như khi form vẫn mở. */
const suaDo = new Map<string, { base: TaskDraft; edited: TaskDraft; repeat?: RepeatRule }>();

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
  const [dangSua] = useState(() => (editProps && !schedule ? suaDo.get(task.id) : undefined));
  const [{ base, edited }, setEdit] = useState(() => {
    if (dangSua) return { base: dangSua.base, edited: dangSua.edited };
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
          ...(init?.labelId ? { labelId: initialLabel } : {}),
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

  /* ---------- câu gõ (chỉ khi tạo mới): đọc ngày, giờ, thời lượng, nhãn, hạn, lặp, nhắc ---------- */
  const { now } = useClock();
  const [raw, setRaw] = useState(() => restored?.raw ?? createProps?.initial?.title ?? '');
  const goc = useRef(edited);
  const [tay, setTay] = useState<Tay>(() => restored?.tay ?? {});
  const cham = (...k: Array<keyof Tay>) => setTay((t) => ({ ...t, ...Object.fromEntries(k.map((x) => [x, true])) }));
  const dong = useMemo(() => (edit ? [] : splitLines(raw)), [edit, raw]);
  const nhieu = dong.length > 1;

  const [newRepeat, setNewRepeat] = useState<RepeatRule | undefined>(restored?.repeat ?? dangSua?.repeat);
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

  // mở form: mọi dòng chi tiết đều gập, giá trị đã đặt hiện bên phải dòng; chạm dòng nào mới mở dòng đó
  const [rows, setRows] = useState<Set<string>>(() => new Set());
  const toggleRow = (k: string) => setRows((r) => {
    const n = new Set(r);
    if (n.has(k)) n.delete(k);
    else {
      n.add(k);
      cuonToiPhan(() => bodyRef.current?.querySelector(`[data-row="${k}"]`), 'nearest');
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
  const hep = useMedia('(max-width:360px)');
  const startRef = useRef<HTMLInputElement>(null);
  const camUng = useCham();
  const dateRef = useRef<HTMLInputElement>(null);
  const durRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const td = today();
  const vatRef = useRef<HTMLDivElement>(null);
  const chiem = (d: IsoDate) => occupiedOn(task.id, d, tasks, taskSeries);
  const tuGio = (d: IsoDate) => (d === td ? Math.max(DAY_PREF_START, Math.ceil((now + 10) / SNAP) * SNAP) : DAY_PREF_START);
  /** Tạo mới, đã chọn ngày mà chưa nói giờ: điền giờ trống gần nhất. Xóa ô giờ thì việc nằm trong ngày, không giờ. */
  const dienGio = (d: TaskDraft, t: Tay, docGio: boolean): TaskDraft => {
    if (edit || t.time || docGio) return d;
    if (!d.date) return d.time ? { ...d, time: '' } : d;
    if (goc.current.time) return d;
    const s = d.date < td ? null : nextFreeStart(chiem(d.date), tuGio(d.date), Number(d.duration) || 30);
    return { ...d, time: s === null ? '' : fmtClock(s) };
  };
  const [doc, setDoc] = useState<QuickAddResult | null>(null);
  const docCau = (v: string) => {
    setRaw(v);
    const ls = splitLines(v);
    const p = ls.length === 1 ? parseQuickAdd(ls[0], { today: td, labels, now }) : null;
    setDoc(p);
    const g = goc.current;
    // khung giờ trên Lịch ở ngày khác, câu chỉ nói giờ: giữ ngày của khung
    const ngay = p?.date && !(slot && slot.date !== td && p.date === td && !/\bhom nay\b/.test(fold(v))) ? p.date : g.date;
    const date = tay.date ? draft.date : ngay;
    let next: TaskDraft = {
      ...draft,
      title: (ls.length === 1 ? p?.title ?? '' : ls.join(' ')).slice(0, TITLE_MAX),
      date,
      time: tay.time ? draft.time : p?.start !== undefined ? fmtClock(p.start) : g.time,
      duration: tay.dur ? draft.duration : p?.duration ? String(p.duration) : g.duration,
      labelId: tay.lab ? draft.labelId : p?.labelId ?? g.labelId,
      ...(tay.due ? {} : { due: p?.due ?? g.due, dueTime: p?.due && p.dueTime !== undefined ? fmtClock(p.dueTime) : g.dueTime }),
      ...(tay.remind ? {} : { remind: p?.remindBefore !== undefined ? String(p.remindBefore) : g.remind }),
      ...(tay.urgent ? {} : { urgent: p?.urgent ?? g.urgent }),
    };
    if (next.date) next.later = false;
    next = dienGio(next, tay, p?.start !== undefined);
    setDraft(() => next);
    if (!tay.date) {
      setWhen(whenOf(next.date));
      setDateText(dmy(next.date));
    }
    if (!tay.due) {
      setDuePick(dueOf(next.due));
      setDueText(dmy(next.due));
    }
    if (!tay.dur) setOtherDur(false);
    if (!tay.repeat) setNewRepeat(p?.repeat && next.date ? { ...p.repeat } : undefined);
  };
  // mở kèm câu gõ dở (ví dụ câu mẫu ở Hộp việc): đọc ngay
  useEffect(() => {
    const t = createProps?.initial?.text;
    if (t) docCau(t);
    else if (!edit && !restored && draft.date && !draft.time) setDraft((d) => dienGio(d, tay, false)); // mở sẵn một ngày: gợi ý luôn giờ trống
    // chỉ lúc mở
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
    () => (placed && !eff.done ? clashesFor(task.id, placed, tasks, taskSeries) : []),
    [placed, eff.done, task.id, tasks, taskSeries],
  );
  // việc mới mà giờ đã trôi qua thì lưu xong là lỡ ngay: nói trước cho biết, vẫn cho lưu
  const quaGio = Boolean(!edit && placed && !eff.done && !newRepeat && placed.date === td && placed.start + placed.duration <= nowMinutes());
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
  const [kin, setKin] = useState(() => (edit ? laKin(task.id) : restored?.kin ?? useKin.getState().moi));
  const snapshot = useRef<Kept>({ inbox: !slot, raw, tay, draft, repeat: newRepeat, kin });
  snapshot.current = { inbox: !slot, raw, tay, draft, repeat: newRepeat, kin };
  useEffect(() => {
    if (edit) return;
    return () => {
      keptDraft = !discard.current && snapshot.current.raw.trim() ? snapshot.current : null;
    };
  }, [edit]);
  const cancel = () => {
    discard.current = true;
    onClose();
  };
  // sửa việc: chạm ra ngoài hoặc Esc khi đang sửa dở thì giữ lại; Lưu, Hủy, ✕ thì bỏ
  useEffect(() => {
    if (dangSua) suaDo.delete(task.id); // đã nạp vào form: Lưu, Hủy, ✕ không cần dọn thêm
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dongTam = () => {
    if (edit && !schedule && (JSON.stringify(edited) !== JSON.stringify(base) || newRepeat !== undefined)) {
      suaDo.set(task.id, { base, edited, repeat: newRepeat });
      useStore.getState().say('Đã giữ phần đang sửa. Mở lại để sửa tiếp.');
    }
    onClose();
  };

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
  const [moLich, setMoLich] = useState(false);
  const [thang, setThang] = useState<IsoDate>(() => (draft.date && draft.date > td ? draft.date : td));
  const pickNgay = (d: IsoDate | null | 'khac') => {
    if (d === null) {
      cham('date');
      setWhen('later');
      setMoLich(false);
      setNewRepeat(undefined);
      setTay((t) => ({ ...t, time: undefined }));
      setDraft((x) => ({ ...x, date: '', time: '' }));
      return;
    }
    if (d === 'khac') {
      setWhen('date');
      setMoLich((v) => !(v && when === 'date'));
      setDateText(dmy(draft.date));
      if (draft.date > td) setThang(draft.date);
      setDraft((x) => ({ ...x, later: false }));
      if (!mobile) focusLater(dateRef);
      return;
    }
    cham('date');
    setMoLich(false);
    setDateText(dmy(d));
    setWhen(whenOf(d) === 'date' && !ngayGan(td).some((g) => g.date === d) ? 'date' : 'today');
    setDraft((x) => dienGio({ ...x, date: d, later: false }, tay, doc?.start !== undefined));
  };
  const onDateText = (text: string) => {
    setDateText(text);
    const iso = parseDmy(text);
    if (iso) {
      cham('date');
      if (iso > td) setThang(iso);
      setDraft((d) => dienGio({ ...d, date: iso, later: false }, tay, doc?.start !== undefined));
    }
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
    if (startMinute !== null && m !== null && m > startMinute) {
      cham('dur', 'time');
      set('duration', String(m - startMinute));
    }
  };
  const buocGio = (d: number) => {
    const m = startMinute ?? tuGio(eff.date || td);
    const s = ((d > 0 ? Math.floor(m / 15) : Math.ceil(m / 15)) + d) * 15;
    cham('time');
    set('time', fmtClock((s + 1440) % 1440));
  };
  const gioTrong = useMemo(
    () => {
      if (when === 'later' || !eff.date || eff.date < td || eff.done) return [];
      const l = durNumber > 0 ? durNumber : 30;
      return trongLuc(occupiedOn(task.id, eff.date, tasks, taskSeries), eff.date, td, now, l);
    },
    [when, eff.date, eff.done, td, durNumber, task.id, tasks, taskSeries, now],
  );

  /* ---------- Thời lượng ---------- */
  const durKey = otherDur || !DURS.some((d) => d.key === draft.duration) ? 'other' : draft.duration;
  const pickDur = (key: string) => {
    cham('dur');
    if (key === 'other') {
      setOtherDur(true);
      focusLater(durRef);
      return;
    }
    setOtherDur(false);
    setDraft((d) => dienGio({ ...d, duration: key }, tay, doc?.start !== undefined));
  };

  /* ---------- Hạn chót ---------- */
  const pickDue = (k: DuePick) => {
    cham('due');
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
  const coKin = useKin((s) => s.co) && Boolean(eff.time);
  const kinRieng = useKin((s) => s.moi) !== kin && coKin; // chỉ nói ra khi việc này khác cài đặt chung
  const doiKin = async () => {
    setKin(!kin);
    if (!kin && !(await xinKin())) useStore.getState().say('Bật “Thông báo toàn màn hình” cho Nhịp ở trang vừa mở nhé.');
  };
  /** Lựa chọn này nằm trên máy, ghi khi bấm lưu; chuỗi vừa tạo hay vừa tách thì ghi cho cả chuỗi mới. */
  const luuKin = (id: string, chuoiCu: ReadonlySet<string>) => {
    const { data } = useStore.getState();
    const ma = [id, data.tasks.find((t) => t.id === id)?.repeatSeriesId, ...(data.taskSeries ?? []).map((s) => s.id).filter((s) => !chuoiCu.has(s))].filter((m): m is string => Boolean(m));
    if (ma.some((m) => laKin(m) !== kin)) datKinViec(ma, kin);
  };
  const chuoiNay = () => new Set((useStore.getState().data.taskSeries ?? []).map((s) => s.id));
  const remindChoices = [...new Set([...REMIND_CHOICES, ...(draft.remind !== '' ? [Number(draft.remind)] : [])])].sort((a, b) => a - b);
  const remindItems = [{ key: 'def', label: 'Mặc định' }, ...remindChoices.map((m) => ({ key: String(m), label: fmtRemind(m) }))];
  // luôn có dòng này: đổi lựa chọn mà nó biến mất thì các nút bên dưới nhảy lên, dễ bấm hụt
  const truoc = draft.remind === '' ? notify.leadMinutes : Number(draft.remind);
  const batDauLuc = eff.time ? parseClock(eff.time) : null;
  const lucNhac = batDauLuc === null ? null : batDauLuc - truoc;
  const theoCaiDat = draft.remind === '' ? 'Theo Cài đặt: ' : '';
  const cauNhac =
    lucNhac === null
      ? `${theoCaiDat || 'Sẽ '}${truoc === 0 ? 'nhắc đúng giờ' : `nhắc trước ${fmtDuration(truoc)}`}.`
      : `${theoCaiDat ? `${theoCaiDat}nhắc` : 'Sẽ nhắc'} lúc ${fmtClock((lucNhac + 2880) % 1440)}${lucNhac < 0 ? ' hôm trước' : ''}.`;
  const remindHint = [
    cauNhac,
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
        chiO(el);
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
    const chuoiCu = chuoiNay();
    saveTaskEdit(current.id, patch, future ? `${baseMsg} cho buổi này và các buổi sau` : baseMsg, currentInSeries ? current.repeatSeriesId : undefined, future ? 'future' : 'one', rep);
    luuKin(current.id, chuoiCu);
    editProps.onSaved?.();
    onClose();
  };

  const saveCreate = () => {
    if (nhieu) {
      const list = dong.map((l) => parseQuickAdd(l, { today: td, labels, now }));
      if (!addManyParsed(list, td).added) return;
      discard.current = true;
      thaXuongHo(vatRef.current);
      onClose();
      return;
    }
    let labelId = eff.labelId;
    if (!tay.lab && !doc?.labelId && doc?.newLabel) {
      // #nhãn chưa có: tạo luôn như ô ghi nhanh
      const name = doc.newLabel.charAt(0).toUpperCase() + doc.newLabel.slice(1);
      labelId = labels.find((l) => fold(l.name) === fold(name))?.id ?? useStore.getState().addLabel(name, LABEL_SWATCHES[labels.length % LABEL_SWATCHES.length]);
    }
    const date = eff.date || undefined;
    // lưu đúng giờ nút đang ghi: gõ "13h27" trong tên thì là 13:27, không làm tròn ngầm
    const clock = date && eff.time ? snapTimeText(eff.time, parseClock(eff.time) ?? undefined) : null;
    const start = clock ? parseClock(clock) ?? undefined : undefined;
    const dueTimeClock = eff.due && eff.dueTime ? snapTimeText(eff.dueTime) : null;
    const repeat = effectiveRepeat && date ? (effectiveRepeat.monthDay !== undefined ? { ...effectiveRepeat, monthDay: dayOfMonth(date) } : effectiveRepeat) : undefined;
    const note = eff.note.trim();
    const subtasks = eff.subtasks.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim() }));
    const links = eff.links.filter((l) => l.url.trim());
    const remind = eff.remind !== '' ? validRemind(Number(eff.remind)) : undefined;
    const created: NewTask = {
      title: eff.title.trim(),
      labelId,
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
    const chuoiCu = chuoiNay();
    const id = addTaskFromForm(created);
    luuKin(id, chuoiCu);
    createProps?.onCreated?.(created, id);
    thaXuongHo(vatRef.current);
    onClose();
  };

  const submit = () => {
    if (nhieu) {
      saveCreate();
      return;
    }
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
      luuKin(task.id, chuoiNay());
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
  const tenNgay = !eff.date ? '' : eff.date === td ? 'hôm nay' : eff.date === addDays(td, 1) ? 'mai' : fmtDateShort(eff.date);
  const nutThem = nhieu
    ? `Thêm ${dong.length} việc`
    : placeErrors || dateInvalid
      ? 'Thêm việc'
      : !eff.date
        ? draft.later ? 'Thêm vào Để sau' : 'Thêm vào Hộp việc'
        : `Thêm vào ${eff.time ? `${eff.time} ` : ''}${tenNgay}`;
  const primary = !edit ? nutThem : schedule ? 'Lưu vào Lịch' : 'Lưu thay đổi';
  const series = inActiveSeries ? taskSeries?.find((s) => s.id === task.repeatSeriesId) : undefined;
  const showLater = !inActiveSeries && !schedule && !eff.date && when === 'later';
  const batDau = editProps ? null : raw.trim() ? Math.min(1, 0.2 + raw.trim().length / 40 + (eff.date ? 0.2 : 0)) : 0;
  useCaoEm(bodyRef);
  // câu gõ vừa được hiểu thêm một phần: vật trên mép nghiêng nhẹ; giờ đổi thì số trượt vào
  useKhiDoi(edit || nhieu || !doc ? 0 : phanDaHieu(raw, doc.title).filter((p) => p.hieu).length, (moi, cu) => moi > cu && rungVat(vatRef.current));
  useKhiDoi(draft.time, (moi, cu) => {
    if (document.activeElement !== startRef.current) chuyen(startRef.current, [{ transform: `translateY(${moi > cu ? 12 : -12}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240 });
  });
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

      {!edit ? (
        <div className="tf-ten">
          <CauViec
            value={raw}
            title={nhieu ? '' : doc ? doc.title : raw}
            nhieu={nhieu}
            taRef={titleRef}
            maxLength={nhieu ? 6000 : TITLE_MAX}
            placeholder="Ôn từ vựng mai 8h 30 phút"
            invalid={Boolean(titleError)}
            describedBy={titleError ? `${uid}-title` : undefined}
            onChange={docCau}
            onKeyDown={(e) => {
              if (isRealEnter(e) && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          {errP('title', titleError)}
          {nhieu && <p className="tf-note">Mỗi dòng một việc.</p>}
        </div>
      ) : (
        <div className="tf-ten">
          <CauViec
            value={draft.title}
            taRef={titleRef}
            maxLength={TITLE_MAX}
            placeholder="Tên việc"
            invalid={Boolean(titleError)}
            describedBy={titleError ? `${uid}-title` : undefined}
            onChange={(v) => set('title', v.replace(/\s*[\r\n]+\s*/g, ' '))}
            onKeyDown={(e) => {
              if (isRealEnter(e) && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          {errP('title', titleError)}
        </div>
      )}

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

      {!nhieu && <>
      <div className="tf-khi">
        <HangNgay
          td={td}
          date={when === 'later' || dateInvalid ? '' : (eff.date as IsoDate)}
          khac={when === 'date'}
          chuaXep={!schedule && !inActiveSeries}
          soViec={(d) => chiem(d).length}
          onPick={pickNgay}
        />
        {when === 'date' && (
          <div className="tf-khac">
            {!camUng && <input
              ref={dateRef}
              className="u-input tf-date"
              inputMode="numeric"
              aria-label="Ngày làm (ngày/tháng/năm)"
              placeholder={dmy(addDays(td, 7))}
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
            />}
            {errP('date', dateError)}
            {moLich && (
              <LichThang
                thang={thang}
                td={td}
                date={dateInvalid ? '' : (eff.date as IsoDate)}
                onThang={setThang}
                onPick={(d) => {
                  onDateText(dmy(d));
                  setMoLich(false);
                }}
              />
            )}
          </div>
        )}
        {when !== 'later' && Boolean(draft.date) && !(mobile && moLich) && (
          <div className="tf-gio">
            <div className="gi">
              <div className={'og' + (timeError || clashes.length ? ' tg' : '')}>
                <button type="button" aria-label="Sớm hơn 15 phút" onClick={() => buocGio(-1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 12h12" />
                  </svg>
                </button>
                {camUng ? (
                  <NutGio
                    ref={startRef as unknown as React.RefObject<HTMLButtonElement | null>}
                    label="Giờ bắt đầu"
                    value={draft.time}
                    goiY={tuGio(eff.date || td)}
                    invalid={Boolean(timeError)}
                    describedBy={timeError ? `${uid}-time` : undefined}
                    onPick={(v) => {
                      cham('time');
                      set('time', v);
                    }}
                  />
                ) : <input
                  ref={startRef}
                  inputMode="numeric"
                  aria-label="Giờ bắt đầu"
                  placeholder="--:--"
                  value={draft.time}
                  autoComplete="off"
                  aria-invalid={timeError ? true : undefined}
                  aria-describedby={timeError ? `${uid}-time` : undefined}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    cham('time');
                    set('time', e.currentTarget.value);
                  }}
                  onBlur={(e) => {
                    const snapped = snapTimeText(looseClock(e.currentTarget.value), task.start);
                    if (snapped && snapped !== draft.time) set('time', snapped);
                  }}
                  onKeyDown={(e) => {
                    if (isRealEnter(e)) {
                      e.preventDefault();
                      submit();
                    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      buocGio(e.key === 'ArrowUp' ? 1 : -1);
                    }
                  }}
                />}
                <button type="button" aria-label="Muộn hơn 15 phút" onClick={() => buocGio(1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 6v12M6 12h12" />
                  </svg>
                </button>
              </div>
              <div className="toi">
                {startMinute !== null && camUng && (
                  <span className="cham">
                    tới
                    <NutGio label="Giờ kết thúc" value={endText.replace(/^–\s*/, '')} tu={startMinute} onPick={(v) => {
                      const m = v === '24:00' ? 1440 : parseClock(v);
                      if (m === null || m <= startMinute) return;
                      cham('dur', 'time');
                      set('duration', String(m - startMinute));
                    }} />
                  </span>
                )}
                {startMinute !== null && !camUng && (
                  <label>
                    tới
                    <input
                      inputMode="numeric"
                      aria-label="Giờ kết thúc"
                      placeholder="20:30"
                      value={endValue}
                      autoComplete="off"
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => onEndText(e.currentTarget.value)}
                      onBlur={() => setEndEdit(null)}
                      onKeyDown={(e) => {
                        if (isRealEnter(e)) {
                          e.preventDefault();
                          submit();
                        }
                      }}
                    />
                  </label>
                )}
                {quaGio && !clashes.length && (
                  <span className="tr" role="status">
                    Giờ này đã qua
                  </span>
                )}
                {clashes.length > 0 && (
                  <span className="tr" role="status">
                    Trùng {clashes[0].title}
                    {clashes.length > 1 ? ` và ${clashes.length - 1} việc khác` : ''}
                  </span>
                )}
              </div>
            </div>
            {errP('time', timeError)}
            {mobile && !gioTrong.length && (
              <div className="trong">
                {!eff.done && eff.date >= td && <span>{eff.date === td ? 'Hôm nay hết giờ trống' : 'Ngày này kín giờ'}</span>}
                {!eff.done && eff.date === td && (
                  <button type="button" onClick={() => pickNgay(addDays(td, 1))}>
                    Để sang mai
                  </button>
                )}
              </div>
            )}
            {gioTrong.length > 0 && (
              <div className="trong" role="group" aria-label="Giờ trống">
                <span aria-hidden="true">Giờ trống</span>
                {gioTrong.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={m === startMinute}
                    onClick={() => {
                      cham('time');
                      set('time', fmtClock(m));
                    }}
                  >
                    {fmtClock(m)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {result.warnings.map((w) => (
          <p key={w} className="tf-warnline" role="status">
            {w}
          </p>
        ))}
      </div>

      <FormGroup label="Thời lượng">
        <div className="tf-durrow">
          <ChoiceRow label="Thời lượng" items={(durKey === 'other' ? DURS.filter((d) => d.key !== 'other') : DURS).map((d) => (hep ? { ...d, label: d.label.replace(' phút', 'p') } : d))} value={durKey} onPick={pickDur} />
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
                  cham('dur');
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
        <LabelSwatches labels={labels} value={draft.labelId} onChange={(id) => {
          cham('lab');
          set('labelId', id);
        }} />
      </FormGroup>

      <DetailsFold open={open} onToggle={() => {
        setOpen((v) => !v);
        // máy tính: bảng tự cao lên vừa đủ, chỉ cuộn khi màn thấp không chứa hết
        if (!open) cuonToiPhan(() => bodyRef.current?.querySelector(window.innerWidth > 900 ? '.tf-morebox' : '.tf-more'), window.innerWidth > 900 ? 'nearest' : 'start');
      }} summary={summary} empty="Hạn, nhắc, lặp lại, ghi chú">
        {row('due', 'Hạn chót', dueDate ? `${fmtDateShort(dueDate)}${eff.dueTime ? ' ' + eff.dueTime : ''}` : 'Không', Boolean(dueDate), <>
        <FormGroup label="Hạn chót" optional>
          <ChoiceRow label="Hạn chót" items={DUES} value={duePick === 'none' ? null : duePick} onPick={pickDue} />
          {duePick === 'date' && (
            <>
              {camUng ? <DateInput className="u-input" aria-label="Hạn chót" min={td} value={dueText ? parseDmy(dueText) ?? '' : ''} placeholder="Chọn ngày" onChange={(v) => onDueText(v ? dmy(v as IsoDate) : '')} /> : <input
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
              />}
              {errP('due', !dueTextOk ? 'Nhập ngày dạng 20/12/2026' : result.errors.due)}
            </>
          )}
          {dueDate && <p className="tf-to">→ {fmtDateShort(dueDate)}{duePick === 'date' && dueDate.slice(0, 4) === td.slice(0, 4) ? ` ${dueDate.slice(0, 4)}` : ''}</p>}
          {duePick !== 'none' && (
            <>
              <div className="tf-time">
                {camUng ? <NutGio label="Giờ hạn" placeholder="Chọn giờ" value={draft.dueTime} goiY={17 * 60} xoa="Bỏ giờ" invalid={Boolean(result.errors.dueTime)} onPick={(v) => set('dueTime', v)} /> : <input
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
                />}
                <span className="tf-end">không bắt buộc</span>
              </div>
              {errP('dueTime', result.errors.dueTime)}
            </>
          )}
        </FormGroup>

        </>)}
        {row('remind', 'Nhắc', (draft.remind === '' ? 'Mặc định' : fmtRemind(Number(draft.remind))) + (kinRieng ? (kin ? ', sáng màn hình' : ', không sáng màn hình') : ''), draft.remind !== '' || kinRieng, <>
        <FormGroup label="Nhắc" tag="trước giờ bắt đầu" hint={remindHint}>
          <ChoiceRow label="Nhắc" items={remindItems} value={draft.remind === '' ? 'def' : draft.remind} onPick={(k) => {
            cham('remind');
            set('remind', k === 'def' ? '' : k);
          }} />
        </FormGroup>
        {coKin && (
          <div className="tf-kin">
            <span><b>Nhắc kín màn hình</b><small>Màn hình tự sáng lúc nhắc, kể cả khi máy đang khóa.</small></span>
            <button type="button" role="switch" aria-checked={kin} aria-label="Nhắc kín màn hình" className={`nsw${kin ? ' on' : ''}`} onClick={() => void doiKin()}><i /></button>
          </div>
        )}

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
                  onChange={(v) => {
                    cham('repeat');
                    setNewRepeat(v);
                  }}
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
          <ChoiceRow label="Gấp" items={URGENT} value={draft.urgent ? '1' : '0'} onPick={(k) => {
            cham('urgent');
            setDraft((d) => ({ ...d, urgent: k === '1', ...(k === '1' ? { later: false } : {}) }));
          }} />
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
      </>}
    </form>
  );

  const thieuTen = !nhieu && Boolean(result.errors.title);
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
      <Button onClick={submit} aria-disabled={thieuTen || undefined}>
        {thieuTen ? 'Đặt tên trước' : primary}
      </Button>
      {edit && (
        <button type="button" className="tf-tx soft" onClick={cancel}>
          Hủy
        </button>
      )}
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
      className={'tf-sheet' + (slot ? ' tf-cal' : '') + ' tf-new'}
      onClose={dongTam}
      onCloseButton={cancel}
      initialFocus={edit && mobile ? bodyRef : titleRef}
      footer={footer}
      tren={<VatForm qua={batDau ?? 1} vatRef={vatRef} />}
    >
      <div ref={bodyRef} className="tf-wrap" tabIndex={-1}>
        {body}
      </div>
    </Sheet>
  );
}
