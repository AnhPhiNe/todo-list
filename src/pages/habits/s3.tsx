import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { NewLabelSheet } from '../../components/NewLabelSheet';
import { tenKhiRe } from '../../lib/useMedia';
import type { Label } from '../../store/types';
import './s3.css';

/*
 * Thành phần dùng chung của Mục tiêu và Thói quen (S3, mockup v2): nhóm phân đoạn, thẻ nhãn, mục gập, vòng tích, thanh tiến độ, trường form.
 * Mọi lớp CSS nằm trong ./s3.css, phạm vi `.s3`.
 */

export const Chev = () => (
  <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export const Tck = () => (
  <svg className="tck" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);

/** Nhóm phân đoạn liền: chọn 1 trong vài mục. */
export function Seg<K extends string>({ label, items, value, onPick, full = true }: { label: string; items: ReadonlyArray<readonly [K, string]>; value: K | null; onPick: (k: K) => void; full?: boolean }) {
  return (
    <div className={'sgm' + (full ? ' full' : '')} role="group" aria-label={label}>
      {items.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)}>
          {t}
        </button>
      ))}
    </div>
  );
}

export interface ChipItem {
  id: string;
  name: string;
  color: string;
}

/** Thẻ màu nhạt xếp dòng (chấm màu + tên); thẻ chọn đậm hơn, có viền và ✓. */
export function Chips({ label, items, value, onPick, extra }: { label: string; items: readonly ChipItem[]; value: string; onPick: (id: string) => void; extra?: ReactNode }) {
  return (
    <div className="dtl" role="radiogroup" aria-label={label} data-ten={items.find((l) => l.id === value)?.name}>
      {items.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={value === l.id} aria-pressed={value === l.id} title={tenKhiRe(l.name)} style={{ ['--lc' as string]: l.color }} onClick={() => onPick(l.id)}>
          <i className="cd" />
          <span className="nm">{l.name}</span>
          <Tck />
        </button>
      ))}
      {extra}
    </div>
  );
}

/** Chọn nhãn của form: các nhãn có sẵn + "Nhãn mới" (mở bảng Nhãn mới dùng chung, tạo xong thì chọn luôn). */
export function LabelChips({ labels, value, onChange }: { labels: readonly Label[]; value: string; onChange: (id: string) => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Chips
        label="Nhãn"
        items={labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))}
        value={value}
        onPick={onChange}
        extra={
          <button type="button" className="newlab" aria-haspopup="dialog" onClick={() => setAdding(true)}>
            <Icon name="plus" size={14} />
            <span className="nm">Nhãn mới</span>
          </button>
        }
      />
      {adding && <NewLabelSheet onClose={() => setAdding(false)} onCreated={onChange} />}
    </>
  );
}

/** Mục gập: tiêu đề đậm bên trái, tóm tắt căn phải khi đóng. */
export function Fold({ title, summary, open, onToggle, children, first }: { title: string; summary?: string; open: boolean; onToggle: () => void; children: ReactNode; first?: boolean }) {
  const id = useId();
  return (
    <div className={'mre' + (open ? ' open' : '') + (first ? ' first' : '')}>
      <button type="button" className="moreHd" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <Chev />
        <b>{title}</b>
        {summary ? <span>{summary}</span> : <span />}
      </button>
      {open && (
        <div className="moreBd" id={id}>
          {children}
        </div>
      )}
    </div>
  );
}

/** Vòng tích (to 44px chạm được, vòng 26px). */
export function TickBtn({ on, color, onClick, label, small, className }: { on: boolean; color?: string; onClick: () => void; label: string; small?: boolean; className?: string }) {
  return (
    <button type="button" className={'tk' + (small ? ' sm' : '') + (on ? ' on' : '') + (className ? ' ' + className : '')} style={color ? { ['--lc' as string]: color } : undefined} aria-pressed={on} aria-label={label} onClick={onClick}>
      <i />
      <Icon name="check" />
    </button>
  );
}

/** Phần xác nhận vừa hiện thì cuộn tới để thấy đủ hai nút. */
export const cuonToi = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'end' });

export function Bar({ pct, color, label }: { pct: number; color?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <span className="pb" role={label ? 'progressbar' : undefined} aria-label={label} aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined} aria-valuenow={label ? v : undefined} style={color ? { ['--lc' as string]: color } : undefined}>
      <i style={{ width: `${v}%` }} />
    </span>
  );
}

/** Một trường form: nhãn nhỏ in hoa, nội dung, ghi chú nhỏ. */
export function Fld({ label, optional, hint, warn, children }: { label: string; optional?: boolean; hint?: ReactNode; warn?: boolean; children: ReactNode }) {
  return (
    <div className="fld">
      <span className="eyebrow">
        {label}
        {optional && <span className="opt">Không bắt buộc</span>}
      </span>
      {children}
      {hint && <div className={'hint' + (warn ? ' w' : '')}>{hint}</div>}
    </div>
  );
}

/** Dòng có ✓ để chọn một trong danh sách (vd: gắn mục tiêu). */
export function PickRow({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="trow" role="radio" aria-checked={on} style={{ minHeight: 48 }} onClick={onClick}>
      <span className="tx">{children}</span>
      <Tck />
    </button>
  );
}
