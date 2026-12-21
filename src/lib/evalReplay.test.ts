import type { AgentOp } from './agentClient';
import { applyOps } from './agentOps';
import { BASE_NOW, BASE_TODAY, buildCaseWorld, replayOps, summarize } from './evalReplay';
import { storedValue } from './agentVerification';
import { useStore } from '../store/store';

const op = (id: string, type: AgentOp['type'], args: AgentOp['args']): AgentOp => ({ id, type, args, preview: 'x', risk: 'low' });
// like the server, carry the task's title and duration so the app's staleness check accepts the op
const seed = (taskId: string) => buildCaseWorld({ id: 's' }).data.tasks.find(t => t.id === taskId);
const schedule = (id: string, taskId: string, start: number, extra: AgentOp['args'] = {}) =>
  op(id, 'schedule', { task_id: taskId, title: seed(taskId)?.title, date: BASE_TODAY, start, duration: seed(taskId)?.duration ?? 30, ...extra });
const CASE = { id: 'c1' };

describe('replay đề xuất của Trợ lý qua mã áp thật của app', () => {
  it('bộ đề xuất hợp lệ qua đủ bốn bước và được hoàn tác', () => {
    const run = replayOps(CASE, [schedule('a', 't2', 960), schedule('b', 't5', 1080), op('c', 'complete', { task_id: 't4' })]);
    expect(run.status).toBe('correct');
    expect(run.ops.map(o => [o.applied, o.effect, o.stored, o.undo, o.ok])).toEqual(Array(3).fill([true, true, true, true, true]));
    expect(summarize([run])).toMatchObject({ runs_with_ops: 1, runs_correct: 1, ops_total: 3, ops_correct: 3 });
  });

  it('hoàn tác trả đúng dữ liệu trước khi áp, kể cả bản lưu', () => {
    const original = storedValue(buildCaseWorld(CASE).data);
    const run = replayOps(CASE, [schedule('a', 't2', 960), op('n', 'add_task', { title: 'Việc mới', duration: 20, date: BASE_TODAY, start: 1000 })]);
    expect(run.status).toBe('correct');
    expect(storedValue(useStore.getState().data)).toBe(original);
    expect(useStore.getState().history).toHaveLength(0);
    const saved = JSON.parse(localStorage.getItem(useStore.persist.getOptions().name!)!).state.data;
    expect(storedValue(saved)).toBe(original);
  });

  it('đề xuất bị app từ chối thì cả lượt không đúng, các việc hợp lệ vẫn được ghi nhận riêng', () => {
    const run = replayOps(CASE, [schedule('a', 't2', 960), schedule('ghost', 'khong-co', 1000), schedule('past', 't3', BASE_NOW - 60)]);
    expect(run.status).toBe('incorrect');
    const [ok, ghost, past] = run.ops;
    expect(ok.ok).toBe(true);
    expect([ghost.failure, past.failure]).toEqual(['rejected', 'rejected']);
    expect(past.reason).toContain('đã qua');
    expect(summarize([run]).failures.rejected).toBe(2);
  });

  it('hiệu ứng lưu khác với điều đã duyệt thì bị bắt và không ghi gì vào kho', () => {
    // the app verifies each op against the state around it, so show the verifier a state where t2 landed 5 minutes late
    const wrapped = ((data, ops, day, makeId, minute, review, onEffect) =>
      applyOps(data, ops, day, makeId, minute, review, onEffect && ((o, before, after) =>
        onEffect(o, before, { ...after, tasks: after.tasks.map(t => (t.id === 't2' ? { ...t, start: 965 } : t)) })))) as typeof applyOps;
    const run = replayOps(CASE, [schedule('a', 't2', 960), schedule('b', 't5', 1080)], { apply: wrapped });
    expect(run.ops.map(o => o.failure)).toEqual(['effect_mismatch', 'batch_aborted']);
    expect(run.status).toBe('incorrect');
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('giá trị lưu khác giá trị kỳ vọng sau khi lưu rồi đọc lại thì bị bắt', () => {
    const run = replayOps(CASE, [schedule('a', 't2', 960)], {
      tamperPersisted: (json, phase) => phase === 'commit' ? json.replace('"start":960', '"start":961') : json,
    });
    expect(run.ops[0]).toMatchObject({ applied: true, effect: true, stored: false, ok: false, failure: 'stored_mismatch' });
    expect(run.ops[0].reason).toContain('persisted');
  });

  it('hoàn tác không khôi phục đúng thì bị bắt', () => {
    const run = replayOps(CASE, [schedule('a', 't2', 960)], {
      beforeUndo: () => useStore.setState(s => ({ history: s.history.map(e => ({ ...e, data: { ...e.data, tasks: e.data.tasks.slice(1) } })) })),
    });
    expect(run.ops[0]).toMatchObject({ stored: true, undo: false, ok: false, failure: 'undo_failure' });
  });

  it('lô báo thành công mà dữ liệu không đổi bị app coi là không xác nhận được', () => {
    // applyOps normally refuses such an op; a batch that nevertheless reports success without moving the data is what the app flags
    const noop = ((data, ops, _day, _id, _minute, _review, onEffect) => {
      for (const o of ops) onEffect?.(o, data, data);
      return { data, results: ops.map(o => ({ op: o, ok: true })) };
    }) as typeof applyOps;
    const same = replayOps(CASE, [op('a', 'complete', { task_id: 't22' })], { apply: noop });
    expect(same.ops[0]).toMatchObject({ applied: true, effect: true, stored: null, ok: false, failure: 'no_change' });
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('ca không dựng được dữ liệu app là unmappable, không bao giờ tính là đạt', () => {
    for (const patch of [{ mystery: 1 }, { set_tasks: { nope: { title: 'x' } } }, { add_tasks: [{ id: 'z', title: 'x', labelId: 'viec', duration: 5, status: 'inbox', colour: 'red' }] },
      { rename_labels: { nope: 'x' } }, { add_tasks: [{ id: 't1', title: 'dup', labelId: 'viec', duration: 5, status: 'inbox' }] }]) {
      const run = replayOps({ id: 'u', patch: patch as never }, [schedule('a', 't2', 960)]);
      expect(run.status).toBe('unmappable');
      expect(run.ops[0]).toMatchObject({ ok: false, failure: 'unmappable' });
      expect(summarize([run])).toMatchObject({ runs_with_ops: 1, runs_unmappable: 1, runs_correct: 0, ops_correct: 0 });
    }
  });

  it('ca không có đề xuất bị loại khỏi mẫu số', () => {
    const run = replayOps(CASE, []);
    expect(run.status).toBe('no_ops');
    expect(summarize([run, replayOps(CASE, [schedule('a', 't2', 960)])])).toMatchObject({ runs_total: 2, runs_with_ops: 1, runs_no_ops_excluded: 1 });
  });

  it('ánh xạ patch: null thành vắng mặt, thiếu createdAt lấy ngày của ca, giờ bận và đồng hồ theo ca', () => {
    const world = buildCaseWorld({
      id: 'p',
      patch: {
        today: '2026-11-24', nowMinutes: 600,
        add_tasks: [{ id: 'n1', title: 'Việc thêm', labelId: 'viec', duration: 30, status: 'inbox', date: null }],
        set_tasks: { t1: { due: null, title: 'Đã đổi' } },
        rename_labels: { hoc: 'Ôn thi' },
        memories: [{ id: 'm1', text: 'Nghỉ T7', kind: 'rule', rule: { type: 'day_off', days: ['t7'] } }, { id: 'm2', text: 'Thích sáng', kind: 'pref', rule: null, createdAt: '2026-11-01' }],
        externalBusy: [{ date: '2026-11-24', start: 600, duration: 60 }],
        taskSeries: [{ id: 's1', title: 'Chạy bộ', labelId: 'sk', firstDate: '2026-11-23', cadence: 'weekly', weekdays: [0], skipped: [], start: 360, duration: 30 }],
      },
    });
    expect(world).toMatchObject({ today: '2026-11-24', nowMinutes: 600 });
    expect(world.data.tasks.find(t => t.id === 'busy:0')).toMatchObject({ date: '2026-11-24', start: 600, duration: 60, status: 'scheduled' });
    expect(world.data.tasks.find(t => t.id === 'n1')).toMatchObject({ createdAt: '2026-11-24' });
    expect('date' in world.data.tasks.find(t => t.id === 'n1')!).toBe(false);
    expect('due' in world.data.tasks.find(t => t.id === 't1')!).toBe(false);
    expect(world.data.labels.find(l => l.id === 'hoc')?.name).toBe('Ôn thi');
    expect(world.data.memories.map(m => m.createdAt)).toEqual(['2026-11-24', '2026-11-01']);
    expect('rule' in world.data.memories[1]).toBe(false);
    expect(world.notes).toHaveLength(2);
  });

  it('đồng hồ của ca được ghim: việc xong mang đúng ngày của ca', () => {
    const run = replayOps({ id: 'd', patch: { today: '2026-11-25' } }, [op('c', 'complete', { task_id: 't4' })]);
    expect(run.status).toBe('correct');
  });
});
