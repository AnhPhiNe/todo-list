/**
 * End-to-end execution replay of an eval results file through the app's real apply/verify/undo code (src/lib/evalReplay.ts).
 *
 *   EVAL_E2E_RESULTS=agent/evals/results/v25-430.json npx vitest run --config scripts/eval-e2e.vitest.config.ts
 *
 * Environment:
 *   EVAL_E2E_RESULTS           results JSON (streaming {"runs": [...]} or run.py {model: [runs]}), required
 *   EVAL_E2E_OUT               output path (default: <results minus .json>-e2e.json)
 *   EVAL_E2E_MODEL             model key when a run.py file holds several (default: the first)
 *   EVAL_E2E_INCLUDE_HELD_OUT  "1" to also replay split == "held-out" rows (and then read agent/evals/extended_held_out.jsonl).
 *                              Without it those rows are skipped and that file is never opened.
 *
 * Output: {source, model, method, summary, runs: [{case_id, status, ops: [...]}]}; agent/evals/metrics.py reads it
 * (python -m evals.metrics RESULTS.json picks up the sibling -e2e.json, or pass --e2e PATH).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { AgentOp } from '../src/lib/agentClient';
import { replayOps, summarize, type ReplayCase, type RunOutcome } from '../src/lib/evalReplay';

// process exists under Node only; not declared globally so browser code cannot reach for it
const nodeProcess = (globalThis as unknown as { process: { cwd(): string; env: Record<string, string | undefined> } }).process;
const env = nodeProcess.env;
const root = nodeProcess.cwd();

interface ResultRun {
  case_id: string;
  ops?: AgentOp[];
  split?: string | null;
  error?: string | null;
}

function readJsonl(path: string): ReplayCase[] {
  return readFileSync(path, 'utf8').split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line) as ReplayCase);
}

function loadRuns(file: string, contents: string, model?: string): { model: string; runs: ResultRun[] } {
  const data = JSON.parse(contents.replace(/^\uFEFF/, '')) as Record<string, unknown>;
  if (Array.isArray(data.runs)) return { model: typeof data.model === 'string' ? data.model : 'unknown', runs: data.runs as ResultRun[] };
  const key = model ?? Object.keys(data)[0];
  if (!key || !Array.isArray(data[key])) throw new Error(`no runs found in ${file}`);
  return { model: key, runs: data[key] as ResultRun[] };
}

describe('eval end-to-end replay', () => {
  const results = env.EVAL_E2E_RESULTS;
  it.skipIf(!results)('replays every proposed op through the app and writes -e2e.json', () => {
    const file = resolve(root, results!);
    const contents = readFileSync(file, 'utf8');
    const { model, runs } = loadRuns(file, contents, env.EVAL_E2E_MODEL);
    const heldOut = env.EVAL_E2E_INCLUDE_HELD_OUT === '1';
    const evals = resolve(root, 'agent/evals');
    // the held-out file is opened only when explicitly asked for
    const cases = new Map<string, ReplayCase>();
    for (const name of ['cases.jsonl', 'task_names.jsonl', 'extended_development.jsonl', ...(heldOut ? ['extended_held_out.jsonl'] : [])]) {
      for (const c of readJsonl(resolve(evals, name))) cases.set(c.id, c);
    }
    const skipped: string[] = [];
    const outcomes: RunOutcome[] = [];
    for (const run of runs) {
      if (run.split === 'held-out' && !heldOut) {
        skipped.push(run.case_id);
        continue;
      }
      const c = cases.get(run.case_id);
      if (!c) {
        const ops = run.ops ?? [];
        outcomes.push({
          case_id: run.case_id, status: ops.length ? 'unmappable' : 'no_ops', notes: [],
          ...(ops.length ? { reason: 'case not found in the case files' } : {}),
          ops: ops.map(op => ({ op_id: op.id, type: op.type, applied: false, effect: null, stored: null, undo: null, ok: false, failure: 'unmappable' as const })),
        });
        continue;
      }
      outcomes.push(replayOps(c, run.ops ?? []));
    }
    const summary = summarize(outcomes);
    const out = env.EVAL_E2E_OUT ? resolve(root, env.EVAL_E2E_OUT) : file.replace(/\.json$/i, '') + '-e2e.json';
    writeFileSync(out, JSON.stringify({
      source: basename(file),
      source_sha256: createHash('sha256').update(contents).digest('hex'),
      model,
      method: 'app-side replay: applyOps -> matchesApprovedEffect -> store.change + persisted JSON round trip vs expectedStoredValue -> undo (src/lib/evalReplay.ts)',
      held_out_included: heldOut,
      skipped_held_out: skipped.length,
      summary,
      runs: outcomes,
    }, null, 1) + '\n', 'utf8');
    console.log(`wrote ${out}`, JSON.stringify(summary));
    expect(outcomes.length + skipped.length).toBe(runs.length);
  });
});
