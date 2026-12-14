import { focusHopCapture } from '../lib/hopCapture';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { prefetchRoute } from '../lib/routeChunks';
import { useStore } from '../store/store';
import { CalendarQuickAdd } from './CalendarQuickAdd';
import { Icon } from './Icon';

export function RailCreate() {
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const labels = useStore((s) => s.data.labels);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  // phím N chung (Layout) và các nơi khác gửi sự kiện này để mở ô thêm việc
  useEffect(() => {
    const on = () => {
      if (!focusHopCapture()) setInboxOpen(true);
    };
    window.addEventListener('nhip:add', on);
    return () => window.removeEventListener('nhip:add', on);
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const newAt = (path: string) => {
    const params = new URLSearchParams(pathname === path ? search : '');
    params.delete('editTask');
    params.set('them', '1');
    return { pathname: path, search: '?' + params.toString() };
  };
  const closeToTrigger = () => {
    trigger.current?.focus();
    setOpen(false);
  };

  return (
    <>
      <div ref={root} className="rail-create"
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
        onKeyDown={(event) => {
          if (!open || event.key !== 'Escape') return;
          event.stopPropagation();
          closeToTrigger();
        }}>
        <button type="button" className="rail-add" title="Thêm việc (N)" onClick={() => setInboxOpen(true)}>
          <Icon name="plus" />
          <span>Thêm việc</span>
          <kbd>N</kbd>
        </button>
        <button ref={trigger} type="button" className="rail-create-trigger" aria-label="Tạo mới" aria-expanded={open} aria-controls={id}
          onClick={() => setOpen((value) => !value)}>
          <Icon name="chevD" />
        </button>
        <div id={id} className="rail-create-menu" hidden={!open}>
          <button type="button" className="acct-menu-item" onClick={() => {
            closeToTrigger();
            setInboxOpen(true);
          }}>
            <Icon name="inbox" /> Việc trong Hộp việc
          </button>
          <Link className="acct-menu-item" to={newAt('/lich')} onClick={closeToTrigger}>
            <Icon name="cal" /> Việc trên Lịch
          </Link>
          <Link className="acct-menu-item" to={newAt('/thoi-quen')} onClick={closeToTrigger}
            onFocus={() => prefetchRoute('/thoi-quen')} onMouseEnter={() => prefetchRoute('/thoi-quen')}>
            <Icon name="leaf" /> Thói quen mới
          </Link>
        </div>
      </div>
      {inboxOpen && <CalendarQuickAdd labels={labels} variant="dialog" onClose={() => setInboxOpen(false)}
        onSave={({ title, labelId, duration, note, links, subtasks, due, dueTime, urgent, remind }) => {
          useStore.getState().addTask({
            title,
            labelId,
            duration,
            ...(note ? { note } : {}),
            ...(links?.length ? { links } : {}),
            ...(subtasks?.length ? { subtasks } : {}),
            ...(due ? { due } : {}),
            ...(due && dueTime !== undefined ? { dueTime } : {}),
            ...(urgent ? { urgent: true } : {}),
            ...(remind !== undefined ? { remind } : {}),
          });
          setInboxOpen(false);
        }} />}
    </>
  );
}
