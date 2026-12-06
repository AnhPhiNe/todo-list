import { useRef, useState } from 'react';
import { isRealEnter } from '../lib/keys';
import { asDeadline, parseQuickAdd, quickTaskSchedule, type QuickAddRepeat } from '../lib/quickadd';
import { WEEKDAY_SHORT, fmtClock, fmtDayMonth, fmtDuration, weekday } from '../lib/time';
import { useClock } from '../lib/useClock';
import { remindChip } from '../lib/reminders';
import { repeatSummary } from '../store/repeat';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';

interface Props {
  today: string;
  destination?: 'today' | 'inbox';
  onClose: () => void;
}

function fmtRepeatChip(r: QuickAddRepeat): string {
  return repeatSummary(r);
}

export function MobileQuickTaskSheet({ today, destination = 'inbox', onClose }: Props) {
  const { now } = useClock();
  const labels = useStore((s) => s.data.labels);
  const addQuickTask = useStore((s) => s.addQuickTask);
  const [draft, setDraft] = useState('');
  const [timeMode, setTimeMode] = useState<'at' | 'due'>('at');
  const input = useRef<HTMLInputElement>(null);
  const parsed = draft.trim() ? parseQuickAdd(draft, { today, now, labels }) : null;
  const canSwitchTime = Boolean(parsed && parsed.start !== undefined && !parsed.repeat);
  const effective = parsed && canSwitchTime && timeMode === 'due' ? asDeadline(parsed, today) : parsed;
  const label = labels.find((item) => item.id === effective?.labelId);
  const forToday = destination === 'today';
  const targetDate = forToday && !effective?.date && !effective?.repeat ? today : undefined;
  const issue = effective ? quickTaskSchedule(effective, targetDate).issue : undefined;
  const heading = forToday ? 'Gieo một việc hôm nay' : 'Thêm việc nhanh';
  const hasDetails = Boolean(
    effective &&
      (effective.repeat ||
        effective.date ||
        effective.start !== undefined ||
        effective.due ||
        effective.dueTime !== undefined ||
        effective.duration !== undefined ||
        label ||
        effective.newLabel ||
        effective.remindBefore !== undefined ||
        effective.urgent),
  );
  const submitLabel = effective?.repeat
    ? 'Tạo việc lặp'
    : effective?.date
      ? 'Lưu vào Lịch'
      : forToday
        ? 'Gieo việc'
        : 'Thêm vào Hộp việc';

  const submit = () => {
    if (!effective?.title || issue) return;
    if (addQuickTask(effective, targetDate)) onClose();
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
          onChange={(e) => {
            const v = e.target.value;
            setDraft(v);
            if (!v.trim()) setTimeMode('at');
          }}
          onKeyDown={(e) => {
            if (!isRealEnter(e)) return;
            e.preventDefault();
            submit();
          }}
          placeholder="VD: Ôn đề 30p #học-tập"
          aria-label="Nội dung việc mới"
          aria-invalid={issue ? true : undefined}
          aria-describedby={issue ? 'quick-task-time-issue' : undefined}
          maxLength={300}
        />
        {effective && hasDetails && (
          <div className="m-quick-details m-num" aria-live="polite">
            {effective.repeat && (
              <span className="m-chip-rep">
                <MIcon name="repeat" size={12} /> {fmtRepeatChip(effective.repeat)}
              </span>
            )}
            {effective.date && (
              <span className="m-chip-sched">
                <MIcon name="cal" size={12} /> {WEEKDAY_SHORT[weekday(effective.date)]}, {fmtDayMonth(effective.date)}
              </span>
            )}
            {effective.start !== undefined && (
              <span className="m-chip-sched">
                <MIcon name="clock" size={12} /> {fmtClock(effective.start)}
              </span>
            )}
            {effective.due && (
              <span className="m-chip-due">
                <MIcon name="cal" size={12} /> Hạn {WEEKDAY_SHORT[weekday(effective.due)]}, {fmtDayMonth(effective.due)}
              </span>
            )}
            {effective.dueTime !== undefined && (
              <span className="m-chip-due">
                <MIcon name="clock" size={12} /> {fmtClock(effective.dueTime)}
              </span>
            )}
            {effective.duration !== undefined && <span>{fmtDuration(effective.duration)}</span>}
            {effective.remindBefore !== undefined && (
              <span title="Cần bật Thông báo trong Cài đặt">
                <MIcon name="bell" size={12} /> {remindChip(effective.remindBefore)}
              </span>
            )}
            {label && (
              <span>
                <i style={{ background: label.color }} />
                {label.name}
              </span>
            )}
            {!label && effective.newLabel && <span>Nhãn mới: {effective.newLabel}</span>}
            {effective.urgent && <span className="m-slot-coral">Gấp</span>}
          </div>
        )}
        {canSwitchTime && (
          <div className="m-seg" role="group" aria-label="Ý nghĩa của giờ">
            <button type="button" className={timeMode === 'at' ? 'on' : ''} aria-pressed={timeMode === 'at'} onClick={() => setTimeMode('at')}>
              Hẹn giờ
            </button>
            <button type="button" className={timeMode === 'due' ? 'on' : ''} aria-pressed={timeMode === 'due'} onClick={() => setTimeMode('due')}>
              Hạn chót
            </button>
          </div>
        )}
        {issue && <p className="quick-add-error" id="quick-task-time-issue" role="status">{issue}</p>}
        <button type="button" className="m-btn m-btn--primary m-btn--tall" disabled={!effective?.title || Boolean(issue)} onClick={submit}>
          {submitLabel}
        </button>
      </div>
    </BottomSheet>
  );
}
