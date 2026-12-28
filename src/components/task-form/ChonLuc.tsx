import { useState } from 'react';
import { DAY_PREF_START, freeStartOptions, type Ev } from '../../lib/calendar';
import { fmtClock, fmtEndClock, parseClock, type IsoDate } from '../../lib/time';
import { NutGio, useCham } from '../../ui/GioXoay';
import { HangNgay, LichThang, ngayGan, OBuoc } from './moi';
import { looseClock } from './text';
import './task-form.css';

const NHIP = 15;

/** Ô giờ lớn gõ được, bớt và thêm 15 phút, bên cạnh là giờ kết thúc sửa được (đổi thời lượng). `from` null là chưa có giờ hoặc gõ sai. */
export function OGio({ from, dur, trung, them = 0, coDinh, onChange, onEnter }: {
  from: number | null;
  dur: number;
  /** tên việc đang nằm ở giờ này */
  trung?: string;
  /** số việc khác cũng đè */
  them?: number;
  /** thời lượng giữ nguyên, chỉ hiện giờ kết thúc */
  coDinh?: boolean;
  onChange: (from: number | null, dur: number) => void;
  onEnter?: () => void;
}) {
  const [go, setGo] = useState<string | null>(null);
  const [toi, setToi] = useState<string | null>(null);
  const cham = useCham();
  const sai = go !== null && go.trim() !== '' && from === null;
  const qua = from !== null && from + dur > 1440;
  return (
    <div className="tf-gio">
      <div className="gi">
        <OBuoc
          gio
          label="Giờ bắt đầu"
          placeholder="--:--"
          bot="Sớm hơn 15 phút"
          them="Muộn hơn 15 phút"
          invalid={sai || qua || Boolean(trung)}
          value={go ?? (from === null ? '' : fmtClock(from))}
          onText={(v) => {
            setGo(v);
            onChange(parseClock(looseClock(v)), dur);
          }}
          onXong={() => {
            if (from !== null) setGo(null);
          }}
          onBuoc={(n) => {
            setGo(null);
            const s = from ?? 8 * 60;
            const m = n > 0 ? Math.floor(s / NHIP) * NHIP + NHIP : Math.ceil(s / NHIP) * NHIP - NHIP;
            onChange(Math.max(0, Math.min(1440 - NHIP, m)), dur);
          }}
          onEnter={onEnter}
        />
        <div className="toi">
          {from !== null && !qua && coDinh && <span className="het">tới {fmtEndClock(from + dur)}</span>}
          {from !== null && !qua && !coDinh && cham && (
            <span className="cham">
              tới
              <NutGio label="Giờ kết thúc" value={fmtEndClock(from + dur)} tu={from} onPick={(v) => {
                const m = v === '24:00' ? 1440 : parseClock(v);
                if (m !== null && m > from) onChange(from, m - from);
              }} />
            </span>
          )}
          {from !== null && !qua && !coDinh && !cham && (
            <label>
              tới
              <input
                inputMode="numeric"
                aria-label="Giờ kết thúc"
                value={toi ?? fmtEndClock(from + dur)}
                autoComplete="off"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  setToi(e.currentTarget.value);
                  const v = e.currentTarget.value;
                  const m = v.trim() === '24:00' ? 1440 : parseClock(looseClock(v));
                  if (m !== null && m > from) onChange(from, m - from);
                }}
                onBlur={() => setToi(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.stopPropagation();
                    onEnter?.();
                  }
                }}
              />
            </label>
          )}
          {trung && (
            <span className="tr" role="status">
              Đè lên “{trung}”{them > 0 ? ` và ${them} việc khác` : ''}
            </span>
          )}
        </div>
      </div>
      {(sai || qua) && (
        <p className="tf-saigio" role="alert">
          {sai ? 'Giờ chưa đúng, ví dụ 20:00.' : 'Việc này quá nửa đêm, chọn giờ sớm hơn.'}
        </p>
      )}
    </div>
  );
}

export interface Luc {
  date: IsoDate;
  start: number | null;
  dur: number;
}

/** Vài giờ trống của một ngày cho một việc dài `dur`: luôn có giờ sớm nhất, các giờ còn lại rải đều tới tối. */
export function trongLuc(ban: Ev[], date: IsoDate, today: IsoDate, now: number, dur: number, n = 4): number[] {
  if (date < today) return [];
  const tu = date === today ? Math.max(DAY_PREF_START, Math.ceil((now + 10) / NHIP) * NHIP) : DAY_PREF_START;
  const het = freeStartOptions(ban, tu, dur, 99);
  if (het.length <= n) return het;
  if (n === 1) return het.slice(0, 1);
  return Array.from({ length: n }, (_, i) => het[Math.round((i * (het.length - 1)) / (n - 1))]);
}

/** Khuôn chọn lúc dùng chung cho mọi hộp nhỏ: năm ô ngày, ô giờ lớn, hàng giờ còn trống của ngày đó. */
export function ChonLuc({ td, now, luc, banNgay, coDinh, onChange, onEnter }: {
  td: IsoDate;
  now: number;
  luc: Luc;
  banNgay: (d: IsoDate) => Ev[];
  coDinh?: boolean;
  onChange: (l: Luc) => void;
  onEnter?: () => void;
}) {
  const [khac, setKhac] = useState(false);
  const [thang, setThang] = useState<IsoDate>(luc.date < td ? td : luc.date);
  const ban = banNgay(luc.date);
  const { start, dur } = luc;
  const de = start === null ? [] : ban.filter((x) => x.start < start + dur && x.start + x.duration > start);
  const trong = trongLuc(ban, luc.date, td, now, dur);
  const xa = !ngayGan(td).some((g) => g.date === luc.date);
  return (
    <div className="cluc">
      <HangNgay
        td={td}
        date={luc.date}
        khac={khac || xa}
        chuaXep={false}
        soViec={(d) => banNgay(d).length}
        onPick={(d) => {
          if (d === 'khac') {
            setThang(luc.date < td ? td : luc.date);
            setKhac((v) => !v);
          } else if (d) {
            setKhac(false);
            onChange({ ...luc, date: d });
          }
        }}
      />
      {khac && (
        <LichThang
          thang={thang}
          td={td}
          date={luc.date}
          onThang={setThang}
          onPick={(d) => {
            setKhac(false);
            onChange({ ...luc, date: d });
          }}
        />
      )}
      <OGio coDinh={coDinh} from={start} dur={dur} trung={de[0]?.title} them={de.length - 1} onChange={(s, d) => onChange({ ...luc, start: s, dur: d })} onEnter={onEnter} />
      {trong.length > 0 && (
        <div className="tf-gio cluc-tr">
          <div className="trong" role="group" aria-label="Giờ trống">
            <span aria-hidden="true">Trống lúc</span>
            {trong.map((m) => (
              <button key={m} type="button" aria-pressed={m === start} onClick={() => onChange({ ...luc, start: m })}>
                {fmtClock(m)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Trạng thái đi kèm ChonLuc: đổi ngày khi chưa tự chọn giờ thì nhảy tới giờ trống đầu tiên của ngày mới. */
export function useLuc(dau: { date: IsoDate; start?: number; dur: number }, banNgay: (d: IsoDate) => Ev[], td: IsoDate, now: number) {
  const goiY = (d: IsoDate, dur: number) => trongLuc(banNgay(d), d, td, now, dur, 1)[0] ?? DAY_PREF_START;
  const [tay, setTay] = useState(dau.start !== undefined);
  const [luc, setLuc] = useState<Luc>(() => ({ date: dau.date, start: dau.start ?? goiY(dau.date, dau.dur), dur: dau.dur }));
  const doi = (l: Luc) => {
    if (l.start !== luc.start) setTay(true);
    setLuc(l.date !== luc.date && !tay ? { ...l, start: goiY(l.date, l.dur) } : l);
  };
  const duoc = luc.start !== null && luc.start + luc.dur <= 1440 && luc.date >= td;
  return { luc, doi, duoc };
}
