import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import type { Doan } from '../../lib/docCau';
import { monthGrid, addMonths } from '../../lib/calendar';
import { canhDaChon, canhGhiDe, isCanh } from '../../lib/canh';
import { gioCanh, vatCua } from '../../lib/ho';
import { addDays, fmtDateShort, WEEKDAY_SHORT, weekday, type IsoDate } from '../../lib/time';
import { useCanh } from '../../lib/useCanh';
import { useClock } from '../../lib/useClock';
import { isRealEnter } from '../../lib/keys';
import { useStore } from '../../store/store';
import { hoBus } from '../ho/feed';
import { NutGio, useCham } from '../../ui/GioXoay';
import { Icon } from '../Icon';

/* Thành phần của form Việc theo mockup form-viec-22-12: câu gõ tô phần đã hiểu, ô ngày, ô giờ, vật đậu trên mép form. */

const EM = 'cubic-bezier(.22,.8,.3,1)';
/** Chạy một chuyển động ngắn; máy đặt giảm chuyển động thì bỏ qua. */
export function dong(el: Element | null | undefined, khung: Keyframe[], o: KeyframeAnimationOptions = {}) {
  if (!el || typeof el.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return el.animate(khung, { duration: 320, easing: EM, ...o });
}

/** Form vừa hiểu thêm điều gì: vật nghiêng nhẹ, một gợn nước lan trên mép bảng. */
export function rungVat(vat: HTMLElement | null, m = 1) {
  const a = dong(
    vat,
    [
      { rotate: '0deg', translate: '0 0' },
      { rotate: `${-4 * m}deg`, translate: `${3 * m}px -2px`, offset: 0.3 },
      { rotate: `${2 * m}deg`, translate: '0 1px', offset: 0.65 },
      { rotate: '0deg', translate: '0 0' },
    ],
    { duration: 900, easing: 'ease-in-out', composite: 'add' },
  );
  if (!a || !vat?.parentElement) return;
  const g = document.createElement('u');
  g.className = 'tf-gon';
  vat.parentElement.append(g);
  const b = dong(g, [{ transform: 'scaleX(.35)', opacity: 0.75 }, { transform: 'scaleX(1)', opacity: 0 }], { duration: 900, easing: 'ease-out' });
  if (b) b.onfinish = () => g.remove();
  window.setTimeout(() => g.remove(), 1200);
}

/** Chạy `fn(moi, cu)` khi giá trị đổi (không chạy lần đầu). */
export function useKhiDoi<T>(v: T, fn: (moi: T, cu: T) => void) {
  const cu = useRef(v);
  const f = useRef(fn);
  useEffect(() => {
    f.current = fn;
  });
  useEffect(() => {
    if (Object.is(cu.current, v)) return;
    const truoc = cu.current;
    cu.current = v;
    f.current(v, truoc);
  }, [v]);
}

/** Hộp thoại trên máy tính cao lên hay thấp xuống êm khi nội dung đổi, thay vì nhảy bậc. Trên điện thoại bảng luôn cao cố định (task-form.css) nên không cần. `trong` là một phần tử nằm trong bảng. */
export function useCaoEm(trong: RefObject<HTMLElement | null>) {
  const cao = useRef(0);
  const chay = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const bang = trong.current?.closest<HTMLElement>('.u-sheet--mid');
    if (!bang) return;
    const dangCo = chay.current?.playState === 'running' ? bang.offsetHeight : 0;
    chay.current?.cancel();
    delete bang.dataset.dangCao;
    const moi = bang.offsetHeight;
    const tu = dangCo || cao.current;
    cao.current = moi;
    if (tu && Math.abs(moi - tu) > 3) {
      const a = dong(bang, [{ height: `${tu}px` }, { height: `${moi}px` }], { duration: 280 });
      chay.current = a;
      if (!a) return;
      // đang cao dần thì khóa cuộn, không thì thanh cuộn nháy lên rồi mất
      bang.dataset.dangCao = '';
      a.onfinish = () => delete bang.dataset.dangCao;
    }
  });
}

/** Cuộn tới phần vừa mở. Máy tính: chờ bảng cao xong (useCaoEm) mới cuộn, hai chuyển động cùng lúc thì nội dung vọt lên rồi lùi lại. */
export function cuonToiPhan(tim: () => Element | null | undefined, block: ScrollLogicalPosition) {
  window.setTimeout(() => tim()?.scrollIntoView?.({ block, behavior: 'smooth' }), window.innerWidth > 900 ? 300 : 16);
}

/** Chiếc thuyền (tối là hạc giấy) đậu trên mép form. Thuyền luôn căng buồm, đèn luôn sáng; `qua` 0..1 là đèn sáng thêm tới đâu. */
export function VatForm({ qua, vatRef, yen }: {
  qua: number;
  vatRef?: RefObject<HTMLDivElement | null>;
  /** nằm trong dòng nội dung (trang trống) thay vì đậu trên mép form */
  yen?: boolean;
}) {
  const canh = useCanh();
  const daChon = useStore((s) => isCanh(canhDaChon(s.data.settings)));
  const { now } = useClock();
  const g = gioCanh(canh, !canhGhiDe() && !daChon, now);
  const den = vatCua(g.h, g.rain) === 'cánh hạc';
  const nac = den ? Math.min(5, Math.max(2, Math.round(qua * 5))) : 5;
  return (
    <div ref={vatRef} className={'tf-vat' + (den ? ' den' : '') + (yen ? ' yen' : '')} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i === nac ? 'on' : ''} style={{ backgroundPositionX: `${i * 20}%` }} />
      ))}
    </div>
  );
}

/** Lưu xong: vật trên mép form bay xuống mặt hồ rồi để lại một gợn nước. Không chờ, không chặn thao tác. */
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
  const rong = window.innerWidth > 900;
  // Hôm nay, Tập trung có hồ sống; các trang khác chỉ có tranh nền nên thả sát mép dưới, tránh đè nội dung
  const hoSong = Boolean(hoBus.poke);
  const tx = window.innerWidth * (rong ? (hoSong ? 0.62 : 0.33) : 0.5);
  const ty = window.innerHeight * (hoSong ? 0.66 : rong ? 0.78 : 0.84);
  const a = b.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${(tx - cx) * 0.45}px,${(ty - cy) * 0.18 - 50}px) scale(.74)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${tx - cx}px,${ty - cy}px) scale(.36)`, opacity: 1, offset: 0.86 },
      { transform: `translate(${tx - cx}px,${ty - cy}px) scale(.36)`, opacity: 0 },
    ],
    { duration: 760, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' },
  );
  window.setTimeout(() => {
    if (hoBus.poke) {
      hoBus.poke(tx, ty, false);
      return;
    }
    for (const delay of [0, 260]) {
      const g = document.createElement('u');
      g.className = 'tf-gonho';
      Object.assign(g.style, { left: `${tx}px`, top: `${ty + 6}px` });
      document.body.append(g);
      dong(g, [{ transform: 'scale(.2)', opacity: 0.8 }, { transform: 'scale(1)', opacity: 0 }], { duration: 1300, delay, easing: 'ease-out', fill: 'both' });
      window.setTimeout(() => g.remove(), 1700);
    }
  }, 620);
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

/** Tô theo vị trí đã biết trong câu (form Thói quen, Mục tiêu). */
export function phanTheoDoan(raw: string, doan: readonly Doan[]): Array<{ t: string; hieu: boolean }> {
  const out: Array<{ t: string; hieu: boolean }> = [];
  let p = 0;
  for (const [a, b] of doan) {
    if (a > p) out.push({ t: raw.slice(p, a), hieu: false });
    out.push({ t: raw.slice(a, b), hieu: true });
    p = b;
  }
  if (p < raw.length) out.push({ t: raw.slice(p), hieu: false });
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
  const co = Boolean(date) || khac;
  return (
    <div role="group" aria-label="Khi nào">
    {chuaXep && (
      <div className="tf-hoi">
        <b>Làm ngày nào?</b>
        {co ? (
          <button type="button" onClick={() => onPick(null)}>
            Bỏ ngày
          </button>
        ) : (
          <span>Chưa biết thì bỏ qua</span>
        )}
      </div>
    )}
    <div className="tf-ngay ko">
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
export function CauViec({ value, title = value, doan, label = 'Tên việc', taRef, placeholder, maxLength, invalid, describedBy, nhieu = false, onChange, onKeyDown }: {
  value: string;
  /** tên còn lại sau khi đọc câu; bỏ trống thì không tô gì */
  title?: string;
  /** vị trí các đoạn đã hiểu, có thì dùng thay cho so với `title` */
  doan?: readonly Doan[];
  label?: string;
  taRef: RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
  maxLength: number;
  invalid?: boolean;
  describedBy?: string;
  /** đang dán nhiều dòng: mỗi dòng một việc, không tô */
  nhieu?: boolean;
  onChange: (v: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  const bong = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bong.current && taRef.current) bong.current.scrollTop = taRef.current.scrollTop;
  }, [value, taRef]);
  const phan = nhieu ? [{ t: value, hieu: false }] : doan ? phanTheoDoan(value, doan) : phanDaHieu(value, title);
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
        aria-label={label}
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

/** Ô số lớn gõ được, hai bên là nút bớt và thêm. */
export function OBuoc({ label, value, placeholder, bot, them, invalid, inputRef, gio, onText, onXong, onBuoc, onEnter }: {
  label: string;
  value: string;
  placeholder?: string;
  /** tên nút bớt, thêm */
  bot: string;
  them: string;
  invalid?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** ô này là giờ trong ngày: máy cảm ứng chọn bằng bánh xe */
  gio?: boolean;
  onText: (v: string) => void;
  onXong?: () => void;
  onBuoc: (n: 1 | -1) => void;
  onEnter?: () => void;
}) {
  const cham = useCham() && gio;
  return (
    <div className={'og' + (invalid ? ' tg' : '')}>
      <button type="button" aria-label={bot} onClick={() => onBuoc(-1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 12h12" />
        </svg>
      </button>
      {cham ? <NutGio ref={inputRef as unknown as RefObject<HTMLButtonElement | null>} label={label} value={value} placeholder={placeholder} invalid={invalid} onPick={onText} /> : <input
        ref={inputRef}
        inputMode="numeric"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        aria-invalid={invalid ? true : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onText(e.currentTarget.value)}
        onBlur={onXong}
        onKeyDown={(e) => {
          if (isRealEnter(e)) {
            e.preventDefault();
            e.stopPropagation();
            onEnter?.();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            onBuoc(e.key === 'ArrowUp' ? 1 : -1);
          }
        }}
      />}
      <button type="button" aria-label={them} onClick={() => onBuoc(1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 6v12M6 12h12" />
        </svg>
      </button>
    </div>
  );
}
