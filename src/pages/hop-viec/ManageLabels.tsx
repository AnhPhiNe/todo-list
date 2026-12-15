import { useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { Swatches } from '../../ui/Swatches';
import { Button } from '../../ui/Button';
import { PALETTE } from '../../lib/palette';
import { isRealEnter } from '../../lib/keys';
import { nextLabelColor } from '../../store/labelColors';
import { useStore } from '../../store/store';
import { HI } from './icons';

/** Quản lý nhãn: đổi tên, đổi màu (bảng nhận diện), xóa nhãn tự tạo (việc về "Cá nhân", hoàn tác khôi phục đủ), nhãn mới. */
export function ManageLabels({ open, onClose }: { open: boolean; onClose: () => void }) {
  const labels = useStore((s) => s.data.labels);
  const tasks = useStore((s) => s.data.tasks);
  const updateLabel = useStore((s) => s.updateLabel);
  const removeLabel = useStore((s) => s.removeLabel);
  const addLabel = useStore((s) => s.addLabel);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const create = () => {
    const n = name.trim();
    if (!n) return;
    addLabel(n.charAt(0).toUpperCase() + n.slice(1), color ?? nextLabelColor(labels));
    setName('');
    setColor(null);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Quản lý nhãn">
      <div className="ts hv-mlabels">
        {labels.map((l) => {
          const n = tasks.filter((t) => t.labelId === l.id && t.status !== 'done').length;
          return (
            <div className="hv-lrow" key={l.id}>
              <button
                type="button"
                className="hv-lcolor"
                style={{ background: l.color }}
                aria-label={`Đổi màu nhãn ${l.name}`}
                title="Đổi màu"
                onClick={() => {
                  const i = PALETTE.findIndex((p) => p.hex.toLowerCase() === l.color.toLowerCase());
                  updateLabel(l.id, { color: PALETTE[(i + 1) % PALETTE.length].hex });
                }}
              />
              <input
                key={`${l.id}-${l.name}`}
                className="hv-lname"
                defaultValue={l.name}
                title={l.name}
                aria-label="Tên nhãn"
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (!v) e.target.value = l.name;
                  else if (v !== l.name) updateLabel(l.id, { name: v });
                }}
                onKeyDown={(e) => isRealEnter(e) && (e.target as HTMLInputElement).blur()}
              />
              <span className="hv-lnum" title="Số việc mang nhãn này">{n}</span>
              {l.core ? (
                <span className="hv-lock" title="Nhãn gốc: đổi tên, đổi màu được, không xóa">gốc</span>
              ) : (
                <button type="button" className="hv-ibtn" aria-label={`Xóa nhãn ${l.name}`} title="Xóa nhãn" onClick={() => removeLabel(l.id)}>
                  <HI name="trash" size={18} />
                </button>
              )}
            </div>
          );
        })}
        <h4 className="ts-h">Nhãn mới</h4>
        <input
          className="hv-lname full"
          value={name}
          placeholder="Tên nhãn, ví dụ: Đọc sách"
          aria-label="Tên nhãn mới"
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => isRealEnter(e) && create()}
        />
        <Swatches value={color ?? nextLabelColor(labels)} onChange={setColor} aria-label="Màu nhãn mới" />
        <div><Button variant="primary" onClick={create} disabled={!name.trim()}>Tạo nhãn</Button></div>
      </div>
    </Sheet>
  );
}
