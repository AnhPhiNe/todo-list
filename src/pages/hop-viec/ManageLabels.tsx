import { useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { NewLabelSheet } from '../../components/NewLabelSheet';
import { PALETTE } from '../../lib/palette';
import { isRealEnter } from '../../lib/keys';
import { useStore } from '../../store/store';
import { HI } from './icons';

/** Quản lý nhãn: đổi tên, đổi màu (bảng nhận diện), xóa nhãn tự tạo (việc về "Cá nhân", hoàn tác khôi phục đủ); "+ Nhãn mới" mở bảng Nhãn mới dùng chung. */
export function ManageLabels({ open, onClose }: { open: boolean; onClose: () => void }) {
  const labels = useStore((s) => s.data.labels);
  const tasks = useStore((s) => s.data.tasks);
  const updateLabel = useStore((s) => s.updateLabel);
  const removeLabel = useStore((s) => s.removeLabel);
  const [adding, setAdding] = useState(false);
  return (
    <>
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
                <span className="hv-lnum" title="Số việc mang nhãn này">{n} việc</span>
                {/* nhãn gốc không xóa được: chừa chỗ trống thay cho chữ "gốc" khó hiểu */}
                {l.core ? (
                  <span className="hv-lock" aria-hidden="true" />
                ) : (
                  <button type="button" className="hv-ibtn" aria-label={`Xóa nhãn ${l.name}`} title="Xóa nhãn" onClick={() => removeLabel(l.id)}>
                    <HI name="trash" size={18} />
                  </button>
                )}
              </div>
            );
          })}
          <button type="button" className="hv-lnew" onClick={() => setAdding(true)}>
            <span aria-hidden="true">+</span> Nhãn mới
          </button>
        </div>
      </Sheet>
      {adding && <NewLabelSheet onClose={() => setAdding(false)} />}
    </>
  );
}
