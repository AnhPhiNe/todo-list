import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { chiO } from '../ui/chiO';
import { createPortal } from 'react-dom';
import { isRealEnter } from '../lib/keys';
import { fold } from '../lib/quickadd';
import { LABEL_CHOICES, nextChoiceColor } from '../store/labelColors';
import { useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import './new-label.css';

/**
 * Bảng "Nhãn mới" dùng chung cho mọi chỗ tạo nhãn (Quản lý nhãn, form việc, bảng Thêm việc của Lịch).
 * Chỉ có ô tên (chấm màu đang chọn ở đầu ô) và một hàng tám chấm màu; trùng tên thì một dòng đỏ nhạt và nút khóa.
 * Tạo xong gọi `onCreated(id)` rồi đóng, để nơi mở chọn luôn nhãn vừa tạo. Cha dựng bảng khi cần: `{asking && <NewLabelSheet … />}`.
 */
export function NewLabelSheet({ onClose, onCreated, initialName = '' }: { onClose: () => void; onCreated?: (id: string) => void; initialName?: string }) {
  const labels = useStore((s) => s.data.labels);
  const addLabel = useStore((s) => s.addLabel);
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const dots = useRef<Array<HTMLButtonElement | null>>([]);
  const clean = name.trim().replace(/\s+/g, ' ');
  const chosen = color ?? nextChoiceColor(labels);
  const dup = useMemo(() => Boolean(clean) && labels.some((l) => fold(l.name.trim()) === fold(clean)), [labels, clean]);
  const ok = Boolean(clean) && !dup;

  const create = () => {
    if (!ok) {
      chiO(input.current);
      return;
    }
    const id = addLabel(clean.charAt(0).toUpperCase() + clean.slice(1), chosen);
    onCreated?.(id);
    onClose();
  };
  const cur = Math.max(0, LABEL_CHOICES.findIndex((c) => c.hex.toLowerCase() === chosen.toLowerCase()));
  const onDotKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = LABEL_CHOICES.length;
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + n - 1) % n : -1;
    if (next < 0) return;
    e.preventDefault();
    setColor(LABEL_CHOICES[next].hex);
    dots.current[next]?.focus();
  };

  // dựng ra document.body và chặn Enter nổi lên (React nổi sự kiện qua portal) để form đang mở bên dưới không bị gửi theo
  return createPortal(
    <div className="nm-root" onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}>
    <Sheet
      open
      mid={400}
      onClose={onClose}
      title="Nhãn mới"
      initialFocus={input}
      className="nm"
      footer={
        <>
          <Button className="nm-go" aria-disabled={!ok || undefined} onClick={create}>
            {dup ? 'Đặt tên khác' : ok ? 'Tạo nhãn' : 'Đặt tên trước'}
          </Button>
          <Button variant="text" className="nm-cancel" onClick={onClose}>
            Hủy
          </Button>
        </>
      }
    >
      <div className="nm-name">
        <i className="nm-dot" style={{ background: chosen }} aria-hidden="true" />
        <input
          ref={input}
          value={name}
          maxLength={28}
          placeholder="Tên nhãn, ví dụ Đọc sách"
          aria-label="Tên nhãn"
          aria-invalid={dup || undefined}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setName(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (isRealEnter(e)) {
              e.preventDefault();
              create();
            }
          }}
        />
      </div>
      {dup && (
        <p className="nm-err" role="alert">
          Đã có nhãn này.
        </p>
      )}
      <div className="nm-sw" role="radiogroup" aria-label="Màu nhãn">
        {LABEL_CHOICES.map((c, i) => {
          const on = i === cur;
          return (
            <button
              key={c.hex}
              ref={(el) => {
                dots.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={c.ten}
              title={c.ten}
              tabIndex={on ? 0 : -1}
              style={{ ['--c' as string]: c.hex }}
              onClick={() => {
                setColor(c.hex);
                input.current?.focus();
              }}
              onKeyDown={(e) => onDotKey(e, i)}
            >
              <span>
                {on && (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
    </div>,
    document.body,
  );
}
