import { useRef, useState } from 'react';
import { isRealEnter } from '../lib/keys';
import { parseQuickAdd } from '../lib/quickadd';
import { WEEKDAY_SHORT, fmtClock, fmtDayMonth, fmtDuration, weekday } from '../lib/time';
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
  const [timeMode, setTimeMode] = useState<'due' | 'at'>('due');
  const input = useRef<HTMLInputElement>(null);
  const parsed = draft.trim() ? parseQuickAdd(draft, { today, labels }) : null;
  const label = labels.find((item) => item.id === parsed?.labelId);
  const forToday = destination === 'today';
  const heading = forToday ? 'Gieo một việc hôm nay' : 'Thêm việc nhanh';

  const submit = () => {
    if (!parsed?.title) return;
    if (parsed.dueTime !== undefined && timeMode === 'at') {
      // Hẹn giờ: xếp vào lịch ngày đã gõ (hoặc hôm nay) bắt đầu đúng giờ đó, không đặt hạn chót
      const { due, dueTime, ...rest } = parsed;
      // giờ bắt đầu theo lưới 15 phút và không cho khối lấn sang ngày hôm sau
      const duration = rest.duration ?? 30;
      const start = Math.min(Math.round(dueTime / 15) * 15, Math.max(0, 1440 - duration));
      addQuickTask(rest, due ?? today, start);
    } else {
      addQuickTask(parsed, forToday ? today : undefined);
    }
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
            {parsed.due && <span><MIcon name="cal" size={12} /> {WEEKDAY_SHORT[weekday(parsed.due)]}, {fmtDayMonth(parsed.due)}</span>}
            {parsed.dueTime !== undefined && <span><MIcon name="clock" size={12} /> {fmtClock(parsed.dueTime)}</span>}
            {parsed.duration !== undefined && <span>{fmtDuration(parsed.duration)}</span>}
            {label && <span><i style={{ background: label.color }} />{label.name}</span>}
            {parsed.urgent && <span className="m-slot-coral">Gấp</span>}
          </div>
        )}
        {parsed?.dueTime !== undefined && (
          <div className="m-seg" role="group" aria-label="Ý nghĩa của giờ">
            <button type="button" className={timeMode === 'due' ? 'on' : ''} aria-pressed={timeMode === 'due'} onClick={() => setTimeMode('due')}>
              Hạn chót
            </button>
            <button type="button" className={timeMode === 'at' ? 'on' : ''} aria-pressed={timeMode === 'at'} onClick={() => setTimeMode('at')}>
              Hẹn giờ
            </button>
          </div>
        )}
        <button type="button" className="m-btn m-btn--primary m-btn--tall" disabled={!parsed?.title} onClick={submit}>
          {forToday ? 'Gieo việc' : 'Thêm vào Hộp việc'}
        </button>
      </div>
    </BottomSheet>
  );
}
