import { useLayoutEffect, useMemo, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { DAY_PREF_START, eventsOf, layoutLanes, type Ev } from '../../lib/calendar';
import { DAY_END_MIN } from '../../lib/hopViec';
import { freeSlots, type Slot } from '../../lib/schedule';
import { addDays, fmtClock, fmtDuration, fmtEndClock, type IsoDate } from '../../lib/time';
import { snapMinutes } from '../../lib/useDragMove';
import type { Task } from '../../store/types';
import type { Hop } from './useHop';

/** Chiều cao một giờ trên lịch nhỏ (px). */
export const GIO_PX = 48;
const NGAY_DAI = 1440;

export interface LichNho {
  ngay: 'nay' | 'mai';
  date: IsoDate;
  evs: Ev[];
  /** giờ sớm nhất còn đặt được: hôm nay là giờ hiện tại, ngày mai là 0 */
  tu: number;
  /** chỗ thả được việc: cả ngày, hôm nay thì từ giờ hiện tại */
  slots: Slot[];
  /** số phút còn trống trong khung thường 08:00 đến 22:00 (cùng khung với Xếp nhanh và Trợ lý) */
  trong: number;
}

/** Lịch nhỏ đủ 24 giờ của hôm nay hoặc ngày mai, giống lưới ở trang Lịch. */
function lichNho(h: Hop, ngay: 'nay' | 'mai'): LichNho {
  const nay = ngay === 'nay';
  const date = nay ? h.today : addDays(h.today, 1);
  const evs = eventsOf(h.data.tasks, date);
  const tu = nay ? Math.ceil((h.now + 5) / 15) * 15 : 0;
  const trong = freeSlots(evs, Math.max(tu, DAY_PREF_START), DAY_END_MIN, 15).reduce((n, s) => n + s.end - s.start, 0);
  return { ngay, date, evs, tu, slots: freeSlots(evs, tu, NGAY_DAI, 15), trong };
}

export function useLichNho(h: Hop) {
  const [chon, setNgay] = useState<'nay' | 'mai' | null>(null);
  const nay = useMemo(() => lichNho(h, 'nay'), [h.data.tasks, h.today, h.now]); // eslint-disable-line react-hooks/exhaustive-deps
  const mai = useMemo(() => lichNho(h, 'mai'), [h.data.tasks, h.today]); // eslint-disable-line react-hooks/exhaustive-deps
  // hôm nay hết giờ thì mở sẵn ngày mai
  const ngay = chon ?? (nay.slots.length ? 'nay' : 'mai');
  return { lich: ngay === 'nay' ? nay : mai, setNgay };
}

/** Giờ bắt đầu gần chỗ đang trỏ nhất mà việc vừa khít; null là không còn khoảng nào đủ dài. */
export function choGan(slots: readonly Slot[], muon: number, dai: number): number | null {
  let tot: number | null = null;
  for (const s of slots) {
    if (s.end - s.start < dai) continue;
    const x = Math.min(s.end - dai, Math.max(s.start, muon));
    if (tot === null || Math.abs(x - muon) < Math.abs(tot - muon)) tot = x;
  }
  return tot;
}

/** Đang kéo gì: 'xep' đưa việc từ danh sách vào lịch, 'doi' dời khối đã có giờ, 'dai' kéo mép dưới để đổi độ dài. */
export interface MucKeo {
  t: Task;
  kieu: 'xep' | 'doi' | 'dai';
  /** số phút từ đầu khối (kéo độ dài: từ mép dưới khối) tới chỗ nắm */
  nam: number;
}
export interface ChoDat {
  start: number;
  duration: number;
}

/** Chỗ sẽ đặt khi con trỏ ở phút `phut`; null là không đặt được. Khối đang kéo không tự chặn chính nó. */
export function choDat(lich: LichNho, m: MucKeo, phut: number): ChoDat | null {
  const khac = lich.evs.filter((e) => e.id !== m.t.id);
  if (m.kieu === 'dai') {
    const start = m.t.start!;
    // không kéo đè lên việc kế tiếp
    const tran = Math.min(NGAY_DAI, ...khac.filter((e) => e.start >= start + m.t.duration).map((e) => e.start));
    return { start, duration: Math.max(15, Math.min(tran, snapMinutes(phut)) - start) };
  }
  const start = choGan(m.kieu === 'doi' ? freeSlots(khac, lich.tu, NGAY_DAI, 15) : lich.slots, snapMinutes(phut - m.nam), m.t.duration);
  return start === null ? null : { start, duration: m.t.duration };
}

/** Vì sao không thả được việc đang kéo vào ngày này; null là vẫn còn chỗ. */
export function hetCho(lich: LichNho, m: MucKeo): string | null {
  if (m.kieu === 'dai') return null;
  const slots = m.kieu === 'doi' ? freeSlots(lich.evs.filter((e) => e.id !== m.t.id), lich.tu, NGAY_DAI, 15) : lich.slots;
  if (slots.some((s) => s.end - s.start >= m.t.duration)) return null;
  const dai = fmtDuration(m.t.duration);
  if (lich.ngay === 'mai') return `Ngày mai không còn chỗ trống ${dai}.`;
  const con = NGAY_DAI - lich.tu;
  const vi = con < 15 ? 'Hôm nay đã hết giờ' : con < m.t.duration ? `Hôm nay chỉ còn ${fmtDuration(con)}, việc này cần ${dai}` : `Hôm nay không còn chỗ trống ${dai}`;
  return `${vi}. Đưa lên “Ngày mai” để xếp.`;
}

interface Props {
  h: Hop;
  lich: LichNho;
  onNgay: (n: 'nay' | 'mai') => void;
  keo: MucKeo | null;
  /** chỗ sẽ đặt nếu thả lúc này */
  tren: ChoDat | null;
  onKeo: (e: PointerEvent, m: MucKeo) => void;
  onPhim: (e: KeyboardEvent, id: string) => void;
  /** việc vừa thả xong, để khối mới nổi lên */
  vua: string | null;
  onMo: (id: string) => void;
  cuonRef: RefObject<HTMLDivElement | null>;
}

/** Cột phải (máy tính ≥ 1101px): lịch nhỏ hôm nay hoặc ngày mai. Kéo việc vào để xếp, kéo khối để dời giờ, kéo mép dưới để đổi độ dài. */
export function Side({ h, lich, onNgay, keo, tren, vua, onMo, onKeo, onPhim, cuonRef }: Props) {
  const { evs, ngay, trong } = lich;
  const y = (m: number) => (m / 60) * GIO_PX;
  const gio = Array.from({ length: 25 }, (_, i) => i * 60);
  // mở ra là thấy giờ cần xem: hôm nay từ đầu giờ hiện tại (sang giờ mới thì cuộn theo), ngày mai từ 08:00
  const gioNay = Math.floor(h.now / 60);
  useLayoutEffect(() => {
    if (cuonRef.current && !keo) cuonRef.current.scrollTop = y(ngay === 'nay' ? Math.min(gioNay, 20) * 60 : DAY_PREF_START) - 4;
  }, [ngay, gioNay]); // eslint-disable-line react-hooks/exhaustive-deps
  const het = keo ? hetCho(lich, keo) : null;
  const viecCua = (id: string) => h.data.tasks.find((t) => t.id === id);
  return (
    <aside className={'hv-side' + (keo ? ' keo' : '')} aria-label="Lịch nhỏ">
      <div className="hv-ngay" role="group" aria-label="Xem ngày">
        {(['nay', 'mai'] as const).map((k) => (
          <button key={k} type="button" className={het && ngay === 'nay' && k === 'mai' ? 'moi' : undefined} data-ngay={k} aria-pressed={ngay === k} onClick={() => onNgay(k)}>
            {k === 'nay' ? 'Hôm nay' : 'Ngày mai'}
          </button>
        ))}
      </div>
      <p className="hv-side-chi" aria-live="polite">
        {het
          ? het
          : trong
            ? `${ngay === 'nay' && h.now >= DAY_PREF_START ? 'Từ giờ' : 'Từ 08:00'} đến 22:00 còn trống ${fmtDuration(trong).replaceAll(' ', '\u00a0')}. Kéo để xếp hoặc dời giờ.`
            : 'Kéo để xếp hoặc dời giờ.'}
      </p>
      <div className="hv-cuon" ref={cuonRef}>
        <div className="hv-truc" data-truc style={{ height: y(NGAY_DAI) }}>
          {ngay === 'nay' && <i className="hv-qua" style={{ height: y(h.now) }} />}
          {gio.map((m) => (
            <span key={m} className="hv-gio" style={{ top: y(m) }} aria-hidden="true">
              {m < 1440 ? fmtClock(m) : '24:00'}
            </span>
          ))}
          {ngay === 'nay' && <i className="hv-bay" style={{ top: y(h.now) }} title={`Bây giờ ${fmtClock(h.now)}`} />}
          <ul>
            {layoutLanes(evs, 30).map((e) => {
              const top = y(e.start);
              const cao = Math.max(22, y(e.start + e.duration) - top) - 2;
              const luc = `${fmtClock(e.start)}–${fmtEndClock(e.start + e.duration)}`;
              return (
                <li key={e.id} className={(e.done ? 'xong' : '') + (vua === e.id ? ' vua' : '') + (keo?.t.id === e.id ? ' di' : '')} style={{ top, height: cao, left: `calc(52px + (100% - 52px) * ${e.lane / e.lanes})`, width: `calc((100% - 52px) / ${e.lanes} - 2px)`, ['--c' as string]: h.data.labels.find((l) => l.id === e.labelId)?.color }}>
                  <button
                    type="button"
                    title={`${e.title}, ${luc}`}
                    aria-label={`${e.title}, ${luc}. Bấm để sửa, mũi tên lên xuống để dời giờ`}
                    onClick={() => onMo(e.id)}
                    onKeyDown={(ev) => !e.done && onPhim(ev, e.id)}
                    onPointerDown={(ev) => {
                      const t = viecCua(e.id);
                      if (t && !e.done) onKeo(ev, { t, kieu: 'doi', nam: ((ev.clientY - ev.currentTarget.getBoundingClientRect().top) / GIO_PX) * 60 });
                    }}
                  >
                    <b>{e.title}</b>
                    {cao >= 38 && <small>{luc}</small>}
                  </button>
                  {!e.done && (
                    <span
                      className="hv-mep"
                      title="Kéo để đổi độ dài"
                      onPointerDown={(ev) => {
                        const t = viecCua(e.id);
                        if (t) onKeo(ev, { t, kieu: 'dai', nam: ((ev.clientY - ev.currentTarget.getBoundingClientRect().bottom) / GIO_PX) * 60 });
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {keo && tren !== null && (
            <div className={'hv-thu' + (tren.duration < 50 ? ' ngan' : '')} style={{ top: y(tren.start), height: Math.max(30, y(tren.duration)) - 2 }}>
              <b>{fmtClock(tren.start)}–{fmtEndClock(tren.start + tren.duration)}</b>
              <small>{keo.t.title}</small>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
