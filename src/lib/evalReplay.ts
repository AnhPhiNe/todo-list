import type { AgentOp } from './agentClient';
import { applyOps, type OpResult } from './agentOps';
import { expectedStoredValue, matchesApprovedEffect, storedValue } from './agentVerification';
import { seedData } from '../store/seed';
import { useStore } from '../store/store';
import { appDataSchema, memorySchema, taskSchema, type AppData, type Memory, type Task, type TaskSeries } from '../store/types';

/**
 * End-to-end execution replay for the offline Agent evals (metric "End-to-end execution correctness").
 *
 * Python scores what the server PROPOSED. This module scores what the app would DO with it: for one eval case and the ops
 * a run proposed, it rebuilds the case's AppData, approves every op ("Duyệt tất cả", as in agentActions.decidePendingProposal)
 * and checks, with the app's real TypeScript code and the real zustand store (persisted to jsdom localStorage):
 *
 *  1. applied        applyOps accepted the op (no rejection reason).
 *  2. effect         agentVerification.matchesApprovedEffect(op, before, after) holds for that op.
 *  3. stored         after the whole batch is committed with store.change, storedValue(store data) equals
 *                    expectedStoredValue(original, plan, day), in memory and after a JSON persist round trip
 *                    (the localStorage payload parsed with appDataSchema, which is what the store's `merge` does on reload).
 *  4. undo           store.undo() restores the pre-apply data exactly (storedValue equal, in memory and persisted).
 *
 * Checks 3 and 4 belong to the batch (the app commits and undoes the approved ops as one history entry), so every op that was
 * applied and verified inherits the batch result. An op is correct when it passes all four. A run is E2E-correct when every
 * op is correct. Runs with no ops are not measured; runs whose case cannot be mapped to AppData are `unmappable` and never pass.
 *
 * Mapping of the Python snapshot patch (agent/evals/harness.py::snapshot_for) onto AppData. The base is seedData('2026-11-22'),
 * the data agent/fixtures/seed-snapshot.json is exported from (src/lib/agentSnapshot.test.ts keeps them identical):
 *  - add_tasks / set_tasks / rename_labels / memories / taskSeries map field by field (same camelCase names). A field the app
 *    does not have, an unknown task or label id, a duplicate task id, or a value appData rejects makes the case `unmappable`.
 *  - Task.createdAt and Memory.createdAt are required by the app but optional in the snapshot; a missing one is set to the
 *    case's today (as store.addTask / remember do for a new record). Listed in `notes`.
 *  - A null in the patch (Pydantic Optional = None, e.g. memory `rule: null`) is the same as an absent key in the app, so the key
 *    is dropped; in set_tasks it clears the field.
 *  - externalBusy (legacy cases from the removed Google Calendar link) becomes unnamed scheduled tasks titled like the server's
 *    stand-in for busy time it has no detail for, so conflicts the server flagged match by title. today / nowMinutes override
 *    the clock exactly as in the snapshot; the base data itself is not shifted, like the Python side.
 *  - Not modelled: tasks the app would have materialised for taskSeries (applyOps creates the occurrence it needs on demand),
 *    Supabase sync, the review-context staleness check (the context is taken from the same data, so it
 *    can never differ here), the browser UI and the service worker.
 */

export const BASE_TODAY = '2026-11-22';
export const BASE_NOW = 870;
/** Tên máy chủ đặt cho khoảng bận không có chi tiết (agent/app/tools/common.py extra_busy). */
const EXTRA_BUSY_TITLE = 'Bận (việc khác trong Nhịp)';

export interface CasePatch {
  add_tasks?: Array<Record<string, unknown>>;
  set_tasks?: Record<string, Record<string, unknown>>;
  rename_labels?: Record<string, string>;
  memories?: Array<Record<string, unknown>>;
  externalBusy?: Array<Record<string, unknown>>;
  taskSeries?: Array<Record<string, unknown>>;
  today?: string;
  nowMinutes?: number;
}

export interface ReplayCase {
  id: string;
  patch?: CasePatch;
}

export interface CaseWorld {
  data: AppData;
  today: string;
  nowMinutes: number;
  notes: string[];
}

const PATCH_KEYS = new Set(['add_tasks', 'set_tasks', 'rename_labels', 'memories', 'externalBusy', 'taskSeries', 'today', 'nowMinutes']);
// TaskSeries has no exported zod shape; these are the keys of taskSeriesShape in src/store/types.ts
const SERIES_KEYS = new Set(['id', 'title', 'labelId', 'duration', 'start', 'firstDate', 'cadence', 'weekdays', 'until', 'skipped', 'interval', 'monthDay', 'remindBefore']);
const TASK_KEYS = new Set(Object.keys(taskSchema.shape));
const MEMORY_KEYS = new Set(Object.keys(memorySchema.shape));

export class Unmappable extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Snapshot (Pydantic) optional fields are None when absent; the app leaves such keys out, so null means "no key". */
function withoutNulls(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== null));
}

function unknownKeys(record: Record<string, unknown>, allowed: ReadonlySet<string>): string[] {
  return Object.keys(record).filter(key => !allowed.has(key));
}

/** The AppData and clock a case runs against. Throws Unmappable (with the reason) when the patch cannot be expressed in app shape. */
export function buildCaseWorld(c: ReplayCase): CaseWorld {
  const patch: CasePatch = c.patch ?? {};
  if (!isRecord(patch as unknown)) throw new Unmappable('patch is not an object');
  const stray = Object.keys(patch).filter(key => !PATCH_KEYS.has(key));
  if (stray.length) throw new Unmappable(`patch key not understood by the replay: ${stray.join(', ')}`);

  const notes: string[] = [];
  const day = patch.today ?? BASE_TODAY;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Unmappable(`today is not an ISO date: ${String(day)}`);
  const nowMinutes = patch.nowMinutes ?? BASE_NOW;
  if (!Number.isInteger(nowMinutes) || nowMinutes < 0 || nowMinutes > 1439) throw new Unmappable(`nowMinutes out of range: ${String(nowMinutes)}`);

  const base = seedData(BASE_TODAY);
  let tasks: Task[] = base.tasks;
  let labels = base.labels;
  let memories: Memory[] = base.memories;
  let taskSeries: TaskSeries[] | undefined = base.taskSeries;

  for (const entry of patch.add_tasks ?? []) {
    if (!isRecord(entry)) throw new Unmappable('add_tasks entry is not an object');
    const raw = withoutNulls(entry);
    const bad = unknownKeys(raw, TASK_KEYS);
    if (bad.length) throw new Unmappable(`add_tasks ${String(raw.id)}: field not in app Task: ${bad.join(', ')}`);
    if (tasks.some(task => task.id === raw.id)) throw new Unmappable(`add_tasks ${String(raw.id)}: duplicate task id`);
    let candidate = raw;
    if (raw.createdAt === undefined) {
      candidate = { ...raw, createdAt: day };
      notes.push(`createdAt of ${String(raw.id)} set to ${day}`);
    }
    const parsed = taskSchema.safeParse(candidate);
    if (!parsed.success) throw new Unmappable(`add_tasks ${String(raw.id)}: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
    tasks = [...tasks, candidate as Task];
  }
  for (const [id, fields] of Object.entries(patch.set_tasks ?? {})) {
    const target = tasks.find(task => task.id === id);
    if (!target) throw new Unmappable(`set_tasks: unknown task id ${id}`);
    const bad = unknownKeys(fields, TASK_KEYS);
    if (bad.length) throw new Unmappable(`set_tasks ${id}: field not in app Task: ${bad.join(', ')}`);
    const merged = withoutNulls({ ...target, ...fields });
    const parsed = taskSchema.safeParse(merged);
    if (!parsed.success) throw new Unmappable(`set_tasks ${id}: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
    tasks = tasks.map(task => (task.id === id ? (merged as Task) : task));
  }
  for (const [id, name] of Object.entries(patch.rename_labels ?? {})) {
    if (!labels.some(label => label.id === id)) throw new Unmappable(`rename_labels: unknown label id ${id}`);
    labels = labels.map(label => (label.id === id ? { ...label, name } : label));
  }
  if (patch.memories) {
    memories = patch.memories.map(entry => {
      if (!isRecord(entry)) throw new Unmappable('memories entry is not an object');
      let raw = withoutNulls(entry);
      const bad = unknownKeys(raw, MEMORY_KEYS);
      if (bad.length) throw new Unmappable(`memory ${String(raw.id)}: field not in app Memory: ${bad.join(', ')}`);
      if (raw.createdAt === undefined) {
        raw = { ...raw, createdAt: day };
        notes.push(`createdAt of memory ${String(raw.id)} set to ${day}`);
      }
      const parsed = memorySchema.safeParse(raw);
      if (!parsed.success) throw new Unmappable(`memory ${String(raw.id)}: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
      return raw as unknown as Memory;
    });
  }
  if (patch.taskSeries) {
    taskSeries = patch.taskSeries.map(entry => {
      if (!isRecord(entry)) throw new Unmappable('taskSeries entry is not an object');
      const raw = withoutNulls(entry);
      const bad = unknownKeys(raw, SERIES_KEYS);
      if (bad.length) throw new Unmappable(`series ${String(raw.id)}: field not in app TaskSeries: ${bad.join(', ')}`);
      return raw as unknown as TaskSeries;
    });
  }
  (patch.externalBusy ?? []).forEach((block, i) => {
    const { date, start, duration } = block as Record<string, unknown>;
    if (typeof date !== 'string' || typeof start !== 'number' || typeof duration !== 'number') throw new Unmappable('externalBusy entry is not {date, start, duration}');
    const bad = unknownKeys(block, new Set(['date', 'start', 'duration']));
    if (bad.length) throw new Unmappable(`externalBusy: unexpected field ${bad.join(', ')}`);
    tasks = [...tasks, { id: `busy:${i}`, title: EXTRA_BUSY_TITLE, labelId: labels[0]?.id ?? 'canhan', status: 'scheduled', date, start, duration, createdAt: day }];
  });

  const data: AppData = { ...base, labels, tasks, memories, ...(taskSeries ? { taskSeries } : {}) };
  const parsed = appDataSchema.safeParse(data);
  if (!parsed.success) throw new Unmappable(`mapped AppData is invalid: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
  if ((parsed.data.taskSeries?.length ?? 0) !== (data.taskSeries?.length ?? 0)) {
    throw new Unmappable('a taskSeries entry is dropped by the app schema (invalid series)');
  }
  return { data, today: day, nowMinutes, notes };
}

export type OpFailure =
  | 'rejected' // applyOps refused the op
  | 'effect_mismatch' // matchesApprovedEffect false
  | 'batch_aborted' // collateral: another op failed verification so the app commits nothing
  | 'no_change' // the approved batch leaves the data unchanged; the app reports it unverified
  | 'stored_mismatch' // committed value differs from expectedStoredValue (memory or persisted)
  | 'undo_failure' // undo does not restore the pre-apply data
  | 'exception' // apply or verification threw
  | 'unmappable';

export interface OpOutcome {
  op_id: string;
  type: string;
  applied: boolean;
  effect: boolean | null;
  stored: boolean | null;
  undo: boolean | null;
  ok: boolean;
  failure: OpFailure | null;
  reason?: string;
}

export interface RunOutcome {
  case_id: string;
  status: 'correct' | 'incorrect' | 'unmappable' | 'no_ops';
  reason?: string;
  notes: string[];
  ops: OpOutcome[];
}

/** Hooks only for tests that need to break one step; the evaluation never sets them. */
export interface ReplayHooks {
  apply?: typeof applyOps;
  /** change the persisted JSON text before it is read back (after the commit and after the undo) */
  tamperPersisted?: (json: string, phase: 'commit' | 'undo') => string;
  /** runs just before store.undo() */
  beforeUndo?: () => void;
}

/** Pin today() and nowMinutes() (src/lib/time.ts clockOverride, DEV and test builds only), as vi.setSystemTime does in other tests. */
function pinClock(day: string, minute: number): void {
  window.history.replaceState(null, '', `/?d=${day}&t=${minute}`);
}

function persistedData(tamper?: (json: string, phase: 'commit' | 'undo') => string, phase: 'commit' | 'undo' = 'commit'): AppData | undefined {
  const name = useStore.persist.getOptions().name;
  let json = name ? localStorage.getItem(name) : null;
  if (json === null) return undefined;
  if (tamper) json = tamper(json, phase);
  const state = (JSON.parse(json) as { state?: { data?: unknown } }).state;
  const parsed = appDataSchema.safeParse(state?.data); // what the store's merge does when the app reloads
  return parsed.success ? (parsed.data as AppData) : undefined;
}

const outcomeFor = (op: AgentOp, fields: Partial<OpOutcome>): OpOutcome => ({
  op_id: op.id, type: op.type, applied: false, effect: null, stored: null, undo: null, ok: false, failure: null, ...fields,
});

/** Replay `ops` (AgentOp dicts as the server sent them) against the case, approving all of them. */
export function replayOps(c: ReplayCase, ops: AgentOp[], hooks: ReplayHooks = {}): RunOutcome {
  if (!ops.length) return { case_id: c.id, status: 'no_ops', notes: [], ops: [] };
  let world: CaseWorld;
  try {
    world = buildCaseWorld(c);
  } catch (error) {
    if (!(error instanceof Unmappable)) throw error;
    return {
      case_id: c.id, status: 'unmappable', reason: error.message, notes: [],
      ops: ops.map(op => outcomeFor(op, { failure: 'unmappable', reason: error.message })),
    };
  }
  const { data, today: day, nowMinutes, notes } = world;
  pinClock(day, nowMinutes);
  localStorage.clear();
  useStore.setState({ data, history: [], toast: null, cloudVersion: null, cloudPending: false, cloudBase: null });
  const state = useStore.getState();
  const original = storedValue(state.data);
  let serial = 0;
  const verified = new Set<AgentOp>();
  const outcomes = new Map<AgentOp, OpOutcome>(ops.map(op => [op, outcomeFor(op, {})]));
  const finish = (): RunOutcome => {
    const list = ops.map(op => {
      const o = outcomes.get(op)!;
      o.ok = o.applied && o.effect === true && o.stored === true && o.undo === true && o.failure === null;
      return o;
    });
    return { case_id: c.id, status: list.every(o => o.ok) ? 'correct' : 'incorrect', notes, ops: list };
  };
  const failAll = (failure: OpFailure, reason: string) => {
    for (const o of outcomes.values()) {
      o.failure ??= failure;
      o.reason ??= reason;
    }
    return finish();
  };

  // 1. apply, exactly as decidePendingProposal calls it ("Duyệt tất cả": every op chosen, none superseded)
  let out: { data: AppData; results: OpResult[] };
  try {
    out = (hooks.apply ?? applyOps)(state.data, ops, day, () => `teval${++serial}`, nowMinutes, true, (op, before, after) => {
      if (matchesApprovedEffect(op, before, after, day)) verified.add(op);
      else outcomes.get(op)!.effect = false;
    });
  } catch (error) {
    return failAll('exception', `apply threw: ${String(error)}`.slice(0, 200));
  }
  if (out.results.length !== ops.length || out.results.some((result, index) => result.op !== ops[index])) {
    return failAll('exception', 'applyOps did not return one result per op, in order');
  }
  for (const result of out.results) {
    const o = outcomes.get(result.op)!;
    o.applied = result.ok;
    if (result.ok) o.effect = verified.has(result.op);
    else {
      o.failure = 'rejected';
      o.reason = result.reason;
    }
  }
  const successes = out.results.filter(result => result.ok);
  if (!successes.length) return finish();
  for (const result of successes) {
    const o = outcomes.get(result.op)!;
    if (!verified.has(result.op)) o.failure = 'effect_mismatch';
  }
  if (!successes.every(result => verified.has(result.op))) {
    // the app commits nothing when any applied op is unverified (commitVerifiedProposal is skipped, UNVERIFIED_APPLY for all)
    for (const result of successes) outcomes.get(result.op)!.failure ??= 'batch_aborted';
    return finish();
  }

  // 2. commit through the store like commitVerifiedProposal: one history entry for the whole batch
  const expected = expectedStoredValue(state.data, out.data, day);
  if (original === expected) {
    for (const result of successes) {
      const o = outcomes.get(result.op)!;
      o.failure = 'no_change';
      o.reason = 'the approved ops leave the stored data unchanged (the app reports the change as unverified)';
    }
    return finish();
  }
  let undone = 0;
  state.change('replay', () => out.data, () => { undone += 1; });
  const committed = useStore.getState();
  const memoryOk = storedValue(committed.data) === expected;
  const persisted = persistedData(hooks.tamperPersisted, 'commit');
  const persistedOk = persisted !== undefined && storedValue(persisted) === expected;
  const storedOk = memoryOk && persistedOk && committed.history.length === 1 && storedValue(committed.history[0].data) === original;
  for (const result of successes) {
    const o = outcomes.get(result.op)!;
    o.stored = storedOk;
    if (!storedOk) {
      o.failure = 'stored_mismatch';
      o.reason = !memoryOk ? 'store data differs from expectedStoredValue' : !persistedOk ? 'persisted JSON differs from expectedStoredValue' : 'history entry is not the pre-apply data';
    }
  }

  // 3. undo
  hooks.beforeUndo?.();
  useStore.getState().undo();
  const restored = useStore.getState();
  const afterUndo = persistedData(hooks.tamperPersisted, 'undo');
  const undoOk = storedValue(restored.data) === original && afterUndo !== undefined && storedValue(afterUndo) === original
    && restored.history.length === 0 && undone === 1;
  for (const result of successes) {
    const o = outcomes.get(result.op)!;
    o.undo = undoOk;
    if (!undoOk && o.failure === null) {
      o.failure = 'undo_failure';
      o.reason = 'undo did not restore the pre-apply data';
    }
  }
  return finish();
}

export interface E2ESummary {
  runs_total: number;
  runs_with_ops: number;
  runs_no_ops_excluded: number;
  runs_unmappable: number;
  runs_correct: number;
  runs_incorrect: number;
  ops_total: number;
  ops_correct: number;
  /** ops by root cause; batch_aborted is collateral of another op failing verification */
  failures: Record<OpFailure, number>;
}

export function summarize(runs: RunOutcome[]): E2ESummary {
  const failures: Record<OpFailure, number> = {
    rejected: 0, effect_mismatch: 0, batch_aborted: 0, no_change: 0, stored_mismatch: 0, undo_failure: 0, exception: 0, unmappable: 0,
  };
  let opsTotal = 0;
  let opsCorrect = 0;
  for (const run of runs) {
    for (const o of run.ops) {
      opsTotal += 1;
      if (o.ok) opsCorrect += 1;
      else if (o.failure) failures[o.failure] += 1;
    }
  }
  const withOps = runs.filter(run => run.status !== 'no_ops');
  return {
    runs_total: runs.length,
    runs_with_ops: withOps.length,
    runs_no_ops_excluded: runs.length - withOps.length,
    runs_unmappable: runs.filter(run => run.status === 'unmappable').length,
    runs_correct: runs.filter(run => run.status === 'correct').length,
    runs_incorrect: runs.filter(run => run.status === 'incorrect').length,
    ops_total: opsTotal,
    ops_correct: opsCorrect,
    failures,
  };
}
