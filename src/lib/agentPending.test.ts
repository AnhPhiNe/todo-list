import { emptyData } from '../store/seed';
import { useAssistant, type Msg, type Proposal } from '../store/assistant';
import { useStore } from '../store/store';
import type { AppData, Task } from '../store/types';
import type { AgentOp } from './agentClient';
import { CONSENT_KEY, outcomeNote, sendToAgent } from './agentActions';
import { reviewContext } from './agentOps';
import { pendingBlocks } from './agentPending';
import { withSlot } from './proposalEdit';
import { addDays, today } from './time';

const TODAY = today();
const DAY = addDays(TODAY, 1);
const op = (id: string, type: AgentOp['type'], args: AgentOp['args']): AgentOp => ({ id, type, preview: id, risk: 'low', args });
const gym = op('op1', 'add_task', { title: 'Gym', date: DAY, start: 675, duration: 60 });
const card = (id: number, ops: AgentOp[], extra: Partial<Proposal> = {}): Msg => ({
  id, role: 'assistant', text: 'Mình đề xuất.', steps: [], proposal: { threadId: 't', ops, version: 'v', state: 'pending', ...extra },
});
const data = (tasks: Task[] = []): AppData => ({ ...emptyData(), tasks });
const inbox: Task = { id: 'a', title: 'Dọn bàn', labelId: 'canhan', duration: 30, status: 'inbox', createdAt: TODAY };

describe('giờ các thẻ chưa duyệt đang giữ', () => {
  it('việc mới và việc được xếp chỗ, theo độ dài mới nếu có', () => {
    const place = op('op2', 'schedule', { task_id: 'a', date: DAY, start: 540, duration: 30, set_duration: 45 });
    expect(pendingBlocks(data([inbox]), [card(12, [gym, place])], TODAY)).toEqual([
      { key: '12.op1', title: 'Gym', date: DAY, start: 675, duration: 60 },
      { key: '12.op2', title: 'Dọn bàn', taskId: 'a', date: DAY, start: 540, duration: 45 },
    ]);
  });

  it('không giữ chỗ khi thẻ đã quyết, mục đã bị thay, đã qua, không có giờ, hay người dùng đã tự thêm', () => {
    const gone = [
      card(1, [gym], { state: 'dismissed' }), card(2, [gym], { state: 'applied' }), card(3, [gym], { superseded: { op1: 'x' } }),
      card(4, [op('op1', 'add_task', { title: 'A', date: addDays(TODAY, -1), start: 540, duration: 30 })]),
      card(5, [op('op1', 'add_task', { title: 'A', duration: 30 }), op('op2', 'complete', { task_id: 'a' })]),
    ];
    expect(pendingBlocks(data(), gone, TODAY)).toEqual([]);
    const seen = card(6, [gym], { contexts: { op1: reviewContext(data(), gym) } });
    expect(pendingBlocks(data(), [seen], TODAY)).toHaveLength(1);
    const done: Task = { ...inbox, id: 'moi', title: 'Gym', status: 'scheduled', date: DAY, start: 675, duration: 60 };
    expect(pendingBlocks(data([done]), [seen], TODAY)).toEqual([]);
  });

  it('lịch lặp giữ chỗ từng buổi trong bốn tuần, trừ buổi bỏ', () => {
    const daily = op('op1', 'add_series', {
      title: 'Chạy', first_date: DAY, until: addDays(DAY, 90), weekdays: [0, 1, 2, 3, 4, 5, 6], start: 1080, duration: 60, skipped: [addDays(DAY, 1)],
    });
    const dates = pendingBlocks(data(), [card(1, [daily])], TODAY).map((b) => b.date);
    expect(dates).toHaveLength(27);
    expect(dates).not.toContain(addDays(DAY, 1));
    expect(dates.at(-1)).toBe(addDays(TODAY, 28));
  });

  it('gửi kèm câu hỏi tiếp theo, và không gửi khi không có thẻ chờ', async () => {
    localStorage.setItem(CONSENT_KEY, '1');
    useStore.setState({ data: data() });
    const sent = async (msgs: Msg[]) => {
      useAssistant.setState({ msgs, busy: false });
      const fetchChat = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error: 'x' }, { status: 400 }));
      await sendToAgent('mai nấu ăn nữa');
      const call = fetchChat.mock.calls.find(([url]) => String(url).endsWith('/agent/chat'))!;
      fetchChat.mockRestore();
      return JSON.parse(String(call[1]?.body)).snapshot as Record<string, unknown>;
    };
    expect((await sent([card(12, [gym])])).pendingBusy).toEqual([{ key: '12.op1', title: 'Gym', date: DAY, start: 675, duration: 60 }]);
    expect(await sent([])).not.toHaveProperty('pendingBusy');
  });

  it('người dùng tự đổi giờ trên thẻ thì độ dài không còn là ước lượng', () => {
    const next = withSlot(data(), op('op1', 'add_task', { ...gym.args, estimated: true }), [], { date: DAY, start: 700, end: 760 });
    expect(next.args.estimated).toBeUndefined();
  });

  it('ghi chú gửi Trợ lý giữ được ngày kết thúc của lịch lặp', () => {
    const work = { ...op('op1', 'add_series', { title: 'Đi làm' }), preview: 'Tạo chuỗi · Đi làm ở công ty · Thứ 2, Thứ 3, Thứ 4, Thứ 5, Thứ 6, 08:30–17:00 đến hết 2027-04-09. Các buổi đầu: 2026-12-28' };
    useStore.setState({ data: data() });
    expect(outcomeNote(card(12, [work]))).toContain('đến hết 2027-04-09');
  });
});
