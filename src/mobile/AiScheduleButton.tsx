import { useEffect, useState } from 'react';
import { useHint } from '../lib/hint';
import { SCHEDULE_LABEL, SCHEDULE_LABEL_SHORT } from '../lib/labels';
import { MIcon } from './MobileIcons';

/**
 * Nút tròn "Nhịp xếp giúp" trên thanh đầu trang điện thoại (Hộp việc, Lịch).
 * Chỗ chật nên chỉ có biểu tượng đom đóm; luôn có aria-label, màn đủ rộng thì hiện chữ "Xếp giúp",
 * và vài lần mở đầu có bong bóng chú thích nói rõ nút làm gì.
 */
export function AiScheduleButton({ onClick }: { onClick: () => void }) {
  const hint = useHint('m-xep-giup', 3);
  const [bubble, setBubble] = useState(hint.open);
  useEffect(() => {
    if (!bubble) return;
    const id = setTimeout(() => setBubble(false), 5000);
    return () => clearTimeout(id);
  }, [bubble]);
  return (
    <span className="m-ai-wrap">
      <button
        type="button"
        className="m-icon-btn m-icon-btn--ai m-ai-btn"
        aria-label={SCHEDULE_LABEL}
        title={SCHEDULE_LABEL}
        onClick={() => {
          setBubble(false);
          onClick();
        }}
      >
        <MIcon name="firefly" size={17} />
        <span className="m-ai-btn-t" aria-hidden="true">{SCHEDULE_LABEL_SHORT}</span>
      </button>
      {bubble && (
        <span className="m-ai-bubble" role="note" onClick={() => setBubble(false)}>
          {SCHEDULE_LABEL}: Nhịp đề xuất giờ cho các việc chưa xếp giờ
        </span>
      )}
    </span>
  );
}
