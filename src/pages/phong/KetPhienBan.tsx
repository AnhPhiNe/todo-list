import { useState } from 'react';
import { HuyHieu, Sao } from '../../components/hang/HuyHieu';
import { HANG, hangBat, hangCua, phienThem } from '../../lib/hang';
import { keTen } from '../../lib/phong';
import { fmtDuration } from '../../lib/time';
import { BOT_BUOC, suaGioPhien, type KetPhien } from '../../store/focus';
import type { AppData, FocusSession } from '../../store/types';
import { Button } from '../../ui/Button';
import type { BuocKe } from '../focus/HopKet';

/**
 * Hết phiên ở bàn mình: một thẻ nhỏ dưới bàn, không che cảnh.
 * Có ghi việc thì hỏi xong chưa trước, trả lời rồi mới tới nghỉ hay học tiếp.
 */
export function KetPhienBan({ ket, phien, data, tong, sach, coVu, dem, tra, onTra, buoc, thoi, onXemHang }: {
  ket: KetPhien;
  phien: FocusSession;
  data: AppData;
  /** phút đã học hôm nay */
  tong: number;
  /** số phiên đã xong hôm nay */
  sach: number;
  coVu?: readonly string[] | number;
  /** đồng hồ nghỉ đang chạy */
  dem?: string;
  tra: boolean | null;
  onTra: (xong: boolean) => void;
  buoc: BuocKe[];
  thoi?: BuocKe;
  onXemHang: (b: number) => void;
}) {
  const [bot, setBot] = useState<number | null>(null);
  const viec = ket.title.trim();
  const hang = hangCua(data);
  const bat = hangBat(data);
  const len = bat && hang.moi;
  const them = phienThem(data, phien.id);

  if (bot !== null)
    return (
      <div className="phg-ket" role="group" aria-label="Sửa giờ">
        <h2>Bạn thật sự học bao lâu?</h2>
        <div className="bot">
          <Button variant="quiet" aria-label={`Bớt ${BOT_BUOC} phút`} disabled={bot <= BOT_BUOC} onClick={() => setBot(Math.max(BOT_BUOC, bot - BOT_BUOC))}>
            −
          </Button>
          <p role="status">
            <b>{bot}</b> phút
          </p>
          <Button variant="quiet" aria-label={`Thêm lại ${BOT_BUOC} phút`} disabled={bot >= ket.goc} onClick={() => setBot(Math.min(ket.goc, bot + BOT_BUOC))}>
            +
          </Button>
        </div>
        <div className="hai">
          <Button onClick={() => { suaGioPhien(ket, bot); setBot(null); }}>Lưu</Button>
          <Button variant="quiet" onClick={() => setBot(null)}>
            Hủy
          </Button>
        </div>
      </div>
    );

  if (viec && tra === null)
    return (
      <div className="phg-ket" role="group" aria-label="Hết phiên">
        <p>Hết {fmtDuration(phien.minutes)} rồi</p>
        <h2>
          <q>{viec}</q> xong chưa?
        </h2>
        <div className="hai">
          <Button onClick={() => onTra(true)}>Xong rồi</Button>
          <Button variant="quiet" onClick={() => onTra(false)}>
            Còn dở
          </Button>
        </div>
      </div>
    );

  const soCoVu = typeof coVu === 'number' ? coVu : (coVu?.length ?? 0);
  return (
    <div className="phg-ket" role="group" aria-label="Hết phiên">
      <h2>{viec ? (tra ? 'Giỏi quá, xong một việc' : 'Không sao, lát làm tiếp') : `Xong ${fmtDuration(phien.minutes)}`}</h2>
      <p>
        Hôm nay {sach > 1 ? `${sach} phiên, ` : ''}
        {fmtDuration(tong)}
        {ket.goc > BOT_BUOC && (
          <button type="button" className="suag" onClick={() => setBot(phien.minutes)}>
            Sửa giờ
          </button>
        )}
      </p>
      {bat && !len && them.themSao && (
        <p className="sao">
          <Sao n={hang.sao} /> Bạn vừa lên {HANG[hang.b].ten} {hang.sao} sao
        </p>
      )}
      {soCoVu > 0 && <p>{typeof coVu === 'number' ? `${coVu} người` : keTen(coVu!)} đã cổ vũ bạn</p>}
      {len && (
        <Button className="len" onClick={() => onXemHang(hang.b)}>
          <HuyHieu b={hang.b} co={44} /> Lên hạng {HANG[hang.b].ten}, xem ngay
        </Button>
      )}
      <div className="hai">
        {buoc.map((n, i) => (
          <Button key={n.chu} variant={i || len ? 'quiet' : 'primary'} onClick={() => n.lam()}>
            {n.chu === 'Nghỉ tiếp' && dem ? (
              <>
                Nghỉ <span className="dem">{dem}</span>
              </>
            ) : (
              n.chu
            )}
          </Button>
        ))}
      </div>
      {thoi && (
        <button type="button" className="thoi" onClick={() => thoi.lam()}>
          {thoi.chu}
        </button>
      )}
    </div>
  );
}
