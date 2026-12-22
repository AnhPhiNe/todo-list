import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { monthGrid, addMonths } from '../../lib/calendar';
import { canhGhiDe, isCanh } from '../../lib/canh';
import { gioCanh, vatCua } from '../../lib/ho';
import { addDays, fmtDateShort, WEEKDAY_SHORT, weekday, type IsoDate } from '../../lib/time';
import { useCanh } from '../../lib/useCanh';
import { useClock } from '../../lib/useClock';
import { useStore } from '../../store/store';
import { hoBus } from '../ho/feed';
import { Icon } from '../Icon';

/* Thành phần của form Việc theo mockup form-viec-22-12: câu gõ tô phần đã hiểu, ô ngày, ô giờ, vật đậu trên mép form. */

/** Chiếc thuyền (tối là hoa đăng) đậu trên mép form: `qua` 0..1 là buồm căng / đèn sáng tới đâu. */
export function VatForm({ qua, vatRef }: { qua: number; vatRef: RefObject<HTMLDivElement | null> }) {
  const canh = useCanh();
  const daChon = useStore((s) => isCanh(s.data.settings.canh));
  const { now } = useClock();
  const g = gioCanh(canh, !canhGhiDe() && !daChon, now);
  const den = vatCua(g.h, g.rain) === 'chiếc đèn';
  const nac = Math.min(5, Math.max(0, Math.round(qua * 5)));
  return (
    <div ref={vatRef} className={'tf-vat' + (den ? ' den' : '')} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i === nac ? 'on' : ''} style={{ backgroundPositionX: `${i * 20}%` }} />
      ))}
    </div>
  );
}

/** Lưu xong: vật trên mép form bay xuống hồ rồi để lại một gợn nước. Không chờ, không chặn thao tác. */
export function thaXuongHo(el: HTMLElement | null) {
  if (!el || typeof el.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const b = el.cloneNode(true) as HTMLElement;
  b.classList.add('bay');
  Object.assign(b.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  document.body.append(b);
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height * 0.7;
  const tx = window.innerWidth * (window.innerWidth > 900 ? 0.62 : 0.5);
  const ty = window.innerHeight * 0.66;
  const a = b.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${(tx - cx) * 0.45}px,${(ty - cy) * 0.18 - 50}px) scale(.74)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${tx - cx}px,${ty - cy}px) scale(.36)`, opacity: 1, offset: 0.86 },
      { transform: `translate(${tx - cx}px,${ty - cy}px) scale(.36)`, opacity: 0 },
    ],
    { duration: 760, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' },
  );
  window.setTimeout(() => hoBus.poke?.(tx, ty, false), 620);
  a.onfinish = () => b.remove();
  window.setTimeout(() => b.remove(), 1500);
}

/** Phần chữ đã hiểu là ngày, giờ, nhãn… được tô; phần còn lại là tên việc. */
export function phanDaHieu(raw: string, title: string): Array<{ t: string; hieu: boolean }> {
  const ten = title.split(/\s+/).filter(Boolean);
  let j = 0;
  const out: Array<{ t: string; hieu: boolean }> = [];
  const day = (t: string, hieu: boolean) => {
    const cuoi = out[out.length - 1];
    if (cuoi && cuoi.hieu === hieu) cuoi.t += t;
    else out.push({ t, hieu });
  };
  for (const w of raw.split(/(\s+)/)) {
    if (!w) continue;
    if (!w.trim()) day(w, false);
    else if (!title) day(w, true);
    else if (w === ten[j]) {
      j++;
      day(w, false);
    } else {
      // tên việc được viết hoa chữ đầu, hoặc bỏ dấu câu ở cuối: vẫn là tên
      const la = ten[j] !== undefined && w.toLowerCase().replace(/[.,;:!?]+$/, '') === ten[j].toLowerCase().replace(/[.,;:!?]+$/, '');
      if (la) j++;
      day(w, !la);
    }
  }
  return out;
}

export interface NgayItem {
  date: IsoDate;
  ten: string;
  nhan: string;
}
/** Bốn ngày gần nhất cho hàng ô ngày. */
export function ngayGan(td: IsoDate): NgayItem[] {
  return [0, 1, 2, 3].map((n) => {
    const date = addDays(td, n);
    return { date, ten: ['Nay', 'Mai'][n] ?? WEEKDAY_SHORT[weekday(date)], nhan: ['Hôm nay', 'Ngày mai'][n] ?? fmtDateShort(date) };
  });
}

/** Hàng ô ngày: Chưa xếp · Nay · Mai · hai ngày kế · Khác. Chấm nhỏ là số việc đã có trong ngày. */
export function HangNgay({ td, date, khac, chuaXep, soViec, onPick }: {
  td: IsoDate;
  date: IsoDate | '';
  /** đang mở phần chọn ngày khác */
  khac: boolean;
  /** cho phép "Chưa xếp" (form Lên lịch và buổi lặp thì không) */
  chuaXep: boolean;
  soViec: (d: IsoDate) => number;
  onPick: (d: IsoDate | null | 'khac') => void;
}) {
  const gan = ngayGan(td);
  const xa = Boolean(date) && !gan.some((g) => g.date === date);
  return (
    <div className={'tf-ngay' + (chuaXep ? '' : ' ko')} role="group" aria-label="Khi nào">
      {chuaXep && (
        <button type="button" aria-label="Chưa xếp giờ" aria-pressed={!date && !khac} onClick={() => onPick(null)}>
          <Icon name="inbox" />
          <small>Chưa xếp</small>
        </button>
      )}
      {gan.map((g) => {
        const n = soViec(g.date);
        return (
          <button key={g.date} type="button" aria-label={g.nhan} title={n ? `${n} việc` : undefined} aria-pressed={date === g.date} onClick={() => onPick(g.date)}>
            <small>{g.ten}</small>
            <b>{Number(g.date.slice(8))}</b>
            <s>
              {Array.from({ length: Math.min(4, n) }, (_, i) => (
                <i key={i} />
              ))}
            </s>
          </button>
        );
      })}
      <button type="button" aria-label="Chọn ngày" aria-pressed={xa || (khac && !date)} onClick={() => onPick('khac')}>
        {xa ? (
          <>
            <small>{WEEKDAY_SHORT[weekday(date as IsoDate)]}</small>
            <b>{Number(date.slice(8))}</b>
            <s />
          </>
        ) : (
          <>
            <Icon name="cal" />
            <small>Khác</small>
          </>
        )}
      </button>
    </div>
  );
}

/** Lịch tháng nhỏ để chạm chọn một ngày xa. */
export function LichThang({ thang, date, td, onThang, onPick }: {
  /** ngày bất kỳ trong tháng đang xem */
  thang: IsoDate;
  date: IsoDate | '';
  td: IsoDate;
  onThang: (d: IsoDate) => void;
  onPick: (d: IsoDate) => void;
}) {
  const m = monthGrid(thang);
  return (
    <div className="tf-thang">
      <div className="h">
        <p aria-live="polite">
          Tháng {Number(thang.slice(5, 7))}
          {thang.slice(0, 4) !== td.slice(0, 4) ? ` ${thang.slice(0, 4)}` : ''}
        </p>
        <button type="button" className="tr" aria-label="Tháng trước" disabled={thang.slice(0, 7) <= td.slice(0, 7)} onClick={() => onThang(addMonths(thang, -1))}>
          <Icon name="chevR" />
        </button>
        <button type="button" aria-label="Tháng sau" onClick={() => onThang(addMonths(thang, 1))}>
          <Icon name="chevR" />
        </button>
      </div>
      <div className="g">
        {WEEKDAY_SHORT.map((w) => (
          <small key={w} aria-hidden="true">
            {w}
          </small>
        ))}
        {m.days.map((d) =>
          d.slice(0, 7) === thang.slice(0, 7) ? (
            <button key={d} type="button" aria-label={fmtDateShort(d)} aria-pressed={d === date} disabled={d < td} className={d === td ? 'nay' : undefined} onClick={() => onPick(d)}>
              {Number(d.slice(8))}
            </button>
          ) : (
            <span key={d} />
          ),
        )}
      </div>
    </div>
  );
}

/** Ô câu: chữ gõ trong suốt nằm trên lớp chữ đã tô phần hiểu được. */
export function CauViec({ value, title, taRef, placeholder, maxLength, invalid, describedBy, nhieu, onChange, onKeyDown }: {
  value: string;
  title: string;
  taRef: RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
  maxLength: number;
  invalid?: boolean;
  describedBy?: string;
  /** đang dán nhiều dòng: mỗi dòng một việc, không tô */
  nhieu: boolean;
  onChange: (v: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  const bong = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bong.current && taRef.current) bong.current.scrollTop = taRef.current.scrollTop;
  }, [value, taRef]);
  const phan = nhieu ? [{ t: value, hieu: false }] : phanDaHieu(value, title);
  return (
    <div className={'tf-cau' + (nhieu ? ' nhieu' : '')}>
      <div className="bong" ref={bong} aria-hidden="true">
        {value ? phan.map((p, i) => (p.hieu ? <mark key={i}>{p.t}</mark> : <span key={i}>{p.t}</span>)) : <span className="mau">{placeholder}</span>}
        {'\u200b'}
      </div>
      <textarea
        ref={taRef}
        rows={1}
        value={value}
        maxLength={maxLength}
        aria-label="Tên việc"
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="sentences"
        spellCheck={false}
        enterKeyHint="done"
        onScroll={(e) => {
          if (bong.current) bong.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onChange={(e) => onChange(e.currentTarget.value)}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
