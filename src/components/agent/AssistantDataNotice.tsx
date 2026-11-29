import type { CSSProperties } from 'react';

export function AssistantDataNotice({ style }: { style?: CSSProperties }) {
  return (
    <ul className="ai-data" style={style}>
      <li>Câu hỏi, việc, lịch, thói quen, mục tiêu, số liệu tập trung và sở thích đã nhớ được gửi tới máy chủ Trợ lý và OpenAI để trả lời.</li>
      <li>Khi kết nối Google Calendar, Trợ lý dùng khung giờ bận. Tên và nội dung sự kiện nằm trong Google Calendar.</li>
      <li>Nhật ký không gửi tới AI. Nhật ký đã lưu có thể đồng bộ qua Supabase khi bạn đăng nhập.</li>
    </ul>
  );
}
