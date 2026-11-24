import { looksLikeAsk } from '../components/CommandPalette';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import { askAgent, CONSENT_KEY, decideProposal, hasConsent } from './agentActions';

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null });
});

describe('Hỏi Nhịp từ Ctrl K', () => {
  it('nhận ra câu giống yêu cầu hoặc câu hỏi', () => {
    for (const q of ['Xếp hết việc vào tuần tới', 'dời việc đi chợ sang mai', 'tuần này mình tập trung bao nhiêu', 'Mai có gì cần làm?', 'xep viec vao toi mai'])
      expect(looksLikeAsk(q)).toBe(true);
  });
  it('tên việc ngắn hay chữ thường thì vẫn là thêm việc', () => {
    for (const q of ['Mua sữa', 'Nhóm học Giải tích', 'gọi mẹ', 'Mai sinh nhật'])
      expect(looksLikeAsk(q)).toBe(false);
  });
});

describe('askAgent', () => {
  it('chưa bật Trợ lý thì mở khung, giữ câu hỏi, chưa gửi gì', () => {
    askAgent('Xếp giúp mình việc chiều nay');
    const st = useAssistant.getState();
    expect(st.panelOpen).toBe(true);
    expect(st.msgs).toHaveLength(0);
    expect(hasConsent()).toBe(false);
  });

  it('ở trang Trợ lý thì không mở khung trượt, và giữ phương án dự phòng', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    const run = vi.fn();
    useAssistant.setState({ busy: true }); // đang bận: không gửi thêm, nhưng vẫn ghi nhận lựa chọn
    askAgent('Xếp giúp', { onAssistantPage: true, fallback: { label: 'Xếp nhanh', run } });
    expect(useAssistant.getState().panelOpen).toBe(false);
    expect(useAssistant.getState().fallback?.label).toBe('Xếp nhanh');
  });
});

describe('duyệt đề xuất', () => {
  it('chỉ áp một lần, cả lô một bước Hoàn tác', () => {
    const op = { id: 'op1', type: 'schedule' as const, args: { task_id: 't1', date: '2099-01-05', start: 540 }, preview: 'x', risk: 'low' as const };
    const id = useAssistant.getState().push({
      role: 'assistant',
      text: 'đề xuất',
      steps: [],
      proposal: { threadId: 'th', ops: [op], version: 'v', state: 'pending' },
    });
    const msg = () => useAssistant.getState().msgs.find((m) => m.id === id)!;
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('{}')) as unknown as typeof fetch;
    decideProposal(msg(), new Set(['op1']));
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')).toMatchObject({ date: '2099-01-05', start: 540 });
    expect(msg().proposal?.state).toBe('applied');
    // bấm lần nữa không áp thêm
    useStore.getState().updateTask('t1', { start: 600 });
    decideProposal(msg(), new Set(['op1']));
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.start).toBe(600);
  });
});
