import { useMemo } from 'react';
import { GRID_START } from '../lib/calendar';
import { memoryBlocksOn } from '../lib/memoryBlocks';
import type { IsoDate } from '../lib/time';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import './memory-ui.css';

interface Props {
  date: IsoDate;
  /** px mỗi giờ của lưới */
  hh: number;
  /** px lệch từ đỉnh vùng chứa tới 6:00 */
  top0?: number;
  left?: number | string;
  right?: number | string;
}

/**
 * Vẽ các luật Nhịp đã nhớ (giờ bận cố định, ngày nghỉ, không sớm hơn/muộn hơn) trong một cột ngày.
 * Chỉ là lớp nền: không phải việc, không bắt chuột; riêng nhãn mở danh sách "Điều Nhịp nhớ".
 */
export function MemoryBlocks({ date, hh, top0 = 0, left = 0, right = 0 }: Props) {
  const memories = useStore((s) => s.data.memories);
  const open = useAssistant((s) => s.setMemoryOpen);
  const blocks = useMemo(() => memoryBlocksOn(memories, date), [memories, date]);
  if (!blocks.length) return null;
  return (
    <>
      {blocks.map((b, i) => {
        const top = top0 + ((b.start - GRID_START) / 60) * hh;
        const height = ((b.end - b.start) / 60) * hh;
        const caption = b.kind === 'busy' ? b.text : b.kind === 'day_off' ? 'Ngày nghỉ (Nhịp nhớ)' : '';
        return (
          <div key={`${b.memoryId}-${i}`} className={`mblk mblk-${b.kind}`} role="note" aria-label={b.label} data-mem={b.memoryId} style={{ top, height, left, right }}>
            {caption && (
              <button type="button" className="mbl" title={`${b.label}. Bấm để xem điều Nhịp nhớ`} onClick={() => open(true)}>
                {caption}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
