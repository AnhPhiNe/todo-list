import { decideProposal, undoProposal } from './agentActions';
import type { AgentOp } from './agentClient';
import { applyOps, reviewContext } from './agentOps';
import { buildSnapshot, snapshotVersion } from './agentSnapshot';
import { matchesApprovedEffect } from './agentVerification';
import { chosenOf, editSlot, withSlot } from './proposalEdit';
import { addDays, today } from './time';
import { rowText } from '../components/agent/proposalParts';
import { emptyData } from '../store/seed';
import type { AppData, Task } from '../store/types';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';

/** Một đề xuất xếp hay dời mang luôn mọi thay đổi khác của việc: độ dài mới (set_duration) và hạn, nhãn, tên, gấp, nhắc (edits). */
const day = addDays(today(), 2);
const next = addDays(day, 1);
const base: Task = { id: 'a', title: 'Học đàn', labelId: 'canhan', duration: 60, status: 'scheduled', date: day, start: 540, due: day, createdAt: today() };
const data = (extra: Partial<Task> = {}, others: Task[] = []): AppData => ({
  ...emptyData(), labels: [{ id: 'canhan', name: 'Cá nhân', color: 'a' }, { id: 'hoc', name: 'Học tập', color: 'b' }] as AppData['labels'], tasks: [{ ...base, ...extra }, ...others],
});
const move = (args: Record<string, unknown> = {}): AgentOp => ({
  id: 'op1', type: 'move', risk: 'medium', preview: 'Dời “Học đàn” (hạn mới) sang T6 10:00–11:30 (90 phút)',
  args: { task_id: 'a', title: 'Học đàn', date: next, start: 600, duration: 60, original_date: day, original_start: 540, set_duration: 90,
    edits: { due: next, label_id: 'hoc', title: 'Học đàn bài 2', urgent: true, remind_before: 15 }, edit_note: 'hạn mới, nhãn Học tập',
    original: { due: day, due_time: null, label_id: 'canhan', title: 'Học đàn', urgent: null, remind_before: null }, ...args },
});
const apply = (d: AppData, op: AgentOp) => applyOps(d, [op], today(), () => 'moi');

describe('dời kèm sửa việc trong một đề xuất', () => {
  it('app báo cho Trợ lý biết là áp được', () => {
    expect(buildSnapshot(data(), today(), 600).supportsPlaceEdits).toBe(true);
  });

  it('áp đủ mọi phần và đối chiếu đúng phần đã duyệt', () => {
    const before = data();
    const { data: after, results } = apply(before, move());
    expect(results[0]).toMatchObject({ ok: true });
    expect(after.tasks[0]).toEqual({ ...base, title: 'Học đàn bài 2', labelId: 'hoc', urgent: true, remindBefore: 15, due: next, date: next, start: 600, duration: 90 });
    expect(matchesApprovedEffect(move(), before, after, today())).toBe(true);
    // thiếu một phần đã duyệt thì không được báo là đã áp
    const missing = { ...after, tasks: [{ ...after.tasks[0]!, due: day }] };
    expect(matchesApprovedEffect(move(), before, missing, today())).toBe(false);
  });

  it('kiểm hạn theo hạn mới, trùng giờ theo độ dài mới', () => {
    // sang sau hạn CŨ nhưng kịp hạn mới: không phải trễ hạn
    expect(apply(data(), move()).results[0]!.ok).toBe(true);
    expect(apply(data(), move({ edits: { due: day }, date: addDays(next, 1) })).results[0]!.ok).toBe(false);
    // 60 phút thì lọt, 90 phút thì trùng việc lúc 11:00
    const ban: Task = { ...base, id: 'ban', title: 'Họp', date: next, start: 660, due: undefined };
    expect(apply(data({}, [ban]), move({ set_duration: undefined })).results[0]!.ok).toBe(true);
    expect(apply(data({}, [ban]), move()).results[0]).toMatchObject({ ok: false, reason: 'trùng giờ với “Họp”' });
  });

  it('trường đã bị người dùng đổi sau khi Trợ lý đọc thì không ghi đè', () => {
    expect(apply(data({ due: addDays(day, 5) }), move()).results[0]).toMatchObject({ ok: false, reason: 'việc đã thay đổi từ lúc Trợ lý đọc' });
  });

  it('phần sửa lạ hay rỗng thì từ chối cả đề xuất', () => {
    for (const edits of [{ status: 'later' }, {}, 'due', { due: 'mai' }]) {
      expect(apply(data(), move({ edits })).results[0]!.ok).toBe(false);
    }
  });

  it('bỏ giờ đi cùng đổi hạn được; xóa kèm sửa thì không', () => {
    const update = (args: Record<string, unknown>): AgentOp => ({ id: 'u', type: 'update_task', risk: 'medium', preview: 'x',
      args: { task_id: 'a', original: { date: day, start: 540, due: day }, ...args } });
    const { data: after, results } = apply(data(), update({ clear_time: true, due: next, duration: 30 }));
    expect(results[0]!.ok).toBe(true);
    expect(after.tasks[0]).toMatchObject({ date: day, due: next, duration: 30 });
    expect(after.tasks[0]!.start).toBeUndefined();
    expect(apply(data(), update({ discard: 'task', due: next })).results[0]!.ok).toBe(false);
  });

  it('dòng trên thẻ nói rõ độ dài cũ và phần đổi kèm', () => {
    expect(rowText(move()).sub).toMatch(/^dời từ .+ 09:00 · trước 1 giờ · hạn mới, nhãn Học tập$/);
  });

  it('sửa giờ ngay trên thẻ vẫn giữ phần đổi kèm; cờ sau hạn tính theo hạn mới', () => {
    const slot = { date: next, start: 840, end: 960 };
    const edited = withSlot(data(), move(), [], slot);
    expect(edited.args).toMatchObject({ start: 840, set_duration: 120, edits: move().args.edits });
    expect(edited.args.after_due).toBeUndefined();
    expect(edited.preview).toContain('(hạn mới) sang ');
    expect(withSlot(data(), move(), [], { ...slot, date: addDays(next, 1) }).args.after_due).toBe(next);
  });

  it('duyệt sau khi sửa giờ trên thẻ rồi Hoàn tác: việc trở lại y như cũ', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const d = data();
    useStore.setState({ data: d, history: [], toast: null });
    useAssistant.setState({ busy: false, msgs: [{ id: 1, role: 'assistant', text: '', steps: [], proposal: {
      threadId: '', ops: [move()], state: 'pending', version: snapshotVersion(d.tasks, d.memories, d.taskSeries), contexts: { op1: reviewContext(d, move()) },
    } }] });
    const msg = () => useAssistant.getState().msgs[0]!;
    expect(editSlot(1, 'op1', { date: next, start: 840, end: 960 })).toBeNull();
    decideProposal(msg(), chosenOf(msg().proposal!));
    expect(msg().proposal!.results).toEqual([expect.objectContaining({ ok: true })]);
    expect(useStore.getState().data.tasks[0]).toMatchObject({ date: next, start: 840, duration: 120, due: next, labelId: 'hoc', title: 'Học đàn bài 2' });
    undoProposal(1);
    expect(msg().proposal!.state).toBe('undone');
    expect(useStore.getState().data.tasks[0]).toEqual(base);
  });
});
