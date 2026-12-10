import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../components/Icon';
import type { Ev } from '../../lib/calendar';
import { fmtClock } from '../../lib/time';
import type { Label } from '../../store/types';

export interface ContextMenuProps {
  ev: Ev;
  label: Label;
  x: number;
  y: number;
  isActiveRepeat: boolean;
  onClose: (restoreFocus?: boolean) => void;
  onEdit: () => void;
  onToggleDone: () => void;
  onFocus: () => void;
  onMoveTomorrow: () => void;
  onDuplicate: () => void;
  onUnschedule?: () => void;
  onClearTime: () => void;
  onDelete: () => void;
}

const MARGIN = 8;
const EST_W = 244;
const EST_H = 296;

function clampPos(x: number, y: number, w: number, h: number) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const rawLeft = x + w + MARGIN > vw ? x - w : x;
  const rawTop = y + h + MARGIN > vh ? y - h : y;
  return {
    left: Math.max(MARGIN, Math.min(rawLeft, Math.max(MARGIN, vw - w - MARGIN))),
    top: Math.max(MARGIN, Math.min(rawTop, Math.max(MARGIN, vh - h - MARGIN))),
  };
}

/** Menu chuột phải trên khối việc của Lịch desktop: bàn phím đầy đủ, kẹp trong viewport, kính đêm sâu thống nhất. */
export function ContextMenu({
  ev,
  label,
  x,
  y,
  isActiveRepeat,
  onClose,
  onEdit,
  onToggleDone,
  onFocus,
  onMoveTomorrow,
  onDuplicate,
  onUnschedule,
  onClearTime,
  onDelete,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [pos, setPos] = useState(() => clampPos(x, y, EST_W, EST_H));

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = rect.width > 0 ? rect.width : EST_W;
    const h = rect.height > 0 ? rect.height : EST_H;
    setPos(clampPos(x, y, w, h));
  }, [x, y, ev.id, isActiveRepeat]);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [ev.id, x, y]);

  useEffect(() => {
    const onOutside = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      closeRef.current(false);
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      closeRef.current(false);
    };
    const onResize = () => closeRef.current(false);
    const onDocKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRef.current(true);
      }
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('keydown', onDocKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('mousedown', onOutside, true);
      document.removeEventListener('keydown', onDocKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1 + items.length) % items.length]?.focus({ preventScroll: true });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx <= 0 ? items.length - 1 : idx - 1)]?.focus({ preventScroll: true });
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus({ preventScroll: true });
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus({ preventScroll: true });
    } else if (e.key === 'Tab') {
      onClose(false);
    }
  };

  const run = (action: () => void, restoreFocus: boolean) => {
    onClose(restoreFocus);
    action();
  };

  return createPortal(
    <div className="pg-cal" style={{ display: 'contents' }}>
      <div
        ref={menuRef}
        className="ctx-menu"
        role="menu"
        aria-label={`Thao tác cho ${ev.title}`}
        style={{ left: pos.left, top: pos.top }}
        onKeyDown={onMenuKey}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="ctx-head" role="presentation">
          <i className="ctx-dot" style={{ background: label.color }} aria-hidden="true" />
          <div className="ctx-meta">
            <b>{ev.title}</b>
            <small>
              {fmtClock(ev.start)} – {fmtClock(ev.start + ev.duration)}
            </small>
          </div>
        </div>

        <button type="button" role="menuitem" className="ctx-item" aria-keyshortcuts="e" onClick={() => run(onEdit, true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
          </svg>
          <span>Sửa chi tiết…</span>
          <kbd aria-hidden="true">E</kbd>
        </button>

        <button type="button" role="menuitem" className="ctx-item" onClick={() => run(onToggleDone, true)}>
          {ev.done ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12l5 5 9-10" />
            </svg>
          )}
          <span>{ev.done ? 'Đánh dấu chưa xong' : 'Đánh dấu đã xong'}</span>
        </button>

        <button type="button" role="menuitem" className="ctx-item" onClick={() => run(onFocus, false)}>
          <Icon name="timer" size={15} />
          <span>Bắt đầu tập trung</span>
        </button>

        <button type="button" role="menuitem" className="ctx-item" onClick={() => run(onMoveTomorrow, true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14" />
            <path d="M13 6l6 6-6 6" />
          </svg>
          <span>Dời sang ngày mai</span>
        </button>

        <button type="button" role="menuitem" className="ctx-item" onClick={() => run(onDuplicate, true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
          </svg>
          <span>Nhân bản sang ngày mai</span>
        </button>

        <button type="button" role="menuitem" className="ctx-item" onClick={() => run(onClearTime, false)}>
          <Icon name="clock" size={15} />
          <span>Bỏ giờ, giữ ngày</span>
        </button>
        {onUnschedule && (
          <button type="button" role="menuitem" className="ctx-item" onClick={() => run(onUnschedule, false)}>
            <Icon name="inbox" size={15} />
            <span>Đưa về Hộp việc</span>
          </button>
        )}

        <hr className="ctx-sep" role="separator" />

        <button type="button" role="menuitem" className="ctx-item danger" onClick={() => run(onDelete, false)}>
          <Icon name="trash" size={15} />
          <span>{isActiveRepeat && !ev.done ? 'Bỏ qua kỳ này' : 'Xóa việc'}</span>
        </button>
      </div>
    </div>,
    document.body,
  );
}
