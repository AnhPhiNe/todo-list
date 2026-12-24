import { useState } from 'react';
import { THU_HEN, dichGio, docGioHen } from '../../lib/henPhong';
import type { NhanVat } from '../../lib/nhanVat';
import { PHUT_PHONG, type HenPhong } from '../../lib/phong';
import { notifyOf } from '../../lib/reminders';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Hop } from './Hop';

/** Hẹn giờ học của phòng: giờ, ngày trong tuần, học bao lâu. `onLuu(null)` là bỏ hẹn. */
export function HopHen({ hen, nv, onLuu, onDong }: { hen: HenPhong | null; nv: NhanVat; onLuu: (h: HenPhong | null) => Promise<void>; onDong: () => void }) {
  const [h, setH] = useState<HenPhong>(hen ?? { time: '20:00', days: [1, 3, 5], minutes: 25 });
  const [go, setGo] = useState(h.time);
  const [dang, setDang] = useState(false);
  const bao = useStore((s) => notifyOf(s.data).enabled);
  const gio = docGioHen(go);
  const dat = (time: string) => {
    setH({ ...h, time });
    setGo(time);
  };
  const luu = (v: HenPhong | null) => {
    setDang(true);
    void onLuu(v).finally(() => setDang(false));
  };
  const [g, p] = (gio ?? h.time).split(':').map(Number) as [number, number];
  return (
    <Hop title="Hẹn giờ học" onClose={onDong} phu="Tới giờ, Nhịp nhắc cả phòng vào học chung." san={{ nv, w: 620, day: 676, luc: g * 60 + p }}>
      <div className="giohen">
        <Button variant="quiet" aria-label="Sớm hơn 15 phút" onClick={() => dat(dichGio(gio ?? h.time, -15))}>
          −
        </Button>
        <input value={go} inputMode="numeric" autoComplete="off" maxLength={5} aria-label="Giờ học" aria-invalid={!gio} onChange={(e) => setGo(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => dat(gio ?? h.time)} />
        <Button variant="quiet" aria-label="Muộn hơn 15 phút" onClick={() => dat(dichGio(gio ?? h.time, 15))}>
          +
        </Button>
      </div>
      <div className="nhom" role="group" aria-label="Ngày nào">
        <b>Ngày nào</b>
        <div className="chon sat" style={{ ['--c' as string]: 7 }}>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button key={d} type="button" aria-pressed={h.days.includes(d)} onClick={() => setH({ ...h, days: h.days.includes(d) ? h.days.filter((x) => x !== d) : [...h.days, d] })}>
              {THU_HEN[d]}
            </button>
          ))}
        </div>
      </div>
      <div className="nhom" role="group" aria-label="Học bao lâu">
        <b>Học bao lâu</b>
        <div className="chon" style={{ ['--c' as string]: 3 }}>
          {PHUT_PHONG.map((m) => (
            <button key={m} type="button" aria-pressed={h.minutes === m} onClick={() => setH({ ...h, minutes: m })}>
              {m} phút
            </button>
          ))}
        </div>
      </div>
      {!bao && <p className="ghi">Máy này đang tắt thông báo. Muốn được nhắc thì bật ở Cài đặt, mục Thông báo.</p>}
      <div className="nut">
        <Button disabled={dang || !gio || !h.days.length} onClick={() => luu({ ...h, time: gio! })}>
          {!gio ? 'Giờ chưa đúng, ví dụ 20:30' : h.days.length ? `Hẹn cả phòng ${gio}` : 'Chọn ít nhất một ngày'}
        </Button>
        {hen && (
          <Button variant="text" disabled={dang} onClick={() => luu(null)}>
            Bỏ hẹn
          </Button>
        )}
      </div>
    </Hop>
  );
}
