export type ThemeMode = 'light' | 'dark';
export type Priority = 'high' | 'mid' | 'low';
export type TimeSlot = 0 | 1 | 2;
export type AppTab = 'today' | 'tasks' | 'habits' | 'week' | 'garden';
export type WorkspaceSection =
  | 'sec-inbox'
  | 'sec-tasks'
  | 'sec-upcoming'
  | 'sec-habits'
  | 'sec-week'
  | 'sec-journal';
export type AmbientSound = 'off' | 'rain' | 'wind';
export type HabitStageKind = 'gold' | 'bloom' | 'sprout' | 'bud' | 'wilt';
export type TaskRepeat = 'none' | 'daily' | 'weekdays';

export interface Subtask {
  id: number;
  text: string;
  done: boolean;
}

export interface InboxItem {
  id: number;
  text: string;
  note: string;
  prio: Priority;
  duration?: number;
  createdAt: string;
}

export interface Task {
  id: number;
  slot: TimeSlot;
  time: string;
  duration?: number;
  repeat?: TaskRepeat;
  sourceRepeatId?: number;
  subtasks?: Subtask[];
  prio: Priority;
  done: boolean;
  text: string;
  note: string;
}

export interface Habit {
  id: number;
  species: 0 | 1 | 2 | 3;
  text: string;
  short: string;
  color: string;
  log: Record<string, boolean>;
  freezeLog?: Record<string, boolean>;
}

export interface TaskHistoryEntry {
  done: number;
  all: number;
  top: string;
}

export interface DailyReflection {
  note: string;
  mood: 'sunny' | 'calm' | 'tired';
  closedAt: string;
}

export interface AppState {
  schemaVersion?: number;
  hasOnboarded: boolean;
  theme: ThemeMode;
  name: string;
  skyMode: number;
  goalMins: number;
  bellEnabled: boolean;
  notificationsEnabled?: boolean;
  geminiApiKey?: string;
  ambientSound: AmbientSound;
  pinnedId: number | null;
  inbox?: InboxItem[];
  tasksByDate: Record<string, Task[]>;
  focusLog: Record<string, number>;
  taskHist: Record<string, TaskHistoryEntry>;
  reflections?: Record<string, DailyReflection>;
  habits: Habit[];
}

export interface ClockInfo {
  h: number;
  period: 'dawn' | 'day' | 'dusk' | 'night';
  label: string;
  slot: TimeSlot;
  clock: string;
  dayPct: number;
}

export interface HabitStage {
  s: number;
  st: HabitStageKind;
  lbl: string;
  frozenToday?: boolean;
}

export interface WeekDaySummary {
  d: string;
  full: string;
  dk: string;
  isToday: boolean;
  isFut: boolean;
  focus: number;
  rate: number;
  tDone: number;
  tAll: number;
  hBits: number[];
  topTask: string;
}

export interface WeekSummary {
  rangeLabel: string;
  days: WeekDaySummary[];
  totalFocus: number;
  avgRate: number;
  bestFocus: WeekDaySummary;
  focusDelta: number;
  rateDelta: number;
  wkTarget: number;
  wkGoalPct: number;
  elapsedCount: number;
}

export interface ToastState {
  msg: string;
  canUndo: boolean;
  visible: boolean;
}
