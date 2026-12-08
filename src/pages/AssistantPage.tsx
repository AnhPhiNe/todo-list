import { AgentChat } from '../components/agent/AgentChat';
import { MemoryButton } from '../components/MemoryDialog';
import { PageHeader } from '../components/PageHeader';
import { CardToneOverride } from '../components/agent/proposalParts';
import { useAssistant } from '../store/assistant';

/** Trợ lý Nhịp: hỏi bằng lời thường, Trợ lý đọc dữ liệu qua công cụ và đề xuất thay đổi để bạn duyệt. */
export function AssistantPage() {
  // chọn từng phần nhỏ: chữ đang chảy về không vẽ lại cả trang
  const hasMsgs = useAssistant((s) => s.msgs.length > 0);
  const busy = useAssistant((s) => s.busy);
  const clear = useAssistant((s) => s.clear);
  // cả ngày một tông tối như các trang khác (bong bóng, thẻ đề xuất xanh đêm đặc); riêng ô nhập giữ trắng cho dễ thấy chỗ gõ
  return (
    <CardToneOverride.Provider value="dark">
    <div className="pg-ai full" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Trợ lý Nhịp" sub="đề xuất, bạn duyệt">
        <MemoryButton />
        {hasMsgs && (
          <button className="b sm" type="button" disabled={busy} onClick={clear}>
            Cuộc trò chuyện mới
          </button>
        )}
      </PageHeader>
      <AgentChat />
    </div>
    </CardToneOverride.Provider>
  );
}
