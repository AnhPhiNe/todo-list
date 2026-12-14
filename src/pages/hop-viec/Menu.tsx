import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HI } from './icons';

export interface MenuItem {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  sep?: boolean;
}

/** Menu "⋯" nhỏ: nút tròn mở danh sách chữ, Esc hoặc bấm ra ngoài thì đóng. */
export function MoreMenu({ items, label = 'Thêm thao tác', dot, children }: { items: MenuItem[]; label?: string; dot?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        root.current?.querySelector<HTMLElement>('.hv-more')?.focus();
      }
    };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', out);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  return (
    <div className="hv-menu" ref={root}>
      <button type="button" className={'hv-more' + (dot ? ' has-dot' : '')} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {children ?? <HI name="more" size={20} />}
      </button>
      {open && (
        <div className="hv-pop" role="menu">
          {items.map((it, i) => (
            <button
              key={i}
              type="button"
              role="menuitem"
              className={it.sep ? 'sep' : undefined}
              disabled={it.disabled}
              aria-pressed={it.pressed}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
