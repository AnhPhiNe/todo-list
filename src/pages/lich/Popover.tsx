import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../components/Icon';
import { MoveRepeatEditor } from '../../components/RepeatPicker';
import { clashes, type Ev } from '../../lib/calendar';
import { TITLE_MAX } from '../../lib/taskEdit';
import { displayLinkTitle } from '../../lib/taskLinks';
import { fmtClock, fmtDateLong, fmtDuration, fmtDurationShort, type IsoDate } from '../../lib/time';
import type { Label, Task } from '../../store/types';

export type PopState =
  | { kind: 'detail'; id: string; x: number; y: number; moveTo?: { date: string; start: number } }
  | null;

const dayName = (d: IsoDate) => fmtDateLong(d);
const MARGIN = 10;
const EST_W = 352;
const EST_H = 260;
const QUICK_DURS = [15, 30, 45, 60, 90, 120];

function clampPop(x: number, y: number, w: number, h: number) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(MARGIN, Math.min(x, Math.max(MARGIN, vw - w - MARGIN)));
  const top = Math.max(MARGIN, Math.min(y, Math.max(MARGIN, vh - h - MARGIN)));
  return { left, top };
}

interface DetailProps {
  ev: Ev;
  task?: Task;
  all: Ev[];
  label: Label;
  labels: Label[];
  repeatLabel?: string;
  x: number;
  y: number;
  onClose: () => void;
  onToggleDone: () => void;
  onToggleSubtask?: (subtaskId: string) => void;
  onQuickPatch: (patch: Partial<Task>, message: string) => void;
  onFocus: () => void;
  onEdit: () => void;
  onMoveTomorrow: () => void;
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

/** Chi tiết khối việc gọn với tương tác nhanh tại chỗ (tích xong, sửa tên, đổi nhãn/thời lượng 1 chạm) + 1 hàng nút chính + menu ⋯. */
export function DetailPopover({
  ev,
  task,
  all,
  label,
  labels,
  repeatLabel,
  x,
  y,
  onClose,
  onToggleDone,
  onToggleSubtask,
  onQuickPatch,
  onFocus,
  onEdit,
  onMoveTomorrow,
  onMoveFree,
  onDuplicate,
  onDelete,
  onClearTime,
  onUnschedule,
  onReschedule,
  onStopRepeat,
  onMoved,
  moveTo,
}: DetailProps) {
  const popRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState(() => clampPop(x, y, EST_W, EST_H));
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(ev.title);
  const [tray, setTray] = useState<null | 'label' | 'dur'>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setEditingTitle(false);
    setTitleDraft(ev.title);
    setTray(null);
    setMoreOpen(false);
  }, [ev.id, ev.title]);

  const cl = clashes(ev, all);
  const other = cl[0];
  const overlap = other ? Math.min(ev.start + ev.duration, other.start + other.duration) - Math.max(ev.start, other.start) : 0;
  const subs = task?.subtasks ?? [];
  const subDone = subs.filter((s) => s.done).length;
  const subPct = subs.length ? Math.round((subDone / subs.length) * 100) : 0;
  const subsFull = subs.length > 0 && subDone === subs.length;
  const links = task?.links ?? [];
  const validDurs = QUICK_DURS.filter((m) => ev.start + m <= 1440);

  useLayoutEffect(() => {
    const el = popRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = rect.width > 0 ? rect.width : EST_W;
    const h = rect.height > 0 ? rect.height : EST_H;
    setPos(clampPop(x, y, w, h));
  }, [x, y, ev.id, subs.length, links.length, task?.note, Boolean(moveTo), tray, moreOpen]);

  const commitTitle = () => {
    const clean = titleDraft.trim();
    setEditingTitle(false);
    if (clean && clean !== ev.title) {
      onQuickPatch({ title: clean }, `Đã đổi tên thành “${clean}”`);
    } else {
      setTitleDraft(ev.title);
    }
  };

  return createPortal(
    <div className="pg-cal" style={{ display: 'contents' }}>
      <div
        ref={popRef}
        className="pop show"
        role="dialog"
        aria-label={`Chi tiết ${ev.title}`}
        style={{ left: pos.left, top: pos.top, '--c': label.color, '--repeat-pop-y': pos.top + 'px' } as React.CSSProperties}
      >
        <div className="pop-hd">
          <button
            type="button"
            className={`pop-done-ring${ev.done ? ' on' : ''}`}
            aria-pressed={ev.done}
            aria-label={ev.done ? 'Đánh dấu chưa xong' : 'Đánh dấu đã xong'}
            title={ev.done ? 'Đánh dấu chưa xong' : 'Đánh dấu đã xong'}
            onClick={onToggleDone}
          >
            {ev.done && <Icon name="check" size={12} />}
          </button>
          <div className="pop-hd-main">
            {editingTitle ? (
              <input
                ref={titleInputRef}
                type="text"
                className="pop-title-inp"
                maxLength={TITLE_MAX}
                value={titleDraft}
                aria-label="Sửa tên việc nhanh"
                onChange={(e) => setTitleDraft(e.currentTarget.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitTitle();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setTitleDraft(ev.title);
                    setEditingTitle(false);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className={`pop-title-btn${ev.done ? ' done' : ''}`}
                title="Bấm để sửa nhanh tên việc"
                onClick={() => {
                  setTitleDraft(ev.title);
                  setEditingTitle(true);
                  requestAnimationFrame(() => {
                    titleInputRef.current?.focus();
                    titleInputRef.current?.select();
                  });
                }}
              >
                {ev.title}
              </button>
            )}
            <div className="pop-when">
              {dayName(ev.date)} · {fmtClock(ev.start)} – {ev.start + ev.duration === 1440 ? '24:00' : fmtClock(ev.start + ev.duration)}
            </div>
          </div>
          <button type="button" className="pop-x" onClick={onClose} aria-label="Đóng">
            <Icon name="x" size={15} />
          </button>
        </div>

        <div className="pop-indent">
          <div className="pop-chips">
            <button
              type="button"
              className={`pop-ichip${tray === 'label' ? ' open' : ''}`}
              aria-expanded={tray === 'label'}
              aria-label={`Đổi nhãn (hiện tại: ${label.name})`}
              onClick={() => {
                setMoreOpen(false);
                setTray((cur) => (cur === 'label' ? null : 'label'));
              }}
            >
              <i className="dot" style={{ background: label.color }} aria-hidden="true" />
              <span>{label.name}</span>
              <span className="pop-chev" aria-hidden="true">▾</span>
            </button>
            <button
              type="button"
              className={`pop-ichip${tray === 'dur' ? ' open' : ''}`}
              aria-expanded={tray === 'dur'}
              aria-label={`Đổi thời lượng (hiện tại: ${fmtDuration(ev.duration)})`}
              onClick={() => {
                setMoreOpen(false);
                setTray((cur) => (cur === 'dur' ? null : 'dur'));
              }}
            >
              <span>{fmtDuration(ev.duration)}</span>
              <span className="pop-chev" aria-hidden="true">▾</span>
            </button>
            {task?.urgent && <span className="chip chip-urgent">Gấp</span>}
            {repeatLabel && <span className="chip chip-rep">↻ {repeatLabel}</span>}
          </div>

          {tray === 'label' && (
            <div className="pop-inline-tray pop-inline-tray--lbl" role="group" aria-label="Chọn nhãn nhanh">
              {labels.map((lb) => (
                <button
                  key={lb.id}
                  type="button"
                  className={`pop-mini-pill${lb.id === ev.labelId ? ' on' : ''}`}
                  aria-pressed={lb.id === ev.labelId}
                  onClick={() => {
                    if (lb.id !== ev.labelId) onQuickPatch({ labelId: lb.id }, `Đã đổi nhãn “${ev.title}” sang ${lb.name}`);
                    setTray(null);
                  }}
                >
                  <i style={{ background: lb.color }} aria-hidden="true" />
                  <span>{lb.name}</span>
                </button>
              ))}
            </div>
          )}

          {tray === 'dur' && (
            <div className="pop-inline-tray pop-inline-tray--dur" role="group" aria-label="Chọn thời lượng nhanh">
              {validDurs.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`pop-mini-pill${m === ev.duration ? ' on' : ''}`}
                  aria-pressed={m === ev.duration}
                  onClick={() => {
                    if (m !== ev.duration) onQuickPatch({ duration: m }, `Đã đổi thời lượng “${ev.title}” thành ${fmtDuration(m)}`);
                    setTray(null);
                  }}
                >
                  <span>{fmtDurationShort(m)}</span>
                </button>
              ))}
            </div>
          )}

          {task?.note && <div className="pop-note">{task.note}</div>}

          {links.length > 0 && (
            <div className="pop-links">
              {links.map((lk, idx) => (
                <a key={`${lk.url}-${idx}`} className="pop-link-row" href={lk.url} target="_blank" rel="noopener noreferrer">
                  <Icon name="link" size={13} />
                  <span className="pop-link-name">{displayLinkTitle(lk)}</span>
                  <span className="pop-link-ext" aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          )}

          {subs.length > 0 && (
            <div className="pop-subs">
              <div className="pop-subs-hd">
                <span>Các bước nhỏ</span>
                <span className={`pop-subs-cnt${subsFull ? ' full' : ''}`}>
                  {subDone}/{subs.length}
                </span>
              </div>
              <div
                className="pop-subs-bar"
                role="progressbar"
                aria-label="Tiến độ các bước nhỏ"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={subPct}
              >
                <div className={`pop-subs-fill${subsFull ? ' full' : ''}`} style={{ width: `${subPct}%` }} />
              </div>
              <div className="pop-subs-list">
                {subs.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`pop-sub-row${s.done ? ' done' : ''}`}
                    role="checkbox"
                    aria-checked={s.done}
                    onClick={() => onToggleSubtask?.(s.id)}
                  >
                    <span className="pop-sub-chk" aria-hidden="true">
                      {s.done ? '✓' : ''}
                    </span>
                    <span className="pop-sub-tx">{s.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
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

        {onStopRepeat && (
          <div className="pop-rep-wrap">
            <MoveRepeatEditor key={`${ev.id}:${moveTo?.date}:${moveTo?.start}`} initial={moveTo} taskId={ev.id} onDone={() => onMoved?.()} />
          </div>
        )}

        <div className="pop-bar">
          <button type="button" className="pop-act pop-act-primary" aria-label="Bắt đầu tập trung" onClick={onFocus}>
            ▶ Tập trung
          </button>
          <button className="pop-act" type="button" aria-label="Dời ngày mai" title="Dời sang ngày mai cùng khung giờ" onClick={onMoveTomorrow}>
            Dời mai
          </button>
          <button className="pop-act" type="button" onClick={onEdit} title="Sửa đầy đủ (E)">
            Sửa
          </button>
          <button
            type="button"
            className={`pop-act pop-more-btn${moreOpen ? ' open' : ''}`}
            aria-label="Thêm thao tác"
            aria-expanded={moreOpen}
            onClick={() => {
              setTray(null);
              setMoreOpen((v) => !v);
            }}
          >
            <Icon name="more" size={16} />
          </button>
        </div>

        {moreOpen && (
          <div className="pop-more" role="group" aria-label="Thao tác khác">
            <button type="button" className="pop-more-it" onClick={onDuplicate}>
              Nhân bản sang mai
            </button>
            <button type="button" className="pop-more-it" onClick={onClearTime}>
              Bỏ giờ, giữ ngày
            </button>
            {onUnschedule && (
              <button type="button" className="pop-more-it" onClick={onUnschedule}>
                Đưa về Hộp việc
              </button>
            )}
            {onStopRepeat && (
              <button type="button" className="pop-more-it" onClick={onStopRepeat}>
                Dừng lặp
              </button>
            )}
            <div className="pop-more-sep" aria-hidden="true" />
            <button type="button" className="pop-more-it danger" onClick={onDelete}>
              {onStopRepeat && !ev.done ? 'Bỏ qua kỳ này' : 'Xóa việc'}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
