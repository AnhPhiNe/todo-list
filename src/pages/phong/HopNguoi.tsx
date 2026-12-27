import { useState } from 'react';
import { HuyHieuTen, Sao } from '../../components/hang/HuyHieu';
import { HANG } from '../../lib/hang';
import { CO_VU, chuTrangThai, dangHoc, dangNghi, type ThanhVien } from '../../lib/phong';
import { fmtDuration } from '../../lib/time';
import { Button } from '../../ui/Button';
import { Hop } from './Hop';
import { NutHoi, type CauHoi } from './hoiLai';

/** Một người trong phòng: hạng, giờ học và lời cổ vũ. Phòng mở không có số phút. */
export function HopNguoi({ m, luc, g, mo, gui, moiRa, onHoi, onDong }: { m: ThanhVien; luc: number; g: number; mo: boolean; gui: (i: number) => Promise<void>; /** chỉ chủ phòng */ moiRa?: () => Promise<void>; onHoi: (c: CauHoi) => void; onDong: () => void }) {
  const [dang, setDang] = useState(false);
  const hoc = dangHoc(m, luc);
  const nghi = dangNghi(m, luc);
  const chu = chuTrangThai(m, luc);
  return (
    <Hop title={m.name} onClose={onDong} phu={hoc ? (m.het === null ? 'Đang học thêm giờ' : `Đang học, ${chu}`) : nghi ? 'Đang nghỉ' : 'Chưa học lúc này'} san={{ id: m.id, nv: m.nv, dang: hoc ? 'doc' : nghi ? 'nghi' : 'lim', den: hoc, g, day: 684 }}>
      <div className={'so' + (mo ? ' mot' : '')}>
        <div className="hg">
          <HuyHieuTen ten={m.name} b={m.rank} anh={m.photo} />
          {m.rank !== null && (
            <span>
              Hạng {HANG[m.rank]!.ten}
              <Sao n={m.stars ?? 1} />
            </span>
          )}
        </div>
        {!mo && (
          <dl>
            <div>
              <dt>Hôm nay</dt>
              <dd>{fmtDuration(m.today)}</dd>
            </div>
            <div>
              <dt>Tuần này</dt>
              <dd>{fmtDuration(m.week)}</dd>
            </div>
          </dl>
        )}
      </div>
      {hoc &&
        (m.cheered ? (
          <p>Bạn đã cổ vũ {m.name} rồi.</p>
        ) : (
          <div className="nhom" role="group" aria-label="Gửi lời cổ vũ">
            <b>Gửi lời cổ vũ</b>
            <div className="chon" style={{ ['--c' as string]: 3 }}>
              {CO_VU.map((c, i) => (
                <button key={c} type="button" disabled={dang} onClick={() => { setDang(true); void gui(i).finally(() => setDang(false)); }}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        ))}
      {moiRa && (
        <div className="nut">
          <NutHoi onHoi={onHoi} c={{ ten: `Mời ${m.name} ra khỏi phòng`, hoi: mo ? `${m.name} sẽ rời phòng và không vào lại phòng này được.` : `${m.name} sẽ rời phòng, mã phòng và link mời cũ sẽ đổi.`, dongY: 'Mời ra', lam: moiRa }} />
        </div>
      )}
    </Hop>
  );
}
