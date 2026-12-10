import { useEffect, useState } from 'react';
import { useHint } from '../lib/hint';
import { SCHEDULE_LABEL, SCHEDULE_LABEL_SHORT } from '../lib/labels';
import { MIcon } from './MobileIcons';

/**
 * Nút tròn "Nhịp xếp giúp" trên thanh đầu trang điện thoại (Hộp việc, Lịch).
 * Chỗ chật nên chỉ có biểu tượng đom đóm; luôn có aria-label, màn đủ rộng thì hiện chữ "Xếp giúp",
 * và vài lần mở đầu có bong bóng chú thích ngắn gọn có nút × và tự ẩn khi đổi màn hình hay chạm ra ngoài.
 */
export function AiScheduleButton({ onClick, dismissKey }: { onClick: () => void; dismissKey?: string }) {
  const hint = useHint('m-xep-giup', 3);
  const [bubble, setBubble] = useState(hint.open);
  useEffect(() => {
    setBubble(false);
  }, [dismissKey]);
  useEffect(() => {
    if (!bubble) return;
    const id = setTimeout(() => setBubble(false), 3600);
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.m-ai-wrap')) setBubble(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      clearTimeout(id);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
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
        <span className="m-ai-bubble" role="note">
          <span className="m-ai-bubble-tx" onClick={() => setBubble(false)}>
            {SCHEDULE_LABEL}: Đề xuất giờ cho việc chưa xếp
          </span>
          <button
            type="button"
            className="m-ai-bubble-x"
            aria-label="Đóng gợi ý"
            onClick={(e) => {
              e.stopPropagation();
              setBubble(false);
            }}
          >
            <MIcon name="x" size={12} />
          </button>
        </span>
      )}
    </span>
  );
}
