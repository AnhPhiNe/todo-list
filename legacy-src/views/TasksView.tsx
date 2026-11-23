import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AppTab, ClockInfo, Priority, Subtask, Task, TaskRepeat, TimeSlot } from '../types';
import { createSubtaskItems, generateSubtasksForTask } from '../utils/aiAndCalendar';
import {
  addDays,
  calcEndTime,
  dateKey,
  fmtClock,
  fmtDur,
  formatDateOffsetLabel,
  getTodayDate,
  parseSmartTaskInput,
  PRIO_LABEL,
  PRIO_ORD,
  slotFromTime,
  SLOTS,
  WD,
} from '../utils/dates';
import { MiniStemBloomSvg } from '../components/BotanicalArt';
import { Ic } from '../components/IconSprite';

const DUR_PRESETS = [15, 25, 30, 45, 60, 90] as const;

const REPEAT_META: Record<TaskRepeat, { label: string; short: string }> = {
  none: { label: 'Một lần', short: '1 lần' },
  daily: { label: 'Hàng ngày', short: 'Mỗi ngày' },
  weekdays: { label: 'Thứ 2 – Thứ 6', short: 'T2–T6' },
};

const REPEAT_ORDER: TaskRepeat[] = ['none', 'daily', 'weekdays'];

export function TasksView({
  clk,
  dateOffset,
  onChangeDateOffset,
  tasks,
  tasksByDate,
  pinnedId,
  timerMin,
  timerSec,
  timerOn,
  onToggleTimer,
  onSetPreset,
  onResetTimer,
  onLogNow,
  onOpenZen,
  onAddTask,
  onToggleTask,
  onUpdateTask,
  onDeleteTask,
  onPinTask,
  onCarryOverdue,
  onCarryYesterdayToToday,
  onClearDone,
  onToggleSubtask,
  onSetSubtasks,
  onOpenShutdown,
  geminiApiKey,
  quickInputRef,
}: {
  clk: ClockInfo;
  dateOffset: number;
  onChangeDateOffset: (next: number) => void;
  tasks: Task[];
  tasksByDate?: Record<string, Task[]>;
  pinnedId: number | null;
  todayFocusMins?: number;
  timerMin: number;
  timerSec: number;
  timerOn: boolean;
  onToggleTimer: () => void;
  onSetPreset: (m: number) => void;
  onResetTimer: () => void;
  onLogNow: () => void;
  onOpenZen: () => void;
  onAddTask: (
    text: string,
    time: string,
    slot: TimeSlot,
    prio: Priority,
    duration?: number,
    repeat?: TaskRepeat,
    subtasks?: Subtask[],
    note?: string
  ) => number;
  onToggleTask: (id: number) => void;
  onUpdateTask: (
    id: number,
    patch: Partial<Pick<Task, 'text' | 'time' | 'slot' | 'prio' | 'note' | 'duration' | 'repeat' | 'subtasks'>>,
    silent?: boolean
  ) => void;
  onDeleteTask: (id: number) => void;
  onTogglePrio?: (id: number) => void;
  onPinTask: (id: number) => void;
  onMoveSlot?: (id: number) => void;
  onCarryOverdue: (targetSlot: TimeSlot) => void;
  onCarryYesterdayToToday: () => void;
  onClearDone: () => void;
  onToggleSubtask?: (taskId: number, subtaskId: number) => void;
  onSetSubtasks?: (taskId: number, subtasks: Subtask[], toastMsg?: string) => void;
  onOpenShutdown?: () => void;
  geminiApiKey?: string;
  onJumpWeek?: (tab: AppTab) => void;
  quickInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [onlyPriority, setOnlyPriority] = useState<boolean>(false);
  const [slotTab, setSlotTab] = useState<'all' | TimeSlot>('all');

  // 2-Tier Quick-Add Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTime, setNewTime] = useState('15:00');
  const [newSlot, setNewSlot] = useState<TimeSlot>(1);
  const [newPrio, setNewPrio] = useState<Priority>('mid');
  const [newDur, setNewDur] = useState<number>(30);
  const [newRepeat, setNewRepeat] = useState<TaskRepeat>('none');
  const [showQuickSubs, setShowQuickSubs] = useState(false);
  const [quickSubs, setQuickSubs] = useState<string[]>([]);
  const [quickSubInput, setQuickSubInput] = useState('');

  // Right Task Inspector state
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [inspTitle, setInspTitle] = useState('');
  const [inspNote, setInspNote] = useState('');
  const [inspNewSub, setInspNewSub] = useState('');
  const [aiBusyId, setAiBusyId] = useState<number | null>(null);
  const [lastPoppedId, setLastPoppedId] = useState<number | null>(null);

  const popTimerRef = useRef<number | null>(null);
  const addFormRef = useRef<HTMLFormElement | null>(null);

  const dateMeta = formatDateOffsetLabel(dateOffset);
  const isTodayView = dateOffset === 0;
  const isPastDay = dateOffset < 0;

  // Clean 7-Day Interactive Strip (-3..+3 around Today)
  const tdDate = getTodayDate();
  const weekStrip = [-3, -2, -1, 0, 1, 2, 3].map((off) => {
    const d = addDays(tdDate, off);
    const dk = dateKey(d);
    const dayTasks = off === dateOffset ? tasks : tasksByDate?.[dk] || [];
    const total = dayTasks.length;
    const doneCnt = dayTasks.filter((t) => t.done).length;
    return {
      off,
      dk,
      shortWd: WD[d.getDay()],
      dayNum: d.getDate(),
      monthNum: d.getMonth() + 1,
      total,
      doneCnt,
      allDone: total > 0 && doneCnt === total,
    };
  });

  // Smart NLP live parsing preview
  const smartParsed = parseSmartTaskInput(newTitle);
  const hasSmartHints = Boolean(
    newTitle.trim() &&
      (smartParsed.detectedTime ||
        smartParsed.detectedDuration ||
        smartParsed.detectedPrio ||
        smartParsed.detectedRepeat)
  );
  const effectiveTime = smartParsed.detectedTime || newTime;
  const effectiveSlot = smartParsed.detectedSlot !== null ? smartParsed.detectedSlot : newSlot;
  const effectiveDur = smartParsed.detectedDuration || newDur;
  const effectivePrio = smartParsed.detectedPrio || newPrio;
  const effectiveRepeat: TaskRepeat = smartParsed.detectedRepeat || newRepeat;

  const done = tasks.filter((t) => t.done).length;
  const all = tasks.length;
  const pct = all ? Math.round((done / all) * 100) : 0;
  const hiCnt = tasks.filter((t) => t.prio === 'high' && !t.done).length;
  const pastUndone = isTodayView ? tasks.filter((t) => !t.done && t.slot < clk.slot).length : 0;
  const pastDayUndone = isPastDay ? tasks.filter((t) => !t.done).length : 0;

  const totalPlannedMins = tasks.reduce((sum, t) => sum + (t.duration || 30), 0);
  const donePlannedMins = tasks.filter((t) => t.done).reduce((sum, t) => sum + (t.duration || 30), 0);

  const undone = tasks.filter((t) => !t.done);
  const focusTask =
    (isTodayView && pinnedId ? undone.find((t) => t.id === pinnedId) : null) ||
    undone.filter((t) => t.slot === clk.slot).sort((a, b) => PRIO_ORD[a.prio] - PRIO_ORD[b.prio])[0] ||
    undone.sort((a, b) => PRIO_ORD[a.prio] - PRIO_ORD[b.prio])[0] ||
    null;
  const isPinnedFocus = Boolean(isTodayView && pinnedId && focusTask && focusTask.id === pinnedId);

  const filteredByPrio = onlyPriority ? tasks.filter((t) => t.prio === 'high') : tasks;
  const list = [...(slotTab === 'all' ? filteredByPrio : filteredByPrio.filter((t) => t.slot === slotTab))].sort(
    (a, b) => a.time.localeCompare(b.time) || PRIO_ORD[a.prio] - PRIO_ORD[b.prio]
  );

  // Active task shown in the Right Inspector Panel
  const selectedTask: Task | null =
    (selectedId !== null ? tasks.find((t) => t.id === selectedId) : null) ||
    list.find((t) => (t.subtasks?.length || 0) > 0) ||
    (focusTask && list.some((t) => t.id === focusTask.id) ? focusTask : null) ||
    list[0] ||
    tasks[0] ||
    null;

  // Keep inspector text drafts synced when switching selected task
  useEffect(() => {
    setInspTitle(selectedTask?.text || '');
    setInspNote(selectedTask?.note || '');
    setInspNewSub('');
  }, [selectedTask?.id]);

  // Also sync title/note if updated externally (e.g., Undo or multi-tab sync)
  useEffect(() => {
    if (selectedTask && selectedTask.text !== inspTitle) {
      setInspTitle(selectedTask.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTask?.text]);

  useEffect(() => {
    if (selectedTask && selectedTask.note !== inspNote) {
      setInspNote(selectedTask.note);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTask?.note]);

  // Close empty composer cleanly when clicking outside
  useEffect(() => {
    if (!composerOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (addFormRef.current && !addFormRef.current.contains(target)) {
        if (!newTitle.trim() && quickSubs.length === 0 && !quickSubInput.trim()) {
          setComposerOpen(false);
          setShowQuickSubs(false);
        }
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [composerOpen, newTitle, quickSubs.length, quickSubInput]);

  const elapsedSec = timerMin * 60 - timerSec;
  const timerDirty = timerOn || elapsedSec > 0;
  const pDot = effectivePrio === 'high' ? 'var(--coral)' : effectivePrio === 'mid' ? 'var(--mid)' : 'var(--mute)';

  const triggerPop = (taskId: number) => {
    setLastPoppedId(taskId);
    if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
    popTimerRef.current = window.setTimeout(() => setLastPoppedId(null), 920);
  };

  const triggerToggle = (t: Task) => {
    setSelectedId(t.id);
    if (!t.done) triggerPop(t.id);
    onToggleTask(t.id);
  };

  const triggerToggleSubtask = (t: Task, st: Subtask) => {
    setSelectedId(t.id);
    const subs = t.subtasks || [];
    const willCompleteAll = !st.done && subs.length > 0 && subs.every((x) => x.id === st.id || x.done);
    if (!t.done && willCompleteAll) {
      triggerPop(t.id);
    }
    onToggleSubtask?.(t.id, st.id);
  };

  const handleAddInspectorSub = () => {
    if (!selectedTask || !onSetSubtasks) return;
    const val = inspNewSub.trim();
    if (!val) return;
    setSelectedId(selectedTask.id);
    const nextSubs: Subtask[] = [...(selectedTask.subtasks || []), { id: Date.now(), text: val, done: false }];
    onSetSubtasks(selectedTask.id, nextSubs);
    setInspNewSub('');
  };

  const handleRemoveInspectorSub = (subId: number) => {
    if (!selectedTask || !onSetSubtasks) return;
    setSelectedId(selectedTask.id);
    const nextSubs = (selectedTask.subtasks || []).filter((x) => x.id !== subId);
    onSetSubtasks(selectedTask.id, nextSubs);
  };

  const handleAiBreakdown = async (t: Task) => {
    if (!onSetSubtasks) return;
    setSelectedId(t.id);
    setAiBusyId(t.id);
    try {
      const { steps, usedGemini } = await generateSubtasksForTask(t.text, t.note, geminiApiKey);
      const created = createSubtaskItems(steps);
      const merged = [...(t.subtasks || []), ...created];
      onSetSubtasks(
        t.id,
        merged,
        usedGemini
          ? `Gemini AI đã chia nhỏ "${t.text.slice(0, 22)}" thành ${created.length} bước!`
          : `Đã tự động tách ${created.length} bước hành động nhỏ!`
      );
    } finally {
      setAiBusyId(null);
    }
  };

  const addQuickSubDraft = () => {
    const val = quickSubInput.trim();
    if (!val) return;
    setQuickSubs((prev) => [...prev, val]);
    setQuickSubInput('');
  };

  const resetComposer = () => {
    setNewTitle('');
    setQuickSubs([]);
    setQuickSubInput('');
    setShowQuickSubs(false);
    setNewRepeat('none');
    setComposerOpen(false);
  };

  const handleStartFocusOnSelected = (t: Task) => {
    const dur = t.duration || 30;
    if (isTodayView && pinnedId !== t.id) {
      onPinTask(t.id);
    }
    onSetPreset(dur);
    onOpenZen();
  };

  let insertedNow = false;

  const selSubs = selectedTask?.subtasks || [];
  const selSubsDone = selSubs.filter((s) => s.done).length;
  const selDur = selectedTask?.duration || 30;
  const selIsPinned = Boolean(selectedTask && isTodayView && pinnedId === selectedTask.id && !selectedTask.done);
  const selPrioDot =
    selectedTask?.prio === 'high' ? 'var(--coral)' : selectedTask?.prio === 'mid' ? 'var(--mid)' : 'var(--mute)';

  return (
    <section className="sec-view fade-in" aria-label="Việc cần làm">
      {/* SECTION HEADER + 7-DAY STRIP */}
      <div className="sec-h">
        <div>
          <h2>{isTodayView ? 'Việc hôm nay' : `Lịch ${dateMeta.main.toLowerCase()}`}</h2>
          <p>
            {isTodayView
              ? 'Chọn một việc để xem chi tiết, bước con và ghi chú ngay bên cạnh — bấm vòng tròn để đánh dấu hoàn thành'
              : dateOffset > 0
                ? `${dateMeta.sub} · Lên khung giờ trước để ngày mới bắt đầu thật nhẹ nhàng`
                : `${dateMeta.sub} · Xem lại lịch sử công việc hoặc chuyển việc còn tồn sang Hôm nay`}
          </p>
        </div>

        <div className="gcal-week-bar" role="tablist" aria-label="Chọn ngày trong tuần">
          {weekStrip.map((d) => {
            const isSel = d.off === dateOffset;
            const isTd = d.off === 0;
            return (
              <button
                key={d.dk}
                type="button"
                role="tab"
                aria-selected={isSel}
                className={`gcal-day-chip ${isSel ? 'on' : ''} ${isTd ? 'is-today' : ''}`}
                onClick={() => onChangeDateOffset(d.off)}
                title={`${isTd ? 'Hôm nay' : d.shortWd} (${d.dayNum}/${d.monthNum}) · ${d.doneCnt}/${d.total} việc`}
              >
                <span className="gdc-wd">{isTd ? 'Hôm nay' : d.shortWd}</span>
                <b className="gdc-date tnum">{d.dayNum}/{d.monthNum}</b>
                {d.total > 0 && (
                  <em className={`gdc-cnt tnum ${d.allDone ? 'done' : ''}`}>
                    {d.doneCnt}/{d.total}
                  </em>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="t3b-sheet">
        {/* TOP FOCUS & POMODORO BANNER */}
        <div className={`t3b-banner sky-${clk.slot}`}>
          <svg className="t3b-sky-art" viewBox="0 0 1120 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            {clk.slot === 0 ? (
              <>
                <circle cx="960" cy="18" r="70" fill="#ffe794" opacity=".18" />
                <circle cx="960" cy="18" r="24" fill="#ffe794" opacity=".55" />
                <ellipse cx="790" cy="34" rx="56" ry="12" fill="#fff" opacity=".14" />
              </>
            ) : clk.slot === 1 ? (
              <>
                <circle cx="980" cy="24" r="64" fill="#ffe999" opacity=".16" />
                <circle cx="980" cy="24" r="22" fill="#ffe794" opacity=".42" />
                <ellipse cx="830" cy="36" rx="54" ry="13" fill="#fff" opacity=".12" />
              </>
            ) : (
              <>
                <path d="M976 14 A20 20 0 1 0 996 42 A15 15 0 0 1 976 14 Z" fill="#ffe999" opacity=".58" />
                <circle cx="882" cy="24" r="2.2" fill="#fff" opacity=".6" />
                <circle cx="916" cy="40" r="1.8" fill="#ffe999" opacity=".7" />
              </>
            )}
          </svg>

          <div className="z2">
            <div className="t3b-krow">
              <span className={`t3b-kicker ${focusTask && isTodayView && focusTask.slot < clk.slot ? 'warn' : ''}`}>
                <Ic name={focusTask ? 'star-f' : 'check'} />
                {focusTask
                  ? isPinnedFocus
                    ? `Đang ghim · ${focusTask.time} – ${calcEndTime(focusTask.time, focusTask.duration || 30)} (${focusTask.duration || 30}p)`
                    : isTodayView && focusTask.slot < clk.slot
                      ? `Tồn ${SLOTS[focusTask.slot].short} · ${focusTask.time} (${focusTask.duration || 30}p)`
                      : `Tiêu điểm ${SLOTS[focusTask.slot].short} · ${focusTask.time} – ${calcEndTime(focusTask.time, focusTask.duration || 30)}`
                  : `Trọn vẹn ${dateMeta.main}`}
              </span>
              {isPinnedFocus && (
                <button type="button" className="t3b-unpin" onClick={() => onPinTask(focusTask!.id)}>
                  Bỏ ghim
                </button>
              )}
            </div>
            <div className="t3b-ftitle">
              {focusTask ? focusTask.text : 'Mọi việc trong ngày đã hoàn thành trọn vẹn!'}
            </div>
          </div>

          <div className="t3b-ctrl z2">
            {focusTask && (
              <button type="button" className="t3b-done" onClick={() => triggerToggle(focusTask)}>
                <Ic name="check" /> Xong ngay
              </button>
            )}
            <div className="t3b-tgrp">
              <button type="button" className={`t3b-tbtn tnum ${timerOn ? 'run' : ''}`} onClick={onToggleTimer}>
                <Ic name={timerOn ? 'pause' : 'play'} /> {fmtClock(timerSec)}
              </button>
              {[15, 25, 45].map((m) => (
                <button key={m} type="button" className={`t3b-tp tnum ${timerMin === m ? 'on' : ''}`} onClick={() => onSetPreset(m)}>
                  {m}p
                </button>
              ))}
              {elapsedSec >= 60 && (
                <button type="button" className="t3b-tlog" onClick={onLogNow} title="Lưu số phút vừa tập trung">
                  +Lưu {Math.round(elapsedSec / 60)}p
                </button>
              )}
              {timerDirty && (
                <button type="button" className="t3b-trst" onClick={onResetTimer} title="Đặt lại đồng hồ">
                  <Ic name="reset" />
                </button>
              )}
              <button type="button" className="t3b-trst" onClick={onOpenZen} title="Mở chế độ Tập trung Zen toàn màn hình">
                <Ic name="maximize" />
              </button>
            </div>
          </div>
        </div>

        {/* 2-COLUMN WORKSPACE: CLEAN LIST (LEFT) + LIVE TASK INSPECTOR (RIGHT) */}
        <div className="t3b-split">
          <div className="t3b-left">
            {/* FILTER RIBBON */}
            <div className="t3b-ribbon">
              <div className="ptabs" role="tablist">
                <button type="button" className={`ptab ${slotTab === 'all' ? 'on' : ''}`} onClick={() => setSlotTab('all')}>
                  Cả ngày <span className="tnum">({all})</span>
                </button>
                {SLOTS.map((s) => {
                  const c = tasks.filter((t) => t.slot === s.k);
                  const isNow = isTodayView && s.k === clk.slot;
                  return (
                    <button key={s.k} type="button" className={`ptab ${slotTab === s.k ? 'on' : ''}`} onClick={() => setSlotTab(s.k)}>
                      {isNow && <i className="pdot" />}
                      {s.short} <span className="tnum">{c.filter((t) => t.done).length}/{c.length}</span>
                    </button>
                  );
                })}
              </div>

              <div className="t3b-ribbon-right">
                <button
                  type="button"
                  className={`prio-filter-pill ${onlyPriority ? 'on' : ''}`}
                  onClick={() => setOnlyPriority((v) => !v)}
                  title="Chỉ hiện các việc ưu tiên cao"
                >
                  <span className="hi-dot" />
                  Ưu tiên <span className="tnum">({hiCnt})</span>
                </button>

                {pastUndone > 0 && (
                  <button type="button" className="carry-link" onClick={() => onCarryOverdue(clk.slot)}>
                    Đẩy {pastUndone} việc tồn → {SLOTS[clk.slot].short}
                  </button>
                )}
                {pastDayUndone > 0 && (
                  <button type="button" className="carry-link" onClick={onCarryYesterdayToToday}>
                    Chuyển {pastDayUndone} việc chưa xong → Hôm nay
                  </button>
                )}
              </div>
            </div>

            {/* CLEAN 2-TIER QUICK-ADD COMPOSER (TODOIST / THINGS 3 STYLE) */}
            <div className="qa-shell">
              <form
                ref={addFormRef}
                className={`qa-box ${composerOpen ? 'is-open' : ''}`}
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = smartParsed.cleanText.trim();
                  if (!clean) return;
                  const finalSteps = quickSubInput.trim() ? [...quickSubs, quickSubInput.trim()] : quickSubs;
                  const createdSubs = finalSteps.length > 0 ? createSubtaskItems(finalSteps) : undefined;
                  const createdId = onAddTask(
                    clean,
                    effectiveTime,
                    effectiveSlot,
                    effectivePrio,
                    effectiveDur,
                    effectiveRepeat,
                    createdSubs
                  );
                  setSelectedId(createdId);
                  resetComposer();
                }}
              >
                <div className="qa-top">
                  <span className="qa-plus" aria-hidden="true">
                    <Ic name="plus" />
                  </span>
                  <input
                    ref={quickInputRef}
                    className="qa-title-inp"
                    type="text"
                    value={newTitle}
                    onFocus={() => setComposerOpen(true)}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={composerOpen ? 'Tên công việc (vd: "Họp nhóm 14:30 45p")...' : 'Thêm việc mới...'}
                    maxLength={90}
                    autoComplete="off"
                  />
                  {!composerOpen && (
                    <kbd className="in-add-kbd" title="Phím tắt mở nhanh ô thêm việc">
                      /
                    </kbd>
                  )}
                </div>

                {composerOpen && (
                  <>
                    {hasSmartHints && (
                      <div className="qa-nlp-hint tnum">
                        <Ic name="sparkles" />
                        <span>
                          Tự nhận diện: <b>{smartParsed.cleanText}</b> ·{' '}
                          <b>
                            {effectiveTime} – {calcEndTime(effectiveTime, effectiveDur)} ({effectiveDur}p)
                          </b>
                          {effectivePrio === 'high' ? ' · Ưu tiên cao' : ''}
                          {effectiveRepeat !== 'none' ? ` · ${REPEAT_META[effectiveRepeat].label}` : ''}
                        </span>
                      </div>
                    )}

                    {showQuickSubs && (
                      <div className="qa-subs-tray">
                        {quickSubs.length > 0 && (
                          <div className="qa-sub-list">
                            {quickSubs.map((st, idx) => (
                              <span key={`${st}-${idx}`} className="in-add-sub-chip">
                                <span>{st}</span>
                                <button
                                  type="button"
                                  onClick={() => setQuickSubs((prev) => prev.filter((_, i) => i !== idx))}
                                  aria-label="Xóa bước con"
                                >
                                  <Ic name="x" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="in-add-sub-row">
                          <Ic name="plus" />
                          <input
                            type="text"
                            value={quickSubInput}
                            onChange={(e) => setQuickSubInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addQuickSubDraft();
                              }
                            }}
                            placeholder="Nhập bước con rồi nhấn Enter..."
                            maxLength={90}
                            autoComplete="off"
                          />
                          {quickSubInput.trim() && (
                            <button type="button" className="in-add-sub-btn" onClick={addQuickSubDraft}>
                              Thêm
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="qa-bar">
                      <div className="qa-opts">
                        <label className="qa-chip tnum" title={`Giờ bắt đầu (${SLOTS[effectiveSlot].name})`}>
                          <input
                            type="time"
                            value={effectiveTime}
                            onChange={(e) => {
                              setNewTime(e.target.value);
                              setNewSlot(slotFromTime(e.target.value));
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          className="qa-chip tnum"
                          title="Đổi thời lượng (15p / 25p / 30p / 45p / 60p / 90p)"
                          onClick={() => {
                            const idx = DUR_PRESETS.indexOf(newDur as (typeof DUR_PRESETS)[number]);
                            setNewDur(DUR_PRESETS[(idx + 1) % DUR_PRESETS.length]);
                          }}
                        >
                          {effectiveDur}p
                        </button>

                        <button
                          type="button"
                          className={`qa-chip ${effectivePrio === 'high' ? 'is-hi' : ''}`}
                          title="Đổi mức ưu tiên"
                          onClick={() => setNewPrio((p) => (p === 'high' ? 'mid' : p === 'mid' ? 'low' : 'high'))}
                        >
                          <span className="dot" style={{ background: pDot }} />
                          {PRIO_LABEL[effectivePrio]}
                        </button>

                        <button
                          type="button"
                          className={`qa-chip ${effectiveRepeat !== 'none' ? 'is-on' : ''}`}
                          title="Đổi chu kỳ lặp lại"
                          onClick={() => {
                            const idx = REPEAT_ORDER.indexOf(newRepeat);
                            setNewRepeat(REPEAT_ORDER[(idx + 1) % REPEAT_ORDER.length]);
                          }}
                        >
                          <Ic name="reset" />
                          {REPEAT_META[effectiveRepeat].short}
                        </button>

                        <button
                          type="button"
                          className={`qa-chip ${showQuickSubs || quickSubs.length > 0 ? 'is-on' : ''}`}
                          title="Thêm bước con ngay lúc tạo việc"
                          onClick={() => setShowQuickSubs((v) => !v)}
                        >
                          <Ic name="list" />
                          {quickSubs.length > 0 ? `${quickSubs.length} bước` : 'Bước con'}
                        </button>
                      </div>

                      <div className="qa-acts">
                        <button type="button" className="qa-cancel" onClick={resetComposer}>
                          Hủy
                        </button>
                        <button type="submit" className="qa-submit" disabled={!newTitle.trim()}>
                          Thêm việc
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </form>
            </div>

            {/* DE-NOISED TIMELINE TASK LIST */}
            <div className="stem-wrap">
              {list.length ? (
                <div className="stem-items">
                  <div className="stem-rail" />
                  {list.map((t) => {
                    const showNowBefore = isTodayView && slotTab === 'all' && !insertedNow && t.time >= clk.clock;
                    if (showNowBefore) insertedNow = true;

                    const dur = t.duration || 30;
                    const endTime = calcEndTime(t.time, dur);
                    const subs = t.subtasks || [];
                    const subsDone = subs.filter((x) => x.done).length;
                    const s = SLOTS[t.slot];
                    const isOver = isTodayView && !t.done && t.slot < clk.slot;
                    const isHi = !t.done && t.prio === 'high';
                    const isPop = lastPoppedId === t.id;
                    const isRowPinned = isTodayView && pinnedId === t.id && !t.done;
                    const isSelected = selectedTask?.id === t.id;

                    return (
                      <div key={t.id}>
                        {showNowBefore && (
                          <div className="stem-now tnum">
                            <span className="stem-now-badge">Bây giờ · {clk.clock} · {clk.dayPct}% ngày</span>
                            <i />
                          </div>
                        )}

                        <div
                          className={`stem-row clean-row ${t.done ? 'done' : ''} ${isHi ? 'is-hi' : ''} ${isSelected ? 'is-selected' : ''}`}
                          style={{ '--sc': s.cVar, '--ssoft': s.softVar } as CSSProperties}
                          onClick={() => setSelectedId(t.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedId(t.id);
                            }
                          }}
                        >
                          <div className="s-time-col tnum" title={`Khung giờ: ${t.time} – ${endTime} (${dur} phút)`}>
                            <span className="s-time">{t.time}</span>
                            {dur !== 30 && <small className="s-end">{dur}p</small>}
                          </div>

                          <button
                            type="button"
                            className="stem-node stem-node-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerToggle(t);
                            }}
                            aria-label={t.done ? `Bỏ đánh dấu "${t.text}"` : `Đánh dấu hoàn thành "${t.text}"`}
                            title={t.done ? 'Bấm để mở lại việc' : 'Bấm để hoàn thành việc'}
                          >
                            {t.done ? <MiniStemBloomSvg fresh={isPop} /> : <span className="stem-ring" />}
                            {isPop &&
                              ['#1c7d4b', '#ffd84d', '#d94826', '#43c07d', '#e5a922', '#1c7d4b'].map((c, ci) => {
                                const ang = (ci / 6) * Math.PI * 2;
                                return (
                                  <i
                                    key={ci}
                                    className="spark-p"
                                    style={
                                      {
                                        background: c,
                                        '--tx': `${Math.round(Math.cos(ang) * 19)}px`,
                                        '--ty': `${Math.round(Math.sin(ang) * 19)}px`,
                                      } as CSSProperties
                                    }
                                  />
                                );
                              })}
                          </button>

                          <div className="rmain">
                            <div className="rt-line">
                              <span className="rt">{t.text}</span>
                              {isRowPinned && (
                                <span className="row-pin-ic" title="Đang ghim lên Tiêu điểm">
                                  <Ic name="pin" />
                                </span>
                              )}
                              {subs.length > 0 && (
                                <span className={`row-sub-chip tnum ${subsDone === subs.length ? 'all-done' : ''}`}>
                                  <Ic name="list" /> {subsDone}/{subs.length}
                                </span>
                              )}
                              {t.repeat && t.repeat !== 'none' && (
                                <span className="row-rep-txt" title={`Lặp lại: ${REPEAT_META[t.repeat].label}`}>
                                  <Ic name="reset" /> {REPEAT_META[t.repeat].short}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="row-end-clean">
                            <span className={`row-slot-txt ${isOver ? 'is-over' : ''}`}>
                              {isOver ? `Tồn ${s.short.toLowerCase()}` : s.short}
                            </span>
                            <span className="row-chev" aria-hidden="true">
                              <Ic name="r" />
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {isTodayView && slotTab === 'all' && !insertedNow && (
                    <div className="stem-now tnum">
                      <span className="stem-now-badge">Bây giờ · {clk.clock} · {clk.dayPct}% ngày</span>
                      <i />
                    </div>
                  )}
                </div>
              ) : (
                <div className="empty-box">
                  <p>
                    {onlyPriority
                      ? 'Không còn việc ưu tiên nào trong danh sách này!'
                      : `Chưa có công việc nào cho ${dateMeta.main.toLowerCase()}.`}
                  </p>
                </div>
              )}
            </div>

            {/* FOOTER */}
            <div className="t3b-foot">
              <span className="tnum">
                Hoàn thành <b>{done}/{all}</b> việc ({fmtDur(donePlannedMins)}/{fmtDur(totalPlannedMins)})
                {hiCnt > 0 ? ` · Còn ${hiCnt} ưu tiên` : ''}
              </span>
              <div className="t3b-foot-acts">
                {isTodayView && onOpenShutdown && (
                  <button
                    type="button"
                    className="shutdown-foot-btn"
                    onClick={onOpenShutdown}
                    title="Tổng kết cuối ngày & chuyển việc còn dang dở sang ngày mai"
                  >
                    <Ic name="moon" /> Khép ngày
                  </button>
                )}
                {done > 0 && (
                  <button type="button" className="foot-btn" onClick={onClearDone}>
                    Dọn {done} việc đã xong
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: LIVE TASK INSPECTOR PANEL (REPLACES DECORATIVE VASE & SUN ARC) */}
          <aside className="t3b-inspector" aria-label="Chi tiết công việc đang chọn">
            {selectedTask ? (
              <>
                <div className="insp-top">
                  <button
                    type="button"
                    className={`insp-done-btn ${selectedTask.done ? 'is-done' : ''}`}
                    onClick={() => triggerToggle(selectedTask)}
                  >
                    <span className="insp-check-ring">{selectedTask.done && <Ic name="check" />}</span>
                    {selectedTask.done ? 'Đã hoàn thành' : 'Đánh dấu xong'}
                  </button>

                  <div className="insp-top-acts">
                    {!selectedTask.done && (
                      <button
                        type="button"
                        className="insp-focus-btn"
                        onClick={() => handleStartFocusOnSelected(selectedTask)}
                        title={`Ghim và nạp đồng hồ ${selDur}p vào Phòng Zen`}
                      >
                        <Ic name="play" /> Tập trung
                      </button>
                    )}
                    {isTodayView && !selectedTask.done && (
                      <button
                        type="button"
                        className={`insp-ic-btn ${selIsPinned ? 'on' : ''}`}
                        onClick={() => onPinTask(selectedTask.id)}
                        title={selIsPinned ? 'Bỏ ghim tiêu điểm' : 'Ghim lên tiêu điểm'}
                        aria-label="Ghim tiêu điểm"
                      >
                        <Ic name="pin" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="insp-ic-btn danger"
                      onClick={() => onDeleteTask(selectedTask.id)}
                      title="Xóa công việc này"
                      aria-label="Xóa công việc"
                    >
                      <Ic name="trash" />
                    </button>
                  </div>
                </div>

                {/* DIRECT INLINE EDITABLE TITLE */}
                <div className="insp-title-wrap">
                  <input
                    className={`insp-title-inp ${selectedTask.done ? 'is-done' : ''}`}
                    type="text"
                    value={inspTitle}
                    maxLength={90}
                    aria-label="Tên công việc"
                    onChange={(e) => setInspTitle(e.target.value)}
                    onBlur={() => {
                      const clean = inspTitle.trim();
                      if (clean && clean !== selectedTask.text) {
                        onUpdateTask(selectedTask.id, { text: clean }, true);
                      } else if (!clean) {
                        setInspTitle(selectedTask.text);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                </div>

                {/* COMPACT 2x2 METADATA PROPERTIES */}
                <div className="insp-props">
                  <label className="insp-prop">
                    <span className="insp-prop-lbl tnum">
                      Khung giờ · đến {calcEndTime(selectedTask.time, selDur)}
                    </span>
                    <div className="insp-prop-val tnum">
                      <input
                        type="time"
                        value={selectedTask.time}
                        onChange={(e) => {
                          const nextTime = e.target.value;
                          if (!nextTime) return;
                          onUpdateTask(selectedTask.id, { time: nextTime, slot: slotFromTime(nextTime) }, true);
                        }}
                      />
                    </div>
                  </label>

                  <label className="insp-prop">
                    <span className="insp-prop-lbl">Thời lượng</span>
                    <select
                      className="insp-select tnum"
                      value={selDur}
                      onChange={(e) => onUpdateTask(selectedTask.id, { duration: Number(e.target.value) }, true)}
                    >
                      {DUR_PRESETS.map((m) => (
                        <option key={m} value={m}>
                          {m} phút
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="insp-prop">
                    <span className="insp-prop-lbl">Mức ưu tiên</span>
                    <div className="insp-prop-val">
                      <span className="insp-pdot" style={{ background: selPrioDot }} />
                      <select
                        className="insp-select"
                        value={selectedTask.prio}
                        onChange={(e) => onUpdateTask(selectedTask.id, { prio: e.target.value as Priority }, true)}
                      >
                        <option value="high">Ưu tiên cao</option>
                        <option value="mid">Vừa</option>
                        <option value="low">Thường</option>
                      </select>
                    </div>
                  </label>

                  <label className="insp-prop">
                    <span className="insp-prop-lbl">Lặp lại</span>
                    <select
                      className="insp-select"
                      value={selectedTask.repeat || 'none'}
                      onChange={(e) => onUpdateTask(selectedTask.id, { repeat: e.target.value as TaskRepeat }, true)}
                    >
                      <option value="none">Một lần</option>
                      <option value="daily">Hàng ngày</option>
                      <option value="weekdays">Thứ 2 – Thứ 6</option>
                    </select>
                  </label>
                </div>

                {/* INTERACTIVE SUBTASKS SECTION + AI BREAKDOWN */}
                <div className="insp-sec">
                  <div className="insp-sec-head">
                    <div className="insp-sec-title">
                      <span>Các bước con</span>
                      {selSubs.length > 0 && (
                        <em className={`insp-sub-cnt tnum ${selSubsDone === selSubs.length ? 'all-done' : ''}`}>
                          {selSubsDone}/{selSubs.length}
                        </em>
                      )}
                    </div>
                    <button
                      type="button"
                      className="ai-chip-btn"
                      disabled={aiBusyId === selectedTask.id}
                      onClick={() => handleAiBreakdown(selectedTask)}
                      title="Tự động tách việc lớn thành các bước ngắn dễ làm"
                    >
                      <Ic name="sparkles" />
                      {aiBusyId === selectedTask.id ? 'Đang tách...' : 'Chia nhỏ (AI)'}
                    </button>
                  </div>

                  {selSubs.length > 0 && (
                    <div className="insp-sub-track" aria-hidden="true">
                      <i style={{ width: `${Math.round((selSubsDone / selSubs.length) * 100)}%` }} />
                    </div>
                  )}

                  <div className="insp-sub-list">
                    {selSubs.map((st) => (
                      <div key={st.id} className="inline-sub-row">
                        <button
                          type="button"
                          className={`inline-sub-item ${st.done ? 'done' : ''}`}
                          onClick={() => triggerToggleSubtask(selectedTask, st)}
                        >
                          <span className="isub-box">{st.done && <Ic name="check" />}</span>
                          <span>{st.text}</span>
                        </button>
                        <button
                          type="button"
                          className="inline-sub-del"
                          onClick={() => handleRemoveInspectorSub(st.id)}
                          aria-label="Xóa bước con"
                          title="Xóa bước con"
                        >
                          <Ic name="x" />
                        </button>
                      </div>
                    ))}

                    <div className="inline-sub-add">
                      <Ic name="plus" />
                      <input
                        type="text"
                        value={inspNewSub}
                        onChange={(e) => setInspNewSub(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddInspectorSub();
                          }
                        }}
                        placeholder="Thêm bước con rồi nhấn Enter..."
                        maxLength={90}
                      />
                      {inspNewSub.trim() && (
                        <button type="button" className="inline-sub-save" onClick={handleAddInspectorSub}>
                          Thêm
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* FULL NOTES SECTION */}
                <div className="insp-sec insp-sec-grow">
                  <div className="insp-sec-head">
                    <span className="insp-sec-title">Ghi chú</span>
                  </div>
                  <textarea
                    className="insp-note-area"
                    rows={3}
                    value={inspNote}
                    maxLength={320}
                    placeholder="Viết ghi chú, link tài liệu hoặc điểm cần nhớ..."
                    onChange={(e) => setInspNote(e.target.value)}
                    onBlur={() => {
                      const clean = inspNote.trim();
                      if (clean !== (selectedTask.note || '')) {
                        onUpdateTask(selectedTask.id, { note: clean }, true);
                      }
                    }}
                  />
                </div>

                {/* ULTRA-QUIET DAY PROGRESS MICRO-STRIP */}
                <div className="insp-foot tnum">
                  <span className="insp-foot-lbl">
                    <Ic name="sprout" /> Tiến độ {dateMeta.main.toLowerCase()}: <b>{done}/{all}</b> ({pct}%)
                  </span>
                  <div className="insp-foot-bar" aria-hidden="true">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </>
            ) : (
              <div className="insp-empty">
                <span className="insp-empty-ic">
                  <Ic name="sprout" />
                </span>
                <b>Chưa chọn công việc nào</b>
                <p>Thêm việc mới bên trái hoặc bấm vào một dòng bất kỳ để xem chi tiết, bước con và ghi chú.</p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
