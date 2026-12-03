import { fmtClock } from '../lib/time';
import { Icon } from './Icon';
import './batch-schedule-preview.css';

interface SlotRow {
  id: string;
  title: string;
  start: number;
  duration: number;
}

interface Props {
  rows: SlotRow[];
  mobile?: boolean;
  onConfirm: () => void;
  onDismiss?: () => void;
}

export function BatchSchedulePreview({ rows, mobile, onConfirm, onDismiss }: Props) {
  return (
    <div className="batch-schedule">
      <details>
        <summary>
          <span>Xem trước {rows.length} việc ngắn</span>
          <Icon name="chevR" size={15} />
        </summary>
        <ul aria-label="Khung giờ đề xuất hôm nay">
          {rows.map(({ id, title, start, duration }) => (
            <li key={id}>
              <span>{title}</span>
              <span className="batch-schedule-clock">{fmtClock(start)}–{fmtClock(start + duration)}</span>
            </li>
          ))}
        </ul>
        <button type="button" className={mobile ? 'm-btn m-btn--primary' : 'b sm w'} onClick={onConfirm}>
          Xếp {rows.length} việc vào hôm nay
        </button>
      </details>
      {onDismiss && (
        <button type="button" className="batch-schedule-dismiss" aria-label="Ẩn gợi ý" onClick={onDismiss}>
          <Icon name="x" size={15} />
        </button>
      )}
    </div>
  );
}
