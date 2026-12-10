import { useRef, useState } from 'react';
import { LABEL_SWATCHES, nextLabelColor } from '../store/labelColors';
import { useStore } from '../store/store';
import type { Label } from '../store/types';
import { Icon } from './Icon';
import { PortalMenu } from './PortalMenu';

const INLINE_SWATCHES = [...LABEL_SWATCHES, '#7CE3B0', '#FFB45C'];

/**
 * Dòng chọn nhãn chuẩn Icon-Rail (Google Calendar):
 * - 1 dòng phẳng thẳng trục trái: icon nhãn + chấm màu + tên nhãn đang chọn + mũi tên.
 * - Bấm mở menu cổng Portal liệt kê đủ mọi nhãn (không bao giờ tràn dù 15+ nhãn) + nút "+ Tạo nhãn mới" ngay trong menu.
 */
export function LabelChips({
  labels,
  value,
  onChange,
  allowCreate = true,
}: {
  labels: Label[];
  value: string;
  onChange: (id: string) => void;
  allowCreate?: boolean;
  /** giữ prop tương thích ngược (Icon-Rail luôn bật sẵn) */
  withIcon?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState(() => nextLabelColor(labels));
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const current = labels.find((l) => l.id === value) ?? labels[0];

  const closeMenu = () => {
    setOpen(false);
    setCreating(false);
  };

  const openCreator = () => {
    setColor(nextLabelColor(labels));
    setCreating(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const submitLabel = () => {
    const clean = name.trim();
    if (!clean) return;
    const existing = labels.find((l) => l.name.trim().toLowerCase() === clean.toLowerCase());
    if (existing) {
      onChange(existing.id);
      setName('');
      closeMenu();
      return;
    }
    const id = useStore.getState().addLabel(clean, color);
    onChange(id);
    setName('');
    closeMenu();
  };

  return (
    <div className="te-rail-item">
      <button
        ref={triggerRef}
        type="button"
        className={`te-rail-row filled${open ? ' open' : ''}`}
        aria-label={current ? `Nhãn: ${current.name}` : 'Chọn nhãn'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (open) closeMenu();
          else setOpen(true);
        }}
      >
        <span className="te-rail-row-ic" aria-hidden="true">
          <Icon name="tag" size={15} />
        </span>
        <span className="te-rail-row-main">
          {current && <i className="te-dot" style={{ background: current.color }} aria-hidden="true" />}
          <span className="te-rail-row-txt">{current?.name ?? 'Chọn nhãn'}</span>
        </span>
        <span className="te-rail-row-chev" aria-hidden="true">
          <Icon name="chevD" size={14} />
        </span>
      </button>

      <PortalMenu open={open} anchorRef={triggerRef} onClose={closeMenu} label="Chọn nhãn">
        <div className="te-pop-scroll">
          {labels.map((l) => {
            const selected = l.id === value;
            return (
              <button
                key={l.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={`te-pop-item${selected ? ' on' : ''}`}
                onClick={() => {
                  onChange(l.id);
                  closeMenu();
                }}
              >
                <span className="te-pop-item-l">
                  <i className="te-dot" style={{ background: l.color }} aria-hidden="true" />
                  <span>{l.name}</span>
                </span>
                {selected && (
                  <span className="te-pop-chk" aria-hidden="true">
                    <Icon name="check" size={14} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {allowCreate && (
          <>
            <div className="te-pop-sep" />
            {!creating ? (
              <button type="button" role="menuitem" className="te-pop-item te-pop-item--add" onClick={openCreator}>
                <span className="te-pop-item-l">
                  <Icon name="plus" size={14} />
                  <span>Tạo nhãn mới</span>
                </span>
              </button>
            ) : (
              <div className="te-new-label te-new-label--pop" role="region" aria-label="Tạo nhãn mới">
                <div className="te-new-label-row">
                  <input
                    ref={inputRef}
                    type="text"
                    className="te-input te-input-sm"
                    maxLength={28}
                    value={name}
                    placeholder="Tên nhãn mới..."
                    aria-label="Tên nhãn mới"
                    onChange={(e) => setName(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        submitLabel();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setCreating(false);
                      }
                    }}
                  />
                  <button type="button" className="te-mini-btn te-mini-btn--gold" disabled={!name.trim()} onClick={submitLabel}>
                    Thêm
                  </button>
                </div>
                <div className="te-swatches" role="radiogroup" aria-label="Chọn màu nhãn">
                  {INLINE_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={color.toLowerCase() === c.toLowerCase()}
                      aria-label={`Màu ${c}`}
                      className={`te-swatch${color.toLowerCase() === c.toLowerCase() ? ' on' : ''}`}
                      style={{ ['--sw' as string]: c }}
                      onClick={() => setColor(c)}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </PortalMenu>
    </div>
  );
}
