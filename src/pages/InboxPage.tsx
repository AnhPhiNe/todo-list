import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BatchSchedulePreview } from '../components/BatchSchedulePreview';
import { Icon } from '../components/Icon';
import { TaskEditor } from '../components/TaskEditor';
import { PageHeader } from '../components/PageHeader';
import { autoPlan } from '../lib/autoplan';
import { askAgent } from '../lib/agentActions';
import { currentGoogleBusy } from '../lib/googleCalendar';
import { dropPatch, type Column } from '../lib/board';
import { dueInfo, dueIsSoon } from '../lib/due';
import { unscheduledTasks } from '../lib/agentViews';
import { flyToToday, useFreshKeys } from '../lib/feedback';
import { parseQuickAdd, quickTaskSchedule, type QuickAddRepeat } from '../lib/quickadd';
import { remindChip } from '../lib/reminders';
import { repeatSummary } from '../store/repeat';
import { bestSlot, ceil15, earliestStart, freeSlots, type Slot } from '../lib/schedule';
import { isRealEnter } from '../lib/keys';
import { addDays, diffDays, fmtClock, fmtDateShort, fmtDuration, nowMinutes, today } from '../lib/time';
import { useClock } from '../lib/useClock';
import { LABEL_SWATCHES as SWATCHES, useStore } from '../store/store';
import { useAssistant } from '../store/assistant';
import type { Label, Task } from '../store/types';
import { InboxBoard } from './InboxBoard';
import { SCHEDULE_LABEL } from '../lib/labels';
import { InboxCards, type CardAction } from './InboxCards';
import './hop-viec.css';

const DRY_DAYS = 7;
const DAY_END = 1320;

function fmtRepeatChip(r: QuickAddRepeat): string {
  return repeatSummary(r);
}

function fmtDateChip(date: string, td: string): string {
  if (date === td) return 'Hôm nay';
  if (date === addDays(td, 1)) return 'Ngày mai';
  return fmtDateShort(date, td);
}

type Pop = { kind: 'sched' | 'label' | 'newlabel' | 'manage'; id: string | null; x: number; y: number } | null;
type Mode = 'a' | 'b' | 'c';

export function InboxPage() {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const patchTask = useStore((s) => s.patchTask);
  const patchTasks = useStore((s) => s.patchTasks);
  const removeTask = useStore((s) => s.removeTask);
  const placeTask = useStore((s) => s.placeTask);
  const { today: td, now } = useClock();
  const addQuickTask = useStore((s) => s.addQuickTask);
  const navigate = useNavigate();

  const [sp, setSp] = useSearchParams();
  const plantToday = sp.get('n') === 'today';
  const mode: Mode = sp.get('y') === 'b' ? 'b' : sp.get('y') === 'c' ? 'c' : 'a';
  const setMode = (m: Mode) =>
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev);
        if (m === 'a') n.delete('y');
        else n.set('y', m);
        return n;
      },
      { replace: true },
    );
  const [cardsTotal, setCardsTotal] = useState(0);
  const [cardCounts, setCardCounts] = useState({ today: 0, later: 0, sched: 0, gone: 0 });
  const [text, setText] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [labelFilter, setLabelFilter] = useState<string | null>(null);
  const [nudgeOff, setNudgeOff] = useState(false);
  const [pop, setPop] = useState<Pop>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const labels = data.labels;
  const labelOf = (id: string): Label => labels.find((l) => l.id === id) ?? labels[labels.length - 1];
  const age = (t: Task) => diffDays(td, t.createdAt);

  const inbox = useMemo(() => data.tasks.filter((t) => t.status === 'inbox'), [data.tasks]);
  // việc đã gắn ngày mà chưa có giờ: cũng là "chưa xếp giờ" (như khay ở Lịch và số Trợ lý đọc), nên Hộp việc hiện chung
  const dated = useMemo(() => unscheduledTasks(data.tasks).filter((t) => t.status === 'scheduled'), [data.tasks]);
  const unscheduledTotal = inbox.length + dated.length;
  const laterCount = useMemo(() => data.tasks.filter((t) => t.status === 'later').length, [data.tasks]);
  const freshIds = useFreshKeys(inbox.map((t) => t.id));
  const visible = labelFilter ? inbox.filter((t) => t.labelId === labelFilter) : inbox;
  const fresh = visible.filter((t) => age(t) < DRY_DAYS);
  const dry = visible.filter((t) => age(t) >= DRY_DAYS);
  const ordered = [...fresh, ...dry];
  const datedVisible = labelFilter ? dated.filter((t) => t.labelId === labelFilter) : dated;
  const shorts = fresh.filter((t) => t.duration <= 15);

  useEffect(() => {
    if (mode === 'b') {
      setCardsTotal(inbox.length);
      setCardCounts({ today: 0, later: 0, sched: 0, gone: 0 });
    }
    // chỉ đặt lại khi vào chế độ Từng việc
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // mở từ nút "Thêm việc" ở Hôm nay (?n=1) hoặc chọn việc từ Hỏi Nhịp (?sel=...)
  useEffect(() => {
    if (sp.get('n')) inputRef.current?.focus();
    const pickId = sp.get('sel');
    if (pickId && useStore.getState().data.tasks.some((t) => t.id === pickId && t.status === 'inbox')) {
      setLabelFilter(null);
      setSel(pickId);
    }
    // theo dõi sp để điều hướng từ Ctrl K khi đang đứng sẵn ở Hộp việc cũng chọn đúng việc
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  useEffect(() => {
    if (labelFilter && !labels.some((l) => l.id === labelFilter)) setLabelFilter(null);
  }, [labels, labelFilter]);

  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, { today: td, now, labels }) : null), [text, td, now, labels]);
  const quickScheduleIssue = parsed ? quickTaskSchedule(parsed, plantToday && !parsed.date && !parsed.repeat ? td : undefined).issue : undefined;

  // chọn việc đầu tiên khi mở trang hoặc khi việc đang chọn không còn
  useEffect(() => {
    if (sel && !inbox.some((t) => t.id === sel) && !dated.some((t) => t.id === sel)) setSel(ordered[0]?.id ?? null);
  }, [inbox, dated, sel, ordered]);

  const scheduledToday = data.tasks.filter((t) => t.date === td && t.start !== undefined && t.status !== 'inbox');
  const slotFrom = Math.max(ceil15(now + 5), 480);
  const slots = freeSlots(
    scheduledToday.map((t) => ({ start: t.start as number, duration: t.duration })),
    slotFrom,
    DAY_END,
  );

  /** Các khối đã có giờ trong một ngày (để tránh xếp trùng). */
  const blocksOn = (date: string) =>
    data.tasks.filter((t) => t.date === date && t.start !== undefined && t.status !== 'inbox').map((t) => ({ start: t.start as number, duration: t.duration }));

  /** Việc gấp thì lấy khoảng trống sớm nhất; việc thường thì lấy khoảng vừa khít nhất. */
  const smartSlot = (t: Task): Slot | null =>
    t.urgent || t.due === td ? (slots.find((x) => x.end - x.start >= t.duration) ?? null) : bestSlot(slots, t.duration);

  /** Kế hoạch xếp các việc ngắn vào khoảng trống hôm nay, mỗi việc một chỗ không trùng. */
  const shortPlan = (() => {
    const blocks = scheduledToday.map((t) => ({ start: t.start as number, duration: t.duration }));
    const out: Array<{ id: string; title: string; start: number; duration: number }> = [];
    for (const t of shorts) {
      const at = earliestStart(blocks, slotFrom, t.duration);
      if (at === null) continue;
      blocks.push({ start: at, duration: t.duration + 5 });
      out.push({ id: t.id, title: t.title, start: at, duration: t.duration });
    }
    return out;
  })();

  /* ---------- hành động ---------- */
  const leavingRef = useRef<string | null>(null);
  const leaveTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (leaveTimer.current !== null) clearTimeout(leaveTimer.current);
    },
    [],
  );
  const leave = (id: string, fn: () => void) => {
    if (leavingRef.current) return;
    leavingRef.current = id;
    setLeaving(id);
    leaveTimer.current = window.setTimeout(() => {
      leavingRef.current = null;
      leaveTimer.current = null;
      setLeaving(null);
      fn();
    }, 180);
  };
  const advanceSel = (id: string) => {
    const i = ordered.findIndex((t) => t.id === id);
    setSel(ordered[i + 1]?.id ?? ordered[i - 1]?.id ?? null);
  };
  const toToday = (t: Task) => {
    // hạt sáng bay từ dòng (hoặc thẻ đang bay đi) về biểu tượng Hôm nay
    flyToToday(document.querySelector(`.pg-inbox [data-id="${t.id}"], .pg-inbox .tc.top`));
    advanceSel(t.id);
    patchTask(t.id, { status: 'scheduled', date: td }, `Đã đưa “${t.title}” vào Hôm nay`);
  };
  const toLater = (t: Task) => {
    advanceSel(t.id);
    patchTask(t.id, { status: 'later' }, `Đã để “${t.title}” lại sau`);
  };
  const drop = (t: Task) => {
    advanceSel(t.id);
    removeTask(t.id);
  };
  const schedule = (t: Task, date: string, start: number) => {
    if (date === td) flyToToday(document.querySelector(`.pg-inbox [data-id="${t.id}"]`));
    advanceSel(t.id);
    const when = date === td ? fmtClock(start) : date === addDays(td, 1) ? `mai ${fmtClock(start)}` : `${date.slice(8)}/${date.slice(5, 7)} ${fmtClock(start)}`;
    patchTask(t.id, { status: 'scheduled', date, start }, `Đã xếp “${t.title}”: ${when}`);
  };

  const addFromInput = () => {
    if (!parsed || !parsed.title || quickScheduleIssue) return;
    const scheduledInText = Boolean(parsed.date || parsed.repeat);
    const id = addQuickTask(parsed, plantToday && !scheduledInText ? td : undefined);
    if (!id) return;
    if (plantToday) {
      navigate('/hom-nay', { replace: true });
      return;
    }
    setText('');
    if (!scheduledInText) {
      setSel(id);
      setFreshId(id);
      setLabelFilter(null);
      setTimeout(() => setFreshId(null), 1300);
    }
  };

  /* ---------- phím tắt ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !el ||
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.isContentEditable ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        Boolean(document.querySelector('[aria-modal="true"]')) ||
        useAssistant.getState().panelOpen
      )
        return;
      const k = e.key.toLowerCase();
      const cur = ordered.find((t) => t.id === sel);
      if (pop) {
        // menu đang mở: phím 1-4 chọn nhanh giờ, Esc đóng
        if (k === 'escape') {
          e.preventDefault();
          setPop(null);
        } else if (pop.kind === 'sched' && /^[1-4]$/.test(k)) {
          const t = data.tasks.find((x) => x.id === pop.id);
          const o = t && schedOptions(t)[+k - 1];
          if (t && o) {
            e.preventDefault();
            setPop(null);
            leave(t.id, () => schedule(t, o.date, o.start));
          }
        }
        return;
      }
      const i = ordered.findIndex((t) => t.id === sel);
      if (k === 'n') {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (k === 'z') {
        useStore.getState().undo();
      } else if (mode !== 'a') {
        return;
      } else if (k === 'j' || k === 'arrowdown') {
        e.preventDefault();
        setSel(ordered[Math.min(ordered.length - 1, i + 1)]?.id ?? null);
      } else if (k === 'k' || k === 'arrowup') {
        e.preventDefault();
        setSel(ordered[Math.max(0, i - 1)]?.id ?? null);
      } else if (cur && k === 't') toToday(cur);
      else if (cur && k === 'e') {
        e.preventDefault();
        setPop(null);
        setEditId(cur.id);
      } else if (cur && k === 's') toLater(cur);
      else if (cur && k === 'x') drop(cur);
      else if (cur && k === 'l') {
        const btn = document.querySelector<HTMLElement>('.pg-inbox .row.sel [data-act="sched"]');
        if (btn) openSched(cur.id, btn);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.pop, [data-act="sched"], .lb, .seed, #lnew, #lman')) setPop(null);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  useEffect(() => {
    document.querySelector('.pg-inbox .row.sel')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const openSched = (id: string, anchor: HTMLElement) => {
    const r = anchor.getBoundingClientRect();
    setPop({ kind: 'sched', id, x: Math.min(innerWidth - 286, r.right - 270), y: r.bottom + 8 > innerHeight - 300 ? r.top - 270 : r.bottom + 8 });
  };
  const openLabel = (id: string, anchor: HTMLElement) => {
    const r = anchor.getBoundingClientRect();
    setPop({ kind: 'label', id, x: Math.max(10, Math.min(innerWidth - 286, r.left)), y: r.bottom + 8 > innerHeight - 330 ? Math.max(10, r.top - 300) : r.bottom + 8 });
  };

  /* ---------- dòng thời gian hôm nay ---------- */
  const TLS = Math.max(420, Math.min(1200, Math.floor((now - 30) / 60) * 60));
  const TLE = 1320;
  const pos = (m: number) => `${(((m - TLS) / (TLE - TLS)) * 100).toFixed(2)}%`;
  const selTask = sel ? (inbox.find((t) => t.id === sel) ?? dated.find((t) => t.id === sel)) : undefined;
  const fits = selTask ? slots.filter((s) => s.end - s.start >= selTask.duration) : [];
  const best = selTask ? smartSlot(selTask) : null;
  const freeTotal = slots.reduce((a, s) => a + s.end - s.start, 0);
  const hoursLines: number[] = [];
  for (let h = Math.ceil(TLS / 60); h <= 22; h++) hoursLines.push(h);
  const placeIn = (t: Task, s: Slot) => {
    if (t.duration > s.end - s.start) {
      useStore.getState().say(`Việc này cần ${fmtDuration(t.duration)}, khoảng trống chỉ ${fmtDuration(s.end - s.start)}`);
      return;
    }
    schedule(t, td, s.start);
  };

  /* ---------- đề xuất giờ ---------- */
  const schedOptions = (t: Task) => {
    const opts: Array<{ label: string; hint: string; date: string; start: number; smart?: boolean }> = [];
    // việc đã hẹn một ngày sau hôm nay: gợi ý giờ trống của chính ngày đó trước
    const own = t.date && t.date > td ? t.date : null;
    if (own) {
      const s0 = earliestStart(blocksOn(own), 540, t.duration);
      if (s0 !== null) opts.push({ label: `${fmtDateShort(own, td)} · ${fmtClock(s0)}`, hint: 'ngày đã hẹn', date: own, start: s0, smart: true });
    }
    const fit = slots.filter((s) => s.end - s.start >= t.duration);
    const b = smartSlot(t);
    if (b) opts.push({ label: `Hôm nay · ${fmtClock(b.start)}`, hint: `trống ${fmtDuration(b.end - b.start)}`, date: td, start: b.start, smart: true });
    const other = fit.find((s) => s !== b);
    if (other) opts.push({ label: `Hôm nay · ${fmtClock(other.start)}`, hint: `trống ${fmtDuration(other.end - other.start)}`, date: td, start: other.start });
    for (const [n, name] of [[1, 'Ngày mai'], [2, 'Ngày kia']] as const) {
      const date = addDays(td, n);
      if (date === own) continue;
      const s0 = earliestStart(blocksOn(date), 540, t.duration);
      if (s0 !== null) opts.push({ label: `${name} · ${fmtClock(s0)}`, hint: '', date, start: s0 });
    }
    return opts.slice(0, 4);
  };

  const counts = (id: string | null) => {
    const all = [...inbox, ...dated];
    return id ? all.filter((t) => t.labelId === id).length : all.length;
  };

  /** Dòng gọn cho việc đã có ngày mà chưa có giờ: xếp giờ, sửa, để sau. */
  const datedRow = (t: Task) => {
    const lb = labelOf(t.labelId);
    const late = !!t.date && t.date < td;
    const when = !t.date ? '' : t.date === td ? 'Hôm nay' : fmtDateShort(t.date, td);
    return (
      <div
        key={t.id}
        className={'row dated' + (t.id === sel ? ' sel' : '') + (t.id === leaving ? ' out' : '')}
        data-id={t.id}
        style={{ ['--c' as string]: lb.color }}
        draggable
        onClick={() => setSel(t.id)}
        onDragStart={(e) => {
          // như dòng Hộp việc: kéo vào giờ trống ở dòng thời gian Hôm nay
          e.dataTransfer.setData('text/plain', t.id);
          e.dataTransfer.effectAllowed = 'move';
          setSel(t.id);
        }}
        aria-label={[t.title, when, late ? 'đã qua ngày' : '', fmtDuration(t.duration)].filter(Boolean).join(', ')}
      >
        <span className="seed" aria-hidden="true">
          <i className="sdot" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="nm" onDoubleClick={() => { setPop(null); setEditId(t.id); }} title="Bấm đúp để sửa">
            {t.title}
            {t.urgent && <span className="gap">Gấp</span>}
          </div>
          <div className="mt">
            <span className={late ? 'due0' : ''}>{when}</span>
            <em className="sp">·</em>
            {fmtDuration(t.duration)}
          </div>
        </div>
        <div className="age" />
        <div className="ra on">
          <button type="button" className="t1" data-act="sched" aria-label={`Xếp giờ cho “${t.title}”`} onClick={(e) => { e.stopPropagation(); openSched(t.id, e.currentTarget); }}>
            Xếp giờ
          </button>
          <button type="button" className="ed" aria-label={`Sửa “${t.title}”`} onClick={(e) => { e.stopPropagation(); setPop(null); setEditId(t.id); }}>
            Sửa
          </button>
          <button type="button" aria-label="Để sau" onClick={(e) => { e.stopPropagation(); leave(t.id, () => patchTask(t.id, { status: 'later', date: undefined }, `Đã để “${t.title}” lại sau`)); }}>
            <Icon name="later" size={16} />
            Để sau
          </button>
        </div>
      </div>
    );
  };

  const rowFor = (t: Task) => {
    const lb = labelOf(t.labelId);
    const dry_ = age(t) >= DRY_DAYS;
    const di = dueInfo(t.due, t.dueTime, td);
    // hạn chót chỉ hiện trên dòng khi ≤ 3 ngày hoặc đã trễ; xa hơn nằm trong tooltip và tên đọc cho trình đọc màn hình
    const soon = dueIsSoon(t.due, td);
    return (
      <div
        key={t.id}
        aria-label={[t.title, t.urgent ? 'gấp' : '', lb.name, fmtDuration(t.duration), di?.text].filter(Boolean).join(', ')}
        className={'row' + (dry_ ? ' dry' : '') + (t.id === sel ? ' sel' : '') + (t.id === freshId || freshIds.has(t.id) ? ' new' : '') + (t.id === leaving ? ' out' : '')}
        draggable
        data-id={t.id}
        style={{ ['--c' as string]: dry_ ? '#9C8466' : lb.color }}
        role="option"
        tabIndex={t.id === sel ? 0 : -1}
        aria-selected={t.id === sel}
        onClick={() => setSel(t.id)}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', t.id);
          e.dataTransfer.effectAllowed = 'move';
          setSel(t.id);
        }}
      >
        <span
          className="seed"
          aria-hidden="true" /* bàn phím và trình đọc màn hình dùng nút nhãn .lb bên dưới */
          title={`${lb.name} · bấm để đổi nhãn hoặc kéo để xếp lịch`}
          onClick={(e) => {
            e.stopPropagation();
            openLabel(t.id, e.currentTarget);
          }}
        >
          <svg className="grip" viewBox="0 0 8 14" aria-hidden="true">
            <circle cx="2" cy="2.5" r="1.15" fill="currentColor" />
            <circle cx="6" cy="2.5" r="1.15" fill="currentColor" />
            <circle cx="2" cy="7" r="1.15" fill="currentColor" />
            <circle cx="6" cy="7" r="1.15" fill="currentColor" />
            <circle cx="2" cy="11.5" r="1.15" fill="currentColor" />
            <circle cx="6" cy="11.5" r="1.15" fill="currentColor" />
          </svg>
          <i className="sdot" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="nm" onDoubleClick={() => { setPop(null); setSel(t.id); setEditId(t.id); }} title="Bấm đúp để sửa">
            {t.title}
            {t.urgent && <span className="gap">Gấp</span>}
          </div>
          <div className="mt" title={[lb.name, fmtDuration(t.duration), di?.text].filter(Boolean).join(' · ')}>
            {/* chấm nhãn đã có ở lề trái; nút đổi nhãn ở đây chỉ hiện khi đi bằng bàn phím */}
            <button
              type="button"
              className="lb"
              aria-label={`Nhãn ${lb.name}, đổi nhãn`}
              onClick={(e) => {
                e.stopPropagation();
                openLabel(t.id, e.currentTarget);
              }}
            >
              <i style={{ background: lb.color }} />
            </button>
            {fmtDuration(t.duration)}
            {di && soon && (
              <>
                <em className="sp">·</em>
                <span className={di.level}>{di.text}</span>
              </>
            )}
          </div>
        </div>
        <div className="age" title={dry_ ? `Nằm trong Hộp việc ${age(t)} ngày chưa đụng tới` : undefined}>{dry_ ? `nằm ${age(t)} ngày` : ''}</div>
        <div className="ra">
          <button type="button" className="t1" data-tip="Đưa vào Hôm nay (T)" onClick={(e) => { e.stopPropagation(); leave(t.id, () => toToday(t)); }}>
            Làm hôm nay
          </button>
          <button type="button" className="ed" data-tip="Sửa việc (E)" aria-label={`Sửa “${t.title}”`} onClick={(e) => { e.stopPropagation(); setPop(null); setSel(t.id); setEditId(t.id); }}>
            Sửa
          </button>
          <button type="button" data-act="sched" data-tip="Lên lịch (L)" aria-label="Lên lịch" onClick={(e) => { e.stopPropagation(); openSched(t.id, e.currentTarget); }}>
            <Icon name="cal" size={16} />
          </button>
          <button type="button" data-tip="Để sau (S)" aria-label="Để sau" onClick={(e) => { e.stopPropagation(); leave(t.id, () => toLater(t)); }}>
            <Icon name="later" size={16} />
            Để sau
          </button>
          <button type="button" className="x" data-tip="Xóa (X)" aria-label="Xóa" onClick={(e) => { e.stopPropagation(); leave(t.id, () => drop(t)); }}>
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>
    );
  };

  const cardHint = (t: Task): string => {
    const days = age(t);
    if (days >= DRY_DAYS) return `Nằm đây ${days} ngày rồi. Không còn cần thì bỏ đi cũng được.`;
    const fit = smartSlot(t);
    if (t.duration <= 15 && fit) return `Chỉ ${fmtDuration(t.duration)}. Làm luôn trong khoảng trống ${fmtClock(fit.start)} là gọn.`;
    if (t.urgent && t.due === td) return fit ? `Gấp, hạn hôm nay. Khung ${fmtClock(fit.start)} – ${fmtClock(fit.end)} đang trống.` : 'Gấp, hạn hôm nay nhưng không còn chỗ trống. Thử sáng mai.';
    const di = dueInfo(t.due, t.dueTime, td);
    if (di) return `${di.text.charAt(0).toUpperCase()}${di.text.slice(1)}. Nên xếp trước đó một ngày.`;
    const tomorrow = earliestStart(blocksOn(addDays(td, 1)), 540, t.duration);
    return tomorrow !== null ? `Việc cần tập trung. Sáng mai ${fmtClock(tomorrow)} còn trống.` : 'Hôm nay và ngày mai đã kín, thử để sau.';
  };
  const cardAct = (t: Task, a: CardAction) => {
    setCardCounts((c) => ({ ...c, [a]: c[a] + 1 }));
    if (a === 'today') toToday(t);
    else if (a === 'later') toLater(t);
    else if (a === 'gone') drop(t);
    else {
      const o = schedOptions(t)[0];
      if (!o) {
        useStore.getState().say('Ba ngày tới đã kín lịch, thử để sau hoặc xếp trên Lịch nhé.');
        return;
      }
      schedule(t, o.date, o.start);
    }
  };

  const popTask = pop?.id ? data.tasks.find((t) => t.id === pop.id) : undefined;

  return (
    <div className={'pg-inbox m' + mode} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Hộp việc" sub={unscheduledTotal ? `${unscheduledTotal} việc chưa xếp giờ` : 'trống trơn'}>
        <div className="seg" role="tablist" aria-label="Cách xem">
          {(
            [
              ['a', 'Danh sách'],
              ['b', 'Từng việc'],
              ['c', 'Bảng'],
            ] as const
          ).map(([m, label]) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="b ai"
          disabled={!unscheduledTotal}
          onClick={() => {
            // xếp nhanh bằng thuật toán có sẵn: chạy ngay, không cần mạng; dùng khi Trợ lý không trả lời được
            const quickPlan = () => {
              // đọc dữ liệu mới nhất lúc bấm, không dùng bản chụp lúc mở khung Trợ lý
              const fresh = useStore.getState().data.tasks;
              const pending = fresh.filter((t) => t.status === 'inbox');
              if (!pending.length) {
                useStore.getState().say('Hộp việc đã trống rồi.');
                return;
              }
              const plan = autoPlan(pending, fresh, { today: today(), now: nowMinutes(), busy: currentGoogleBusy() });
              change(`Nhịp đã xếp: ${plan.today} hôm nay, ${plan.tomorrow} ngày mai, ${plan.later} để sau`, (d) => ({
                ...d,
                tasks: d.tasks.map((t) => (plan.patches.has(t.id) ? { ...t, ...plan.patches.get(t.id) } : t)),
              }));
              setSel(null);
            };
            askAgent('Xếp các việc chưa xếp giờ vào giờ trống mấy ngày tới giúp mình', {
              fallback: { label: 'Xếp nhanh (không cần Trợ lý)', run: quickPlan },
            });
          }}
        >
          <Icon name="firefly" />
          {SCHEDULE_LABEL}
        </button>
      </PageHeader>

      <div className="cap">
        <label className="cbox">
          <Icon name="plus" size={20} style={{ color: 'var(--tx2)' }} />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (isRealEnter(e)) {
                e.preventDefault();
                addFromInput();
              } else if (e.key === 'Escape') {
                setText('');
                inputRef.current?.blur();
              }
            }}
            autoComplete="off"
            aria-label={plantToday ? 'Gieo một việc hôm nay' : 'Thêm việc mới'}
            aria-invalid={quickScheduleIssue ? true : undefined}
            aria-describedby={quickScheduleIssue ? 'inbox-time-issue' : undefined}
            placeholder={plantToday ? 'Gieo một việc hôm nay… ví dụ: Ôn đề 30p' : 'Thêm việc… ví dụ: nộp báo cáo thứ 6 lúc 9h #công-việc'}
          />
          <kbd>N</kbd>
        </label>
        <div className="cchips" aria-live="polite">
          {parsed &&
            (parsed.repeat ||
              parsed.date ||
              parsed.start !== undefined ||
              parsed.due ||
              parsed.dueTime !== undefined ||
              parsed.duration ||
              parsed.labelId ||
              parsed.newLabel ||
              parsed.remindBefore !== undefined ||
              parsed.urgent) && (
              <>
                <span className="tip">Nhịp hiểu là</span>
                {parsed.repeat && (
                  <span className="chip rep">
                    <Icon name="repeat" size={13} />
                    {fmtRepeatChip(parsed.repeat)}
                  </span>
                )}
                {(parsed.date || parsed.start !== undefined) && (
                  <span className="chip sched">
                    <Icon name={parsed.start !== undefined ? 'clock' : 'cal'} size={13} />
                    {parsed.start !== undefined
                      ? `Hẹn ${fmtDateChip(parsed.date ?? td, td)} · ${fmtClock(parsed.start)}`
                      : parsed.date === td || parsed.date === addDays(td, 1)
                        ? fmtDateChip(parsed.date, td)
                        : `Ngày ${fmtDateChip(parsed.date!, td)}`}
                  </span>
                )}
                {(parsed.due || parsed.dueTime !== undefined) && (
                  <span className="chip due">
                    <Icon name="cal" size={13} />
                    Hạn {fmtDateChip(parsed.due ?? td, td)}
                    {parsed.dueTime !== undefined ? ` · ${fmtClock(parsed.dueTime)}` : ''}
                  </span>
                )}
                {parsed.duration && (
                  <span className="chip">
                    <Icon name="hg" size={13} />
                    {fmtDuration(parsed.duration)}
                  </span>
                )}
                {parsed.remindBefore !== undefined && (
                  <span className="chip" title="Cần bật Thông báo trong Cài đặt">
                    <Icon name="bell" size={13} />
                    {remindChip(parsed.remindBefore)}
                  </span>
                )}
                {parsed.labelId && (
                  <span className={'chip' + (parsed.guessed ? ' g' : '')}>
                    <i className="dot" style={{ background: labelOf(parsed.labelId).color }} />
                    {labelOf(parsed.labelId).name}
                    {parsed.guessed ? ' · Nhịp đoán' : ''}
                  </span>
                )}
                {!parsed.labelId && parsed.newLabel && <span className="chip">Nhãn mới: {parsed.newLabel}</span>}
                {parsed.urgent && (
                  <span className="chip pr">
                    <Icon name="flag" size={13} />
                    Gấp
                  </span>
                )}
                {!quickScheduleIssue && <span className="tip" style={{ marginLeft: 'auto' }}>
                  {parsed.repeat ? 'Enter để tạo việc lặp' : parsed.date ? 'Enter để xếp lịch' : 'Enter để thêm'}
                </span>}
              </>
            )}
        </div>
        {quickScheduleIssue && <p className="quick-add-error" id="inbox-time-issue" role="status">{quickScheduleIssue}</p>}
        <div className="lbar" role="group" aria-label="Lọc theo nhãn">
          <button type="button" className={'lc' + (!labelFilter ? ' on' : '')} onClick={() => setLabelFilter(null)}>
            Tất cả
          </button>
          {labels
            .filter((l) => counts(l.id) > 0 || labelFilter === l.id)
            .map((l) => (
              <button key={l.id} type="button" className={'lc' + (labelFilter === l.id ? ' on' : '')} aria-pressed={labelFilter === l.id} onClick={() => setLabelFilter(labelFilter === l.id ? null : l.id)}>
                <i style={{ background: l.color }} />
                {l.name} {counts(l.id) > 0 && <b>{counts(l.id)}</b>}
              </button>
            ))}
          <button
            type="button"
            className="lc add"
            id="lnew"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setPop({ kind: 'newlabel', id: null, x: r.left, y: r.bottom + 8 });
            }}
          >
            <Icon name="plus" size={13} />
            Nhãn
          </button>
          <button
            type="button"
            className="lc ghost push"
            id="lman"
            title="Đổi tên, đổi màu, xóa nhãn"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setPop({ kind: 'manage', id: null, x: Math.min(innerWidth - 346, r.left), y: r.bottom + 8 });
            }}
          >
            Quản lý
          </button>
          <Link className="lc ghost" to="/de-sau">Để sau{laterCount ? ` (${laterCount})` : ''}</Link>
          <Link className="lc ghost" to="/de-sau?tab=done">Đã xong</Link>
        </div>
      </div>

      <div className="body">
        {mode === 'b' && (
          <InboxCards
            tasks={ordered}
            today={td}
            labelOf={labelOf}
            total={cardsTotal}
            hint={cardHint}
            summary={`${cardCounts.today} việc vào Hôm nay, ${cardCounts.sched} đã lên lịch, ${cardCounts.later} để sau.`}
            onAct={(t, a) => cardAct(t, a)}
            onEdit={(id) => {
              setPop(null);
              setEditId(id);
            }}
          />
        )}
        {mode === 'c' && (
          <InboxBoard
            tasks={data.tasks}
            today={td}
            now={now}
            labelOf={labelOf}
            onMove={(t, to, before) => {
              const names: Record<Column, string> = { inbox: 'Hộp việc', today: 'Hôm nay', week: 'Tuần này', later: 'Để sau' };
              placeTask(t.id, dropPatch(t, to, td), before, `Đã chuyển “${t.title}” sang ${names[to]}`);
            }}
            onEdit={(id) => {
              setPop(null);
              setEditId(id);
            }}
          />
        )}
        {mode === 'a' && (
        <section className="mode ma" aria-label="Danh sách">
          <div className="list scroll" role="listbox" aria-label="Các việc trong hộp">
            {shortPlan.length >= 2 && !nudgeOff && !labelFilter && (
              <BatchSchedulePreview rows={shortPlan} onDismiss={() => setNudgeOff(true)} onConfirm={() => {
                const at = new Map(shortPlan.map((p) => [p.id, p.start]));
                change(`Đã xếp ${shortPlan.length} việc ngắn vào Hôm nay`, (d) => ({
                  ...d,
                  tasks: d.tasks.map((t) => at.has(t.id) ? { ...t, status: 'scheduled', date: td, start: at.get(t.id) } : t),
                }));
              }} />
            )}
            {datedVisible.length > 0 && (
              <>
                <div className="grp" title="Việc đã gắn vào một ngày nhưng chưa đặt giờ. Cũng hiện ở khay Chưa xếp giờ bên Lịch.">
                  Đã có ngày, chưa có giờ ({datedVisible.length})<i />
                </div>
                {datedVisible.map(datedRow)}
                {(fresh.length > 0 || dry.length > 0) && (
                  <div className="grp">
                    Chưa có ngày ({visible.length})<i />
                  </div>
                )}
              </>
            )}
            {fresh.map(rowFor)}
            {dry.length > 0 && (
              <>
                <div className="grp">
                  Nằm lâu chưa đụng ({dry.length})<i />
                  <button
                    type="button"
                    onClick={() => patchTasks(dry.map((t) => t.id), { status: 'later' }, `Đã chuyển ${dry.length} việc nằm lâu sang Để sau`)}
                  >
                    Chuyển cả {dry.length} sang Để sau
                  </button>
                </div>
                {dry.map(rowFor)}
              </>
            )}
            {!visible.length && !datedVisible.length && (
              <div className="zero">
                {labelFilter ? (
                  'Chưa có việc nào mang nhãn này.'
                ) : (
                  <>
                    <b>Hộp việc đang trống</b>Gõ ở trên để thêm việc đầu tiên.
                    <div style={{ marginTop: 16 }}>
                      <Link className="b w" to="/hom-nay">Về Hôm nay</Link>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <aside className="td" aria-label="Hôm nay">
            <h2>
              Hôm nay<span>còn {fmtDuration(freeTotal)} trống</span>
            </h2>
            <div className={'tl' + (selTask ? ' pick' : '')}>
              {hoursLines.map((h) => {
                const major = h % 2 === 0;
                return (
                  <div key={h} style={{ display: 'contents' }}>
                    <div className={'ln' + (major ? '' : ' sub')} style={{ top: pos(h * 60) }} />
                    {major && <span className="hr" style={{ top: pos(h * 60) }}>{h}:00</span>}
                  </div>
                );
              })}
              {selTask &&
                fits.map((s, i) => {
                  const isBest = s === best;
                  // Gợi ý AI chỉ cao đúng bằng thời lượng việc đang chọn để phần giờ trống còn lại giữ sự thoáng mắt
                  const previewDur = isBest ? Math.min(selTask.duration, s.end - s.start) : s.end - s.start;
                  return (
                    <div
                      key={s.start}
                      className={'fr' + (isBest ? ' best' : ' quiet') + (dragOver === i ? ' over' : '')}
                      style={{
                        top: `calc(${pos(s.start)} + 4px)`,
                        height: isBest
                          ? `max(30px, calc(${((previewDur / (TLE - TLS)) * 100).toFixed(2)}% - 6px))`
                          : `calc(${((previewDur / (TLE - TLS)) * 100).toFixed(2)}% - 10px)`,
                      }}
                      role="button"
                      tabIndex={0}
                      title={isBest ? `Gợi ý xếp “${selTask.title}” (${fmtDuration(selTask.duration)}) lúc ${fmtClock(s.start)}` : `Xếp vào khoảng trống ${fmtClock(s.start)} – ${fmtClock(s.end)}`}
                      onClick={() => placeIn(selTask, s)}
                      onKeyDown={(e) => e.key === 'Enter' && placeIn(selTask, s)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(i);
                      }}
                      onDragLeave={() => setDragOver(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(null);
                        const id = e.dataTransfer.getData('text/plain');
                        const t = inbox.find((x) => x.id === id) ?? dated.find((x) => x.id === id);
                        if (t) placeIn(t, s);
                      }}
                    >
                      <span className="fr-lb">{isBest ? '✦ Gợi ý xếp vào' : `+ Xếp vào · trống ${fmtDuration(s.end - s.start)}`}</span>
                      <span className="fr-tm">{fmtClock(s.start)}</span>
                    </div>
                  );
                })}
              {selTask && !fits.length && (
                <div className="nofit">Hôm nay không còn khoảng trống đủ {fmtDuration(selTask.duration)}. Thử xếp sang ngày mai.</div>
              )}
              {now >= TLS && now <= TLE && <div className="nw" style={{ top: pos(now) }} />}
              {scheduledToday
                .filter((t) => (t.start as number) + t.duration > TLS)
                .map((t) => {
                  const c = labelOf(t.labelId).color;
                  const s0 = Math.max(t.start as number, TLS);
                  const e0 = Math.min((t.start as number) + t.duration, TLE);
                  const dur = e0 - s0;
                  return (
                    <div
                      key={t.id}
                      className={'bk' + (t.status === 'done' || (t.start as number) + t.duration <= now ? ' done' : '') + (dur >= 60 ? ' tall' : '')}
                      style={{ top: pos(s0), height: `calc(${(((e0 - s0) / (TLE - TLS)) * 100).toFixed(2)}% - 2px)`, ['--c' as string]: c }}
                      title={`${t.title} · ${fmtClock(t.start as number)} – ${fmtClock((t.start as number) + t.duration)}`}
                    >
                      <span className="bnm">{t.title}</span>
                      <em className="btm">{fmtClock(t.start as number)}</em>
                    </div>
                  );
                })}
            </div>
          </aside>
        </section>
        )}
      </div>

      {editId && <TaskEditor key={editId} taskId={editId} variant="dialog" onClose={() => setEditId(null)} />}
      {pop &&
        createPortal(
          <div className="pg-inbox" style={{ display: 'contents' }}>
            <div className="pop show" role="menu" style={{ left: pop.x, top: pop.y }}>
              {pop.kind === 'sched' && popTask && (
                <>
                  <div className="pk">Giờ trống cho {fmtDuration(popTask.duration)}</div>
                  {schedOptions(popTask).map((o, i) => (
                    <button
                      key={o.label}
                      type="button"
                      onClick={() => {
                        setPop(null);
                        leave(popTask.id, () => schedule(popTask, o.date, o.start));
                      }}
                    >
                      <Icon name={o.smart ? 'spark' : 'clock'} size={15} />
                      {o.label}
                      <small className={o.smart ? 'ok' : ''}>{o.hint ? `${o.hint} · ${i + 1}` : `phím ${i + 1}`}</small>
                    </button>
                  ))}
                  <hr />
                  <Link className="pop-link" to="/lich" onClick={() => setPop(null)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', fontSize: 14, fontWeight: 600, color: 'inherit', textDecoration: 'none' }}>
                    <Icon name="cal" size={15} />
                    Mở Lịch để kéo thả
                  </Link>
                </>
              )}
              {pop.kind === 'label' && popTask && (
                <>
                  <div className="pk">Nhãn của việc này</div>
                  {labels.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => {
                        patchTask(popTask.id, { labelId: l.id }, `Đã đổi nhãn thành “${l.name}”`);
                        setPop(null);
                      }}
                    >
                      <i className="dot" style={{ background: l.color }} />
                      {l.name}
                      {popTask.labelId === l.id && <small>✓</small>}
                    </button>
                  ))}
                </>
              )}
              {pop.kind === 'newlabel' && <NewLabelForm onDone={() => setPop(null)} />}
              {pop.kind === 'manage' && <ManageLabels onNew={() => setPop({ kind: 'newlabel', id: null, x: pop.x, y: pop.y })} />}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function NewLabelForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(SWATCHES[0]);
  const addLabel = useStore((s) => s.addLabel);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const save = () => {
    const n = name.trim();
    if (!n) return;
    addLabel(n.charAt(0).toUpperCase() + n.slice(1), color);
    onDone();
  };
  return (
    <>
      <div className="pk">Nhãn mới</div>
      <input
        ref={ref}
        className="nlin"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (isRealEnter(e)) save();
          if (e.key === 'Escape') onDone();
        }}
        placeholder="Tên nhãn, ví dụ: Đọc sách"
        autoComplete="off"
      />
      <div className="sws">
        {SWATCHES.map((c) => (
          <button key={c} type="button" className={'sw' + (c === color ? ' on' : '')} style={{ background: c }} aria-label="Màu" onClick={() => setColor(c)} />
        ))}
      </div>
      <button type="button" className="b w sm" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} onClick={save}>
        Tạo nhãn
      </button>
    </>
  );
}

const LABEL_COLORS = ['#7CE3B0', '#FFB45C', '#9EC2FF', '#FF9AC6', '#C9B6FF', '#FF8A8A', '#6FD3E0', '#E6D26F', '#B5E36B'];

function ManageLabels({ onNew }: { onNew: () => void }) {
  const labels = useStore((s) => s.data.labels);
  const tasks = useStore((s) => s.data.tasks);
  const updateLabel = useStore((s) => s.updateLabel);
  const removeLabel = useStore((s) => s.removeLabel);
  return (
    <div className="manage">
      <div className="pk">Quản lý nhãn</div>
      {labels.map((l) => {
        const n = tasks.filter((t) => t.labelId === l.id && t.status !== 'done').length;
        return (
          <div className="lrow" key={l.id}>
            <button
              type="button"
              className="cc"
              style={{ background: l.color }}
              title="Đổi màu"
              aria-label={`Đổi màu nhãn ${l.name}`}
              onClick={() => updateLabel(l.id, { color: LABEL_COLORS[(LABEL_COLORS.indexOf(l.color) + 1) % LABEL_COLORS.length] })}
            />
            <input
              key={`${l.id}-${l.name}`}
              className="nlin rn"
              defaultValue={l.name}
              aria-label="Tên nhãn"
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (!v) e.target.value = l.name;
                else if (v !== l.name) updateLabel(l.id, { name: v });
              }}
              onKeyDown={(e) => isRealEnter(e) && (e.target as HTMLInputElement).blur()}
            />
            <span className="lnum" title="Số việc mang nhãn này">{n}</span>
            {l.core ? (
              <span className="lock" title="Nhãn gốc: đổi tên, đổi màu được, không xóa">gốc</span>
            ) : (
              <button type="button" className="ldel" title="Xóa nhãn" aria-label={`Xóa nhãn ${l.name}`} onClick={() => removeLabel(l.id)}>
                <Icon name="trash" size={15} />
              </button>
            )}
          </div>
        );
      })}
      <hr />
      <button type="button" onClick={onNew}>
        <Icon name="plus" size={15} />
        Nhãn mới…
      </button>
      <div className="mnote">Bấm chấm màu để đổi màu. Xóa một nhãn thì việc của nó chuyển về “Cá nhân”.</div>
    </div>
  );
}
