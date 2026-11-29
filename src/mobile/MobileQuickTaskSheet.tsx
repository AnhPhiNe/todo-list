import { useRef, useState } from 'react';
import { isRealEnter } from '../lib/keys';
import { parseQuickAdd } from '../lib/quickadd';
import { fmtClock, fmtDuration } from '../lib/time';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';

interface Props {
  today: string;
  destination?: 'today' | 'inbox';
  onClose: () => void;
}

export function MobileQuickTaskSheet({ today, destination = 'inbox', onClose }: Props) {
  const labels = useStore((s) => s.data.labels);
  const addQuickTask = useStore((s) => s.addQuickTask);
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const parsed = draft.trim() ? parseQuickAdd(draft, { today, labels }) : null;
  const label = labels.find((item) => item.id === parsed?.labelId);
  const forToday = destination === 'today';
  const heading = forToday ? 'Gieo một việc hôm nay' : 'Thêm việc nhanh';

  const submit = () => {
    if (!parsed?.title) return;
    addQuickTask(parsed, forToday ? today : undefined);
    onClose();
  };

  return (
    <BottomSheet open onClose={onClose} label={heading} initialFocus={input}>
      <div className="m-sheet-body">
        <div className="m-sheet-head">
          <h3>{heading}</h3>
          <button type="button" className="m-icon-btn" onClick={onClose} aria-label="Đóng">
            <MIcon name="x" size={17} />
          </button>
        </div>
        <input
          ref={input}
          className="m-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (!isRealEnter(e)) return;
            e.preventDefault();
            submit();
          }}
          placeholder="VD: Ôn đề 30p #học-tập"
          aria-label="Nội dung việc mới"
          maxLength={300}
        />
        {parsed && (
          <div className="m-quick-details" aria-live="polite">
            {parsed.due && <span><MIcon name="cal" size={12} /> {parsed.due}</span>}
            {parsed.dueTime !== undefined && <span><MIcon name="clock" size={12} /> {fmtClock(parsed.dueTime)}</span>}
            {parsed.duration !== undefined && <span>{fmtDuration(parsed.duration)}</span>}
            {label && <span><i style={{ background: label.color }} />{label.name}</span>}
            {parsed.urgent && <span className="m-slot-coral">Gấp</span>}
          </div>
        )}
        <button type="button" className="m-btn m-btn--primary m-btn--tall" disabled={!parsed?.title} onClick={submit}>
          {forToday ? 'Gieo việc' : 'Thêm vào Hộp việc'}
        </button>
      </div>
    </BottomSheet>
  );
}
