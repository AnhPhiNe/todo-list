import { sendToAgent } from '../../lib/agentActions';
import { useAssistant } from '../../store/assistant';

/** Lỗi do mất mạng hoặc Trợ lý không trả lời (thông điệp gốc nằm ở lib/agentClient và lib/agentActions). */
export function isConnectionError(message: string): boolean {
  return /mất kết nối|chưa kết nối được/i.test(message);
}

/** Bỏ từ kỹ thuật ("máy chủ", "lượt cũ") khỏi thông điệp lỗi trước khi hiện cho người dùng. */
export function friendlyError(message: string): string {
  return message
    .replace(/\s*Gửi lại cùng câu để Nhịp kiểm tra lượt cũ\.?/g, '')
    .replace(/máy chủ Trợ lý/gi, 'Trợ lý')
    .replace(/máy chủ/gi, 'Trợ lý')
    .replace(/lượt cũ/gi, 'câu trước')
    .trim();
}

/** Gửi lại đúng câu (kèm ảnh nếu có) của người dùng đứng trước câu trả lời lỗi; bỏ cặp câu hỏi/lỗi cũ để không bị lặp. */
export function retryAgent(errorMsgId: number): void {
  const { msgs, busy } = useAssistant.getState();
  if (busy) return;
  const i = msgs.findIndex((m) => m.id === errorMsgId);
  if (i < 1 || msgs[i - 1].role !== 'user') return;
  const { text, image } = msgs[i - 1];
  const drop = new Set([msgs[i - 1].id, msgs[i].id]);
  useAssistant.setState({ msgs: msgs.filter((m) => !drop.has(m.id)) });
  void (image ? sendToAgent(text, image) : sendToAgent(text));
}
