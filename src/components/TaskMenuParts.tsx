import { useState } from 'react';
import { ExpandRow } from './ExpandRow';
import { NewLabelSheet } from './NewLabelSheet';
import { HI, type HIconName } from '../pages/hop-viec/icons';
import type { Label } from '../store/types';
import { tenKhiRe } from '../lib/useMedia';
import './task-sheets.css';

/* Mảnh dùng chung của menu một việc (Hộp việc, Hôm nay, Lịch): dòng bấm, ô công cụ, dòng Nhãn bung chấm màu. */

export function MenuRow({ icon, label, onClick }: { icon: HIconName; label: string; onClick: () => void }) {
  return (
    <button type="button" className="tm-row" onClick={onClick}>
      <HI name={icon} size={22} />
      <span className="tm-l">{label}</span>
      <span className="tm-chev" aria-hidden="true"><HI name="next" size={18} /></span>
    </button>
  );
}

/** `full`: tên đầy đủ cho trình đọc màn hình và khi rê chuột, khi chữ trên ô phải rút ngắn. */
export function MenuTool({ icon, label, full, onClick, bad }: { icon: HIconName; label: string; full?: string; onClick: () => void; bad?: boolean }) {
  return (
    <button type="button" className={'tm-tool' + (bad ? ' bad' : '')} aria-label={full} title={full} onClick={onClick}>
      <HI name={icon} size={21} />
      <span>{label}</span>
    </button>
  );
}

export function LabelRow({ labels, value, open, onToggle, onPick }: { labels: readonly Label[]; value: string; open: boolean; onToggle: () => void; onPick: (id: string, name?: string) => void }) {
  const [adding, setAdding] = useState(false);
  const lab = labels.find((l) => l.id === value);
  return (
    <>
      <ExpandRow icon="tag" label="Nhãn" value={lab ? <><i className="ts-dot" style={{ background: lab.color }} />{lab.name}</> : 'Chưa có'} open={open} onToggle={onToggle} kind="labels" ten={lab?.name}>
        {labels.map((l) => (
          <button key={l.id} type="button" className="tm-lab" title={tenKhiRe(l.name)} aria-pressed={value === l.id} style={{ ['--lc' as string]: l.color }} onClick={() => onPick(l.id, l.name)}>
            <i className="ts-dot" />
            <span>{l.name}</span>
            {value === l.id && <svg className="tm-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" /></svg>}
          </button>
        ))}
        <button type="button" className="tm-newlab" aria-haspopup="dialog" aria-label="Nhãn mới" onClick={() => setAdding(true)}>
          <b className="tm-plus" aria-hidden="true">+</b>
          <span>Nhãn mới</span>
        </button>
      </ExpandRow>
      {adding && <NewLabelSheet onClose={() => setAdding(false)} onCreated={(id) => onPick(id)} />}
    </>
  );
}
