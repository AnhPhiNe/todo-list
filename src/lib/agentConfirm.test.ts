import { useAssistant, type Proposal } from '../store/assistant';
import { closeWithdrawn, openConfirm, outcomeNote } from './agentActions';
import { WITHDRAWN } from './agentOps';
import type { AgentOp, ConfirmRecord } from './agentClient';

const record: ConfirmRecord = { kind: 'confirm', intent: { quote: 'Ôn bài chiều nay', action: 'schedule', target_id: 'review', start: 1020 } };
const op = (id: string, preview: string): AgentOp => ({ id, type: 'add_task', args: { title: preview, duration: 30 }, preview, risk: 'low' });
const card = (state: Proposal['state'], ops = [op('op1', 'Bơi')]): Proposal => ({ threadId: 'th', ops, version: 'v', state });

beforeEach(() => useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null }));

describe('Câu hỏi chờ xác nhận', () => {
  it('chỉ câu trả lời mới nhất, thẻ chưa quyết, mới gửi lại bản ghi', () => {
    const { push } = useAssistant.getState();
    push({ role: 'user', text: 'Ôn bài chiều nay nhé', steps: [] });
    const asked = push({ role: 'assistant', text: 'Bạn có muốn…?', steps: [], confirm: record });
    const msgs = () => useAssistant.getState().msgs;
    const find = (id: number) => msgs().find((m) => m.id === id)!;
    expect(openConfirm(msgs(), find(asked))).toEqual(record);
    for (const state of ['applied', 'dismissed', 'undone'] as const) {
      useAssistant.getState().patch(asked, (m) => ({ ...m, proposal: card(state) }));
      expect(openConfirm(msgs(), find(asked))).toBeUndefined();
    }
    useAssistant.getState().patch(asked, (m) => ({ ...m, proposal: card('pending') }));
    expect(openConfirm(msgs(), find(asked))).toEqual(record);
    // a newer answer (even an error) closes the record
    push({ role: 'user', text: 'Thôi', steps: [] });
    push({ role: 'assistant', text: '', steps: [], error: 'Mất kết nối' });
    expect(openConfirm(msgs(), find(asked))).toBeUndefined();
  });

  it('ghi chú thẻ chưa duyệt mang mã từng mục, Trợ lý rút đúng mục đã nêu', () => {
    const { push } = useAssistant.getState();
    const old = push({ role: 'assistant', text: 'cũ', steps: [], proposal: card('pending', [op('op1', 'Bơi | sáng]'), op('op2', 'Tiếng Anh')]) });
    const note = outcomeNote(useAssistant.getState().msgs[0]);
    expect(note).toBe(`\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: ${old}.op1: Bơi   sáng  | ${old}.op2: Tiếng Anh]`);
    const fresh = push({ role: 'assistant', text: 'mới', steps: [] });
    closeWithdrawn(fresh, [`${old}.op1`, '999.op2']);
    expect(useAssistant.getState().msgs[0].proposal?.superseded).toEqual({ op1: WITHDRAWN });
  });
});
