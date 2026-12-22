import { useAssistant, type Proposal } from '../store/assistant';
import { closeWithdrawn, outcomeNote } from './agentActions';
import { WITHDRAWN } from './agentOps';
import type { AgentOp } from './agentClient';

const op = (id: string, preview: string): AgentOp => ({ id, type: 'add_task', args: { title: preview, duration: 30 }, preview, risk: 'low' });
const card = (state: Proposal['state'], ops = [op('op1', 'Bơi')]): Proposal => ({ threadId: 'th', ops, version: 'v', state });

beforeEach(() => useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null }));

describe('Câu hỏi chờ xác nhận', () => {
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
