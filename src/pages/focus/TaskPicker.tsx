import { useEffect, useRef } from 'react';
import { fmtClock } from '../../lib/time';
import type { Label, Task } from '../../store/types';

export interface Pick {
  title: string;
  labelId: string;
}

/** Nút chọn việc và danh sách thả: việc hôm nay, Hộp việc, hoặc tập trung tự do. */
export function TaskPicker({
  value,
  labels,
  today,
  inbox,
  open,
  disabled,
  onOpen,
  onClose,
  onPick,
}: {
  value: Pick;
  labels: Label[];
  today: Task[];
  inbox: Task[];
  open: boolean;
  disabled: boolean;
  onOpen: () => void;
  onClose: () => void;
  onPick: (p: Pick) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const colorOf = (id: string) => labels.find((l) => l.id === id)?.color ?? 'rgba(255,255,255,.3)';

  // mở thì đưa con trỏ vào mục đang chọn (hoặc mục đầu tiên)
  useEffect(() => {
    if (!open) return;
    const opts = list.current?.querySelectorAll<HTMLElement>('[role=option]');
    (list.current?.querySelector<HTMLElement>('[aria-selected=true]') ?? opts?.[0])?.focus();
  }, [open]);

  // bấm ra ngoài thì đóng
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open, onClose]);

  const move = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      btn.current?.focus();
      return;
    }
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    const opts = Array.from(list.current?.querySelectorAll<HTMLElement>('[role=option]') ?? []);
    if (!opts.length) return;
    e.preventDefault();
    const i = opts.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? opts.length - 1 : e.key === 'ArrowDown' ? Math.min(opts.length - 1, i + 1) : Math.max(0, i - 1);
    opts[next].focus();
  };

  const choose = (p: Pick) => {
    onPick(p);
    onClose();
    btn.current?.focus();
  };

  const row = (t: Task, hint: string) => (
    <button
      key={t.id}
      type="button"
      role="option"
      aria-selected={value.title === t.title}
      onClick={() => choose({ title: t.title, labelId: t.labelId })}
    >
      <i style={{ background: colorOf(t.labelId) }} />
      <span>{t.title}</span>
      <small>{hint}</small>
    </button>
  );

  return (
    <div className="tsel" ref={wrap} onKeyDown={move}>
      <button
        ref={btn}
        className="tbtn"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Việc hiện tại: ${value.title || 'chưa chọn'}`}
        disabled={disabled}
        onClick={() => (open ? onClose() : onOpen())}
      >
        <span className="k">Việc hiện tại</span>
        <i style={{ background: value.title ? colorOf(value.labelId) : 'rgba(255,210,122,.7)' }} />
        <span className="n">{value.title || 'Chọn việc để giữ trọn sự chú tâm'}</span>
        <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div className={'tlist' + (open ? ' show' : '')} role="listbox" aria-label="Chọn việc" ref={list}>
        <div className="pk">Hôm nay</div>
        {today.length ? today.map((t) => row(t, t.start !== undefined ? fmtClock(t.start) : 'Chưa có giờ')) : <div className="none">Hôm nay chưa có việc nào.</div>}
        {inbox.length > 0 && <div className="pk">Trong Hộp việc</div>}
        {inbox.map((t) => row(t, 'Hộp việc'))}
        <div className="pk">Tự do</div>
        <button type="button" role="option" aria-selected={!value.title} onClick={() => choose({ title: '', labelId: '' })}>
          <i style={{ background: 'rgba(255,255,255,.3)' }} />
          <span>Tập trung tự do, không gắn việc</span>
          <small />
        </button>
      </div>
    </div>
  );
}
