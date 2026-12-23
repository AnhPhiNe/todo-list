import { useState } from 'react';
import { HuyHieu, Sao } from '../../components/hang/HuyHieu';
import { DANH_NGON } from '../../lib/danhNgon';
import { HANG, PHIEN_TOI_THIEU, hangBat, hangCua, phienThem } from '../../lib/hang';
import { keTen } from '../../lib/phong';
import { fmtDuration } from '../../lib/time';
import { BOT_BUOC, suaGioPhien, type KetPhien } from '../../store/focus';
import type { AppData, FocusSession } from '../../store/types';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';

export interface BuocKe {
  chu: string;
  /** xong: người dùng đã đánh dấu xong việc của phiên */
  lam: (xong: boolean) => void;
}

/**
 * Hộp hết phiên: bao nhiêu phút, câu danh ngôn, sửa giờ và bước tiếp theo.
 * Phiên đã ghi rồi, nên đóng hộp cũng không mất gì; còn mở là còn bớt giờ được.
 */
export function HopKet({ ket, phien, data, viec, tomTat, coVu, dangNghi, buoc, phu, onXemHang, onDong }: {
  ket: KetPhien;
  phien: FocusSession;
  data: AppData;
  /** tên việc chưa xong gắn với phiên */
  viec?: string;
  /** "Hôm nay 45/120 phút" */
  tomTat: string;
  /** tên bạn cùng phòng đã cổ vũ phiên này */
  /** tên người đã cổ vũ, hoặc chỉ số người khi ở phòng mở */
  coVu?: readonly string[] | number;
  /** đồng hồ nghỉ đang chạy, ví dụ "4:32" */
  dangNghi?: string;
  /** nút khối, nút đầu là chính */
  buoc: BuocKe[];
  /** nút chữ nằm cuối */
  phu?: BuocKe;
  onXemHang: (b: number, xong: boolean) => void;
  onDong: () => void;
}) {
  const [bot, setBot] = useState<number | null>(null);
  const [xong, setXong] = useState(false);
  const hang = hangCua(data);
  const bat = hangBat(data);
  const len = bat && hang.moi;
  const them = phienThem(data, phien.id);
  const [cau, tacGia] = DANH_NGON[ket.cau % DANH_NGON.length];
  const suaDuoc = ket.goc > BOT_BUOC;

  if (bot !== null) {
    return (
      <Sheet
        open
        onClose={() => setBot(null)}
        title="Sửa giờ"
        mid={440}
        className="fcv-ket sua"
        footer={
          <>
            <Button onClick={() => { suaGioPhien(ket, bot); setBot(null); }}>Lưu {bot} phút</Button>
            <Button variant="text" onClick={() => setBot(null)}>
              Hủy
            </Button>
          </>
        }
      >
        <p>Lỡ rời bàn một lúc? Chọn số phút bạn thật sự tập trung.</p>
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
        {bat && bot < PHIEN_TOI_THIEU && <p>Phiên dưới {PHIEN_TOI_THIEU} phút không tính vào hạng.</p>}
      </Sheet>
    );
  }

  const nut: BuocKe[] = len ? [{ chu: 'Xem hạng mới', lam: (x) => onXemHang(hang.b, x) }, ...buoc] : buoc;
  return (
    <Sheet open onClose={onDong} title={`Xong ${fmtDuration(phien.minutes)}`} mid={440} className="fcv-ket">
      <p>
        {tomTat}.{' '}
        {suaDuoc && (
          <button type="button" className="suag" onClick={() => setBot(phien.minutes)}>
            Sửa giờ
          </button>
        )}
      </p>
      {len ? (
        <p className="hangm">
          <HuyHieu b={hang.b} co={64} />
          Bạn đã đủ giờ lên hạng {HANG[hang.b].ten}
        </p>
      ) : (
        bat && them.themSao && (
          <p className="hangm sao">
            <Sao n={hang.sao} />
            Bạn vừa lên {HANG[hang.b].ten} {hang.sao} sao
          </p>
        )
      )}
      {bat && them.chamTran && <p>Hôm nay đã đủ 10 giờ tính hạng, nghỉ ngơi nhé.</p>}
      {!!(typeof coVu === 'number' ? coVu : coVu?.length) && <p className="covu">{typeof coVu === 'number' ? `${coVu} người` : keTen(coVu!)} đã cổ vũ bạn</p>}
      <blockquote>
        <p>“{cau}”</p>
        <cite>{tacGia}</cite>
      </blockquote>
      {viec && (
        <button type="button" className="xg" role="checkbox" aria-checked={xong} onClick={() => setXong((v) => !v)}>
          <i aria-hidden="true" />
          <span>Đã xong “{viec}”</span>
        </button>
      )}
      <div className="nut">
        {nut.slice(0, 2).map((n, i) => (
          <Button key={n.chu} variant={i ? 'quiet' : 'primary'} onClick={() => n.lam(xong)}>
            {n.chu}
          </Button>
        ))}
      </div>
      {(nut.length > 2 || phu) && (
        <div className="chu">
          {[...nut.slice(2), ...(phu ? [phu] : [])].map((n) => (
            <Button key={n.chu} variant="text" onClick={() => n.lam(xong)}>
              {n.chu}
            </Button>
          ))}
        </div>
      )}
      {dangNghi && <p className="nghi">Đang nghỉ, còn {dangNghi}</p>}
    </Sheet>
  );
}
