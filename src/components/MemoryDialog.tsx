import { Button, Sheet } from '../ui';
import { fmtDateFull, today } from '../lib/time';
import { useAssistant } from '../store/assistant';
import { useStore } from '../store/store';
import type { Memory } from '../store/types';
import { PREFERENCE_SOURCE, SchedulePreference } from './agent/SchedulePreference';
import './agent/tro-ly.css';

/** Phạm vi của một điều nhớ: nhãn, từ ngày nào, đến hết ngày nào. */
function scopeOf(m: Memory, labels: readonly { id: string; name: string }[]): string {
  return [
    m.labelId && `nhãn ${labels.find((l) => l.id === m.labelId)?.name ?? 'đã xóa'}`,
    m.validFrom && `từ ${fmtDateFull(m.validFrom)}`,
    m.validUntil && `${m.validUntil < today() ? 'đã hết hạn' : 'đến hết'} ${fmtDateFull(m.validUntil)}`,
  ].filter(Boolean).join(' · ');
}

/** "Điều Nhịp đã nhớ": hộp giữa màn hình trên máy tính, bảng trượt trên điện thoại. Mọi thay đổi hoàn tác được. */
export function MemoryDialog() {
  const open = useAssistant((s) => s.memoryOpen);
  const setOpen = useAssistant((s) => s.setMemoryOpen);
  const memories = useStore((s) => s.data.memories);
  const labels = useStore((s) => s.data.labels);
  const change = useStore((s) => s.change);
  const close = () => setOpen(false);
  const list = memories.filter((m) => m.source !== PREFERENCE_SOURCE);
  return (
    <Sheet open={open} onClose={close} title="Điều Nhịp đã nhớ" mid={480} footer={<Button onClick={close}>Xong</Button>}>
      <div className="tro-memory">
        <p>Trợ lý dùng những điều này khi xếp lịch.</p>
        {list.length ? (
          <ul>
            {list.map((m) => (
              <li key={m.id}>
                <div>
                  {m.text}
                  {scopeOf(m, labels) && <small>{scopeOf(m, labels)}</small>}
                </div>
                <button type="button" className="tro-link" aria-label={`Xóa “${m.text}”`} onClick={() => change(`Đã xóa “${m.text}”`, (d) => ({ ...d, memories: d.memories.filter((x) => x.id !== m.id) }))}>
                  Xóa
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>Chưa nhớ gì.</p>
        )}
        <SchedulePreference />
        <p>Muốn thêm, nhắn Trợ lý: “Từ giờ đừng xếp việc sau 21h”.</p>
      </div>
    </Sheet>
  );
}
