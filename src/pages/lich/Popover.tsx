import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clashes, type Ev } from '../../lib/calendar';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, fmtDuration, fromIso, WEEKDAY_LONG, weekday, type IsoDate } from '../../lib/time';
import type { Label } from '../../store/types';

export type PopState =
  | { kind: 'detail'; id: string; x: number; y: number }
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
  onMoveFree: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onUnschedule: () => void;
  /** có khi việc đã qua giờ mà chưa xong */
  onReschedule?: () => void;
}

function Shell({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return createPortal(
    <div className="pg-cal" style={{ display: 'contents' }}>
      <div className="pop show" style={{ left: x, top: y }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Chi tiết một khối việc: tên, giờ, cảnh báo trùng giờ và các thao tác nhanh. */
export function DetailPopover({ ev, all, label, x, y, onFocus, onMoveFree, onDuplicate, onDelete, onUnschedule, onReschedule }: DetailProps) {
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
        <button className="b sm" type="button" onClick={onDuplicate}>
          Nhân bản
        </button>
        <button className="b sm" type="button" onClick={onUnschedule} title="Đưa việc về Hộp việc">
          Bỏ giờ
        </button>
        <button className="b sm" type="button" style={{ color: '#FFB4A4' }} onClick={onDelete}>
          Xóa
        </button>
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
  onSave: (title: string, labelId: string) => void;
  onCancel: () => void;
}

/** Tạo việc mới ngay tại ô giờ vừa bấm đúp hoặc kéo. Enter lưu, Esc hủy và không để lại gì. */
export function NewPopover({ date, start, duration, labels, x, y, onSave, onCancel }: NewProps) {
  const [title, setTitle] = useState('');
  const [labelId, setLabelId] = useState('canhan');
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
        value={title}
        placeholder="Tên việc…"
        autoComplete="off"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (isRealEnter(e)) onSave(title.trim() || 'Việc mới', labelId);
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
      <div className="pa">
        <button className="b sm w" type="button" onClick={() => onSave(title.trim() || 'Việc mới', labelId)}>
          Lưu
        </button>
        <button className="b sm" type="button" onClick={onCancel}>
          Hủy
        </button>
      </div>
    </Shell>
  );
}
