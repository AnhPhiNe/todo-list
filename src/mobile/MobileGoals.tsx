import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { DEFAULT_GOAL_HOURS, defaultGoalLabel, exampleLabelId, GOAL_EXAMPLES, goalExtrasSummary, type GoalExample } from '../lib/goalForm';
import { addDays, diffDays, fmtClock, fmtDate, type IsoDate } from '../lib/time';
import { useClock } from '../lib/useClock';
import {
  acceptSuggestion,
  addFirstGoalTask,
  addGoalTask,
  addMilestone,
  createGoal,
  deleteGoalTask,
  deleteMilestone,
  moveMilestone,
  rejectSuggestion,
  scheduleGoalTask,
  toggleGoalDone,
  toggleGoalTask,
  unscheduleGoalTask,
  updateGoalTask,
  updateMilestone,
} from '../store/goals';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { EmptyState } from '../components/EmptyState';
import { GoalBloom } from '../components/GoalBloom';
import { MIcon } from './MobileIcons';
import { MobileGoalEditSheet } from './MobileGoalEditSheet';
import { MobileGoalHabits } from './MobileGoalHabits';
import { GoalDuePicker } from '../components/GoalDuePicker';
import './goals-habits-m.css';
import { useHorizontalSwipe } from './useSwipeX';

export function MobileGoals() {
  const navigate = useNavigate();
  const { today } = useClock();

  const data = useStore((s) => s.data);

  const [selGoalId, setSelGoalId] = useState<string | null>(
    () => data.goals.find((x) => !x.done)?.id ?? data.goals[0]?.id ?? null,
  );
  const [openMsId, setOpenMsId] = useState<string | 'auto' | 'none'>('auto');
  const [newOpen, setNewOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  // Sheet thêm việc (msId === '__first__' khi mục tiêu chưa có chặng nào)
  const [stepMsId, setStepMsId] = useState<string | null>(null);
  const stepInput = useRef<HTMLInputElement>(null);
  const [stepDraft, setStepDraft] = useState('');

  // Sheet thêm chặng mới
  const [addMsOpen, setAddMsOpen] = useState(false);
  const addMsInput = useRef<HTMLInputElement>(null);
  const [newMsTitle, setNewMsTitle] = useState('');
  const [newMsDue, setNewMsDue] = useState<IsoDate | ''>('');

  // Sheet quản lý chặng (sửa tên/hạn, đẩy lên/xuống, xóa)
  const [manageMsId, setManageMsId] = useState<string | null>(null);
  const manageMsInput = useRef<HTMLInputElement>(null);
  const [editMsTitle, setEditMsTitle] = useState('');
  const [editMsDue, setEditMsDue] = useState<IsoDate | ''>('');

  // Sheet sửa / xóa một việc nhỏ
  const [editTask, setEditTask] = useState<{ msId: string; gtId: string; title: string } | null>(null);
  const editTaskInput = useRef<HTMLInputElement>(null);

  // Sheet xếp lịch trực tiếp cho một việc của mục tiêu
  const [schedTask, setSchedTask] = useState<{ msId: string; gtId: string; title: string; isLinked: boolean } | null>(null);
  const [schedDate, setSchedDate] = useState<IsoDate>(today);
  const [schedTime, setSchedTime] = useState('');
  const [bloomKey, setBloomKey] = useState(0);
  useEffect(() => {
    if (!bloomKey) return;
    const id = window.setTimeout(() => setBloomKey(0), 860);
    return () => window.clearTimeout(id);
  }, [bloomKey]);

  const handleToggleDone = (goalId: string) => {
    setSelGoalId(goalId);
    if (toggleGoalDone(goalId)) setBloomKey((k) => k + 1);
  };

  const openSchedSheet = (msId: string, gt: { id: string; taskId?: string }, title: string) => {
    const linked = gt.taskId ? taskIndex.get(gt.taskId) : undefined;
    const isLinked = Boolean(linked && linked.status !== 'done');
    setSchedDate(linked?.date ?? today);
    setSchedTime(linked?.start !== undefined ? fmtClock(linked.start) : '');
    setSchedTask({ msId, gtId: gt.id, title, isLinked });
  };

  const parseClock = (hhmm: string): number | undefined => {
    if (!hhmm) return undefined;
    const [h, m] = hhmm.split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : undefined;
  };

  // Form tạo mục tiêu mới
  const goalInput = useRef<HTMLInputElement>(null);
  const [gTitle, setGTitle] = useState('');
  const [gDoneWhen, setGDoneWhen] = useState('');
  const [gHours, setGHours] = useState(DEFAULT_GOAL_HOURS);
  const [gDue, setGDue] = useState(() => addMonthsKeepDay(today, 3));
  const [gWhy, setGWhy] = useState('');
  const [gLabelId, setGLabelId] = useState(() => defaultGoalLabel(data.labels));
  const [gMore, setGMore] = useState(false);
  const [gStagesOpen, setGStagesOpen] = useState(false);
  const [gDraftStages, setGDraftStages] = useState<string[]>(['', '']);
  const caretToEnd = useRef(false);
  const showExamples = !gTitle.trim() && !gDoneWhen.trim();

  useEffect(() => {
    if (!caretToEnd.current) return;
    caretToEnd.current = false;
    const el = goalInput.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });

  const applyExample = (ex: GoalExample) => {
    setGTitle(ex.title);
    setGDoneWhen(ex.doneWhen);
    setGDue(addMonthsKeepDay(today, ex.months));
    setGHours(ex.hours);
    setGLabelId((cur) => exampleLabelId(ex, data.labels, cur));
    caretToEnd.current = true;
  };

  const taskIndex = useMemo(() => indexTasks(data.tasks), [data.tasks]);
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));
  const orderedGoals = useMemo(
    () => [...data.goals.filter((x) => !x.done), ...data.goals.filter((x) => x.done)],
    [data.goals],
  );

  const g = orderedGoals.find((x) => x.id === selGoalId) ?? orderedGoals[0] ?? null;
  const safeIdx = g ? orderedGoals.findIndex((x) => x.id === g.id) : 0;
  const pillRefs = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    pillRefs.current[safeIdx]?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [safeIdx]);

  const goalSwipeHandlers = useHorizontalSwipe({
    enabled: orderedGoals.length > 1,
    onSwipe: (dir) => {
      const next = Math.max(0, Math.min(orderedGoals.length - 1, safeIdx + dir));
      if (next !== safeIdx) {
        setSelGoalId(orderedGoals[next].id);
        setOpenMsId('auto');
      }
    },
  });

  const formHints = validateGoalForm({ title: gTitle, doneWhen: gDoneWhen, due: gDue, hours: gHours }, today);
  const filledDraftStages = gDraftStages.map((s) => s.trim()).filter(Boolean);

  const submitGoal = () => {
    if (!formHints.valid) return;
    const id = createGoal({
      title: gTitle,
      doneWhen: gDoneWhen,
      hours: gHours,
      due: gDue,
      why: gWhy,
      labelId: gLabelId,
      ...(filledDraftStages.length ? { stages: filledDraftStages.map((title) => ({ title })) } : {}),
    });
    setSelGoalId(id);
    setOpenMsId('auto');
    setGTitle('');
    setGDoneWhen('');
    setGWhy('');
    setGHours(DEFAULT_GOAL_HOURS);
    setGDue(addMonthsKeepDay(today, 3));
    setGLabelId(defaultGoalLabel(data.labels));
    setGMore(false);
    setGStagesOpen(false);
    setGDraftStages(['', '']);
    setNewOpen(false);
  };

  const openManageStage = (msId: string) => {
    const ms = g?.milestones.find((m) => m.id === msId);
    if (!ms) return;
    setManageMsId(ms.id);
    setEditMsTitle(ms.title);
    setEditMsDue(ms.due ?? '');
  };

  const manageMsIdx = g && manageMsId ? g.milestones.findIndex((m) => m.id === manageMsId) : -1;
  const manageMs = g && manageMsIdx >= 0 ? g.milestones[manageMsIdx] : null;
  const cRing = 2 * Math.PI * 18;

  return (
    <>
      <header className="m-topbar">
        <h1 className="m-topbar-title">
          Mục tiêu <span className="m-topbar-sub m-num">{activeGoalCount(data.goals)}</span>
        </h1>
        <button type="button" className="m-btn m-btn--primary" onClick={() => setNewOpen(true)}>
          <MIcon name="plus" size={14} /> Mục tiêu
        </button>
      </header>

      <div className="m-scroll-area m-no-sb">
        {data.goals.length === 0 ? (
          <div className="m-card">
            <EmptyState
              art="goal"
              title="Chưa có mục tiêu nào"
              description="Đặt đích dài hạn và chia thành từng chặng nhỏ để đi đều mỗi tuần."
              action={
                <button type="button" className="m-btn m-btn--primary" onClick={() => setNewOpen(true)}>
                  <MIcon name="plus" size={14} /> Tạo mục tiêu
                </button>
              }
            />
          </div>
        ) : (
          g &&
          (() => {
            const lb = labelsById.get(g.labelId);
            const col = lb?.color ?? '#7CE3B0';
            const pct = Math.round(progress(g, taskIndex) * 100);
            const pInfo = pace(g, taskIndex, today);
            const next = nextTask(g, taskIndex);
            const ci = currentMilestone(g, taskIndex);
            const counts = goalTaskCounts(g, taskIndex);
            const daysLeft = g.due ? diffDays(g.due, today) : null;
            const relText = daysLeft === null || g.done ? '' : daysLeft > 0 ? `còn ${daysLeft} ngày` : daysLeft === 0 ? 'hạn hôm nay' : `trễ ${-daysLeft} ngày`;
            const dueLabel = g.due ? fmtDate(g.due, today) : 'Chưa đặt hạn';
            const multi = g.milestones.length > 1;
            const allStagesDone = g.milestones.length > 0 && counts.stagesDone === g.milestones.length;
            const nextTitle = next ? (next.task.taskId && taskIndex.get(next.task.taskId)?.title) || next.task.title : '';

            return (
              <>
                {orderedGoals.length > 1 && (
                  <div data-no-swipe className="m-no-sb m-scroll-fade-r" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingRight: 28, flexShrink: 0 }}>
                    {orderedGoals.map((x, idx) => {
                      const xp = Math.round(progress(x, taskIndex) * 100);
                      const on = x.id === g.id;
                      return (
                        <button
                          key={x.id}
                          ref={(el) => {
                            pillRefs.current[idx] = el;
                          }}
                          type="button"
                          className={`m-btn${on ? ' m-btn--primary' : ' m-glass-soft'}${x.done && !on ? ' m-gpill-done' : ''}`}
                          onClick={() => {
                            setSelGoalId(x.id);
                            setOpenMsId('auto');
                          }}
                        >
                          {x.done && <MIcon name="check" size={12} />}
                          <span>{x.title}</span>
                          {!on && !x.done && <span className="m-num" style={{ opacity: 0.8 }}>· {xp}%</span>}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div key={`view-${g.id}`} className="m-goal-swipe" style={{ display: 'flex', flexDirection: 'column', gap: 12, touchAction: 'pan-y' }} {...goalSwipeHandlers}>
                  {/* Goal Hero Card */}
                  <div
                    style={{
                      position: 'relative',
                      borderRadius: 24,
                      padding: 16,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: `linear-gradient(150deg, color-mix(in srgb, ${col} 16%, rgba(16,28,52,0.58)), rgba(14,22,42,0.66))`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    {bloomKey > 0 && <GoalBloom key={bloomKey} color={col} />}
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="m-goal-tags">
                          {lb && (
                            <span className="m-goal-lbl">
                              <i style={{ background: col }} aria-hidden="true" />
                              {lb.name}
                            </span>
                          )}
                          {g.done && (
                            <span className="m-goal-done-tag">
                              <MIcon name="check" size={11} /> Đã hoàn thành
                            </span>
                          )}
                        </div>
                        <h2 className="m-display" style={{ margin: 0, fontSize: 21, fontWeight: 800, lineHeight: 1.2 }}>
                          {g.title}
                        </h2>
                        {g.doneWhen && (
                          <div className="m-goal-outcome">
                            <MIcon name="flag" size={13} style={{ color: '#FFD27A' }} />
                            <span>{g.doneWhen}</span>
                          </div>
                        )}
                        {g.why && <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>{g.why}</p>}
                      </div>
                      <button type="button" className="m-btn m-goal-edit-btn" onClick={() => setEditOpen(true)} aria-label={`Sửa mục tiêu ${g.title}`}>
                        <MIcon name="pen" size={13} /> Sửa
                      </button>
                      <div style={{ position: 'relative', width: 46, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <svg viewBox="0 0 44 44" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }} aria-hidden="true">
                          <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="4" />
                          <circle
                            cx="22"
                            cy="22"
                            r="18"
                            fill="none"
                            stroke={g.done || pct >= 100 ? '#7CE3B0' : '#9EC2FF'}
                            strokeWidth="4"
                            strokeLinecap="round"
                            strokeDasharray={`${((cRing * (g.done ? 100 : pct)) / 100).toFixed(1)} ${cRing.toFixed(1)}`}
                          />
                        </svg>
                        <span className="m-num" style={{ position: 'absolute', fontSize: 11.5, fontWeight: 800 }}>
                          {g.done ? <MIcon name="check" size={15} style={{ color: '#9BF0C6' }} /> : `${pct}%`}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 13.5, lineHeight: 1.35 }}>
                      <div className="m-num">
                        {counts.taskTotal > 0 || g.done ? (
                          <>
                            <b>
                              Xong {counts.taskDone}/{counts.taskTotal} việc
                            </b>
                            {multi && <span style={{ color: 'rgba(255,255,255,0.72)' }}> · {counts.stagesDone}/{counts.stageTotal} chặng</span>}
                            {pInfo.text && (
                              <span style={{ fontWeight: 600, color: g.done ? '#9BF0C6' : pInfo.tone === 'ok' ? '#BDD6FF' : pInfo.tone === 'lag' ? '#FFD27A' : 'rgba(255,255,255,0.68)' }}>
                                {' '}
                                · {pInfo.text}
                              </span>
                            )}
                          </>
                        ) : (
                          <span style={{ color: 'rgba(255,255,255,0.68)' }}>Chưa có việc nào</span>
                        )}
                      </div>
                      <div className="m-num" style={{ color: 'rgba(255,255,255,0.82)' }}>
                        {g.due ? (
                          <>
                            Hạn {dueLabel}
                            {relText && <span style={{ color: daysLeft !== null && daysLeft <= 0 ? '#FFD699' : undefined }}> ({relText})</span>}
                          </>
                        ) : (
                          'Chưa đặt hạn'
                        )}
                        {' · '}
                        {g.hours ?? DEFAULT_GOAL_HOURS} giờ/tuần
                      </div>
                    </div>
                  </div>

                  {g.done && (
                    <div className="m-card m-greopen" role="status">
                      <div>
                        <b>Mục tiêu đã hoàn thành</b>
                        <span>Muốn tiếp tục bổ sung hoặc chỉnh chặng?</span>
                      </div>
                      <button
                        type="button"
                        className="m-btn"
                        onClick={() => handleToggleDone(g.id)}
                      >
                        <MIcon name="undo" size={14} /> Mở lại
                      </button>
                    </div>
                  )}

                  {/* Next Action Card */}
                  {next && !g.done && (
                    <div
                      style={{
                        borderRadius: 20,
                        padding: '12px 14px 12px 6px',
                        border: '1px solid rgba(158, 194, 255, 0.28)',
                        background: 'linear-gradient(135deg, rgba(158, 194, 255, 0.11), rgba(16, 28, 52, 0.56))',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        className="m-today-chk"
                        aria-label={`Đánh dấu xong ${nextTitle}`}
                        onClick={() => toggleGoalTask(g.id, g.milestones[next.milestone].id, next.task.id)}
                      >
                        <span className="m-chk">
                          <MIcon name="check" size={14} />
                        </span>
                      </button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.8)' }}>
                          <span>Việc tiếp theo</span>
                          {multi && <span style={{ opacity: 0.78 }}>· Chặng {next.milestone + 1}</span>}
                        </div>
                        <div className="m-trunc" style={{ fontSize: 14.5, fontWeight: 700, marginTop: 2 }}>
                          {nextTitle}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="m-btn m-btn--primary"
                        onClick={() => navigate(`/tap-trung?task=${encodeURIComponent(nextTitle)}&p=${encodeURIComponent(g.labelId)}`)}
                      >
                        <MIcon name="play" size={11} /> Tập trung
                      </button>
                    </div>
                  )}

                  {allStagesDone && !g.done && (
                    <div className="m-card m-gdone" role="status">
                      <div>
                        <b>Đã xong mọi việc</b>
                        <span>Đánh dấu hoàn thành mục tiêu này nhé?</span>
                      </div>
                      <button
                        type="button"
                        className="m-btn m-btn--primary"
                        onClick={() => handleToggleDone(g.id)}
                      >
                        <MIcon name="check" size={14} /> Hoàn thành
                      </button>
                    </div>
                  )}

                  {/* Roadmap: Zero-stage starter OR clean single list OR multi-stage list */}
                  {g.milestones.length === 0 ? (
                    !g.done && (
                      <div className="m-card m-stg-empty">
                        <div className="m-gstages-hd" style={{ padding: 0 }}>
                          <b>Danh sách việc</b>
                          <button
                            type="button"
                            className="m-gstages-add"
                            onClick={() => {
                              setNewMsTitle('');
                              setNewMsDue('');
                              setAddMsOpen(true);
                            }}
                          >
                            <MIcon name="layers" size={13} /> Chia theo chặng
                          </button>
                        </div>
                        <button
                          type="button"
                          className="m-btn m-btn--primary"
                          style={{ width: '100%' }}
                          onClick={() => {
                            setStepDraft('');
                            setStepMsId('__first__');
                          }}
                        >
                          <MIcon name="plus" size={14} /> Thêm việc đầu tiên
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="m-gstages">
                      {multi && (
                        <div className="m-gstages-hd">
                          <b>
                            Các chặng ({counts.stagesDone}/{counts.stageTotal})
                          </b>
                          {!g.done && (
                            <button
                              type="button"
                              className="m-gstages-add"
                              onClick={() => {
                                setNewMsTitle('');
                                setNewMsDue('');
                                setAddMsOpen(true);
                              }}
                            >
                              <MIcon name="plus" size={13} />
                              Thêm chặng
                            </button>
                          )}
                        </div>
                      )}

                      {g.milestones.map((ms, idx) => {
                        const realTasks = ms.tasks.filter((t) => !t.suggested);
                        const doneCount = realTasks.filter((t) => goalTaskDone(t, taskIndex)).length;
                        const isDone = milestoneDone(ms, taskIndex);
                        const isActive = idx === ci && !g.done;
                        const isSimpleList = !multi && ms.title === 'Các việc cần làm';
                        const isOpen = !multi ? true : openMsId === 'none' ? false : openMsId === 'auto' ? isActive : openMsId === ms.id;
                        const stagePct = realTasks.length ? Math.round((doneCount / realTasks.length) * 100) : 0;
                        const dueInfo = !isDone ? stageDueTag(ms.due, today) : null;

                        return (
                          <div key={ms.id} className={`m-card m-gstage${isActive ? ' now' : ''}${isDone ? ' done' : ''}`}>
                            {isSimpleList ? (
                              <div className="m-gstages-hd" style={{ padding: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                                  <b>Danh sách việc</b>
                                  <span className="m-num" style={{ fontSize: 12, color: 'rgba(255,255,255,0.68)' }}>
                                    {doneCount}/{realTasks.length}
                                  </span>
                                </div>
                                {!g.done && (
                                  <button
                                    type="button"
                                    className="m-gstages-add"
                                    onClick={() => {
                                      setNewMsTitle('');
                                      setNewMsDue('');
                                      setAddMsOpen(true);
                                    }}
                                  >
                                    <MIcon name="layers" size={13} /> Chia nhiều chặng
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="m-gstage-hd">
                                <button
                                  type="button"
                                  className="m-gstage-tog"
                                  aria-expanded={multi ? isOpen : undefined}
                                  onClick={() => multi && setOpenMsId(isOpen ? 'none' : ms.id)}
                                >
                                  {multi && (
                                    <span className={`m-gstage-num m-num${isDone ? ' ok' : isActive ? ' now' : ''}`}>
                                      {isDone ? <MIcon name="check" size={12} /> : idx + 1}
                                    </span>
                                  )}
                                  <div className="m-gstage-info">
                                    <div className="m-gstage-title">{ms.title}</div>
                                    <div className="m-gstage-meta m-num">
                                      {multi && (
                                        <span className={isDone ? 'ok' : isActive ? 'now' : ''}>{isDone ? 'Đã xong' : isActive ? 'Đang làm' : 'Sắp tới'}</span>
                                      )}
                                      <span>{realTasks.length ? `${doneCount}/${realTasks.length} việc` : 'Chưa có việc'}</span>
                                      {dueInfo && <span className={dueInfo.tone !== 'plain' ? dueInfo.tone : undefined}>· {dueInfo.text}</span>}
                                    </div>
                                  </div>
                                  {multi && <MIcon name={isOpen ? 'chevD' : 'chevR'} size={14} style={{ color: 'rgba(255,255,255,0.66)' }} />}
                                </button>
                                {!g.done && (
                                  <button
                                    type="button"
                                    className="m-icon-btn m-gstage-more"
                                    aria-label={`Tùy chọn chặng ${ms.title}`}
                                    onClick={() => openManageStage(ms.id)}
                                  >
                                    <MIcon name="more" size={16} />
                                  </button>
                                )}
                              </div>
                            )}

                            {isActive && realTasks.length > 0 && (
                              <div aria-hidden="true" style={{ height: 4, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', marginTop: 8 }}>
                                <i style={{ display: 'block', height: '100%', width: `${stagePct}%`, borderRadius: 999, background: isDone ? '#7CE3B0' : '#9EC2FF', transition: 'width .35s' }} />
                              </div>
                            )}

                            {isOpen && (
                              <div className="m-gstage-body">
                                {ms.tasks.map((item) => {
                                  if (item.suggested) {
                                    return (
                                      <div key={item.id} className="m-gt-ai">
                                        <MIcon name="spark" size={13} style={{ color: '#C9BFFF' }} />
                                        <span style={{ flex: 1, fontSize: 13.5 }}>{item.title}</span>
                                        <button type="button" className="m-btn m-btn--primary m-gt-aib" onClick={() => acceptSuggestion(g.id, ms.id, item.id)}>
                                          Nhận
                                        </button>
                                        <button type="button" className="m-btn m-gt-aib" onClick={() => rejectSuggestion(g.id, ms.id, item.id)}>
                                          Bỏ
                                        </button>
                                      </div>
                                    );
                                  }
                                  const done = goalTaskDone(item, taskIndex);
                                  const displayTitle = (item.taskId && taskIndex.get(item.taskId)?.title) || item.title;
                                  const when = next?.task.id === item.id ? '' : goalTaskWhen(item, taskIndex, today);
                                  return (
                                    <div key={item.id} className="m-gt-row">
                                      <button
                                        type="button"
                                        className="m-today-chk"
                                        role="checkbox"
                                        aria-checked={done}
                                        aria-label={displayTitle}
                                        onClick={() => toggleGoalTask(g.id, ms.id, item.id)}
                                      >
                                        <span className={`m-chk${done ? ' on' : ''}`}>
                                          <MIcon name="check" size={14} />
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        className="m-gt-body"
                                        onClick={() => (!g.done ? setEditTask({ msId: ms.id, gtId: item.id, title: displayTitle }) : toggleGoalTask(g.id, ms.id, item.id))}
                                      >
                                        <span style={{ textDecoration: done ? 'line-through' : 'none', color: done ? 'rgba(255,255,255,0.54)' : '#fff' }}>{displayTitle}</span>
                                      </button>
                                      {!g.done && !done && (
                                        when ? (
                                          <button
                                            type="button"
                                            className="m-gt-when m-num"
                                            aria-label={`Đổi lịch việc ${displayTitle}`}
                                            onClick={() => openSchedSheet(ms.id, item, displayTitle)}
                                          >
                                            {when}
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            className="m-icon-btn m-gt-cal"
                                            aria-label={`Xếp lịch việc ${displayTitle}`}
                                            onClick={() => openSchedSheet(ms.id, item, displayTitle)}
                                          >
                                            <MIcon name="cal" size={16} />
                                          </button>
                                        )
                                      )}
                                      {g.done && when && !done && <span className="m-gt-when m-num">{when}</span>}
                                    </div>
                                  );
                                })}

                                {!g.done && (
                                  <div className="m-gstage-acts">
                                    <button
                                      type="button"
                                      className="m-btn"
                                      style={{ flex: 1, borderRadius: 999, border: '1px dashed rgba(255,255,255,0.22)', background: 'rgba(255,255,255,0.04)' }}
                                      onClick={() => {
                                        setStepDraft('');
                                        setStepMsId(ms.id);
                                      }}
                                    >
                                      <MIcon name="plus" size={14} /> Thêm việc
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {!multi && !g.done && g.milestones[0]?.title !== 'Các việc cần làm' && (
                        <button
                          type="button"
                          className="m-btn"
                          style={{ borderRadius: 999, border: '1px dashed rgba(255,255,255,0.22)', background: 'rgba(255,255,255,0.03)' }}
                          onClick={() => {
                            setNewMsTitle('');
                            setNewMsDue('');
                            setAddMsOpen(true);
                          }}
                        >
                          <MIcon name="plus" size={14} /> Chia thành nhiều chặng
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <MobileGoalHabits key={`hab-${g.id}`} goal={g} today={today} />

                {!g.done && !allStagesDone && (
                  <button
                    type="button"
                    className="m-btn m-goal-finish"
                    onClick={() => handleToggleDone(g.id)}
                  >
                    <MIcon name="check" size={15} /> Đánh dấu hoàn thành mục tiêu
                  </button>
                )}
              </>
            );
          })()
        )}
      </div>

      {/* Sửa / xóa mục tiêu đang xem */}
      {editOpen && g && <MobileGoalEditSheet key={g.id} goal={g} labels={data.labels} today={today} onClose={() => setEditOpen(false)} />}

      {/* Add Step Sheet */}
      <BottomSheet open={Boolean(stepMsId)} onClose={() => setStepMsId(null)} label="Thêm việc vào chặng" initialFocus={stepInput}>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>{stepMsId === '__first__' ? 'Thêm việc đầu tiên' : 'Thêm việc vào chặng'}</h3>
            <button type="button" className="m-icon-btn" onClick={() => setStepMsId(null)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <input ref={stepInput} className="m-input" value={stepDraft} onChange={(e) => setStepDraft(e.target.value)} placeholder="vd: Làm đề 7 Listening phần 1–2" aria-label="Tên việc mới" />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setStepMsId(null)}>
              Hủy
            </button>
            <button
              type="button"
              className="m-btn m-btn--primary"
              style={{ flex: 2 }}
              disabled={!stepDraft.trim() || !g || !stepMsId}
              onClick={() => {
                if (!g || !stepMsId || !stepDraft.trim()) return;
                if (stepMsId === '__first__') {
                  const msId = addFirstGoalTask(g.id, stepDraft);
                  if (msId) setOpenMsId(msId);
                } else {
                  addGoalTask(g.id, stepMsId, stepDraft);
                }
                setStepMsId(null);
              }}
            >
              Lưu
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Add Milestone Sheet */}
      <BottomSheet open={addMsOpen} onClose={() => setAddMsOpen(false)} label="Thêm chặng mới" initialFocus={addMsInput}>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Thêm chặng mới</h3>
            <button type="button" className="m-icon-btn" onClick={() => setAddMsOpen(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <input
            ref={addMsInput}
            className="m-input"
            value={newMsTitle}
            onChange={(e) => setNewMsTitle(e.target.value)}
            placeholder="Tên chặng (vd: Luyện 5 đề ETS đầu tiên)"
            aria-label="Tên chặng mới"
          />
          <label className="m-edit-label">
            Hạn chặng (không bắt buộc)
            <div className="m-due-row">
              <input type="date" lang="vi" className="m-input m-num" value={newMsDue} min={today} max={g?.due} onChange={(e) => setNewMsDue(e.target.value)} />
              {newMsDue && (
                <button type="button" className="m-icon-btn" aria-label="Xóa hạn chặng" onClick={() => setNewMsDue('')}>
                  <MIcon name="x" size={15} />
                </button>
              )}
            </div>
          </label>
          <div className="m-edit-actions">
            <button type="button" className="m-btn" onClick={() => setAddMsOpen(false)}>
              Hủy
            </button>
            <button
              type="button"
              className="m-btn m-btn--primary"
              disabled={!newMsTitle.trim() || !g}
              onClick={() => {
                if (!g || !newMsTitle.trim()) return;
                const id = addMilestone(g.id, newMsTitle, newMsDue || undefined);
                if (id) setOpenMsId(id);
                setAddMsOpen(false);
              }}
            >
              Thêm chặng
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Manage Stage Sheet (Edit title/due, Reorder, Delete) */}
      <BottomSheet open={Boolean(manageMs)} onClose={() => setManageMsId(null)} label="Chỉnh sửa chặng" initialFocus={manageMsInput}>
        {manageMs && g && (
          <div className="m-sheet-body">
            <div className="m-sheet-head">
              <h3>Chỉnh sửa chặng</h3>
              <button type="button" className="m-icon-btn" onClick={() => setManageMsId(null)} aria-label="Đóng">
                <MIcon name="x" size={17} />
              </button>
            </div>
            <label className="m-edit-label">
              Tên chặng
              <input ref={manageMsInput} className="m-input" value={editMsTitle} onChange={(e) => setEditMsTitle(e.target.value)} aria-label="Tên chặng" />
            </label>
            <label className="m-edit-label">
              Hạn chặng (không bắt buộc)
              <div className="m-due-row">
                <input type="date" lang="vi" className="m-input m-num" value={editMsDue} max={g.due} onChange={(e) => setEditMsDue(e.target.value)} aria-label="Hạn chặng" />
                {editMsDue && (
                  <button type="button" className="m-icon-btn" aria-label="Xóa hạn chặng" onClick={() => setEditMsDue('')}>
                    <MIcon name="x" size={15} />
                  </button>
                )}
              </div>
            </label>
            {g.milestones.length > 1 && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="m-btn"
                  style={{ flex: 1 }}
                  disabled={manageMsIdx <= 0}
                  onClick={() => {
                    moveMilestone(g.id, manageMs.id, -1);
                    setManageMsId(null);
                  }}
                >
                  <MIcon name="chevU" size={14} /> Đẩy lên
                </button>
                <button
                  type="button"
                  className="m-btn"
                  style={{ flex: 1 }}
                  disabled={manageMsIdx >= g.milestones.length - 1}
                  onClick={() => {
                    moveMilestone(g.id, manageMs.id, 1);
                    setManageMsId(null);
                  }}
                >
                  <MIcon name="chevD" size={14} /> Đẩy xuống
                </button>
              </div>
            )}
            <div className="m-edit-actions">
              <button
                type="button"
                className="m-btn m-btn--coral"
                style={{ flex: 'none' }}
                onClick={() => {
                  deleteMilestone(g.id, manageMs.id);
                  setManageMsId(null);
                }}
              >
                Xóa chặng
              </button>
              <button type="button" className="m-btn" onClick={() => setManageMsId(null)}>
                Hủy
              </button>
              <button
                type="button"
                className="m-btn m-btn--primary"
                disabled={!editMsTitle.trim()}
                onClick={() => {
                  updateMilestone(g.id, manageMs.id, { title: editMsTitle, due: editMsDue });
                  setManageMsId(null);
                }}
              >
                Lưu
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Edit / Delete Task Sheet */}
      <BottomSheet open={Boolean(editTask)} onClose={() => setEditTask(null)} label="Sửa việc" initialFocus={editTaskInput}>
        {editTask &&
          g &&
          (() => {
            const liveTask = g.milestones.find((m) => m.id === editTask.msId)?.tasks.find((t) => t.id === editTask.gtId);
            const canSchedule = Boolean(liveTask && !g.done && !goalTaskDone(liveTask, taskIndex));
            const curWhen = liveTask ? goalTaskWhen(liveTask, taskIndex, today) : '';
            return (
              <div className="m-sheet-body">
                <div className="m-sheet-head">
                  <h3>Sửa việc trong chặng</h3>
                  <button type="button" className="m-icon-btn" onClick={() => setEditTask(null)} aria-label="Đóng">
                    <MIcon name="x" size={17} />
                  </button>
                </div>
                <input
                  ref={editTaskInput}
                  className="m-input"
                  value={editTask.title}
                  onChange={(e) => setEditTask((cur) => (cur ? { ...cur, title: e.target.value } : null))}
                  aria-label="Tên việc"
                />
                {canSchedule && liveTask && (
                  <button
                    type="button"
                    className="m-btn"
                    style={{ justifyContent: 'center' }}
                    onClick={() => {
                      const { msId, title } = editTask;
                      setEditTask(null);
                      openSchedSheet(msId, liveTask, title);
                    }}
                  >
                    <MIcon name="cal" size={15} /> {curWhen ? `Đổi lịch (${curWhen})` : 'Xếp vào Lịch'}
                  </button>
                )}
                <div className="m-edit-actions">
                  <button
                    type="button"
                    className="m-btn m-btn--coral"
                    style={{ flex: 'none' }}
                    onClick={() => {
                      deleteGoalTask(g.id, editTask.msId, editTask.gtId);
                      setEditTask(null);
                    }}
                  >
                    Xóa
                  </button>
                  <button type="button" className="m-btn" onClick={() => setEditTask(null)}>
                    Hủy
                  </button>
                  <button
                    type="button"
                    className="m-btn m-btn--primary"
                    disabled={!editTask.title.trim()}
                    onClick={() => {
                      updateGoalTask(g.id, editTask.msId, editTask.gtId, editTask.title);
                      setEditTask(null);
                    }}
                  >
                    Lưu
                  </button>
                </div>
              </div>
            );
          })()}
      </BottomSheet>

      {/* Schedule Goal Task Sheet */}
      <BottomSheet open={Boolean(schedTask)} onClose={() => setSchedTask(null)} label="Xếp vào Lịch">
        {schedTask && g && (
          <div className="m-sheet-body">
            <div className="m-sheet-head">
              <h3>Xếp vào Lịch</h3>
              <button type="button" className="m-icon-btn" onClick={() => setSchedTask(null)} aria-label="Đóng">
                <MIcon name="x" size={17} />
              </button>
            </div>
            <div className="m-sched-sub">{schedTask.title}</div>
            <div className="m-sched-quick">
              <button
                type="button"
                className="m-btn"
                onClick={() => {
                  scheduleGoalTask(g.id, schedTask.msId, schedTask.gtId, today);
                  setSchedTask(null);
                }}
              >
                <MIcon name="sun" size={15} /> Làm hôm nay
              </button>
              <button
                type="button"
                className="m-btn"
                onClick={() => {
                  scheduleGoalTask(g.id, schedTask.msId, schedTask.gtId, addDays(today, 1));
                  setSchedTask(null);
                }}
              >
                <MIcon name="cal" size={15} /> Ngày mai
              </button>
            </div>
            <div className="m-edit-label">
              Hoặc chọn ngày & giờ
              <div className="m-sched-fields">
                <input type="date" lang="vi" className="m-input m-num" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} aria-label="Chọn ngày làm" />
                <input type="time" className="m-input m-num m-sched-time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} aria-label="Giờ bắt đầu (không bắt buộc)" />
              </div>
            </div>
            <div className="m-edit-actions">
              {schedTask.isLinked && (
                <button
                  type="button"
                  className="m-btn m-btn--coral"
                  style={{ flex: 'none' }}
                  onClick={() => {
                    unscheduleGoalTask(g.id, schedTask.msId, schedTask.gtId);
                    setSchedTask(null);
                  }}
                >
                  Gỡ khỏi Lịch
                </button>
              )}
              <button
                type="button"
                className="m-btn m-btn--primary"
                disabled={!schedDate}
                onClick={() => {
                  if (!schedDate) return;
                  scheduleGoalTask(g.id, schedTask.msId, schedTask.gtId, schedDate, parseClock(schedTime));
                  setSchedTask(null);
                }}
              >
                Xếp lịch
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* New Goal Sheet */}
      <BottomSheet open={newOpen} onClose={() => setNewOpen(false)} label="Mục tiêu mới" initialFocus={goalInput} tall>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Mục tiêu mới</h3>
            <button type="button" className="m-icon-btn" onClick={() => setNewOpen(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <input ref={goalInput} className="m-input" value={gTitle} onChange={(e) => setGTitle(e.target.value)} placeholder="Tên mục tiêu (vd: Đạt TOEIC 900+)" aria-label="Tên mục tiêu" />
          {showExamples && (
            <div className="m-goal-ex" role="group" aria-label="Ví dụ mục tiêu">
              <span>Thử ví dụ</span>
              {GOAL_EXAMPLES.map((ex) => (
                <button key={ex.title} type="button" className="m-btn" onClick={() => applyExample(ex)}>
                  {ex.title}
                </button>
              ))}
            </div>
          )}
          <label className="m-edit-label">
            Đích cụ thể (không bắt buộc)
            <input
              className="m-input"
              value={gDoneWhen}
              onChange={(e) => setGDoneWhen(e.target.value)}
              placeholder="vd: 750 điểm, hoàn thành 10 đề ETS…"
              aria-label="Đích cụ thể"
            />
          </label>
          {formHints.doneWhen && <div className="m-edit-hint">{formHints.doneWhen}</div>}
          <div className="m-edit-label">
            Hạn chót
            <GoalDuePicker value={gDue} today={today} onChange={setGDue} size="lg" />
          </div>
          <div className={`m-edit-hint${formHints.time.tone === 'ok' ? ' ok' : ''}`}>{formHints.time.text}</div>

          <button type="button" className="m-goal-more" aria-expanded={gStagesOpen} onClick={() => setGStagesOpen((v) => !v)}>
            <MIcon name={gStagesOpen ? 'chevD' : 'chevR'} size={14} />
            <span>Chia chặng ban đầu</span>
            <span className="m-goal-more-sum">{filledDraftStages.length ? `${filledDraftStages.length} chặng` : 'Không bắt buộc'}</span>
          </button>
          {gStagesOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {gDraftStages.map((val, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    className="m-input"
                    value={val}
                    placeholder={`Tên chặng ${idx + 1}…`}
                    aria-label={`Chặng ${idx + 1}`}
                    onChange={(e) => setGDraftStages((list) => list.map((x, j) => (j === idx ? e.target.value : x)))}
                  />
                  <button
                    type="button"
                    className="m-icon-btn"
                    aria-label={`Bỏ chặng ${idx + 1}`}
                    onClick={() => {
                      if (gDraftStages.length > 1) {
                        setGDraftStages((list) => list.filter((_, j) => j !== idx));
                      } else if (val.trim()) {
                        setGDraftStages(['']);
                      } else {
                        setGStagesOpen(false);
                        setGDraftStages(['', '']);
                      }
                    }}
                  >
                    <MIcon name="x" size={15} />
                  </button>
                </div>
              ))}
              {gDraftStages.length < 6 && (
                <button type="button" className="m-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setGDraftStages((list) => [...list, ''])}>
                  <MIcon name="plus" size={13} /> Thêm chặng
                </button>
              )}
            </div>
          )}

          <button type="button" className="m-goal-more" aria-expanded={gMore} aria-controls={gMore ? 'mGoalMore' : undefined} onClick={() => setGMore((v) => !v)}>
            <MIcon name={gMore ? 'chevD' : 'chevR'} size={14} />
            <span>Thêm chi tiết</span>
            {!gMore && <span className="m-goal-more-sum">{goalExtrasSummary({ hours: gHours, labelId: gLabelId, why: gWhy }, data.labels)}</span>}
          </button>
          {gMore && (
            <div id="mGoalMore" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="m-edit-label">
                Giờ / tuần
                <input type="number" inputMode="numeric" min={1} max={MAX_HOURS_PER_WEEK} className="m-input m-num" value={gHours || ''} onChange={(e) => setGHours(Math.round(Number(e.target.value)))} />
              </label>
              <div className="m-edit-label">
                Nhãn
                <div className="m-edit-labels" role="group" aria-label="Nhãn" style={{ marginTop: 6 }}>
                  {data.labels.map((l) => (
                    <button key={l.id} type="button" aria-pressed={gLabelId === l.id} className={`m-btn${gLabelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setGLabelId(l.id)}>
                      <i style={{ background: l.color }} aria-hidden="true" /> {l.name}
                    </button>
                  ))}
                </div>
              </div>
              <input className="m-input" value={gWhy} onChange={(e) => setGWhy(e.target.value)} placeholder="Lý do (không bắt buộc)" aria-label="Lý do" />
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setNewOpen(false)}>
              Hủy
            </button>
            <button type="button" className="m-btn m-btn--primary" style={{ flex: 2 }} disabled={!formHints.valid} onClick={submitGoal}>
              Tạo mục tiêu
            </button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
