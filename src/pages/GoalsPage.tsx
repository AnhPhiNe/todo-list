import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { GoalBloom } from '../components/GoalBloom';
import { Icon } from '../components/Icon';
import { GoalDuePicker } from '../components/GoalDuePicker';
import { useDialogFocus } from '../components/useDialogFocus';
import {
  activeGoalCount,
  addMonthsKeepDay,
  currentMilestone,
  goalTaskCounts,
  goalTaskDone,
  goalTaskWhen,
  indexTasks,
  MAX_HOURS_PER_WEEK,
  milestoneDone,
  nextTask,
  pace,
  progress,
  stageDueTag,
  validateGoalForm,
} from '../lib/goals';
import { DEFAULT_GOAL_HOURS, defaultGoalLabel, exampleLabelId, GOAL_EXAMPLES, goalExtrasSummary, hasGoalExtras, type GoalExample } from '../lib/goalForm';
import { isRealEnter } from '../lib/keys';
import { addDays, diffDays, fmtClock, fmtDate, fmtDateWords, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import {
  acceptSuggestion,
  addFirstGoalTask,
  addGoalTask,
  addMilestone,
  createGoal,
  deleteGoal,
  deleteGoalTask,
  deleteMilestone,
  moveMilestone,
  rejectSuggestion,
  scheduleGoalTask,
  toggleGoalDone,
  toggleGoalTask,
  unscheduleGoalTask,
  updateGoal,
  updateGoalTask,
  updateMilestone,
} from '../store/goals';
import { useStore } from '../store/store';
import type { Goal, Label } from '../store/types';
import { GoalHabits } from './goals/GoalHabits';
import './goals.css';

const dm = (iso?: IsoDate) => (iso ? fmtDate(iso) : '');

function parseClockInput(hhmm: string): number | undefined {
  if (!hhmm) return undefined;
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : undefined;
}

interface SchedTarget {
  msId: string;
  gtId: string;
  title: string;
  date: IsoDate;
  start?: number;
  isLinked: boolean;
  anchorRect: DOMRect;
}

function TaskSchedulePop({
  goalId,
  target,
  td,
  onClose,
}: {
  goalId: string;
  target: SchedTarget;
  td: IsoDate;
  onClose: () => void;
}) {
  const [customDate, setCustomDate] = useState<IsoDate>(target.date);
  const [customTime, setCustomTime] = useState<string>(target.start !== undefined ? fmtClock(target.start) : '');
  const popRef = useRef<HTMLDivElement>(null);
  const tomorrow = addDays(td, 1);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  const popW = 264;
  const estH = target.isLinked ? 242 : 204;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(12, Math.min(vw - popW - 12, target.anchorRect.right - popW));
  const preferTop = target.anchorRect.bottom + 6;
  const top = preferTop + estH > vh - 12 ? Math.max(12, target.anchorRect.top - estH - 6) : preferTop;

  const pickQuick = (d: IsoDate) => {
    scheduleGoalTask(goalId, target.msId, target.gtId, d);
    onClose();
  };

  const submitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDate) return;
    scheduleGoalTask(goalId, target.msId, target.gtId, customDate, parseClockInput(customTime));
    onClose();
  };

  return createPortal(
    <div className="pg-goals" style={{ display: 'contents' }}>
      <div
        ref={popRef}
        className="spop"
        role="dialog"
        aria-label={`Xếp lịch cho ${target.title}`}
        style={{ top: Math.round(top), left: Math.round(left), width: popW }}
      >
        <div className="spop-hd">Xếp vào Lịch</div>
        <button type="button" className="spop-btn" onClick={() => pickQuick(td)}>
          <Icon name="sun" size={14} />
          <span>Làm hôm nay</span>
          <em>{fmtDate(td, td)}</em>
        </button>
        <button type="button" className="spop-btn" onClick={() => pickQuick(tomorrow)}>
          <Icon name="cal" size={14} />
          <span>Ngày mai</span>
          <em>{fmtDate(tomorrow, td)}</em>
        </button>
        <form className="spop-custom" onSubmit={submitCustom}>
          <div className="spop-fields">
            <input
              type="date"
              lang="vi"
              className="spop-in"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              aria-label="Chọn ngày làm"
            />
            <input
              type="time"
              className="spop-in spop-time"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              aria-label="Giờ bắt đầu (không bắt buộc)"
              title="Giờ bắt đầu (không bắt buộc)"
            />
          </div>
          <button type="submit" className="b w sm" disabled={!customDate}>
            Xếp lịch
          </button>
        </form>
        {target.isLinked && (
          <>
            <div className="spop-sep" aria-hidden="true" />
            <button
              type="button"
              className="spop-btn danger"
              onClick={() => {
                unscheduleGoalTask(goalId, target.msId, target.gtId);
                onClose();
              }}
            >
              <Icon name="x" size={14} />
              <span>Gỡ khỏi Lịch</span>
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Hạn so với hôm nay cho hạn chót mục tiêu: "còn 5 ngày", "hạn hôm nay", "trễ 3 ngày". */
function dueRel(due: IsoDate | undefined, td: IsoDate): { text: string; late: boolean } | null {
  if (!due) return null;
  const d = diffDays(due, td);
  if (d > 0) return { text: `còn ${d} ngày`, late: false };
  if (d === 0) return { text: 'hạn hôm nay', late: true };
  return { text: `trễ ${-d} ngày`, late: true };
}

function Pie({ p, color, onLight = false }: { p: number; color: string; onLight?: boolean }) {
  const r = 9.5;
  const c = 2 * Math.PI * r;
  return (
    <svg className="pie" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r={r} fill="none" stroke={onLight ? 'rgba(19,34,26,.16)' : 'rgba(255,255,255,.18)'} strokeWidth="2.8" />
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray={`${(c * p).toFixed(1)} ${c.toFixed(1)}`}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

/** Màu vòng tròn trên nền pill trắng: giữ cùng sắc thái nhưng đậm hơn để luôn rõ nét. */
function onLightStroke(hex: string): string {
  const map: Record<string, string> = {
    '#7CE3B0': '#1D8A5A',
    '#9EC2FF': '#2B5FB8',
    '#FFB45C': '#B56712',
    '#FF9AC6': '#B83D76',
    '#FFD27A': '#A67212',
    '#FF7A5C': '#C83E25',
  };
  return map[hex.toUpperCase()] ?? '#13221A';
}

interface SwitcherProps {
  goals: Goal[];
  activeGoal: Goal | undefined;
  tasksIdx: ReturnType<typeof indexTasks>;
  labelOf: (id: string) => Label;
  onSelect: (id: string) => void;
}

/** Thanh chọn mục tiêu 1 hàng tự vừa khít bề rộng (không cuộn ngang, không đè chữ); phần tràn và mục tiêu đã xong mở popover neo sát nút. */
function GoalSwitcher({ goals, activeGoal, tasksIdx, labelOf, onSelect }: SwitcherProps) {
  const act = useMemo(() => goals.filter((x) => !x.done), [goals]);
  const dn = useMemo(() => goals.filter((x) => x.done), [goals]);
  const barRef = useRef<HTMLElement>(null);
  const moreAnchorRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [fitCount, setFitCount] = useState<number>(act.length);
  const [popMenu, setPopMenu] = useState<'more' | 'done' | null>(null);
  const [morePopOffset, setMorePopOffset] = useState<number>(0);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const computeMoreOffset = () => {
    const bar = barRef.current;
    const anc = moreAnchorRef.current;
    if (!bar || !anc) {
      setMorePopOffset(0);
      return;
    }
    const barRect = bar.getBoundingClientRect();
    const ancRect = anc.getBoundingClientRect();
    const popW = Math.min(332, Math.max(240, barRect.width));
    // Giữ toàn bộ popover nằm gọn trong khung thanh chọn, không bao giờ bị cắt mép phải hoặc mép trái
    const rightOverflow = ancRect.left + popW - barRect.right;
    if (rightOverflow > 0) {
      const clamped = Math.max(barRect.left - ancRect.left, -rightOverflow);
      setMorePopOffset(Math.round(clamped));
    } else {
      setMorePopOffset(0);
    }
  };

  useEffect(() => {
    if (!popMenu) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.gl-anchor')) setPopMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopMenu(null);
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [popMenu]);

  useEffect(() => {
    if (popMenu === 'more') {
      computeMoreOffset();
      searchRef.current?.focus();
    }
  }, [popMenu, fitCount, goals.length]);

  useEffect(() => {
    const compute = () => {
      const bar = barRef.current;
      const meas = measureRef.current;
      if (!bar || !meas) {
        setFitCount(act.length);
        return;
      }
      const barW = bar.getBoundingClientRect().width;
      if (barW <= 0) {
        setFitCount(act.length);
        return;
      }
      const widths = Array.from(meas.children).map((el) => Math.ceil(el.getBoundingClientRect().width));
      if (widths.every((w) => w === 0)) {
        setFitCount(act.length);
        return;
      }
      const gap = 8;
      const doneReserve = dn.length > 0 ? 136 : 0;
      const moreReserve = 122;
      const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, widths.length - 1) * gap;
      if (totalW <= barW - doneReserve) {
        setFitCount(act.length);
        return;
      }
      const limit = barW - doneReserve - moreReserve - gap;
      let used = 0;
      let count = 0;
      for (let i = 0; i < widths.length; i++) {
        const add = (count > 0 ? gap : 0) + widths[i];
        if (used + add <= limit || count === 0) {
          used += add;
          count++;
        } else {
          break;
        }
      }
      setFitCount(count);
    };

    compute();
    const ro = typeof ResizeObserver !== 'undefined' && barRef.current ? new ResizeObserver(compute) : null;
    if (ro && barRef.current) ro.observe(barRef.current);
    return () => ro?.disconnect();
  }, [act, dn.length, activeGoal?.id]);

  if (goals.length <= 1) return null;

  const visAct = act.slice(0, fitCount);
  const overflowAct = act.slice(fitCount);
  const selInOverflow = !!activeGoal && !activeGoal.done && overflowAct.some((x) => x.id === activeGoal.id);
  const selInDone = !!activeGoal?.done;

  const renderPill = (x: Goal, measuring = false) => {
    const c = labelOf(x.labelId).color;
    const p = progress(x, tasksIdx);
    const cur = x.id === activeGoal?.id;
    const pct = Math.round(p * 100);
    return (
      <button
        key={x.id}
        type="button"
        tabIndex={measuring ? -1 : undefined}
        className={'go' + (cur ? ' sel' : '') + (x.done ? ' dn' : '')}
        style={{ ['--c' as string]: c }}
        aria-label={measuring ? undefined : `${x.title}, ${x.done ? 'đã xong' : pct + '%'}${x.due ? ', hạn ' + dm(x.due) : ''}`}
        aria-current={!measuring && cur ? 'true' : undefined}
        title={x.title}
        onClick={
          measuring
            ? undefined
            : () => {
                onSelect(x.id);
                setPopMenu(null);
              }
        }
      >
        <Pie p={p} color={cur ? onLightStroke(c) : c} onLight={cur} />
        <span className="nm">{x.title}</span>
        <span className="pp">{x.done ? <Icon name="check" size={13} /> : `${pct}%`}</span>
      </button>
    );
  };

  const renderPopover = (items: Goal[], align: 'left' | 'right', showSearch: boolean, overflowIds?: ReadonlySet<string>) => {
    const q = query.trim().toLowerCase();
    const filt = q ? items.filter((x) => x.title.toLowerCase().includes(q) || labelOf(x.labelId).name.toLowerCase().includes(q)) : items;
    const hiddenAct = overflowIds ? filt.filter((x) => !x.done && overflowIds.has(x.id)) : [];
    const shownAct = overflowIds ? filt.filter((x) => !x.done && !overflowIds.has(x.id)) : filt.filter((x) => !x.done);
    const fd = filt.filter((x) => x.done);
    const popRow = (x: Goal) => {
      const lab = labelOf(x.labelId);
      const p = progress(x, tasksIdx);
      const cur = x.id === activeGoal?.id;
      return (
        <button
          key={x.id}
          type="button"
          className={'gpop-row' + (cur ? ' sel' : '')}
          onClick={() => {
            onSelect(x.id);
            setPopMenu(null);
            setQuery('');
          }}
        >
          <Pie p={p} color={lab.color} />
          <span className="gpop-info">
            <span className="gpop-nm">{x.title}</span>
            <span className="gpop-sub">
              {lab.name}
              {x.done ? ' · Đã xong' : x.due ? ` · hạn ${dm(x.due)}` : ''}
            </span>
          </span>
          <span className="gpop-pct">{x.done ? <Icon name="check" size={13} /> : `${Math.round(p * 100)}%`}</span>
        </button>
      );
    };

    return (
      <div
        className={'gpop ' + (align === 'right' ? 'align-r' : 'align-l')}
        style={align === 'left' && morePopOffset !== 0 ? { left: morePopOffset } : undefined}
        role="menu"
        onClick={(e) => e.stopPropagation()}
      >
        {showSearch && (
          <label className="gpop-sr">
            <Icon name="search" size={14} />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm nhanh mục tiêu…"
              aria-label="Tìm nhanh mục tiêu"
              autoComplete="off"
            />
          </label>
        )}
        <div className="gpop-list">
          {hiddenAct.length > 0 && (
            <>
              <div className="gk">Chưa hiện trên thanh ({hiddenAct.length})</div>
              {hiddenAct.map(popRow)}
            </>
          )}
          {shownAct.length > 0 && (
            <>
              <div className="gk">{overflowIds && hiddenAct.length > 0 ? `Đang hiện (${shownAct.length})` : `Đang theo đuổi (${shownAct.length})`}</div>
              {shownAct.map(popRow)}
            </>
          )}
          {fd.length > 0 && (
            <>
              <div className="gk">Đã xong ({fd.length})</div>
              {fd.map(popRow)}
            </>
          )}
          {!hiddenAct.length && !shownAct.length && !fd.length && <div className="gpop-empty">Không có mục tiêu phù hợp.</div>}
        </div>
      </div>
    );
  };

  const overflowIdSet = new Set(overflowAct.map((x) => x.id));

  return (
    <>
      <nav ref={barRef} className="gl" aria-label="Danh sách mục tiêu">
        <div className="gl-row">
          {visAct.map((x) => renderPill(x))}
          {overflowAct.length > 0 && (
            <div ref={moreAnchorRef} className="gl-anchor">
              <button
                type="button"
                className={'gmore' + (selInOverflow ? ' accent' : '')}
                aria-expanded={popMenu === 'more'}
                onClick={(e) => {
                  e.stopPropagation();
                  setPopMenu((cur) => (cur === 'more' ? null : 'more'));
                  setQuery('');
                }}
              >
                <span>+{overflowAct.length} nữa</span>
                <Icon name="chevD" size={13} />
              </button>
              {popMenu === 'more' && renderPopover(goals, 'left', goals.length >= 6, overflowIdSet)}
            </div>
          )}
        </div>
        {dn.length > 0 && (
          <div className="gl-anchor">
            <button
              type="button"
              className={'gmore' + (selInDone ? ' accent' : ' quiet')}
              aria-expanded={popMenu === 'done'}
              onClick={(e) => {
                e.stopPropagation();
                setPopMenu((cur) => (cur === 'done' ? null : 'done'));
                setQuery('');
              }}
            >
              <Icon name="check" size={13} />
              <span>Đã xong ({dn.length})</span>
              <Icon name="chevD" size={13} />
            </button>
            {popMenu === 'done' && renderPopover(dn, 'right', false)}
          </div>
        )}
      </nav>
      <div ref={measureRef} className="gl-measure" aria-hidden="true">
        {act.map((x) => renderPill(x, true))}
      </div>
    </>
  );
}

export function GoalsPage() {
  const data = useStore((s) => s.data);
  const { today: td } = useClock();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const goals = data.goals;
  const tasksIdx = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const labelOf = (id: string): Label => data.labels.find((l) => l.id === id) ?? data.labels[data.labels.length - 1];

  const [openId, setOpenId] = useState<string | 'auto' | 'none'>('auto');
  const [form, setForm] = useState<{ editing: Goal | null } | null>(null);
  const [addingMs, setAddingMs] = useState(false);

  const selId = sp.get('g') ?? '';
  const g = goals.find((x) => x.id === selId) ?? goals.find((x) => !x.done) ?? goals[0];

  const setSel = (id: string) => {
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set('g', id);
        return n;
      },
      { replace: true },
    );
    setOpenId('auto');
    setAddingMs(false);
  };

  const openForm = (editing: Goal | null) => setForm({ editing });
  const closeForm = () => setForm(null);

  useEffect(() => {
    if (sp.get('new')) {
      openForm(null);
      setSp(
        (p) => {
          const n = new URLSearchParams(p);
          n.delete('new');
          return n;
        },
        { replace: true },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gId = g?.id;
  useEffect(() => {
    setOpenId('auto');
    setAddingMs(false);
  }, [gId]);

  useEffect(() => {
    let pendingNew = false;
    const isField = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !el || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isField(e.target) || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key.toLowerCase() === 'n' && !form && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) pendingNew = true;
      } else {
        pendingNew = false;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!pendingNew) return;
      if (e.key.toLowerCase() === 'n') {
        pendingNew = false;
        if (!form && !document.querySelector('[aria-modal="true"]')) openForm(null);
      }
    };
    const onBlur = () => {
      pendingNew = false;
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [form]);

  return (
    <div className="pg-goals" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Mục tiêu" sub={`${activeGoalCount(goals)} đang theo đuổi`}>
        <button className="b w" type="button" id="addG" title="Thêm mục tiêu (phím N)" onClick={() => openForm(null)}>
          <Icon name="plus" />
          Mục tiêu
        </button>
      </PageHeader>
      <div className="body">
        <GoalSwitcher goals={goals} activeGoal={g} tasksIdx={tasksIdx} labelOf={labelOf} onSelect={setSel} />
        <section className="dt" aria-label="Chi tiết mục tiêu">
          {!g ? (
            <div className="empty">
              <EmptyState
                art="goal"
                title="Chưa có mục tiêu nào"
                description="Đặt một đích đến dài hạn rồi chia thành từng chặng nhỏ để đi đều mỗi tuần."
                action={
                  <button className="b w" type="button" onClick={() => openForm(null)}>
                    Tạo mục tiêu <kbd>N</kbd>
                  </button>
                }
              />
            </div>
          ) : (
            <Detail
              key={g.id}
              g={g}
              td={td}
              labelOf={labelOf}
              tasksIdx={tasksIdx}
              openId={openId}
              setOpenId={setOpenId}
              addingMs={addingMs}
              setAddingMs={setAddingMs}
              onEdit={() => openForm(g)}
              onFocus={(title) => nav(`/tap-trung?task=${encodeURIComponent(title)}&min=25&p=${g.labelId}`)}
            />
          )}
        </section>
      </div>
      {form && (
        <GoalForm
          editing={form.editing}
          labels={data.labels}
          td={td}
          onClose={closeForm}
          onSaved={(id) => {
            closeForm();
            if (id) setSel(id);
          }}
        />
      )}
    </div>
  );
}

interface DetailProps {
  g: Goal;
  td: IsoDate;
  labelOf: (id: string) => Label;
  tasksIdx: ReturnType<typeof indexTasks>;
  openId: string | 'auto' | 'none';
  setOpenId: (id: string | 'auto' | 'none') => void;
  addingMs: boolean;
  setAddingMs: (v: boolean) => void;
  onEdit: () => void;
  onFocus: (title: string) => void;
}

function Detail({ g, td, labelOf, tasksIdx, openId, setOpenId, addingMs, setAddingMs, onEdit, onFocus }: DetailProps) {
  const lab = labelOf(g.labelId);
  const c = lab.color;
  const pc = pace(g, tasksIdx, td);
  const ci = currentMilestone(g, tasksIdx);
  const p = progress(g, tasksIdx);
  const nx = nextTask(g, tasksIdx);
  const counts = goalTaskCounts(g, tasksIdx);
  const multi = g.milestones.length > 1;
  const allStagesDone = g.milestones.length > 0 && counts.stagesDone === g.milestones.length;
  const goalRel = g.done ? null : dueRel(g.due, td);

  // Chặng mới
  const [msName, setMsName] = useState('');
  const [msDue, setMsDue] = useState<IsoDate | ''>('');
  // Việc đầu tiên khi chưa có chặng nào
  const [firstTask, setFirstTask] = useState('');
  // Đang sửa chặng inline
  const [editMsId, setEditMsId] = useState<string | null>(null);
  const [editMsTitle, setEditMsTitle] = useState('');
  const [editMsDue, setEditMsDue] = useState<IsoDate | ''>('');
  // Đang sửa việc nhỏ inline
  const [editTaskKey, setEditTaskKey] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  // Popover xếp lịch trực tiếp cho một việc của mục tiêu
  const [schedTarget, setSchedTarget] = useState<SchedTarget | null>(null);
  // Hiệu ứng nở hoa & đốm sáng nhẹ khi vừa đánh dấu hoàn thành mục tiêu
  const [bloomKey, setBloomKey] = useState(0);
  useEffect(() => {
    if (!bloomKey) return;
    const id = window.setTimeout(() => setBloomKey(0), 860);
    return () => window.clearTimeout(id);
  }, [bloomKey]);

  const handleToggleGoalDone = () => {
    const nowDone = toggleGoalDone(g.id);
    if (nowDone) setBloomKey((k) => k + 1);
  };

  const openSchedPop = (
    e: React.MouseEvent<HTMLElement>,
    msId: string,
    gt: Goal['milestones'][number]['tasks'][number],
    displayTitle: string,
  ) => {
    e.stopPropagation();
    if (schedTarget && schedTarget.msId === msId && schedTarget.gtId === gt.id) {
      setSchedTarget(null);
      return;
    }
    const linked = gt.taskId ? tasksIdx.get(gt.taskId) : undefined;
    const isLinked = Boolean(linked && linked.status !== 'done');
    setSchedTarget({
      msId,
      gtId: gt.id,
      title: displayTitle,
      date: linked?.date ?? td,
      start: linked?.start,
      isLinked,
      anchorRect: e.currentTarget.getBoundingClientRect(),
    });
  };

  const startEditMs = (ms: Goal['milestones'][number]) => {
    setEditMsId(ms.id);
    setEditMsTitle(ms.title);
    setEditMsDue(ms.due ?? '');
  };
  const saveEditMs = () => {
    if (!editMsId) return;
    if (editMsTitle.trim()) {
      updateMilestone(g.id, editMsId, { title: editMsTitle, due: editMsDue });
    }
    setEditMsId(null);
  };

  const startEditTask = (msId: string, gtId: string, curTitle: string) => {
    setEditTaskKey(`${msId}:${gtId}`);
    setEditTaskTitle(curTitle);
  };
  const saveEditTask = (msId: string, gtId: string) => {
    if (editTaskTitle.trim()) {
      updateGoalTask(g.id, msId, gtId, editTaskTitle);
    }
    setEditTaskKey(null);
  };

  const submitNewStage = () => {
    const id = addMilestone(g.id, msName, msDue || undefined);
    if (!id) return;
    setOpenId(id);
    setMsName('');
    setMsDue('');
    setAddingMs(false);
  };

  const items = g.milestones.map((m, i) => {
    const isDone = milestoneDone(m, tasksIdx);
    const realTasks = m.tasks.filter((t) => !t.suggested);
    const doneCount = realTasks.filter((t) => goalTaskDone(t, tasksIdx)).length;
    const isActiveStage = i === ci && !g.done;
    const isSimpleList = !multi && m.title === 'Các việc cần làm';
    const isCur = !multi ? true : openId === 'none' ? false : openId === 'auto' ? isActiveStage : openId === m.id;
    const pct = realTasks.length ? Math.round((doneCount / realTasks.length) * 100) : 0;
    const dueTag = !isDone ? stageDueTag(m.due, td) : null;
    const countLabel = !realTasks.length ? 'Chưa có việc' : `${doneCount}/${realTasks.length} việc`;
    const isEditingThis = editMsId === m.id;

    const toggleOpen = () => {
      if (!multi) return;
      setOpenId(isCur ? 'none' : m.id);
    };

    return (
      <li key={m.id} className={'rs' + (isDone ? ' is-done' : isActiveStage ? ' is-now' : ' is-later')}>
        <section className={'sx' + (isCur ? ' cur' : '') + (isSimpleList ? ' sx-simple' : '') + (isDone ? ' dn' : '') + (isActiveStage ? ' now' : '')}>
          {isEditingThis ? (
            <form
              className="ms-edit"
              onSubmit={(e) => {
                e.preventDefault();
                saveEditMs();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditMsId(null);
                }
              }}
            >
              <input
                className="ms-in"
                autoFocus
                value={editMsTitle}
                onChange={(e) => setEditMsTitle(e.target.value)}
                placeholder="Tên chặng"
                aria-label="Tên chặng"
              />
              <div className="ms-due-wrap">
                <label className="ms-due-in" title="Hạn riêng của chặng (không bắt buộc)">
                  <Icon name="cal" size={14} />
                  <input
                    type="date"
                    lang="vi"
                    aria-label="Hạn chặng"
                    value={editMsDue}
                    max={g.due}
                    onChange={(e) => setEditMsDue(e.target.value)}
                  />
                </label>
                {editMsDue && (
                  <button
                    type="button"
                    className="icb sm"
                    aria-label="Xóa hạn chặng"
                    title="Xóa hạn"
                    onClick={() => setEditMsDue('')}
                  >
                    <Icon name="x" size={13} />
                  </button>
                )}
              </div>
              <div className="ms-edit-acts">
                <button type="submit" className="b w sm" disabled={!editMsTitle.trim()}>
                  Lưu
                </button>
                <button type="button" className="b sm" onClick={() => setEditMsId(null)}>
                  Hủy
                </button>
              </div>
            </form>
          ) : isSimpleList ? (
            <div className="sh-simple">
              <b>Danh sách việc</b>
              <span className="sh-simple-cnt">{countLabel}</span>
            </div>
          ) : (
            <div className="sh-wrap">
              {multi ? (
                <button type="button" className="sh" aria-expanded={isCur} onClick={toggleOpen}>
                  <span className={'st-badge' + (isDone ? ' ok' : isActiveStage ? ' now' : '')} aria-hidden="true">
                    {isDone ? <Icon name="check" size={12} /> : i + 1}
                  </span>
                  <span className="sh-main">
                    <span className="sn">{m.title}</span>
                    <span className="smeta">
                      {isDone ? <span className="smeta-ok">Đã xong</span> : isActiveStage ? <span className="smeta-now">Đang làm</span> : <span>Sắp tới</span>}
                      <span>{countLabel}</span>
                      {dueTag && <span className={dueTag.tone !== 'plain' ? 'smeta-' + dueTag.tone : ''}>{dueTag.text}</span>}
                    </span>
                  </span>
                  {!isCur && isActiveStage && realTasks.length > 0 && (
                    <span className="sbar" aria-hidden="true">
                      <i style={{ width: `${pct}%` }} />
                    </span>
                  )}
                </button>
              ) : (
                <div className="sh sh-static">
                  <span className="sh-main">
                    <span className="sn">{m.title}</span>
                    <span className="smeta">
                      <span>{countLabel}</span>
                      {dueTag && <span className={dueTag.tone !== 'plain' ? 'smeta-' + dueTag.tone : ''}>{dueTag.text}</span>}
                    </span>
                  </span>
                </div>
              )}
              <div className="sh-tools">
                {!g.done && multi && (
                  <>
                    <button
                      type="button"
                      className="icb"
                      disabled={i === 0}
                      aria-label={`Đẩy chặng ${m.title} lên trên`}
                      title="Đẩy lên trước"
                      onClick={() => moveMilestone(g.id, m.id, -1)}
                    >
                      <Icon name="chevU" size={14} />
                    </button>
                    <button
                      type="button"
                      className="icb"
                      disabled={i === g.milestones.length - 1}
                      aria-label={`Đẩy chặng ${m.title} xuống dưới`}
                      title="Đẩy xuống sau"
                      onClick={() => moveMilestone(g.id, m.id, 1)}
                    >
                      <Icon name="chevD" size={14} />
                    </button>
                  </>
                )}
                {!g.done && (
                  <>
                    <button
                      type="button"
                      className="icb"
                      aria-label={`Sửa chặng ${m.title}`}
                      title="Sửa tên & hạn chặng"
                      onClick={() => startEditMs(m)}
                    >
                      <Icon name="pen" size={14} />
                    </button>
                    <button
                      type="button"
                      className="icb danger"
                      aria-label={`Xóa chặng ${m.title}`}
                      title="Xóa chặng"
                      onClick={() => deleteMilestone(g.id, m.id)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </>
                )}
                {multi && (
                  <button
                    type="button"
                    className="icb chev-btn"
                    aria-label={isCur ? `Thu gọn ${m.title}` : `Mở rộng ${m.title}`}
                    onClick={toggleOpen}
                  >
                    <Icon name="chevR" size={14} />
                  </button>
                )}
              </div>
            </div>
          )}

          {isCur && (
            <div className="tk">
              {m.tasks.map((t) => {
                const tDone = goalTaskDone(t, tasksIdx);
                const displayTitle = (t.taskId && tasksIdx.get(t.taskId)?.title) || t.title;
                if (t.suggested) {
                  return (
                    <div className="t ai" key={t.id}>
                      <span className="ai-dot" aria-hidden="true">
                        <Icon name="spark" size={13} />
                      </span>
                      <span className="t-txt">{t.title}</span>
                      <span className="aiq">
                        <button type="button" onClick={() => acceptSuggestion(g.id, m.id, t.id)}>
                          Nhận
                        </button>
                        <button type="button" onClick={() => rejectSuggestion(g.id, m.id, t.id)}>
                          Bỏ
                        </button>
                      </span>
                    </div>
                  );
                }

                const key = `${m.id}:${t.id}`;
                if (editTaskKey === key) {
                  return (
                    <form
                      key={t.id}
                      className="t-edit"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveEditTask(m.id, t.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditTaskKey(null);
                        }
                      }}
                    >
                      <input
                        className="ms-in"
                        autoFocus
                        value={editTaskTitle}
                        onChange={(e) => setEditTaskTitle(e.target.value)}
                        aria-label="Sửa tên việc"
                      />
                      <button type="submit" className="b w sm" disabled={!editTaskTitle.trim()}>
                        Lưu
                      </button>
                      <button type="button" className="b sm" onClick={() => setEditTaskKey(null)}>
                        Hủy
                      </button>
                    </form>
                  );
                }

                const when = nx?.task.id === t.id ? '' : goalTaskWhen(t, tasksIdx, td);
                return (
                  <div className={'t' + (tDone ? ' x' : '')} key={t.id}>
                    <button
                      type="button"
                      className="t-main"
                      role="checkbox"
                      aria-checked={tDone}
                      onClick={() => toggleGoalTask(g.id, m.id, t.id)}
                    >
                      <span className="cb" aria-hidden="true">
                        <Icon name="check" size={12} />
                      </span>
                      <span className="t-txt">{displayTitle}</span>
                    </button>
                    {when && !tDone && !g.done && (
                      <button
                        type="button"
                        className="sch sch-btn"
                        aria-label={`Đổi lịch việc ${displayTitle}`}
                        title="Đổi ngày hoặc gỡ khỏi Lịch"
                        onClick={(e) => openSchedPop(e, m.id, t, displayTitle)}
                      >
                        {when}
                      </button>
                    )}
                    {when && !tDone && g.done && <span className="sch">{when}</span>}
                    {!g.done && (
                      <span className="t-acts">
                        {!tDone && !when && (
                          <button
                            type="button"
                            className="icb sm"
                            aria-label={`Xếp lịch việc ${displayTitle}`}
                            title="Xếp vào Lịch để làm"
                            onClick={(e) => openSchedPop(e, m.id, t, displayTitle)}
                          >
                            <Icon name="cal" size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icb sm"
                          aria-label={`Sửa việc ${displayTitle}`}
                          title="Sửa tên việc"
                          onClick={() => startEditTask(m.id, t.id, displayTitle)}
                        >
                          <Icon name="pen" size={13} />
                        </button>
                        <button
                          type="button"
                          className="icb sm danger"
                          aria-label={`Xóa việc ${displayTitle}`}
                          title="Xóa việc"
                          onClick={() => deleteGoalTask(g.id, m.id, t.id)}
                        >
                          <Icon name="x" size={13} />
                        </button>
                      </span>
                    )}
                  </div>
                );
              })}

              {!g.done && (
                <label className="addt">
                  <Icon name="plus" size={15} />
                  <input
                    placeholder="Thêm việc…"
                    autoComplete="off"
                    onKeyDown={(e) => {
                      if (!isRealEnter(e)) return;
                      const el = e.currentTarget;
                      if (!el.value.trim()) return;
                      addGoalTask(g.id, m.id, el.value);
                      el.value = '';
                      setOpenId(m.id);
                    }}
                  />
                </label>
              )}
            </div>
          )}
        </section>
      </li>
    );
  });

  const nextStageTitle = nx ? g.milestones[nx.milestone]?.title : '';
  const nextTitle = nx ? (nx.task.taskId && tasksIdx.get(nx.task.taskId)?.title) || nx.task.title : '';
  const nextWhen = nx ? goalTaskWhen(nx.task, tasksIdx, td) : '';

  return (
    <div className="dt-view">
      <div className="hd" style={{ ['--c' as string]: c }}>
        <div className="hd-main">
          <div className="hd-top">
            <h2>
              <i className="dot" style={{ background: c }} aria-hidden="true" />
              {g.title}
            </h2>
            <span className="lab-tag">{lab.name}</span>
            {g.done && (
              <span className="hd-done-tag">
                <Icon name="check" size={12} />
                Đã hoàn thành
              </span>
            )}
          </div>
          {g.doneWhen && (
            <div className="hd-outcome">
              <Icon name="flag" size={14} />
              <span>
                Đích: <b>{g.doneWhen}</b>
              </span>
            </div>
          )}
          {g.why && (
            <p className="why" title="Lý do bắt đầu mục tiêu này">
              {g.why}
            </p>
          )}
        </div>
        <button className="b hd-edit" type="button" onClick={onEdit}>
          <Icon name="pen" size={14} />
          Sửa
        </button>
      </div>

      <div className="cols" style={{ ['--c' as string]: c }}>
        <div className="cmain">
          {nx && !g.done && (
            <div className="next">
              <button
                type="button"
                className="next-chk"
                aria-label={`Đánh dấu xong ${nextTitle}`}
                title="Đánh dấu xong ngay"
                onClick={() => toggleGoalTask(g.id, g.milestones[nx.milestone].id, nx.task.id)}
              >
                <Icon name="check" size={13} />
              </button>
              <div className="next-body">
                <div className="next-meta">
                  <span>Việc tiếp theo</span>
                  {multi && nextStageTitle && (
                    <span className="next-stage">
                      Chặng {nx.milestone + 1} · {nextStageTitle}
                    </span>
                  )}
                  {nextWhen && (
                    <button
                      type="button"
                      className="nw nw-btn"
                      title="Đổi ngày hoặc gỡ khỏi Lịch"
                      onClick={(e) => openSchedPop(e, g.milestones[nx.milestone].id, nx.task, nextTitle)}
                    >
                      {nextWhen}
                    </button>
                  )}
                </div>
                <strong>{nextTitle}</strong>
              </div>
              <button className="b w sm" type="button" onClick={() => onFocus(nextTitle)}>
                <Icon name="play" size={11} />
                Tập trung
              </button>
            </div>
          )}

          {allStagesDone && !g.done && (
            <div className="gdone" role="status">
              <div>
                <strong>Đã xong mọi việc</strong>
                <span>Mục tiêu đã đạt chưa? Đánh dấu hoàn thành để lưu dấu mốc.</span>
              </div>
              <button className="b w sm" type="button" onClick={handleToggleGoalDone}>
                <Icon name="check" size={14} />
                Hoàn thành mục tiêu
              </button>
            </div>
          )}

          <div className="stg">
            {g.milestones.length === 0 ? (
              g.done ? (
                <div className="gdone" role="status">
                  <div>
                    <strong>Mục tiêu đã hoàn thành</strong>
                    <span>Muốn bổ sung việc hoặc chỉnh sửa lại, bạn có thể mở lại bất cứ lúc nào.</span>
                  </div>
                  <button className="b sm" type="button" onClick={handleToggleGoalDone}>
                    <Icon name="later" size={14} />
                    Mở lại
                  </button>
                </div>
              ) : (
                <section className="sx cur sx-simple">
                  <div className="sh-simple">
                    <b>Danh sách việc</b>
                    {!addingMs && (
                      <button type="button" className="sh-simple-act" onClick={() => setAddingMs(true)}>
                        <Icon name="layers" size={13} />
                        Chia theo chặng
                      </button>
                    )}
                  </div>
                  <form
                    className="addt addt-first"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const id = addFirstGoalTask(g.id, firstTask);
                      if (id) {
                        setFirstTask('');
                        setOpenId(id);
                      }
                    }}
                  >
                    <Icon name="plus" size={15} />
                    <input
                      value={firstTask}
                      onChange={(e) => setFirstTask(e.target.value)}
                      placeholder="Thêm việc đầu tiên, nhấn Enter…"
                      aria-label="Thêm việc đầu tiên"
                      autoComplete="off"
                    />
                    {firstTask.trim() && (
                      <button type="submit" className="b w sm">
                        Thêm
                      </button>
                    )}
                  </form>
                </section>
              )
            ) : (
              <>
                {multi && (
                  <div className="rd-hd">
                    <b>Các chặng</b>
                    <span>
                      Đã xong {counts.stagesDone}/{counts.stageTotal} chặng
                    </span>
                  </div>
                )}
                <ol className={'rd' + (multi ? '' : ' single')}>{items}</ol>
              </>
            )}

            {!g.done &&
              (addingMs ? (
                <form
                  className="addms-box"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitNewStage();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setMsName('');
                      setMsDue('');
                      setAddingMs(false);
                    }
                  }}
                >
                  <div className="addms-row">
                    <input
                      className="ms-in"
                      autoFocus
                      value={msName}
                      placeholder="Tên chặng mới, vd: Luyện 5 đề ETS đầu tiên"
                      aria-label="Tên chặng mới"
                      autoComplete="off"
                      onChange={(e) => setMsName(e.target.value)}
                    />
                    <div className="ms-due-wrap">
                      <label className="ms-due-in" title="Hạn riêng của chặng (không bắt buộc)">
                        <Icon name="cal" size={14} />
                        <input
                          type="date"
                          lang="vi"
                          aria-label="Hạn chặng mới"
                          value={msDue}
                          min={td}
                          max={g.due}
                          onChange={(e) => setMsDue(e.target.value)}
                        />
                      </label>
                      {msDue && (
                        <button
                          type="button"
                          className="icb sm"
                          aria-label="Xóa hạn chặng mới"
                          title="Xóa hạn"
                          onClick={() => setMsDue('')}
                        >
                          <Icon name="x" size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="addms-acts">
                    <button type="submit" className="b w sm" disabled={!msName.trim()}>
                      Thêm chặng
                    </button>
                    <button
                      type="button"
                      className="b sm"
                      onClick={() => {
                        setMsName('');
                        setMsDue('');
                        setAddingMs(false);
                      }}
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              ) : (
                g.milestones.length > 0 && (
                  <button className="addm" type="button" onClick={() => setAddingMs(true)}>
                    <Icon name="plus" size={15} />
                    {multi ? 'Thêm chặng' : 'Chia thành nhiều chặng'}
                  </button>
                )
              ))}
          </div>
        </div>

        <aside className="cprops">
          <div className="p p-sum">
            {bloomKey > 0 && <GoalBloom key={bloomKey} color={c} />}
            {counts.taskTotal > 0 || g.done ? (
              <div className="prog-box">
                <div className="prog-lbl pfact-lbl">
                  <Icon name="goal" size={14} />
                  <span>Tiến độ</span>
                </div>
                <div className="prog-top">
                  <b>{g.done ? 100 : Math.round(p * 100)}%</b>
                  <span className={'pace-pill ' + (g.done ? 'ok' : pc.tone === 'ok' ? 'pace' : pc.tone)} title="So tiến độ việc thật với thời gian từ lúc bắt đầu đến hạn chót">
                    {pc.text}
                  </span>
                </div>
                <div
                  className="pbar"
                  role="progressbar"
                  aria-label="Tiến độ mục tiêu"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={g.done ? 100 : Math.round(p * 100)}
                >
                  <i
                    style={{
                      width: `${g.done ? 100 : Math.round(p * 100)}%`,
                      background:
                        g.done || Math.round(p * 100) >= 100
                          ? 'linear-gradient(90deg, #7CE3B0, #9BF0C6)'
                          : 'linear-gradient(90deg, rgba(158, 194, 255, 0.85), #9EC2FF)',
                    }}
                  />
                </div>
                {counts.taskTotal > 0 && (
                  <span className="psub">
                    Xong {counts.taskDone}/{counts.taskTotal} việc
                    {multi ? ` · ${counts.stagesDone}/${counts.stageTotal} chặng` : ''}
                  </span>
                )}
              </div>
            ) : (
              <div className="pfact-row pfact-idle">
                <span className="pfact-lbl">
                  <Icon name="goal" size={14} />
                  Tiến độ
                </span>
                <em>Chưa có việc</em>
              </div>
            )}

            <dl className={'pfacts' + (counts.taskTotal > 0 || g.done ? ' has-prog' : '')}>
              {g.due && (
                <div className="pfact-row">
                  <dt className="pfact-lbl">
                    <Icon name="cal" size={14} />
                    Hạn chót
                  </dt>
                  <dd>
                    <b>{dm(g.due)}</b>
                    {goalRel && <span className={'due-rel' + (goalRel.late ? ' late' : '')}>· {goalRel.text}</span>}
                  </dd>
                </div>
              )}
              <div className="pfact-row">
                <dt className="pfact-lbl">
                  <Icon name="clock" size={14} />
                  Mỗi tuần
                </dt>
                <dd>
                  <b>{g.hours ?? DEFAULT_GOAL_HOURS} giờ</b>
                </dd>
              </div>
            </dl>
          </div>

          <GoalHabits goal={g} td={td} />

          {(g.done || !allStagesDone) && (
            <div className="p p-end">
              {g.done ? (
                <button className="done-btn reopen" type="button" onClick={handleToggleGoalDone}>
                  <Icon name="later" size={14} />
                  Mở lại mục tiêu
                </button>
              ) : (
                <button className="done-btn" type="button" onClick={handleToggleGoalDone}>
                  <Icon name="check" size={14} />
                  Đánh dấu hoàn thành
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
      {schedTarget && <TaskSchedulePop goalId={g.id} target={schedTarget} td={td} onClose={() => setSchedTarget(null)} />}
    </div>
  );
}

const PRESET_HOURS = [1, 2, 3, 5, 8];

function GoalForm({ editing, labels, td, onClose, onSaved }: { editing: Goal | null; labels: Label[]; td: IsoDate; onClose: () => void; onSaved: (id: string | null) => void }) {
  const defLabel = defaultGoalLabel(labels);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [doneWhen, setDoneWhen] = useState(editing?.doneWhen ?? '');
  const [why, setWhy] = useState(editing?.why ?? '');
  const [due, setDue] = useState<IsoDate>(editing?.due ?? addMonthsKeepDay(td, 3));
  const [hours, setHours] = useState(editing?.hours ?? DEFAULT_GOAL_HOURS);
  const [labelId, setLabelId] = useState(editing?.labelId ?? defLabel);
  const [hOpen, setHOpen] = useState(!PRESET_HOURS.includes(editing?.hours ?? DEFAULT_GOAL_HOURS));
  const [more, setMore] = useState(() => !!editing && hasGoalExtras({ hours: editing.hours ?? DEFAULT_GOAL_HOURS, labelId: editing.labelId, why: editing.why ?? '' }, defLabel));
  const [stagesOpen, setStagesOpen] = useState(false);
  const [draftStages, setDraftStages] = useState<string[]>(['', '']);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogFocus(true, onClose, nameRef);
  const caretToEnd = useRef(false);
  const [hDraft, setHDraft] = useState(String(editing?.hours ?? DEFAULT_GOAL_HOURS));

  const hints = validateGoalForm({ title, doneWhen, due, hours }, td);
  const color = labels.find((l) => l.id === labelId)?.color ?? '#7CE3B0';
  const showExamples = !editing && !title.trim() && !doneWhen.trim();

  useEffect(() => {
    if (!caretToEnd.current) return;
    caretToEnd.current = false;
    const el = nameRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });

  const applyExample = (ex: GoalExample) => {
    setTitle(ex.title);
    setDoneWhen(ex.doneWhen);
    setDue(addMonthsKeepDay(td, ex.months));
    setHours(ex.hours);
    setHDraft(String(ex.hours));
    setHOpen(!PRESET_HOURS.includes(ex.hours));
    setLabelId((cur) => exampleLabelId(ex, labels, cur));
    caretToEnd.current = true;
  };

  const filledStages = draftStages.map((s) => s.trim()).filter(Boolean);
  const days = diffDays(due, td);
  const weeks = Math.max(0, Math.round(days / 7));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hints.valid) return;
    const input = {
      title,
      doneWhen,
      hours,
      labelId,
      why,
      due,
      ...(!editing && filledStages.length ? { stages: filledStages.map((s) => ({ title: s })) } : {}),
    };
    if (editing) {
      updateGoal(editing.id, input);
      onSaved(null);
    } else {
      onSaved(createGoal(input));
    }
  };

  return createPortal(
    <div className="pg-goals" style={{ display: 'contents' }}>
      <div
        className="scrim show nscrim"
        id="scrim"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div ref={dialogRef} className="fm nmod" role="dialog" aria-modal="true" aria-labelledby="fmT" tabIndex={-1} style={{ ['--fc' as string]: color }}>
          <form autoComplete="off" onSubmit={submit}>
            <div className="top">
              <div className="fm-hd">
                <i className="dot" style={{ background: color }} aria-hidden="true" />
                <h4 id="fmT">{editing ? 'Sửa mục tiêu' : 'Mục tiêu mới'}</h4>
                <button type="button" className="nx" aria-label="Đóng" onClick={onClose}>
                  <Icon name="x" size={16} />
                </button>
              </div>
              <input
                ref={nameRef}
                className="big"
                placeholder="Tên mục tiêu, vd: Đạt TOEIC 900+"
                aria-label="Tên mục tiêu"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              {showExamples && (
                <div className="gex" role="group" aria-label="Ví dụ mục tiêu">
                  <span>Thử ví dụ</span>
                  {GOAL_EXAMPLES.map((ex) => (
                    <button key={ex.title} type="button" title={`Đích cụ thể: ${ex.doneWhen}`} onClick={() => applyExample(ex)}>
                      {ex.title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="props">
              <div className="pr2 pr2-top">
                <span className="pr2-lbl">
                  <Icon name="flag" size={16} />
                  <span>
                    Đích cụ thể
                    <em className="opt">Không bắt buộc</em>
                  </span>
                </span>
                <div className="pr2-field">
                  <input
                    className="tx"
                    placeholder="Vd: 750 điểm, hoàn thành 10 đề ETS, chạy 5 km…"
                    aria-label="Đích cụ thể"
                    value={doneWhen}
                    onChange={(e) => setDoneWhen(e.target.value)}
                  />
                  <div className={'hint' + (hints.doneWhen ? ' w' : '')}>
                    {hints.doneWhen ?? 'Bỏ trống nếu tên mục tiêu đã rõ.'}
                  </div>
                </div>
              </div>

              <div className="pr2 pr2-top">
                <span className="pr2-lbl">
                  <Icon name="cal" size={16} />
                  <span>Hạn chót</span>
                </span>
                <div className="pr2-field">
                  <GoalDuePicker value={due} today={td} onChange={setDue} />
                  {hints.time.tone === 'ok' ? (
                    <div className="hint ok">
                      Tổng ≈ {Math.round(hours * Math.max(0, days / 7))} giờ làm (
                      <button type="button" className="hint-btn" onClick={() => setMore(true)}>
                        {hours} giờ/tuần
                      </button>{' '}
                      × {weeks} tuần) · hạn {fmtDateWords(due, td)}
                    </div>
                  ) : (
                    <div className="hint w">{hints.time.text}</div>
                  )}
                </div>
              </div>

              {!editing && (
                <>
                  <button
                    type="button"
                    className={'fmore' + (stagesOpen ? ' on' : '')}
                    aria-expanded={stagesOpen}
                    aria-controls={stagesOpen ? 'fmStages' : undefined}
                    onClick={() => setStagesOpen((v) => !v)}
                  >
                    <span className="chev" aria-hidden="true">
                      <Icon name="chevR" size={14} />
                    </span>
                    Chia chặng ban đầu
                    <span className="sum">{filledStages.length ? `${filledStages.length} chặng sẽ tạo sẵn` : 'Không bắt buộc'}</span>
                  </button>
                  {stagesOpen && (
                    <div id="fmStages" className="fm-stages">
                      {draftStages.map((val, idx) => (
                        <div key={idx} className="fm-st-row">
                          <span className="fm-st-num">{idx + 1}</span>
                          <input
                            className="tx"
                            value={val}
                            placeholder={`Tên chặng ${idx + 1}…`}
                            aria-label={`Chặng ${idx + 1}`}
                            onChange={(e) => setDraftStages((list) => list.map((x, j) => (j === idx ? e.target.value : x)))}
                          />
                          <button
                            type="button"
                            className="icb sm"
                            aria-label={`Bỏ chặng ${idx + 1}`}
                            onClick={() => {
                              if (draftStages.length > 1) {
                                setDraftStages((list) => list.filter((_, j) => j !== idx));
                              } else if (val.trim()) {
                                setDraftStages(['']);
                              } else {
                                setStagesOpen(false);
                                setDraftStages(['', '']);
                              }
                            }}
                          >
                            <Icon name="x" size={13} />
                          </button>
                        </div>
                      ))}
                      {draftStages.length < 6 && (
                        <button type="button" className="lnk fm-st-add" onClick={() => setDraftStages((list) => [...list, ''])}>
                          <Icon name="plus" size={13} />
                          Thêm chặng
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              <button type="button" className={'fmore' + (more ? ' on' : '')} aria-expanded={more} aria-controls={more ? 'fmMore' : undefined} onClick={() => setMore((v) => !v)}>
                <span className="chev" aria-hidden="true">
                  <Icon name="chevR" size={14} />
                </span>
                Thêm chi tiết
                {!more && <span className="sum">{goalExtrasSummary({ hours, labelId, why }, labels)}</span>}
              </button>

              {more && (
                <div id="fmMore">
                  <div className="pr2">
                    <span className="pr2-lbl">
                      <Icon name="clock" size={16} />
                      <span>Mỗi tuần</span>
                    </span>
                    <div className="pls">
                      {PRESET_HOURS.map((h) => (
                        <button
                          key={h}
                          type="button"
                          className={!hOpen && hours === h ? 'on' : ''}
                          onClick={() => {
                            setHours(h);
                            setHDraft(String(h));
                            setHOpen(false);
                          }}
                        >
                          {h} giờ
                        </button>
                      ))}
                      {!hOpen && (
                        <button type="button" onClick={() => setHOpen(true)}>
                          Khác
                        </button>
                      )}
                      {hOpen && (
                        <label className="hin">
                          <input
                            type="number"
                            min={1}
                            max={MAX_HOURS_PER_WEEK}
                            step={1}
                            aria-label="Số giờ mỗi tuần"
                            value={hDraft}
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              setHDraft(e.target.value);
                              const v = Math.round(+e.target.value);
                              if (e.target.value !== '' && v >= 1 && v <= MAX_HOURS_PER_WEEK) setHours(v);
                            }}
                            onBlur={() => setHDraft(String(hours))}
                          />{' '}
                          giờ
                        </label>
                      )}
                    </div>
                  </div>
                  <div className="pr2">
                    <span className="pr2-lbl">
                      <Icon name="tag" size={16} />
                      <span>Nhãn</span>
                    </span>
                    <div className="pls">
                      {labels.map((l) => (
                        <button key={l.id} type="button" className={l.id === labelId ? 'on' : ''} aria-pressed={l.id === labelId} onClick={() => setLabelId(l.id)}>
                          <i style={{ background: l.color }} aria-hidden="true" />
                          {l.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="pr2">
                    <span className="pr2-lbl">
                      <Icon name="heart" size={16} />
                      <span>Lý do</span>
                    </span>
                    <input
                      className="tx"
                      placeholder="Không bắt buộc — giúp bạn nhớ vì sao bắt đầu"
                      aria-label="Lý do"
                      value={why}
                      onChange={(e) => setWhy(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            {editing && confirmDelete && (
              <div className="fm-confirm" role="alertdialog" aria-label="Xác nhận xóa mục tiêu">
                <p>
                  Xóa mục tiêu “{editing.title}”? Các chặng sẽ bị xóa; việc đã đưa lên Lịch hoặc Hộp việc vẫn được giữ nguyên. Bạn vẫn có thể Hoàn tác ngay sau đó.
                </p>
                <div className="fm-confirm-acts">
                  <button type="button" className="b sm" onClick={() => setConfirmDelete(false)}>
                    Giữ lại
                  </button>
                  <button
                    type="button"
                    className="b sm fm-del-btn"
                    onClick={() => {
                      deleteGoal(editing.id);
                      onSaved(null);
                    }}
                  >
                    Xóa mục tiêu
                  </button>
                </div>
              </div>
            )}

            <div className="fa">
              <span className="kb">
                {!title.trim() ? (
                  'Nhập tên mục tiêu để tạo ngay'
                ) : (
                  <>
                    <b>Enter</b> để lưu · <b>Esc</b> để đóng
                  </>
                )}
              </span>
              {editing && !confirmDelete && (
                <button className="b fm-del-lnk" type="button" onClick={() => setConfirmDelete(true)}>
                  Xóa
                </button>
              )}
              <button className="b" type="button" onClick={onClose}>
                Hủy
              </button>
              <button className="b w" type="submit" disabled={!hints.valid}>
                {editing ? 'Lưu' : 'Tạo mục tiêu'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body,
  );
}
