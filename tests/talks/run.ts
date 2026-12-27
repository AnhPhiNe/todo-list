import { appendFileSync, existsSync } from 'node:fs';
import { decideProposal, sendToAgent, undoProposal } from '../../src/lib/agentActions';
import { liveProposal } from '../../src/lib/proposalLive';
import { taskNameKey } from '../../src/lib/agentSnapshot';
import { addDays } from '../../src/lib/time';
import { extendRepeatingTasks } from '../../src/store/repeat';
import { useAssistant, type Msg } from '../../src/store/assistant';
import { useStore } from '../../src/store/store';
import type { AppData } from '../../src/store/types';
import { NOW, TALKS, seed, type Talk } from './cases';

/** Chạy các cuộc chat qua đúng mã app, nối với máy chủ Trợ lý thật đang chạy trên máy. Không tính bản không có agent/evals/talks.py. */

const DAY = '2026-12-28';
const HORIZON = addDays(DAY, 60);
const data = () => useStore.getState().data;
const msgs = () => useAssistant.getState().msgs;
const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

const openCards = (): Array<{ m: Msg; ids: string[] }> => msgs().flatMap((m) => {
  if (m.proposal?.state !== 'pending') return [];
  const p = liveProposal(data(), m.proposal);
  const ids = p.ops.filter((o) => !p.superseded?.[o.id]).map((o) => o.id);
  return ids.length ? [{ m, ids }] : [];
});

/** Hai mục cùng ngày chồng giờ nhau. */
function overlaps(d: AppData): string[] {
  const list = extendRepeatingTasks(d, DAY, HORIZON).tasks.filter((t) => t.date && t.date >= DAY && t.date <= HORIZON && t.start !== undefined && t.status === 'scheduled');
  return list.flatMap((a, i) => list.slice(i + 1).filter((b) => a.date === b.date && a.start! < b.start! + b.duration && b.start! < a.start! + a.duration).map((b) => `${a.date} ${a.title} / ${b.title}`));
}

export interface Report {
  id: string; trial: number; ok: boolean; infra: string; wrong: string[]; asked: number; clash: string[]; twice: string[]; other: string[]; mismatch: string[];
  turns: Array<{ say: string; text: string; ops: string[]; ms: number; steps: string[] }>;
}

async function talk(t: Talk, trial: number): Promise<Report> {
  const r: Report = { id: t.id, trial, ok: false, infra: '', wrong: [], asked: 0, clash: [], twice: [], other: [], mismatch: [], turns: [] };
  useAssistant.getState().clear();
  sessionStorage.clear();
  const start = t.data ? t.data(seed()) : seed();
  useStore.setState({ data: start, history: [], toast: null });
  for (const [i, turn] of t.turns.entries()) {
    // mỗi lượt cách nhau một phút: app so giờ duyệt với giờ gửi câu kế tiếp
    vi.setSystemTime(NOW.getTime() + i * 60_000);
    const t0 = performance.now();
    await sendToAgent(turn.say);
    const m = msgs().at(-1)!;
    const ops = m.proposal?.ops ?? [];
    r.turns.push({ say: turn.say, text: m.text, ops: ops.map((o) => `${o.preview}${Array.isArray(o.args.conflicts) ? ' [trùng]' : ''}`), ms: Math.round(performance.now() - t0), steps: m.steps.map((s) => (s.ok === false ? `${s.tool}!` : s.tool)) });
    // nhà cung cấp lỗi giữa chừng (thường do giới hạn tốc độ) thì máy chủ trả phần đã soạn kèm câu này: không phải câu trả lời để chấm
    if (m.error || m.role !== 'assistant' || m.text.startsWith('Mình mới soạn được')) { r.infra = m.error ?? 'câu trả lời bị cắt'; return r; }
    if (turn.info) {
      if (!turn.info.test(m.text)) r.wrong.push(`trả lời thiếu ý: ${turn.info}`);
      if (ops.length) r.wrong.push('chỉ hỏi mà có thẻ');
    } else if (turn.ask) {
      if (ops.length) r.wrong.push('câu mơ hồ mà đoán');
    } else if (!ops.length) {
      if (m.text.includes('?')) r.asked += 1;
      if (!openCards().length && /(bạn|nhớ) duyệt|trên thẻ|thẻ bên dưới/i.test(m.text)) r.mismatch.push('nói có thẻ mà không có');
    }
    const timed = ops.filter((o) => Number.isInteger(o.args.start) && o.type !== 'complete');
    if (timed.length <= 4) for (const o of timed) {
      const s = o.args.start as number;
      if (!m.text.includes(clock(s)) && !m.text.includes(clock(s).padStart(5, '0'))) r.mismatch.push(`thẻ ghi ${clock(s)} mà câu trả lời không nhắc: ${o.preview}`);
    }
    vi.setSystemTime(NOW.getTime() + i * 60_000 + 30_000);
    if (turn.then === 'dismiss') { if (m.proposal) decideProposal(m, new Set()); continue; }
    if (!turn.then) continue;
    for (const c of openCards()) {
      const fresh = msgs().find((x) => x.id === c.m.id)!;
      decideProposal(fresh, new Set(c.ids));
      for (const x of msgs().find((q) => q.id === c.m.id)!.proposal?.results ?? []) if (!x.ok) r.wrong.push(`duyệt không được: ${x.op.preview} — ${x.reason}`);
      if (turn.then === 'approve-undo') undoProposal(c.m.id);
    }
  }
  const d = data();
  let why: string;
  try { why = t.end(d); } catch (e) { why = `lịch cuối thiếu mục (${(e as Error).message})`; }
  if (why) r.wrong.push(why);
  if (!t.clashOk) r.clash = overlaps(d);
  const names = d.tasks.filter((x) => !x.repeatSeriesId && x.status !== 'done').map((x) => `${taskNameKey(x.title)} ${x.date ?? ''}`);
  r.twice = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
  const touched = new Set(t.touches);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  r.other = [
    ...start.tasks.filter((x) => !touched.has(x.id) && !same(x, d.tasks.find((y) => y.id === x.id))).map((x) => x.title),
    ...(start.taskSeries ?? []).filter((x) => !touched.has(x.id) && !same(x, d.taskSeries?.find((y) => y.id === x.id))).map((x) => x.title),
  ];
  r.ok = !r.wrong.length && !r.asked && !r.clash.length && !r.twice.length && !r.other.length && !r.mismatch.length;
  return r;
}

/** Mỗi tệp chạy một phần các cuộc chat; kết quả ghi nối vào NHIP_TALKS_OUT, dừng khi có tệp NHIP_TALKS_STOP (chạm trần tiền). */
export function shard(index: number, of: number): void {
  const { NHIP_TALKS_OUT: out, NHIP_TALKS_STOP: stop, NHIP_TALKS_REPEAT: repeat, NHIP_TALKS_ONLY: only } = process.env;
  it(`phần ${index + 1}/${of}`, async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    const keep = only?.split(',');
    const jobs = Array.from({ length: Number(repeat ?? 1) }, (_, trial) => TALKS.filter((t) => !keep || keep.some((k) => t.id.startsWith(k))).map((t) => ({ t, trial }))).flat();
    for (const { t, trial } of jobs.filter((_, i) => i % of === index)) {
      if (stop && existsSync(stop)) break;
      let r = await talk(t, trial);
      for (let wait = 1; r.infra && wait <= 4; wait += 1) {
        await new Promise((ok) => { setTimeout(ok, wait * 10_000); });
        r = await talk(t, trial);
      }
      appendFileSync(out!, `${JSON.stringify(r)}\n`);
    }
    vi.useRealTimers();
  }, 3_600_000);
}
