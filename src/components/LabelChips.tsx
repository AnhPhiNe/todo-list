import { useId } from 'react';
import type { Label } from '../store/types';

/** Chọn nhãn bằng chip, dùng chung cho "Sửa việc" và "Thêm lịch mới". */
export function LabelChips({ labels, value, onChange }: { labels: Label[]; value: string; onChange: (id: string) => void }) {
  const uid = useId();
  return (
    <div className="te-field">
      <span id={`${uid}-lb`}>Nhãn</span>
      <div className="te-chips" role="group" aria-labelledby={`${uid}-lb`}>
        {labels.map((l) => (
          <button key={l.id} type="button" className={`te-chip${value === l.id ? ' on' : ''}`} aria-pressed={value === l.id} onClick={() => onChange(l.id)}>
            <i style={{ background: l.color }} />
            {l.name}
          </button>
        ))}
      </div>
    </div>
  );
}
