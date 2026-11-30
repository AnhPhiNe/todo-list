import { AgentChat } from '../components/agent/AgentChat';
import { MemoryButton } from '../components/MemoryDialog';
import { PageHeader } from '../components/PageHeader';
import { useAssistant } from '../store/assistant';

/** Trợ lý Nhịp: hỏi bằng lời thường, Trợ lý đọc dữ liệu qua công cụ và đề xuất thay đổi để bạn duyệt. */
export function AssistantPage() {
  const { msgs, busy, clear } = useAssistant();
  return (
    <div className="pg-ai" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Trợ lý Nhịp" sub="đề xuất, bạn duyệt">
        <MemoryButton />
        {msgs.length > 0 && (
          <button className="b sm" type="button" disabled={busy} onClick={clear}>
            Cuộc trò chuyện mới
          </button>
        )}
      </PageHeader>
      <AgentChat />
    </div>
  );
}
