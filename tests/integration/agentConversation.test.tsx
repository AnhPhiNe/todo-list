import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { closeOlderProposals, closeWithdrawn, decideProposal, outcomeNote, undoProposal } from '../../src/lib/agentActions';
import type { AgentOp } from '../../src/lib/agentClient';
import { SUPERSEDED, reviewContext } from '../../src/lib/agentOps';
import { pendingBlocks } from '../../src/lib/agentPending';
import { buildSnapshot, snapshotVersion, taskNameKey } from '../../src/lib/agentSnapshot';
import { chosenOf } from '../../src/lib/proposalEdit';
import { liveProposal } from '../../src/lib/proposalLive';
import { dropSettledClashes } from '../../src/lib/proposalLinks';
import { storedValue } from '../../src/lib/text';
import { addDays } from '../../src/lib/time';
import { useAssistant, type Msg } from '../../src/store/assistant';
import { emptyData } from '../../src/store/seed';
import { useStore } from '../../src/store/store';
import type { AppData, Task, TaskSeries } from '../../src/store/types';

/**
 * Hội thoại nhiều lượt, không gọi AI: lời gọi công cụ ngẫu nhiên chạy qua đúng mã máy chủ, thẻ được duyệt, bỏ, để chờ, hoàn tác hay
 * lịch bị sửa tay qua đúng mã app, rồi lượt sau lại dựa trên kết quả đó. Lỗi trùng giờ 27/12 chỉ lộ ra ở chuỗi nhiều lượt như vậy.
 */
const python = process.env.NHIP_TEST_PYTHON ?? resolve('agent/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const DAY = '2026-11-23';
const NOW = 8 * 60;
const TALKS = 150;
const ROUNDS = 5;
type Call = [string, Record<string, unknown>];
interface Reply { results: Record<string, unknown>[]; ops: AgentOp[]; notes: string[]; withdrawn: string[] }
interface Talk { data: AppData; msgs: Msg[]; log: string[] }

function server(cases: unknown[]): Reply[] {
  const r = spawnSync(python, ['-X', 'utf8', '-m', 'tests.propose_server'], {
    cwd: 'agent', input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1e9,
    env: { ...process.env, LANGSMITH_TRACING: 'false', LANGCHAIN_TRACING_V2: 'false' },
  });
  if (r.status !== 0) throw new Error(r.stderr);
  return JSON.parse(r.stdout) as Reply[];
}

const data = () => useStore.getState().data;
const msgs = () => useAssistant.getState().msgs;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 23, 8, 0));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('nhiều lượt nối nhau: duyệt được mọi mục còn chờ, không trùng giờ, không tạo việc hai lần, hoàn tác nguyên vẹn', () => {
  let x = 20261227;
  const R = (n: number) => (x = (x * 48271) % 2147483647) % n;
  const pick = <T,>(list: readonly T[]): T => list[R(list.length)]!;
  // chỉ hai ngày, giờ tròn, việc dài: đụng nhau nhiều
  const day = () => addDays(DAY, R(2));
  const clock = () => { const m = 480 + R(20) * 30; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const talks: Talk[] = Array.from({ length: TALKS }, () => {
    const tasks = Array.from({ length: 4 + R(4) }, (_, k): Task => ({
      id: `t${k}`, title: `Việc ${k}`, labelId: 'canhan', duration: pick([30, 60, 90]), createdAt: DAY, status: 'inbox',
      ...(R(3) ? { status: 'scheduled' as const, date: day(), start: 540 + k * 90 } : {}),
    }));
    const taskSeries: TaskSeries[] = R(2) ? [{ id: 's0', title: 'Tập gym', labelId: 'canhan', duration: 60, start: 1200, firstDate: '2026-11-02', cadence: 'weekly', weekdays: [R(7), R(7)], skipped: [] }] : [];
    return { data: { ...emptyData(), tasks, taskSeries }, msgs: [], log: [] };
  });
  const wrong = new Set<string>();
  const count: Record<string, number> = {};
  const tick = (k: string) => { count[k] = (count[k] ?? 0) + 1; };

  for (let round = 1; round <= ROUNDS; round += 1) {
    const calls = talks.map((t): Call[] => {
      const open = t.msgs.flatMap((m) => {
        if (m.proposal?.state !== 'pending') return [];
        const p = liveProposal(t.data, m.proposal);
        return p.ops.filter((o) => !p.superseded?.[o.id]).map((o) => `${m.id}.${o.id}`);
      });
      const id = () => pick(t.data.tasks.filter((q) => !q.repeatSeriesId)).id;
      const said = () => (R(3) ? {} : { user_specified: true });
      const one = (): Call => pick<() => Call>([
        () => ['propose_add_task', { title: `Mới ${R(6)}`, date: day(), start: clock(), estimate: pick([30, 60, 120]), ...said() }],
        () => ['propose_add_task', { title: `Mới ${R(20)}`, date: day(), start: clock(), estimate: pick([60, 90]) }],
        () => ['propose_add_task', { title: `Mới ${R(20)}`, date: day(), start: clock(), estimate: 60 }],
        () => ['propose_add_task', { title: `Mới ${R(6)}`, date: day(), start: clock(), duration: 45, ...said() }],
        () => ['propose_schedule', { task_id: id(), date: day(), start: clock(), ...said() }],
        () => ['propose_week_plan', { task_ids: [id(), id()].filter((v, i, a) => a.indexOf(v) === i), date_from: DAY, date_to: addDays(DAY, 2) }],
        () => ['propose_add_series', { title: `Lặp ${R(3)}`, weekdays: [R(7)], start: clock(), estimate: 60, ...said() }],
        () => ['propose_update_task', { task_id: id(), duration: pick([15, 45]) }],
        () => ['propose_complete', { task_id: id() }],
        () => ['withdraw_pending', open.length ? { [pick(['pending_ids', 'draft_ids'])]: [pick(open)] } : { draft_ids: ['op1'] }],
      ])();
      return Array.from({ length: 1 + R(4) }, one);
    });
    const replies = server(talks.map((t, i) => {
      useStore.setState({ data: t.data });
      const held = pendingBlocks(t.data, t.msgs, DAY);
      if (held.length) tick('giữ giờ');
      return {
        snapshot: { ...buildSnapshot(t.data, DAY, NOW), ...(held.length ? { pendingBusy: held } : {}) }, calls: calls[i],
        history: t.msgs.map((m) => ({ role: m.role, content: m.text + outcomeNote(m) })),
      };
    }));

    talks.forEach((t, i) => {
      const r = replies[i]!;
      const report = (what: string) => wrong.add(`#${i} lượt ${round}: ${what}\n    ${[...t.log, JSON.stringify(calls[i])].join('\n    ')}`);
      const act: string[] = [];
      useStore.setState({ data: t.data, history: [], toast: null });
      const id = round * 2;
      const ops = dropSettledClashes(t.data, r.ops);
      useAssistant.setState({ busy: false, msgs: [...t.msgs, { id, role: 'assistant', text: 'Mình đề xuất.', steps: [], ...(ops.length ? { proposal: {
        threadId: '', ops, state: 'pending' as const, version: snapshotVersion(t.data.tasks, t.data.memories, t.data.taskSeries),
        contexts: Object.fromEntries(ops.map((o) => [o.id, reviewContext(t.data, o)])),
      } } : {}) }] });
      if (ops.length) closeOlderProposals(id, ops, SUPERSEDED);
      if (r.withdrawn.length) { closeWithdrawn(id, r.withdrawn); tick('rút'); }

      const settle = (msgId: number, all: boolean) => {
        const m = msgs().find((q) => q.id === msgId)!;
        const p = liveProposal(data(), m.proposal!);
        const before = data();
        const open = p.ops.filter((o) => !p.superseded?.[o.id]);
        decideProposal(m, all ? new Set(open.map((o) => o.id)) : chosenOf(p));
        const done = msgs().find((q) => q.id === msgId)!.proposal!;
        // cùng một thẻ bấm duyệt hai lần: lần sau không được làm gì
        const once = storedValue(data());
        decideProposal(m, new Set(open.map((o) => o.id)));
        if (storedValue(data()) !== once) report('duyệt hai lần đổi dữ liệu hai lần');
        return { before, failed: (done.results ?? []).filter((q) => !q.ok) };
      };
      // sửa tay một việc trong Lịch giữa lúc thẻ còn chờ
      const byHand = R(5) === 0 && data().tasks.length > 0;
      if (byHand) {
        const q = pick(data().tasks);
        useStore.setState({ data: { ...data(), tasks: R(2) ? data().tasks.filter((o) => o.id !== q.id) : data().tasks.map((o) => (o.id === q.id ? { ...o, status: 'scheduled' as const, date: day(), start: 1380 } : o)) } });
        act.push(`sửa tay ${q.title}`);
      }
      // người dùng quay lại duyệt từ thẻ cũ nhất, hay chỉ thẻ mới, hay để đó
      const waiting = msgs().filter((m) => m.proposal?.state === 'pending').map((m) => m.id);
      const chosen = pick([waiting, waiting, waiting.slice(-1), []]);
      for (const msgId of chosen) {
        const { before, failed } = settle(msgId, R(3) > 0);
        tick('duyệt');
        act.push(`duyệt ${msgId}`);
        for (const f of failed) {
          // giờ do người dùng nói, việc bị kéo dài hay lịch bị sửa tay thì trùng là có thật; còn lại là Trợ lý tự xếp đè
          const other = /“(.+?)”/.exec(f.reason ?? '')?.[1];
          const theirs = msgs().some((m) => m.proposal?.ops.some((o) => (o === f.op || o.preview.includes(`“${other}”`)) && (o.args.user_specified === true || o.type === 'update_task')));
          if (!byHand && !theirs && !t.log.some((l) => l.includes('sửa tay'))) report(`duyệt không được: ${f.op.preview} — ${f.reason}`);
        }
        if (R(4) === 0 && msgs().find((q) => q.id === msgId)!.proposal!.state === 'applied') {
          undoProposal(msgId);
          tick('hoàn tác');
          act.push(`hoàn tác ${msgId}`);
          if (storedValue(data()) !== storedValue(before)) report('hoàn tác không trả lại dữ liệu cũ');
        }
      }
      const made = data().tasks.filter((q) => !q.repeatSeriesId && q.start !== undefined && q.status === 'scheduled').map((q) => `${taskNameKey(q.title)} ${q.date} ${q.start}`);
      if (new Set(made).size !== made.length) report('tạo cùng một việc hai lần');
      t.log.push(`${JSON.stringify(calls[i])} → ${r.ops.map((o) => o.preview).join(' | ') || 'không đề xuất'} → ${act.join(', ') || 'để đó'}`);
      t.data = data();
      t.msgs = msgs();
    });
  }
  expect([...wrong].slice(0, 5)).toEqual([]);
  // chuỗi thử phải thật sự đi qua các tình huống này
  for (const k of ['duyệt', 'hoàn tác', 'rút', 'giữ giờ']) expect(count[k] ?? 0, k).toBeGreaterThan(5);
}, 60_000);
