import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoveRepeatEditor, RepeatPicker, validRepeat } from '../../components/RepeatPicker';
import { clashes, type Ev } from '../../lib/calendar';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, fmtDuration, fromIso, WEEKDAY_LONG, weekday, type IsoDate } from '../../lib/time';
import type { Label, RepeatRule } from '../../store/types';

export type PopState =
  | { kind: 'detail'; id: string; x: number; y: number; moveTo?: { date: string; start: number } }
  | { kind: 'new'; date: IsoDate; start: number; duration: number; x: number; y: number }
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
  onUnschedule: () => void;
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
export function DetailPopover({ ev, all, label, x, y, onFocus, onEdit, onMoveFree, onDuplicate, onDelete, onUnschedule, onReschedule, onStopRepeat, onMoved, moveTo }: DetailProps) {
  const cl = clashes(ev, all);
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
          <span className="wni">!</span>
          <span>
            Trùng giờ với “{cl[0].title}”{cl.length > 1 ? ` và ${cl.length - 1} việc khác` : ''}
          </span>
          <button className="b sm" type="button" onClick={onMoveFree}>
            ✦ Dời sang giờ trống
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
        <button className="b sm" type="button" onClick={onUnschedule} title="Đưa việc về Hộp việc">
          Bỏ giờ
        </button>
        <button className="b sm" type="button" style={{ color: '#FFB4A4' }} onClick={onDelete}>
          {onStopRepeat && !ev.done ? 'Bỏ qua kỳ này' : 'Xóa'}
        </button>
        {onStopRepeat && <MoveRepeatEditor key={`${ev.id}:${moveTo?.date}:${moveTo?.start}`} initial={moveTo} taskId={ev.id} onDone={() => onMoved?.()} />}
        {onStopRepeat && <button className="b sm" type="button" onClick={onStopRepeat}>Dừng lặp</button>}
      </div>
    </Shell>
  );
}

interface NewProps {
  date: IsoDate;
  start: number;
  duration: number;
  labels: Label[];
  x: number;
  y: number;
  onSave: (title: string, labelId: string, repeat?: RepeatRule) => void;
  onCancel: () => void;
}

/** Tạo việc mới ngay tại ô giờ vừa bấm đúp hoặc kéo. Enter lưu, Esc hủy và không để lại gì. */
export function NewPopover({ date, start, duration, labels, x, y, onSave, onCancel }: NewProps) {
  const [title, setTitle] = useState('');
  const [labelId, setLabelId] = useState('canhan');
  const [repeat, setRepeat] = useState<RepeatRule>();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const id = setTimeout(() => ref.current?.focus(), 30);
    return () => clearTimeout(id);
  }, []);
  return (
    <Shell x={x} y={y}>
      <div className="pm" style={{ margin: '0 0 8px' }}>
        {dayName(date)} · {fmtClock(start)} – {fmtClock(start + duration)}
      </div>
      <input
        ref={ref}
        id="nt"
        aria-label="Tên việc mới"
        value={title}
        placeholder="Tên việc…"
        maxLength={300}
        autoComplete="off"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (isRealEnter(e) && validRepeat(repeat, date)) onSave(title.trim() || 'Việc mới', labelId, repeat || undefined);
          if (e.key === 'Escape') onCancel();
        }}
      />
      <div className="pj">
        {labels.map((l) => (
          <button key={l.id} type="button" className={l.id === labelId ? 'on' : ''} onClick={() => setLabelId(l.id)}>
            <i className="dot" style={{ background: l.color }} />
            {l.name}
          </button>
        ))}
      </div>
      <RepeatPicker date={date} start={start} duration={duration} rule={repeat} onChange={setRepeat} />
      <div className="pa">
        <button className="b sm w" type="button" disabled={!validRepeat(repeat, date)} onClick={() => onSave(title.trim() || 'Việc mới', labelId, repeat || undefined)}>
          Lưu
        </button>
        <button className="b sm" type="button" onClick={onCancel}>
          Hủy
        </button>
      </div>
    </Shell>
  );
}
