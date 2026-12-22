import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Sheet } from '../../ui/Sheet';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { HI, type HIconName } from './icons';

export interface MenuItem {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  sep?: boolean;
  /** biểu tượng đầu dòng (bảng trên điện thoại) */
  icon?: HIconName;
  /** cách xem: gom thành ô chọn ở đầu bảng, tách khỏi các thao tác */
  view?: boolean;
}

/** Menu "⋯" nhỏ: nút tròn mở danh sách chữ, Esc hoặc bấm ra ngoài thì đóng. */
export function MoreMenu({ items, label = 'Thêm thao tác', title = 'Hộp việc', dot, children }: { items: MenuItem[]; label?: string; title?: string; dot?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const mobile = useMedia(MOBILE_Q);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || mobile) return;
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
  }, [open, mobile]);
  return (
    <div className="hv-menu" ref={root}>
      <button type="button" className={'hv-more' + (dot ? ' has-dot' : '')} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {children ?? <HI name="more" size={20} />}
      </button>
      {open && mobile && (
        <Sheet open onClose={() => setOpen(false)} title={title} className="hv-bulk-sheet">
          {items.some((it) => it.view) && (
            <div className="tf-opts hv-viewopts" role="group" aria-label="Cách xem">
              {items.filter((it) => it.view).map((it) => (
                <button key={it.label} type="button" disabled={it.disabled} aria-pressed={!!it.pressed} onClick={() => { setOpen(false); it.onClick(); }}>
                  {it.label}
                </button>
              ))}
            </div>
          )}
          <div className="hv-opts">
            {items.filter((it) => !it.view).map((it) => (
              <button key={it.label} type="button" role="menuitem" className="hv-opt" disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }}>
                {it.icon && <HI name={it.icon} size={22} />}
                <span style={{ flex: 1 }}>{it.label}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {open && !mobile && (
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
