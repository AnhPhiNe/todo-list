import { MAX_MESSAGE } from '../../lib/agentClient';

export const isOverLimit = (text: string) => text.trim().length > MAX_MESSAGE;

/** Câu dán dài quá trần: báo rõ và để người dùng tự chia, thay vì lặng lẽ cắt phần cuối. */
export function OverLimitNote({ text }: { text: string }) {
  if (!isOverLimit(text)) return null;
  return (
    <p className="ai-over" role="alert">
      Câu này dài {text.trim().length.toLocaleString('vi-VN')} ký tự, mỗi lần gửi tối đa {MAX_MESSAGE.toLocaleString('vi-VN')}. Bạn chia làm vài lần gửi nhé.
    </p>
  );
}
