import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { BottomSheet } from '../mobile/BottomSheet';
import { fmtClock, fmtDuration, fmtEndClock, parseClockLoose } from '../lib/time';
import { Button } from './Button';
import './gio-xoay.css';

/** Máy cảm ứng: bàn phím số của điện thoại không có dấu ":" nên giờ được chọn bằng bánh xe thay vì gõ. */
export const laCham = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
export function useCham(): boolean {
  return useState(laCham)[0];
}

const CAO = 46;
const BUOC = 5;
const hai = (n: number) => String(n).padStart(2, '0');

/** Một cột của bánh xe: vuốt để quay, chạm vào một số để tới số đó, mũi tên lên xuống khi dùng bàn phím. */
function Cot({ ten, ds, chon, onChon }: { ten: string; ds: number[]; chon: number; onChon: (v: number) => void }) {
  const o = useRef<HTMLDivElement>(null);
  const i = Math.max(0, ds.indexOf(chon));
  const dangQuay = useRef(false);
  const hen = useRef(0);
  const lan = useRef(true);
  // đặt đúng chỗ trước khi vẽ; giá trị đổi từ ngoài (nút Dài…) thì trượt tới
  useLayoutEffect(() => {
    const el = o.current;
    if (!el || dangQuay.current) return;
    if (Math.abs(el.scrollTop - i * CAO) > 1) {
      if (lan.current || !el.scrollTo) el.scrollTop = i * CAO;
      else el.scrollTo({ top: i * CAO, behavior: 'smooth' });
    }
    lan.current = false;
  }, [i]);
  useEffect(() => () => window.clearTimeout(hen.current), []);
  const cuon = () => {
    const el = o.current;
    if (!el) return;
    dangQuay.current = true;
    const v = ds[Math.max(0, Math.min(ds.length - 1, Math.round(el.scrollTop / CAO)))];
    window.clearTimeout(hen.current);
    hen.current = window.setTimeout(() => {
      dangQuay.current = false;
      if (v !== chon) onChon(v);
    }, 90);
  };
  const phim = (e: KeyboardEvent) => {
    const n = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : -1;
    if (n < 0 || n >= ds.length) return;
    e.preventDefault();
    onChon(ds[n]);
  };
  return (
    <div ref={o} className="gx-cot" role="spinbutton" tabIndex={0} aria-label={ten} aria-valuenow={chon} aria-valuemin={ds[0]} aria-valuemax={ds[ds.length - 1]} aria-valuetext={hai(chon)} data-no-sheet-drag onScroll={cuon} onKeyDown={phim}>
      {ds.map((v) => (
        <button key={v} type="button" tabIndex={-1} className={v === chon ? 'on' : undefined} onClick={() => {
          dangQuay.current = false;
          onChon(v);
        }}>
          {hai(v)}
        </button>
      ))}
    </div>
  );
}

/** "8" là 08:00, "820" là 08:20, "1730" là 17:30. `m` null là chưa thành giờ; `chu` là chữ hiện. */
export function docSo(t: string, toi24 = false): { m: number | null; chu: string; thieu?: boolean } {
  if (toi24 && (t === '24' || t === '2400')) return { m: 1440, chu: '24:00' };
  if (t.length <= 2) {
    if (+t < 24) return { m: +t * 60, chu: fmtClock(+t * 60) };
    return +t[1] < 6 ? { m: null, chu: `0${t[0]}:${t[1]}_`, thieu: true } : { m: null, chu: t };
  }
  const h = +t.slice(0, -2);
  const p = +t.slice(-2);
  if (h < 24 && p < 60) return { m: h * 60 + p, chu: fmtClock(h * 60 + p) };
  if (t.length === 3 && +t.slice(0, 2) < 24 && +t[2] < 6) return { m: null, chu: `${t.slice(0, 2)}:${t[2]}_`, thieu: true };
  return { m: null, chu: t };
}
/** 08:20 → "8 giờ 20 sáng", để không lẫn 7 giờ sáng với 7 giờ tối */
export function docGio(m: number): string {
  if (m >= 1440) return '12 giờ đêm';
  const h = Math.floor(m / 60);
  const p = m % 60;
  const buoi = h < 4 ? 'đêm' : h < 11 ? 'sáng' : h < 13 ? 'trưa' : h < 18 ? 'chiều' : h < 22 ? 'tối' : 'đêm';
  return `${h === 0 ? 12 : h > 12 ? h - 12 : h} giờ ${p ? `${p} ` : ''}${buoi}`;
}
/** cách chọn dùng lần trước, giữ tới khi đóng app */
let kieuTruoc: 'go' | 'xoay' = 'go';

const DAI = [30, 60, 90, 120];

/** Bảng chọn giờ bằng bánh xe, mở từ đáy. `tu` là giờ bắt đầu khi đang chọn giờ kết thúc. */
function BangGio({ label, dau, tu, xoa, onPick, onClose }: { label: string; dau: number; tu?: number; xoa?: string; onPick: (v: string) => void; onClose: () => void }) {
  const ketThuc = tu !== undefined;
  const [m, setM] = useState(dau);
  const [kieu, setKieu] = useState(kieuTruoc);
  const [so, setSo] = useState('');
  const bang = useRef<HTMLDivElement>(null);
  const daGo = kieu === 'go' && so ? docSo(so, ketThuc) : null;
  const doiKieu = () => {
    kieuTruoc = kieu === 'go' ? 'xoay' : 'go';
    if (daGo?.m != null) setM(ketThuc ? Math.max(tu, daGo.m) : daGo.m);
    setSo('');
    setKieu(kieuTruoc);
  };
  useEffect(() => {
    if (kieu === 'go') bang.current?.focus({ preventScroll: true });
  }, [kieu]);
  const gio = Math.floor(m / 60);
  const phut = m % 60;
  const dsGio = useMemo(() => Array.from({ length: ketThuc ? 25 - Math.floor(tu / 60) : 24 }, (_, i) => i + (ketThuc ? Math.floor(tu / 60) : 0)), [ketThuc, tu]);
  // giữ được phút lẻ đang có (vd 09:07) bên cạnh các bước 5 phút
  const le = dau % 60;
  const dsPhut = useMemo(() => [...new Set([...Array.from({ length: 60 / BUOC }, (_, i) => i * BUOC), le])].sort((a, b) => a - b), [le]);
  const chot = daGo ? daGo.m : m;
  const truoc = ketThuc && chot !== null && chot <= tu;
  const sai = chot === null || truoc;
  const them = (x: string) => setSo((t) => (x === 'Xóa' ? t.slice(0, -1) : t.length < 4 ? t + x : t));
  const xong = () => {
    if (chot === null || truoc) return;
    onPick(ketThuc ? fmtEndClock(chot) : fmtClock(chot));
    onClose();
  };
  const dat = (v: number) => {
    setSo('');
    setM(Math.min(v, ketThuc ? 1440 : 1439));
  };
  return createPortal(
    <div onKeyDown={(e) => e.stopPropagation()}>
      <BottomSheet open onClose={onClose} label={label} surfaceClassName="gx">
        <div className="gx-h">
          <h2>{label}</h2>
          <button type="button" className="gx-doi" onClick={doiKieu}>{kieu === 'go' ? 'Xoay để chọn' : 'Gõ giờ'}</button>
        </div>
        {kieu === 'go' ? (
          <div
            ref={bang}
            className="gx-go"
            role="group"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (/^\d$/.test(e.key)) them(e.key);
              else if (e.key === 'Backspace') them('Xóa');
              else if (e.key === 'Enter' && e.target === e.currentTarget) xong();
              else return;
              e.preventDefault();
            }}
          >
            <output className={'gx-so' + (so ? '' : ' mo')}>{daGo ? daGo.chu : ketThuc ? fmtEndClock(m) : fmtClock(m)}</output>
            <p role="status" className={'gx-doc' + (truoc ? ' sai' : '')}>
              {truoc ? `Phải sau ${fmtClock(tu)}` : !daGo ? 'Gõ 820 là 08:20' : daGo.m === null ? (daGo.thieu ? 'Gõ thêm một số' : 'Không có giờ này') : docGio(daGo.m) + (ketThuc ? `, dài ${fmtDuration(daGo.m - tu)}` : '')}
            </p>
            <div className="gx-phim">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'Xóa'].map((x) =>
                x ? <button key={x} type="button" disabled={x === 'Xóa' && !so} className={x === 'Xóa' ? 'chu' : undefined} onClick={() => them(x)}>{x}</button> : <span key="trong" />,
              )}
            </div>
          </div>
        ) : (
        <>
        <p role="status" className={'gx-doc' + (truoc ? ' sai' : '')}>{ketThuc ? (truoc ? `Phải sau ${fmtClock(tu)}` : `Dài ${fmtDuration(m - tu)}`) : docGio(m)}</p>
        <div className="gx-b" role="group" aria-label={label}>
          <Cot ten="Giờ" ds={dsGio} chon={gio} onChon={(v) => dat(v === 24 ? 1440 : v * 60 + phut)} />
          <b aria-hidden="true">:</b>
          <Cot ten="Phút" ds={gio === 24 ? [0] : dsPhut} chon={phut} onChon={(v) => dat(gio * 60 + v)} />
        </div>
        </>
        )}
        {ketThuc && (
          <div className="gx-dai" role="group" aria-label="Dài bao lâu">
            {DAI.filter((d) => tu + d <= 1440).map((d) => (
              <button key={d} type="button" aria-pressed={chot !== null && chot - tu === d} onClick={() => dat(tu + d)}>{fmtDuration(d)}</button>
            ))}
          </div>
        )}
        <div className="gx-f">
          {xoa && <Button variant="quiet" onClick={() => { onPick(''); onClose(); }}>{xoa}</Button>}
          <Button variant="primary" disabled={sai} onClick={xong}>Xong</Button>
        </div>
      </BottomSheet>
    </div>,
    document.body,
  );
}

/** Ô giờ trên máy cảm ứng: chạm là mở bánh xe. Giá trị vào và ra đều là "HH:MM" hoặc "". */
export function NutGio({ label, value, placeholder = '--:--', tu, goiY, xoa, invalid, describedBy, className, disabled, ref, onPick }: {
  label: string;
  value: string;
  placeholder?: string;
  /** đang chọn giờ kết thúc: phút bắt đầu */
  tu?: number;
  /** giờ bánh xe đứng sẵn khi ô còn trống */
  goiY?: number;
  /** chữ của nút bỏ giờ; không có thì giờ là bắt buộc */
  xoa?: string;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
  disabled?: boolean;
  ref?: Ref<HTMLButtonElement>;
  onPick: (v: string) => void;
}) {
  const [mo, setMo] = useState(false);
  const co = value.trim() === '24:00' ? 1440 : parseClockLoose(value);
  return (
    <>
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        className={'nut-gio' + (value ? '' : ' trong-gio') + (className ? ' ' + className : '')}
        aria-label={`${label}: ${value || 'chưa đặt'}`}
        aria-haspopup="dialog"
        aria-describedby={describedBy}
        data-sai={invalid ? '1' : undefined}
        onClick={() => setMo(true)}
      >
        {value || placeholder}
      </button>
      {mo && <BangGio label={label} dau={co ?? goiY ?? (tu !== undefined ? Math.min(1440, tu + 30) : 8 * 60)} tu={tu} xoa={value ? xoa : undefined} onPick={onPick} onClose={() => setMo(false)} />}
    </>
  );
}
