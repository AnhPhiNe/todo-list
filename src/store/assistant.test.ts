import { CHAT_KEY, flushChat, loadChat, unloadChat, useAssistant } from './assistant';
import { workspaceKey } from './workspace';

const user = (text: string) => ({ role: 'user' as const, text, steps: [] });
beforeEach(() => {
  localStorage.clear();
  useAssistant.getState().clear();
  flushChat();
});

describe('giữ cuộc trò chuyện trên máy', () => {
  it('tải lại trang vẫn còn câu cũ và chữ đang gõ; mã câu mới không trùng', () => {
    const st = useAssistant.getState();
    st.push(user('Mai có gì?'));
    st.setDraft('đang gõ');
    unloadChat();
    expect(useAssistant.getState()).toMatchObject({ msgs: [], draft: '' });
    loadChat();
    const back = useAssistant.getState();
    expect(back).toMatchObject({ draft: 'đang gõ', msgs: [{ text: 'Mai có gì?' }] });
    expect(back.restoredAt).not.toBeNull();
    expect(back.push(user('b'))).toBeGreaterThan(back.msgs[0]!.id);
  });

  it('câu đang trả lời dở thành câu bị ngắt, có thể thử lại', () => {
    useAssistant.getState().push({ role: 'assistant', text: '', steps: [], streaming: true });
    unloadChat();
    loadChat();
    expect(useAssistant.getState().msgs[0]).toMatchObject({ streaming: false, error: expect.stringContaining('bị ngắt') });
  });

  it('quá 3 ngày hay bản lưu hỏng thì bắt đầu cuộc mới', () => {
    useAssistant.getState().push(user('cũ'));
    unloadChat();
    loadChat(Date.now() + 4 * 86_400_000);
    expect(useAssistant.getState().msgs).toHaveLength(0);
    localStorage.setItem(workspaceKey(CHAT_KEY), '{hỏng');
    expect(() => loadChat()).not.toThrow();
    localStorage.setItem(workspaceKey(CHAT_KEY), JSON.stringify({ msgs: [null, { id: 'x' }], savedAt: Date.now() }));
    loadChat();
    expect(useAssistant.getState().msgs).toHaveLength(0);
  });

  it('Chat mới rồi hoàn tác lấy lại cuộc cũ', () => {
    useAssistant.getState().push(user('a'));
    useAssistant.getState().newChat();
    expect(useAssistant.getState().msgs).toHaveLength(0);
    useAssistant.getState().restoreChat();
    expect(useAssistant.getState().msgs).toHaveLength(1);
  });
});
