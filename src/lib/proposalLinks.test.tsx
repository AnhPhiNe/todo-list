import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { WaitingCard } from '../components/agent/ProposalCard';
import { decideProposal, undoProposal } from './agentActions';
import type { AgentOp } from './agentClient';
import { applyOps, reviewContext } from './agentOps';
import { snapshotVersion } from './agentSnapshot';
import { chosenOf, editSlot, pickOps } from './proposalEdit';
import { dropSettledClashes, needsOf } from './proposalLinks';
import { addDays, today, weekday } from './time';
import { emptyData } from '../store/seed';
import type { AppData, Task } from '../store/types';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';

/** Mục dùng chỗ của việc ở mục khác: tích thì tích cùng, bỏ thì bỏ cùng, không bao giờ để người dùng duyệt ra lỗi trùng giờ. */
const day = addDays(today(), 2);
const task = (id: string, start?: number, extra: Partial<Task> = {}): Task => ({
  id, title: id, labelId: 'canhan', duration: 60, createdAt: today(), ...(start === undefined ? { status: 'inbox' } : { status: 'scheduled', date: day, start }), ...extra });
const drop = (t: Task): AgentOp => ({ id: `xoa-${t.id}`, type: 'update_task', risk: 'medium', preview: `Xóa “${t.title}”`,
  args: { task_id: t.id, discard: 'task', original: { date: t.date ?? null, start: t.start ?? null, title: t.title } } });
const place = (id: string, start: number, extra: Record<string, unknown> = {}): AgentOp => ({
  id: `xep-${id}`, type: 'schedule', risk: 'low', preview: `Xếp “${id}”`, args: { task_id: id, title: id, date: day, start, duration: 60, ...extra } });
const move = (t: Task, start: number, extra: Record<string, unknown> = {}): AgentOp => ({
  id: `doi-${t.id}`, type: 'move', risk: 'medium', preview: `Dời “${t.title}”`,
  args: { task_id: t.id, title: t.title, date: day, start, duration: t.duration, original_date: t.date, original_start: t.start, user_specified: true, ...extra } });

function show(tasks: Task[], ops: AgentOp[]) {
  const d: AppData = { ...emptyData(), tasks };
  useStore.setState({ data: d, history: [], toast: null });
  const cleaned = dropSettledClashes(d, ops);
  useAssistant.setState({ busy: false, msgs: [{ id: 1, role: 'assistant', text: '', steps: [], proposal: {
    threadId: '', ops: cleaned, state: 'pending', version: snapshotVersion(d.tasks, d.memories, d.taskSeries),
    contexts: Object.fromEntries(cleaned.map((o) => [o.id, reviewContext(d, o)])),
  } }] });
}
const msg = () => useAssistant.getState().msgs[0]!;
const p = () => msg().proposal!;
const chosen = () => [...chosenOf(p())].sort();
const tasks = () => useStore.getState().data.tasks;
const at = (id: string) => tasks().find((t) => t.id === id)?.start;

beforeEach(() => { vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}')); });
afterEach(() => { vi.restoreAllMocks(); });

describe('xóa A, xếp B vào giờ của A', () => {
  const a = task('A', 540);
  const both = () => show([a, task('B')], [drop(a), place('B', 540)]);

  it('lúc đầu chưa tích gì: xóa phải tự tích, và B không được tính một mình', () => {
    both();
    expect(chosen()).toEqual([]);
    expect(needsOf(useStore.getState().data, p()).get('xep-B')).toEqual(['xoa-A']);
  });

  it('tích B thì tích luôn A, duyệt được cả hai, một lần Hoàn tác trả lại đủ', () => {
    both();
    pickOps(1, ['xep-B'], true);
    expect(chosen()).toEqual(['xep-B', 'xoa-A']);
    decideProposal(msg(), chosenOf(p()));
    expect(p().results?.every((r) => r.ok)).toBe(true);
    expect(tasks().map((t) => t.id)).toEqual(['B']);
    expect(at('B')).toBe(540);
    undoProposal(1);
    expect(tasks().map((t) => t.id).sort()).toEqual(['A', 'B']);
    expect(at('B')).toBeUndefined();
  });

  it('bỏ A thì bỏ B; tích lại A thì B trở lại', () => {
    both();
    pickOps(1, ['xep-B'], true);
    pickOps(1, ['xoa-A'], false);
    expect(chosen()).toEqual([]);
    pickOps(1, ['xoa-A'], true);
    expect(chosen()).toEqual(['xep-B', 'xoa-A']);
  });

  it('bỏ riêng B thì A vẫn được chọn', () => {
    both();
    pickOps(1, ['xep-B'], true);
    pickOps(1, ['xep-B'], false);
    expect(chosen()).toEqual(['xoa-A']);
  });

  it('đổi B sang giờ trống thì hết phụ thuộc', () => {
    both();
    expect(editSlot(1, 'xep-B', { date: day, start: 900, end: 960 })).toBeNull();
    expect(chosen()).toEqual(['xep-B']);
  });

  it('A đã bị xóa ở nơi khác thì B tự chọn được một mình', () => {
    both();
    useStore.setState((s) => ({ data: { ...s.data, tasks: s.data.tasks.filter((t) => t.id !== 'A') } }));
    expect(chosen()).toEqual(['xep-B']);
  });

  it('trên thẻ có câu nói rõ vì sao, và một chạm tích cả hai', () => {
    both();
    const view = () => <MemoryRouter><WaitingCard fresh={msg()} older={[]} /></MemoryRouter>;
    const { rerender } = render(view());
    expect(screen.getByText('Tích mục này là tích luôn xóa “A” để có chỗ trống.')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'B' }));
    rerender(view());
    expect(screen.getAllByRole('checkbox').map((x) => x.getAttribute('aria-checked'))).toEqual(['true', 'true']);
    expect(screen.getByText('Đi kèm xóa “A” để có chỗ trống.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /2/ })).toBeTruthy();
  });
});

it('mục không dựa vào nhau thì không bị kéo theo, kể cả khi B dài hơn chỗ của một việc', () => {
  const [a, c, x] = [task('A', 540), task('C', 600), task('X', 900)];
  show([a, c, x, task('B', undefined, { duration: 120 })], [drop(a), drop(c), drop(x), place('B', 540, { duration: 120 })]);
  expect(needsOf(useStore.getState().data, p()).get('xep-B')).toEqual(['xoa-A', 'xoa-C']);
  pickOps(1, ['xep-B'], true);
  expect(chosen()).toEqual(['xep-B', 'xoa-A', 'xoa-C']);
});

describe('đổi chỗ hai việc', () => {
  const [a, b] = [task('A', 540), task('B', 840)];
  const swap = () => show([a, b], [move(a, 840, { conflicts: [{ title: 'B' }] }), move(b, 540)]);

  it('không báo trùng giờ với việc cũng đang dời đi, duyệt một lần là đổi xong', () => {
    swap();
    expect(p().ops[0]!.args.conflicts).toBeUndefined();
    expect(chosen()).toEqual(['doi-A', 'doi-B']);
    decideProposal(msg(), chosenOf(p()));
    expect(p().results?.every((r) => r.ok)).toBe(true);
    expect([at('A'), at('B')]).toEqual([840, 540]);
    undoProposal(1);
    expect([at('A'), at('B')]).toEqual([540, 840]);
  });

  it('bỏ một việc thì bỏ cả đôi', () => {
    swap();
    pickOps(1, ['doi-B'], false);
    expect(chosen()).toEqual([]);
  });

  it('trùng với một việc khác không dời đi thì cờ trùng giờ còn nguyên', () => {
    show([a, b, task('D', 870)], [move(a, 840, { conflicts: [{ title: 'B' }, { title: 'D' }] }), move(b, 540)]);
    expect(p().ops[0]!.args.conflicts).toEqual([{ title: 'D' }]);
  });

  it('xoay vòng ba việc cũng áp được', () => {
    const c = task('C', 1000);
    const out = applyOps({ ...emptyData(), tasks: [a, b, c] }, [move(a, 840), move(b, 1000), move(c, 540)], today(), () => 'n', 0, true);
    expect(out.results.every((r) => r.ok)).toBe(true);
    expect(out.data.tasks.map((t) => t.start)).toEqual([840, 1000, 540]);
  });

  it('việc kia không dời đi được thì mục dựa vào nó cũng bị từ chối, lịch không chồng giờ', () => {
    const effects: string[] = [];
    const out = applyOps({ ...emptyData(), tasks: [a, b, task('D', 1200)] }, [move(a, 840), move(b, 1200)], today(), () => 'n', 0, true, (op) => effects.push(op.id));
    expect(out.results.map((r) => r.reason)).toEqual(['trùng giờ với “B”', 'trùng giờ với “D”']);
    expect(out.data.tasks.map((t) => t.start)).toEqual([540, 840, 1200]);
    expect(effects).toEqual([]);
  });

  it('việc kia chỉ nhích một chút, vẫn chồng lên: không mục nào lọt qua', () => {
    const out = applyOps({ ...emptyData(), tasks: [a, b] }, [move(a, 840), move(b, 870)], today(), () => 'n', 0, true);
    expect(out.results.map((r) => r.ok)).toEqual([false, true]);
  });

  it('đổi chỗ với một buổi lặp chưa có bản ghi', () => {
    const sid = 's1';
    const d: AppData = { ...emptyData(), tasks: [a], taskSeries: [{ id: sid, title: 'Yoga', duration: 60, start: 840, firstDate: day, labelId: 'canhan', cadence: 'weekly', weekdays: [weekday(day)], skipped: [] }] };
    const session = { ...task('Yoga', 840), id: `${sid}:${day}` };
    const out = applyOps(d, [move(a, 840), move(session, 540)], today(), () => 'n', 0, true);
    expect(out.results).toEqual([expect.objectContaining({ ok: true }), expect.objectContaining({ ok: true })]);
    expect(out.data.tasks.find((t) => t.id === `${sid}:${day}`)).toMatchObject({ start: 540, date: day });
  });
});
