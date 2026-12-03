import { createPortal } from 'react-dom';
import { MoveRepeatEditor } from '../../components/RepeatPicker';
import { clashes, type Ev } from '../../lib/calendar';
import { fmtClock, fmtDuration, fromIso, WEEKDAY_LONG, weekday, type IsoDate } from '../../lib/time';
import type { Label } from '../../store/types';

export type PopState =
  | { kind: 'detail'; id: string; x: number; y: number; moveTo?: { date: string; start: number } }
  | null;

const dayName = (d: IsoDate) => `${WEEKDAY_LONG[weekday(d)]}, ${fromIso(d).getDate()}/${fromIso(d).getMonth() + 1}`;

interface DetailProps {
  ev: Ev;
  all: Ev[];
  label: Label;
  x: number;
  y: number;
  onFocus: () => void;
  onEdit: () => void;
  onMoveFree: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClearTime: () => void;
  onUnschedule?: () => void;
  /** có khi việc đã qua giờ mà chưa xong */
  onReschedule?: () => void;
  onStopRepeat?: () => void;
  onMoved?: () => void;
  moveTo?: { date: string; start: number };
}

function Shell({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return createPortal(
    <div className="pg-cal" style={{ display: 'contents' }}>
      <div className="pop show" style={{ left: x, top: y, '--repeat-pop-y': y + 'px' } as React.CSSProperties}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Chi tiết một khối việc: tên, giờ, cảnh báo trùng giờ và các thao tác nhanh. */
export function DetailPopover({ ev, all, label, x, y, onFocus, onEdit, onMoveFree, onDuplicate, onDelete, onClearTime, onUnschedule, onReschedule, onStopRepeat, onMoved, moveTo }: DetailProps) {
  const cl = clashes(ev, all);
  const other = cl[0];
  const overlap = other ? Math.min(ev.start + ev.duration, other.start + other.duration) - Math.max(ev.start, other.start) : 0;
  return (
    <Shell x={x} y={y}>
      <h4>{ev.title}</h4>
      <div className="pm">
        {dayName(ev.date)} · {fmtClock(ev.start)} – {fmtClock(ev.start + ev.duration)}
      </div>
      <div className="pm">
        <span className="chip">
          <i className="dot" style={{ background: label.color }} />
          {label.name}
        </span>
        <span className="chip">{fmtDuration(ev.duration)}</span>
      </div>
      {cl.length > 0 && (
        <div className="cfw">
          <span>
            Trùng {fmtDuration(overlap)} với “{other.title}”{cl.length > 1 ? ` và ${cl.length - 1} việc khác` : ''}
          </span>
          <button className="b sm" type="button" onClick={onMoveFree}>
            Dời sang giờ trống
          </button>
        </div>
      )}
      {onReschedule && (
        <div className="cfw">
          <span>Chưa đánh dấu xong</span>
          <button className="b sm" type="button" onClick={onReschedule}>
            Dời sang hôm nay
          </button>
        </div>
      )}
      <div className="pa">
        <button className="b sm w" type="button" onClick={onFocus}>
          Bắt đầu tập trung
        </button>
        <button className="b sm" type="button" onClick={onEdit} title="Sửa tên, ngày, giờ, thời lượng, hạn chót (E)">
          Sửa
        </button>
        <button className="b sm" type="button" onClick={onDuplicate}>
          Nhân bản
        </button>
        <button className="b sm" type="button" style={{ color: '#FFB4A4' }} onClick={onDelete}>
          {onStopRepeat && !ev.done ? 'Bỏ qua kỳ này' : 'Xóa'}
        </button>
        <button className="b sm" type="button" onClick={onClearTime}>
          Bỏ giờ, giữ ngày
        </button>
        {onUnschedule && <button className="b sm" type="button" onClick={onUnschedule}>Đưa về Hộp việc</button>}
        {onStopRepeat && <MoveRepeatEditor key={`${ev.id}:${moveTo?.date}:${moveTo?.start}`} initial={moveTo} taskId={ev.id} onDone={() => onMoved?.()} />}
        {onStopRepeat && <button className="b sm" type="button" onClick={onStopRepeat}>Dừng lặp</button>}
      </div>
    </Shell>
  );
}
