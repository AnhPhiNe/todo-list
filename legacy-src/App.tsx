import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AmbientSound,
  AppState,
  DailyReflection,
  Habit,
  InboxItem,
  Priority,
  Subtask,
  Task,
  TaskRepeat,
  TimeSlot,
  ToastState,
  WorkspaceSection,
} from './types';
import { exportTasksToIcs, smartOrganizeDayTasks } from './utils/aiAndCalendar';
import { playBellChime, startAmbientSound, stopAmbientSound } from './utils/audio';
import {
  addDays,
  dateKey,
  fmtClock,
  formatDateOffsetLabel,
  getClockInfo,
  getFreezesUsedLast7Days,
  getStreak,
  getTodayDate,
  getTodayKey,
  isHabitDoneOrFrozen,
  minsToTime,
  parseSmartTaskInput,
  PRIO_ORD,
  SKY_MODES,
  slotFromTime,
  SLOTS,
  timeToMins,
} from './utils/dates';
import {
  buildDemoState,
  buildPersonalizedState,
  loadState,
  materializeRecurringForDate,
  parseImportedBackup,
  saveState,
  STORE_KEY,
} from './utils/storage';
import { AppShell } from './components/AppShell';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { DailyShutdownModal } from './components/DailyShutdownModal';
import { GardenDrawerModal, type DrawerTab } from './components/GardenDrawerModal';
import { IconSprite } from './components/IconSprite';
import { ZenFocusOverlay } from './components/ZenFocusOverlay';
import { HabitsView } from './views/HabitsView';
import { InboxView } from './views/InboxView';
import { JournalView } from './views/JournalView';
import { LandingView } from './views/LandingView';
import { OnboardingView } from './views/OnboardingView';
import { TasksView } from './views/TasksView';
import { UpcomingView } from './views/UpcomingView';
import { WeekView } from './views/WeekView';

export function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [screen, setScreen] = useState<'landing' | 'onboarding' | 'app'>('app');
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('sec-tasks');
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('collection');
  const [cmdKOpen, setCmdKOpen] = useState<boolean>(false);
  const [shutdownOpen, setShutdownOpen] = useState<boolean>(false);
  const [dateOffset, setDateOffset] = useState<number>(0);

  // Focus timer state
  const [timerMin, setTimerMin] = useState<number>(25);
  const [timerSec, setTimerSec] = useState<number>(25 * 60);
  const [timerOn, setTimerOn] = useState<boolean>(false);
  const [zenOpen, setZenOpen] = useState<boolean>(false);

  // Habit watering animation tracker
  const [lastHabitAnim, setLastHabitAnim] = useState<{ id: number; dk: string; ts: number } | null>(null);

  // Toast + Undo snapshot
  const [toast, setToast] = useState<ToastState>({ msg: '', canUndo: false, visible: false });
  const undoSnapRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const notifiedKeysRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string, canUndo = false) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ msg, canUndo, visible: true });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, canUndo ? 5200 : 2800);
  }, []);

  // Persist state & theme attribute
  useEffect(() => {
    saveState(state);
    document.documentElement.dataset.theme = state.theme;
  }, [state]);

  // Multi-tab live sync via 'storage' event (prevents losing changes across open tabs)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE_KEY && e.newValue) {
        setState(loadState());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Auto-materialize recurring tasks whenever switching to today/future days
  const handleChangeDateOffset = useCallback((nextOff: number) => {
    setDateOffset(nextOff);
    if (nextOff >= 0) {
      const targetDate = addDays(getTodayDate(), nextOff);
      setState((prev) => {
        const updated = materializeRecurringForDate(prev.tasksByDate, targetDate);
        if (updated === prev.tasksByDate) return prev;
        return { ...prev, tasksByDate: updated };
      });
    }
  }, []);

  // Live countdown in Browser Tab Title while Pomodoro is running
  useEffect(() => {
    if (timerOn) {
      document.title = `▶ ${fmtClock(timerSec)} · Nhịp`;
    } else {
      document.title = 'Nhịp — Vườn thói quen & tập trung của bạn';
    }
    return () => {
      document.title = 'Nhịp — Vườn thói quen & tập trung của bạn';
    };
  }, [timerOn, timerSec]);

  // Ambient sound lifecycle when Zen Focus or timer runs
  useEffect(() => {
    if ((zenOpen || timerOn) && state.ambientSound !== 'off') {
      startAmbientSound(state.ambientSound);
    } else {
      stopAmbientSound();
    }
    return () => stopAmbientSound();
  }, [zenOpen, timerOn, state.ambientSound]);

  const sendBrowserNotification = useCallback((title: string, body: string) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      try {
        new Notification(title, { body, icon: '/favicon.svg' });
      } catch {
        // ignore on restricted contexts
      }
    }
  }, []);

  const logFocusMinutes = useCallback(
    (mins: number) => {
      if (mins <= 0) return;
      const tk = getTodayKey();
      setState((prev) => ({
        ...prev,
        focusLog: { ...prev.focusLog, [tk]: (prev.focusLog[tk] || 0) + mins },
      }));
      showToast(`Đã cộng +${mins} phút tập trung vào hôm nay!`);
      if (state.notificationsEnabled) {
        sendBrowserNotification('Phiên tập trung hoàn tất!', `Bạn vừa hoàn thành +${mins} phút tập trung trên Nhịp.`);
      }
    },
    [showToast, state.notificationsEnabled, sendBrowserNotification]
  );

  // Countdown interval
  useEffect(() => {
    if (!timerOn) return;
    const id = window.setInterval(() => {
      setTimerSec((sec) => {
        if (sec <= 1) {
          window.clearInterval(id);
          setTimerOn(false);
          if (state.bellEnabled) playBellChime();
          logFocusMinutes(timerMin);
          return timerMin * 60;
        }
        return sec - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerOn, timerMin, state.bellEnabled, logFocusMinutes]);

  // 5-minute pre-task reminder watcher (when user enables Web Notifications)
  useEffect(() => {
    if (!state.notificationsEnabled) return;
    const check = () => {
      const now = new Date();
      const nowMins = now.getHours() * 60 + now.getMinutes();
      const tkNow = getTodayKey();
      const list = state.tasksByDate[tkNow] || [];
      for (const t of list) {
        if (t.done) continue;
        const startMins = timeToMins(t.time);
        const diff = startMins - nowMins;
        const key = `${tkNow}-${t.id}-${t.time}`;
        if (diff >= 0 && diff <= 5 && !notifiedKeysRef.current.has(key)) {
          notifiedKeysRef.current.add(key);
          sendBrowserNotification(
            diff === 0 ? `Đến giờ: ${t.text}` : `Còn ${diff} phút nữa: ${t.text}`,
            `Khung giờ ${t.time} (${t.duration || 30} phút) · Mở Nhịp để bắt đầu.`
          );
          if (state.bellEnabled) playBellChime();
        }
      }
    };
    check();
    const id = window.setInterval(check, 45_000);
    return () => window.clearInterval(id);
  }, [state.notificationsEnabled, state.tasksByDate, state.bellEnabled, sendBrowserNotification]);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K, '/' for Quick Add, '1'..'5' for sections)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (screen !== 'app') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdKOpen((v) => !v);
        return;
      }

      const act = document.activeElement as HTMLElement | null;
      const inInput =
        act &&
        (act.tagName === 'INPUT' ||
          act.tagName === 'TEXTAREA' ||
          act.tagName === 'SELECT' ||
          act.isContentEditable);
      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setActiveSection('sec-tasks');
        window.setTimeout(() => {
          quickInputRef.current?.focus();
        }, 60);
      } else if (e.key === '1') {
        setActiveSection('sec-inbox');
      } else if (e.key === '2') {
        setActiveSection('sec-tasks');
      } else if (e.key === '3') {
        setActiveSection('sec-upcoming');
      } else if (e.key === '4') {
        setActiveSection('sec-habits');
      } else if (e.key === '5') {
        setActiveSection('sec-week');
      } else if (e.key === '6') {
        setActiveSection('sec-journal');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen]);

  const clk = getClockInfo(state.skyMode);
  const tk = getTodayKey();
  const todayTasks = state.tasksByDate[tk] || [];
  const activeDateKey = formatDateOffsetLabel(dateOffset).dk;
  const activeTasks = state.tasksByDate[activeDateKey] || [];

  const td = todayTasks.filter((t) => t.done).length;
  const tt = todayTasks.length;
  const hd = state.habits.filter((h) => isHabitDoneOrFrozen(h, tk)).length;
  const ht = state.habits.length;
  const todayPct = tt + ht ? Math.round(((td + hd) / (tt + ht)) * 100) : 0;
  const todayFocusMins = state.focusLog[tk] || 0;

  const undoneToday = todayTasks.filter((t) => !t.done);
  const focusTask =
    (state.pinnedId ? undoneToday.find((t) => t.id === state.pinnedId) : null) ||
    undoneToday.filter((t) => t.slot === clk.slot).sort((a, b) => PRIO_ORD[a.prio] - PRIO_ORD[b.prio])[0] ||
    undoneToday.sort((a, b) => PRIO_ORD[a.prio] - PRIO_ORD[b.prio])[0] ||
    null;

  const snapshotForUndo = (msg: string) => {
    undoSnapRef.current = JSON.stringify(state);
    showToast(msg, true);
  };

  const handleUndo = () => {
    if (!undoSnapRef.current) return;
    try {
      const restored = JSON.parse(undoSnapRef.current) as AppState;
      setState(restored);
      undoSnapRef.current = null;
      showToast('Đã hoàn tác thao tác vừa rồi');
    } catch {
      // ignore
    }
  };

  const updateDateTasks = (dk: string, updater: (prev: Task[]) => Task[]) => {
    setState((prev) => ({
      ...prev,
      tasksByDate: {
        ...prev.tasksByDate,
        [dk]: updater(prev.tasksByDate[dk] || []),
      },
    }));
  };

  const handleToggleTheme = () => {
    setState((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  };

  const handleCycleSky = () => {
    setState((prev) => {
      const next = (prev.skyMode + 1) % SKY_MODES.length;
      showToast(`Bầu trời: ${SKY_MODES[next].t}`);
      return { ...prev, skyMode: next };
    });
  };

  const handleToggleNotifications = async () => {
    if (state.notificationsEnabled) {
      setState((prev) => ({ ...prev, notificationsEnabled: false }));
      showToast('Đã tắt thông báo nhắc giờ');
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Trình duyệt hiện tại không hỗ trợ Web Notification');
      return;
    }
    if (Notification.permission === 'granted') {
      setState((prev) => ({ ...prev, notificationsEnabled: true }));
      showToast('Đã bật thông báo nhắc trước 5 phút & hết Pomodoro!');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setState((prev) => ({ ...prev, notificationsEnabled: true }));
      showToast('Đã bật thông báo nhắc trước 5 phút!');
    } else {
      showToast('Bạn chưa cấp quyền thông báo cho trình duyệt');
    }
  };

  const handleToggleTask = (dk: string, id: number) => {
    let toastScheduled = false;
    updateDateTasks(dk, (arr) =>
      arr.map((t) => {
        if (t.id !== id) return t;
        const willBeDone = !t.done;
        if (willBeDone && !toastScheduled) {
          toastScheduled = true;
          queueMicrotask(() => showToast('Đã nở thêm 1 bông hoa vào lọ gốm!'));
        }
        const syncedSubs =
          t.subtasks && t.subtasks.length > 0
            ? t.subtasks.map((s) => ({ ...s, done: willBeDone }))
            : t.subtasks;
        return { ...t, done: willBeDone, subtasks: syncedSubs };
      })
    );
  };

  const handleToggleSubtask = (taskId: number, subtaskId: number) => {
    let toastScheduled = false;
    updateDateTasks(activeDateKey, (arr) =>
      arr.map((t) => {
        if (t.id !== taskId || !t.subtasks) return t;
        const nextSubs = t.subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s));
        const allSubsDone = nextSubs.length > 0 && nextSubs.every((s) => s.done);
        const nextParentDone = nextSubs.length > 0 ? allSubsDone : t.done;
        if (!t.done && nextParentDone && !toastScheduled) {
          toastScheduled = true;
          queueMicrotask(() => showToast('Hoàn thành đủ bước con — nở thêm 1 bông hoa vào lọ gốm!'));
        }
        return { ...t, done: nextParentDone, subtasks: nextSubs };
      })
    );
  };

  const handleSetSubtasks = (taskId: number, subtasks: Subtask[], toastMsg?: string) => {
    const target = activeTasks.find((t) => t.id === taskId);
    const allSubsDone = subtasks.length > 0 && subtasks.every((s) => s.done);
    const hasUndoneSub = subtasks.some((s) => !s.done);

    updateDateTasks(activeDateKey, (arr) =>
      arr.map((t) => {
        if (t.id !== taskId) return t;
        let nextDone = t.done;
        if (subtasks.length > 0) {
          if (allSubsDone) nextDone = true;
          else if (hasUndoneSub && t.done) nextDone = false;
        }
        return { ...t, done: nextDone, subtasks };
      })
    );
    if (toastMsg) {
      showToast(toastMsg);
    } else if (target && !target.done && allSubsDone) {
      showToast('Hoàn thành đủ bước con — nở thêm 1 bông hoa vào lọ gốm!');
    }
  };

  const handleAddTask = (
    text: string,
    time: string,
    slot: TimeSlot,
    prio: Priority,
    duration = 30,
    repeat: TaskRepeat = 'none',
    subtasks?: Subtask[],
    note = ''
  ): number => {
    const newId = Date.now();
    const cleanSubs = subtasks && subtasks.length > 0 ? subtasks : undefined;
    updateDateTasks(activeDateKey, (arr) => [
      ...arr,
      { id: newId, slot, time, duration, repeat, prio, done: false, text, note: note.trim(), subtasks: cleanSubs },
    ]);
    showToast(
      cleanSubs
        ? `Đã thêm "${text.slice(0, 20)}" kèm ${cleanSubs.length} bước con (${time})`
        : `Đã thêm "${text.slice(0, 22)}" (${time} · ${duration}p)`
    );
    return newId;
  };

  const handleUpdateTask = (
    id: number,
    patch: Partial<Pick<Task, 'text' | 'time' | 'slot' | 'prio' | 'note' | 'duration' | 'repeat' | 'subtasks'>>,
    silent = false
  ) => {
    updateDateTasks(activeDateKey, (arr) =>
      arr.map((t) => {
        if (t.id !== id) return t;
        const nextSubs = patch.subtasks;
        let nextDone = t.done;
        if (nextSubs && nextSubs.length > 0) {
          nextDone = nextSubs.every((s) => s.done);
        }
        return { ...t, ...patch, done: nextDone };
      })
    );
    if (!silent) showToast('Đã lưu thay đổi công việc');
  };

  const handleDeleteTask = (id: number) => {
    const t = activeTasks.find((x) => x.id === id);
    if (!t) return;
    snapshotForUndo(`Đã xóa "${t.text.slice(0, 26)}"`);
    updateDateTasks(activeDateKey, (arr) => arr.filter((x) => x.id !== id));
  };

  const handleTogglePrio = (id: number) => {
    updateDateTasks(activeDateKey, (arr) =>
      arr.map((t) => (t.id === id ? { ...t, prio: t.prio === 'high' ? 'mid' : 'high' } : t))
    );
  };

  const handlePinTask = (id: number) => {
    setState((prev) => {
      const next = prev.pinnedId === id ? null : id;
      showToast(next ? 'Đã ghim làm tiêu điểm hiện tại' : 'Đã bỏ ghim tiêu điểm');
      return { ...prev, pinnedId: next };
    });
  };

  const handleMoveSlot = (id: number) => {
    updateDateTasks(activeDateKey, (arr) => {
      const target = arr.find((x) => x.id === id);
      if (!target) return arr;
      const nextSlot = ((target.slot + 1) % 3) as TimeSlot;
      const baseMins = timeToMins(SLOTS[nextSlot].defTime);
      const existingInSlot = arr.filter((x) => x.id !== id && x.slot === nextSlot && !x.done);
      const latestEnd = existingInSlot.reduce(
        (mx, x) => Math.max(mx, timeToMins(x.time) + (x.duration || 30)),
        baseMins
      );
      const smartTime = existingInSlot.length > 0 ? minsToTime(Math.min(23 * 60 + 30, latestEnd)) : SLOTS[nextSlot].defTime;
      showToast(`Đã chuyển sang ${SLOTS[nextSlot].name.toLowerCase()} (${smartTime})`);
      return arr.map((t) => (t.id === id ? { ...t, slot: nextSlot, time: smartTime } : t));
    });
  };

  const handleCarryOverdue = (targetSlot: TimeSlot) => {
    let cnt = 0;
    updateDateTasks(tk, (arr) => {
      const baseMins = timeToMins(SLOTS[targetSlot].defTime);
      const existingInTarget = arr.filter((t) => t.slot === targetSlot && !t.done);
      let cursorMins = existingInTarget.reduce(
        (mx, t) => Math.max(mx, timeToMins(t.time) + (t.duration || 30)),
        baseMins
      );
      return arr.map((t) => {
        if (!t.done && t.slot < targetSlot) {
          cnt++;
          const dur = t.duration || 30;
          const assignedTime = minsToTime(Math.min(23 * 60 + 30, cursorMins));
          cursorMins += dur;
          return { ...t, slot: targetSlot, time: assignedTime };
        }
        return t;
      });
    });
    if (cnt > 0) showToast(`Đã xếp nối tiếp ${cnt} việc tồn sang ${SLOTS[targetSlot].name.toLowerCase()}`);
  };

  const handleCarryPastDayToToday = () => {
    const undoneList = activeTasks.filter((t) => !t.done);
    if (!undoneList.length) return;
    setState((prev) => {
      const remain = (prev.tasksByDate[activeDateKey] || []).filter((t) => t.done);
      const existingToday = prev.tasksByDate[tk] || [];
      const slotCursors: Record<TimeSlot, number> = {
        0: timeToMins(SLOTS[0].defTime),
        1: timeToMins(SLOTS[1].defTime),
        2: timeToMins(SLOTS[2].defTime),
      };
      existingToday.forEach((t) => {
        if (!t.done) {
          slotCursors[t.slot] = Math.max(slotCursors[t.slot], timeToMins(t.time) + (t.duration || 30));
        }
      });
      const moved = undoneList.map((t, idx) => {
        const dur = t.duration || 30;
        const assignedTime = minsToTime(Math.min(23 * 60 + 30, slotCursors[t.slot]));
        slotCursors[t.slot] += dur;
        return {
          ...t,
          id: Date.now() + idx,
          time: assignedTime,
          slot: slotFromTime(assignedTime),
        };
      });
      return {
        ...prev,
        tasksByDate: {
          ...prev.tasksByDate,
          [activeDateKey]: remain,
          [tk]: [...existingToday, ...moved],
        },
      };
    });
    setDateOffset(0);
    showToast(`Đã chuyển và xếp khung giờ ${undoneList.length} việc sang Hôm nay`);
  };

  const handleMoveTodayUndoneToTomorrow = () => {
    const tmrKey = dateKey(addDays(getTodayDate(), 1));
    const undoneList = todayTasks.filter((t) => !t.done);
    if (!undoneList.length) return;
    snapshotForUndo(`Đã dời ${undoneList.length} việc sang Ngày mai`);
    setState((prev) => {
      const remain = (prev.tasksByDate[tk] || []).filter((t) => t.done);
      const existingTmr = prev.tasksByDate[tmrKey] || [];
      let cursor = timeToMins('09:00');
      existingTmr.forEach((t) => {
        cursor = Math.max(cursor, timeToMins(t.time) + (t.duration || 30) + 5);
      });
      const moved = undoneList.map((t, idx) => {
        const dur = t.duration || 30;
        const assignedTime = minsToTime(Math.min(22 * 60, cursor));
        cursor += dur + 5;
        return { ...t, id: Date.now() + idx * 13, time: assignedTime, slot: slotFromTime(assignedTime) };
      });
      return {
        ...prev,
        tasksByDate: {
          ...prev.tasksByDate,
          [tk]: remain,
          [tmrKey]: [...existingTmr, ...moved],
        },
      };
    });
  };

  const handleSmartScheduleToday = () => {
    const current = state.tasksByDate[tk] || [];
    const { tasks: organized, movedCount } = smartOrganizeDayTasks(current, clk.slot);
    if (movedCount === 0) {
      showToast('Lịch hôm nay của bạn đã rất gọn gàng, không có khung giờ trùng!');
      return;
    }
    snapshotForUndo(`AI đã xếp lại ${movedCount} khung giờ hôm nay tối ưu & không trùng lặp`);
    updateDateTasks(tk, () => organized);
    setDateOffset(0);
    handleJumpSection('sec-tasks');
  };

  const handleSaveReflection = (reflection: DailyReflection) => {
    setState((prev) => ({
      ...prev,
      reflections: { ...(prev.reflections || {}), [tk]: reflection },
    }));
    showToast('Đã khép ngày thật trọn vẹn — chúc bạn buổi tối bình yên!');
  };

  const handleClearDone = () => {
    const doneCnt = activeTasks.filter((t) => t.done).length;
    if (!doneCnt) return;
    snapshotForUndo(`Đã dọn ${doneCnt} việc đã xong`);
    updateDateTasks(activeDateKey, (arr) => arr.filter((t) => !t.done));
  };

  const handleToggleHabitDay = (habitId: number, dk: string) => {
    setState((prev) => {
      const nextHabits = prev.habits.map((h) => {
        if (h.id !== habitId) return h;
        const nextLog = { ...h.log };
        const nextFreeze = { ...(h.freezeLog || {}) };
        if (nextLog[dk]) {
          delete nextLog[dk];
        } else {
          nextLog[dk] = true;
          delete nextFreeze[dk];
          setLastHabitAnim({ id: habitId, dk, ts: Date.now() });
        }
        const updated = { ...h, log: nextLog, freezeLog: nextFreeze };
        if (dk === tk && nextLog[dk]) {
          const s = getStreak(updated);
          showToast(
            s >= 7
              ? `Chuỗi Hoàng Kim ${s} ngày — "${h.short || h.text}" rực rỡ!`
              : s >= 3
                ? `Chuỗi ${s} ngày — "${h.short || h.text}" vừa nở hoa!`
                : `Đã tưới "${h.short || h.text}" hôm nay!`
          );
        }
        return updated;
      });
      return { ...prev, habits: nextHabits };
    });
  };

  const handleToggleFreezeToday = (habitId: number) => {
    setState((prev) => {
      const nextHabits = prev.habits.map((h) => {
        if (h.id !== habitId) return h;
        const nextFreeze = { ...(h.freezeLog || {}) };
        if (nextFreeze[tk]) {
          delete nextFreeze[tk];
          showToast(`Đã hủy ngày nghỉ dưỡng cho "${h.short || h.text}"`);
          return { ...h, freezeLog: nextFreeze };
        }
        if (getFreezesUsedLast7Days(h) >= 1) {
          showToast('Mỗi thói quen có tối đa 1 ngày nghỉ dưỡng mỗi tuần');
          return h;
        }
        nextFreeze[tk] = true;
        showToast(`Đã bật nghỉ dưỡng bảo vệ chuỗi cho "${h.short || h.text}" hôm nay!`);
        return { ...h, freezeLog: nextFreeze };
      });
      return { ...prev, habits: nextHabits };
    });
  };

  const handleAddHabit = (text: string, color: string) => {
    const id = Date.now();
    const short = text.split(' ').slice(0, 2).join(' ').slice(0, 12);
    setState((prev) => ({
      ...prev,
      habits: [
        ...prev.habits,
        {
          id,
          species: (prev.habits.length % 4) as 0 | 1 | 2 | 3,
          text,
          short,
          color,
          log: { [tk]: true },
        },
      ],
    }));
    setLastHabitAnim({ id, dk: tk, ts: Date.now() });
    showToast(`Đã gieo "${text}" vào nhà kính!`);
  };

  const handleEditHabit = (id: number, patch: Pick<Habit, 'text' | 'short' | 'species' | 'color'>) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    }));
    showToast('Đã cập nhật loài hoa trong nhà kính');
  };

  const handleDeleteHabit = (id: number) => {
    const h = state.habits.find((x) => x.id === id);
    if (!h) return;
    snapshotForUndo(`Đã xóa thói quen "${h.text}"`);
    setState((prev) => ({ ...prev, habits: prev.habits.filter((x) => x.id !== id) }));
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhip-backup-${tk}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tải file sao lưu JSON về máy');
  };

  const handleExportIcsToday = () => {
    const list = state.tasksByDate[activeDateKey] || [];
    if (!list.length) {
      showToast('Ngày đang xem chưa có công việc nào để xuất lịch .ics');
      return;
    }
    exportTasksToIcs(list, activeDateKey);
    showToast(`Đã xuất ${list.length} khung giờ ra file Google Calendar (.ics)!`);
  };

  const handleImportJson = (rawText: string) => {
    const imported = parseImportedBackup(rawText);
    if (!imported) {
      showToast('File JSON không hợp lệ, vui lòng kiểm tra lại');
      return;
    }
    setState(imported);
    showToast('Đã khôi phục dữ liệu khu vườn thành công!');
  };

  const handleQuickAddJump = () => {
    setActiveSection('sec-tasks');
    window.setTimeout(() => {
      quickInputRef.current?.focus();
    }, 60);
  };

  const handleJumpSection = (sectionId: WorkspaceSection) => {
    if (sectionId === 'sec-upcoming') {
      // Auto-materialize recurring tasks across the next 7 days so the board is always accurate
      setState((prev) => {
        let map = prev.tasksByDate;
        const td = getTodayDate();
        for (let off = 0; off <= 6; off++) {
          map = materializeRecurringForDate(map, addDays(td, off));
        }
        return map === prev.tasksByDate ? prev : { ...prev, tasksByDate: map };
      });
    }
    setActiveSection(sectionId);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  // INBOX (UNSCHEDULED) HANDLERS
  const inboxList: InboxItem[] = state.inbox || [];

  const handleAddInbox = (text: string, note: string, prio: Priority, duration: number) => {
    setState((prev) => ({
      ...prev,
      inbox: [
        { id: Date.now(), text, note, prio, duration, createdAt: tk },
        ...(prev.inbox || []),
      ],
    }));
    showToast(`Đã lưu "${text.slice(0, 24)}" vào Hộp việc`);
  };

  const handleDeleteInbox = (id: number) => {
    const target = inboxList.find((x) => x.id === id);
    if (!target) return;
    snapshotForUndo(`Đã xóa "${target.text.slice(0, 24)}" khỏi Hộp việc`);
    setState((prev) => ({ ...prev, inbox: (prev.inbox || []).filter((x) => x.id !== id) }));
  };

  const pickNextOpenTime = (existing: Task[], isTodayTarget: boolean, dur: number): string => {
    const startBase = isTodayTarget ? Math.max(9 * 60, Math.min(21 * 60, (clk.h + 1) * 60)) : 9 * 60;
    let cursor = startBase;
    const busy = existing.filter((t) => !t.done).map((t) => ({ s: timeToMins(t.time), e: timeToMins(t.time) + (t.duration || 30) }));
    for (let tries = 0; tries < 24; tries++) {
      const overlaps = busy.some((b) => cursor < b.e && cursor + dur > b.s);
      if (!overlaps) break;
      cursor += 30;
    }
    return minsToTime(Math.min(22 * 60 + 30, cursor));
  };

  const handleScheduleInboxItem = (id: number, targetOffset: 0 | 1) => {
    const item = inboxList.find((x) => x.id === id);
    if (!item) return;
    const targetDate = addDays(getTodayDate(), targetOffset);
    const targetDk = dateKey(targetDate);
    const dur = item.duration || 30;
    snapshotForUndo(`Đã đưa "${item.text.slice(0, 20)}" vào ${targetOffset === 0 ? 'Hôm nay' : 'Ngày mai'}`);
    setState((prev) => {
      const existing = prev.tasksByDate[targetDk] || [];
      const chosenTime = pickNextOpenTime(existing, targetOffset === 0, dur);
      const created: Task = {
        id: Date.now(),
        slot: slotFromTime(chosenTime),
        time: chosenTime,
        duration: dur,
        repeat: 'none',
        prio: item.prio,
        done: false,
        text: item.text,
        note: item.note,
      };
      return {
        ...prev,
        inbox: (prev.inbox || []).filter((x) => x.id !== id),
        tasksByDate: { ...prev.tasksByDate, [targetDk]: [...existing, created] },
      };
    });
  };

  const handleScheduleAllInboxToday = () => {
    if (!inboxList.length) return;
    snapshotForUndo(`Đã đưa ${inboxList.length} việc từ Hộp việc vào Hôm nay (AI xếp giờ)`);
    setState((prev) => {
      const existing = prev.tasksByDate[tk] || [];
      const added: Task[] = (prev.inbox || []).map((item, idx) => ({
        id: Date.now() + idx * 7,
        slot: 1,
        time: '14:00',
        duration: item.duration || 30,
        repeat: 'none',
        prio: item.prio,
        done: false,
        text: item.text,
        note: item.note,
      }));
      const { tasks: organized } = smartOrganizeDayTasks([...existing, ...added], clk.slot);
      return {
        ...prev,
        inbox: [],
        tasksByDate: { ...prev.tasksByDate, [tk]: organized },
      };
    });
    setDateOffset(0);
    setActiveSection('sec-tasks');
  };

  // 7-DAY UPCOMING BOARD HANDLERS
  const handleAddTaskOnDate = (dk: string, rawText: string) => {
    const parsed = parseSmartTaskInput(rawText);
    const clean = parsed.cleanText.trim();
    if (!clean) return;
    const dur = parsed.detectedDuration || 30;
    const chosenTime = parsed.detectedTime || pickNextOpenTime(state.tasksByDate[dk] || [], dk === tk, dur);
    updateDateTasks(dk, (arr) => [
      ...arr,
      {
        id: Date.now(),
        slot: parsed.detectedSlot !== null ? parsed.detectedSlot : slotFromTime(chosenTime),
        time: chosenTime,
        duration: dur,
        repeat: parsed.detectedRepeat || 'none',
        prio: parsed.detectedPrio || 'mid',
        done: false,
        text: clean,
        note: '',
      },
    ]);
    showToast(`Đã thêm "${clean.slice(0, 22)}" (${chosenTime})`);
  };

  const handleMoveTaskToNextDay = (fromDk: string, toDk: string, taskId: number) => {
    const list = state.tasksByDate[fromDk] || [];
    const target = list.find((t) => t.id === taskId);
    if (!target) return;
    snapshotForUndo(`Đã dời "${target.text.slice(0, 22)}" sang ngày kế tiếp`);
    setState((prev) => ({
      ...prev,
      tasksByDate: {
        ...prev.tasksByDate,
        [fromDk]: (prev.tasksByDate[fromDk] || []).filter((t) => t.id !== taskId),
        [toDk]: [...(prev.tasksByDate[toDk] || []), { ...target, id: Date.now() }],
      },
    }));
  };

  const upcomingUndoneCount = [0, 1, 2, 3, 4, 5, 6].reduce((sum, off) => {
    const dk = dateKey(addDays(getTodayDate(), off));
    return sum + (state.tasksByDate[dk] || []).filter((t) => !t.done).length;
  }, 0);
  const journalCount = Object.keys(state.reflections || {}).length;

  const elapsedSec = timerMin * 60 - timerSec;

  const renderTasksBlock = () => (
    <TasksView
      clk={clk}
      dateOffset={dateOffset}
      onChangeDateOffset={handleChangeDateOffset}
      tasks={activeTasks}
      tasksByDate={state.tasksByDate}
      pinnedId={state.pinnedId}
      todayFocusMins={todayFocusMins}
      timerMin={timerMin}
      timerSec={timerSec}
      timerOn={timerOn}
      onToggleTimer={() => setTimerOn((v) => !v)}
      onSetPreset={(m) => {
        setTimerOn(false);
        setTimerMin(m);
        setTimerSec(m * 60);
      }}
      onResetTimer={() => {
        setTimerOn(false);
        setTimerSec(timerMin * 60);
      }}
      onLogNow={() => {
        const mins = Math.max(1, Math.round(elapsedSec / 60));
        setTimerOn(false);
        setTimerSec(timerMin * 60);
        logFocusMinutes(mins);
      }}
      onOpenZen={() => setZenOpen(true)}
      onAddTask={handleAddTask}
      onToggleTask={(id) => handleToggleTask(activeDateKey, id)}
      onUpdateTask={handleUpdateTask}
      onDeleteTask={handleDeleteTask}
      onTogglePrio={handleTogglePrio}
      onPinTask={handlePinTask}
      onMoveSlot={handleMoveSlot}
      onCarryOverdue={handleCarryOverdue}
      onCarryYesterdayToToday={handleCarryPastDayToToday}
      onClearDone={handleClearDone}
      onToggleSubtask={handleToggleSubtask}
      onSetSubtasks={handleSetSubtasks}
      onOpenShutdown={() => setShutdownOpen(true)}
      geminiApiKey={state.geminiApiKey}
      onJumpWeek={() => handleJumpSection('sec-week')}
      quickInputRef={quickInputRef}
    />
  );

  const renderHabitsBlock = () => (
    <HabitsView
      habits={state.habits}
      lastAnim={lastHabitAnim}
      onToggleHabitDay={handleToggleHabitDay}
      onToggleFreezeToday={handleToggleFreezeToday}
      onAddHabit={handleAddHabit}
      onEditHabit={handleEditHabit}
      onDeleteHabit={handleDeleteHabit}
    />
  );

  const renderWeekBlock = () => (
    <WeekView
      state={state}
      onCycleGoal={() => {
        const opts = [45, 60, 90];
        const next = opts[(opts.indexOf(state.goalMins) + 1) % opts.length];
        setState((prev) => ({ ...prev, goalMins: next }));
        showToast(`Mục tiêu tập trung: ${next} phút/ngày`);
      }}
    />
  );

  return (
    <>
      <IconSprite />

      {screen === 'landing' && (
        <LandingView
          clk={clk}
          theme={state.theme}
          onToggleTheme={handleToggleTheme}
          onCycleSky={handleCycleSky}
          onStartOnboarding={() => setScreen('onboarding')}
          onEnterDemo={() => {
            const demo = buildDemoState(true);
            demo.theme = state.theme;
            setState(demo);
            setScreen('app');
            showToast('Chào mừng bạn đến với bàn làm việc Nhịp!');
          }}
        />
      )}

      {screen === 'onboarding' && (
        <OnboardingView
          onBack={() => setScreen('landing')}
          onUseDemo={() => {
            const demo = buildDemoState(true);
            demo.theme = state.theme;
            setState(demo);
            setScreen('app');
            showToast('Đã mở khu vườn mẫu để bạn khám phá!');
          }}
          onComplete={(name, goalMins, selected) => {
            const custom = buildPersonalizedState(name, goalMins, selected);
            custom.theme = state.theme;
            setState(custom);
            setScreen('app');
            showToast(`Chào mừng ${custom.name}! Hạt giống đầu tiên đã được gieo.`);
          }}
        />
      )}

      {screen === 'app' && (
        <AppShell
          activeSection={activeSection}
          onSelectSection={handleJumpSection}
          onOpenDrawer={(tab) => {
            setDrawerTab(tab);
            setDrawerOpen(true);
          }}
          onOpenCmdK={() => setCmdKOpen(true)}
          onOpenShutdown={() => setShutdownOpen(true)}
          userName={state.name}
          todayPct={todayPct}
          todayFocusMins={todayFocusMins}
          inboxCount={inboxList.length}
          upcomingCount={upcomingUndoneCount}
          journalCount={journalCount}
          tasksDone={td}
          tasksTotal={tt}
          habitsDone={hd}
          habitsTotal={ht}
          theme={state.theme}
          onToggleTheme={handleToggleTheme}
          timerSec={timerSec}
          timerOn={timerOn}
          onOpenZen={() => setZenOpen(true)}
          toast={toast}
          onUndo={handleUndo}
        >
          {activeSection === 'sec-inbox' && (
            <div id="sec-inbox" className="ws-page fade-in">
              <InboxView
                items={inboxList}
                onAddInbox={handleAddInbox}
                onDeleteInbox={handleDeleteInbox}
                onScheduleItem={handleScheduleInboxItem}
                onScheduleAllToday={handleScheduleAllInboxToday}
              />
            </div>
          )}

          {activeSection === 'sec-tasks' && (
            <div id="sec-tasks" className="ws-page fade-in">
              {renderTasksBlock()}
            </div>
          )}

          {activeSection === 'sec-upcoming' && (
            <div id="sec-upcoming" className="ws-page fade-in">
              <UpcomingView
                tasksByDate={state.tasksByDate}
                onToggleTaskOnDate={handleToggleTask}
                onAddTaskOnDate={handleAddTaskOnDate}
                onMoveTaskToNextDay={handleMoveTaskToNextDay}
                onOpenDayInTasks={(off) => {
                  handleChangeDateOffset(off);
                  handleJumpSection('sec-tasks');
                }}
              />
            </div>
          )}

          {activeSection === 'sec-habits' && (
            <div id="sec-habits" className="ws-page fade-in">
              {renderHabitsBlock()}
            </div>
          )}

          {activeSection === 'sec-week' && (
            <div id="sec-week" className="ws-page fade-in">
              {renderWeekBlock()}
            </div>
          )}

          {activeSection === 'sec-journal' && (
            <div id="sec-journal" className="ws-page fade-in">
              <JournalView state={state} onOpenShutdown={() => setShutdownOpen(true)} />
            </div>
          )}
        </AppShell>
      )}

      <GardenDrawerModal
        open={drawerOpen}
        initialTab={drawerTab}
        onClose={() => setDrawerOpen(false)}
        state={state}
        onUpdateProfile={(patch) => {
          setState((prev) => ({ ...prev, ...patch }));
          showToast('Đã lưu cài đặt khu vườn');
        }}
        onToggleTheme={handleToggleTheme}
        onToggleNotifications={handleToggleNotifications}
        onExportIcs={handleExportIcsToday}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onResetDemo={() => {
          const demo = buildDemoState(true);
          demo.theme = state.theme;
          setState(demo);
          setDateOffset(0);
          showToast('Đã khôi phục dữ liệu mẫu mặc định');
        }}
        onRevisitLanding={() => setScreen('landing')}
        onRestartOnboarding={() => setScreen('onboarding')}
      />

      <CommandPaletteModal
        open={cmdKOpen}
        onClose={() => setCmdKOpen(false)}
        state={state}
        onJumpSection={handleJumpSection}
        onJumpDateOffset={handleChangeDateOffset}
        onOpenZen={() => setZenOpen(true)}
        onOpenShutdown={() => setShutdownOpen(true)}
        onOpenDrawer={(tab) => {
          setDrawerTab(tab);
          setDrawerOpen(true);
        }}
        onSmartScheduleToday={handleSmartScheduleToday}
        onExportIcsToday={handleExportIcsToday}
        onToggleTheme={handleToggleTheme}
        onQuickAdd={handleQuickAddJump}
        onToggleHabitToday={(habitId) => handleToggleHabitDay(habitId, tk)}
      />

      <DailyShutdownModal
        open={shutdownOpen}
        onClose={() => setShutdownOpen(false)}
        state={state}
        onMoveUndoneToTomorrow={handleMoveTodayUndoneToTomorrow}
        onSaveReflection={handleSaveReflection}
      />

      <ZenFocusOverlay
        open={zenOpen}
        onClose={() => setZenOpen(false)}
        focusTask={focusTask}
        timerMin={timerMin}
        timerSec={timerSec}
        timerOn={timerOn}
        todayFocusMins={todayFocusMins}
        ambientSound={state.ambientSound}
        onToggleTimer={() => setTimerOn((v) => !v)}
        onSetPreset={(m) => {
          setTimerOn(false);
          setTimerMin(m);
          setTimerSec(m * 60);
        }}
        onResetTimer={() => {
          setTimerOn(false);
          setTimerSec(timerMin * 60);
        }}
        onLogNow={() => {
          const mins = Math.max(1, Math.round(elapsedSec / 60));
          setTimerOn(false);
          setTimerSec(timerMin * 60);
          logFocusMinutes(mins);
        }}
        onCompleteFocusTask={(id) => handleToggleTask(tk, id)}
        onChangeAmbient={(ambientSound: AmbientSound) => setState((prev) => ({ ...prev, ambientSound }))}
      />
    </>
  );
}
export default App;
