import type { CSSProperties } from 'react';
import { Duck } from '../duck/Duck';
import './canh-ho.css';

const DUONG = `M0 8${Array.from({ length: 20 }, (_, i) => ` q5.75 ${i % 2 ? 5 : -6} 11.5 0 t11.5 0`).join('')}`;

/** Mép trên gợn nước của một hộp, tô cùng màu hộp (`--the`). Hộp phải có position khác static. */
export const MepNuoc = () => (
  <svg className="mep-nuoc" viewBox="0 0 460 12" preserveAspectRatio="none" aria-hidden="true">
    <path className="day" d={`${DUONG} V12 H0z`} />
    <path className="vien" vectorEffect="non-scaling-stroke" d={DUONG} />
  </svg>
);

/** Khung cảnh hồ nhỏ trên đầu hộp: vịt con, có thể kèm thuyền (chiều tối là đèn). Chỉ để trang trí. */
export function CanhHo({ vit, thuyen, className }: { vit: 'cho' | 'mung'; thuyen?: boolean; className?: string }) {
  return (
    <div className={`canh-ho${className ? ' ' + className : ''}`} aria-hidden="true">
      <div className="ch-vit"><Duck canh="day" state={vit === 'mung' ? 'done' : 'idle'} size={100} /></div>
      {thuyen && <div className="ch-vat" />}
      <MepNuoc />
    </div>
  );
}

const SONG = `M0 16 ${Array.from({ length: 20 }, (_, i) => `q4.25 ${i % 2 ? 5 : -5} 8.5 0 t8.5 0`).join(' ')}`;

/** Đường sóng tiến độ: phần có từ trước màu trắng, phần vừa thêm màu nhấn. `cu`, `moi`, `dich` cùng đơn vị. */
export function SongTienDo({ cu, moi, dich }: { cu: number; moi: number; dich: number }) {
  const het = Math.max(dich, cu + moi, 1);
  return (
    <div className="song-td" aria-hidden="true" style={{ ['--a' as string]: cu / het, ['--b' as string]: (cu + moi) / het } as CSSProperties}>
      {['nen', 'cu', 'moi'].map((l) => (
        <svg key={l} className={l} viewBox="0 0 340 30" preserveAspectRatio="none"><path vectorEffect="non-scaling-stroke" d={SONG} /></svg>
      ))}
    </div>
  );
}
