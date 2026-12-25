import { useState } from 'react';
import { CanhHo, SongTienDo } from '../../components/canh-ho/CanhHo';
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
  lam: () => void;
}

/**
 * Hộp hết phiên: bao nhiêu phút, câu danh ngôn, sửa giờ và bước tiếp theo.
 * Phiên đã ghi rồi, nên đóng hộp cũng không mất gì; còn mở là còn bớt giờ được.
 */
export function HopKet({ ket, phien, data, tomTat, mucTieu, coVu, dangNghi, buoc, phu, onXemHang, onDong }: {
  ket: KetPhien;
  phien: FocusSession;
  data: AppData;
  /** "Hôm nay 45/120 phút" */
  tomTat: string;
  /** phút đã tập trung hôm nay (gồm cả phiên này) và mục tiêu ngày; có thì vẽ đường sóng tiến độ */
  mucTieu?: { tong: number; dich: number };
  /** tên bạn cùng phòng đã cổ vũ phiên này */
  /** tên người đã cổ vũ, hoặc chỉ số người khi ở phòng mở */
  coVu?: readonly string[] | number;
  /** đồng hồ nghỉ đang chạy, ví dụ "4:32" */
  dangNghi?: string;
  /** nút đầu là nút chính, các nút sau là chữ */
  buoc: BuocKe[];
  /** nút chữ nằm cuối */
  phu?: BuocKe;
  onXemHang: (b: number) => void;
  onDong: () => void;
}) {
  const [bot, setBot] = useState<number | null>(null);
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

  /** đồng hồ nghỉ nằm ngay trong nút Nghỉ tiếp, khỏi thêm một dòng riêng */
  const nhan = (n: BuocKe) => (dangNghi && n.chu === 'Nghỉ tiếp' ? <>{n.chu} <span className="dem">{dangNghi}</span></> : n.chu);
  return (
    <Sheet open onClose={onDong} title={`Xong ${fmtDuration(phien.minutes)}`} mid={440} className="fcv-ket" tren={<CanhHo vit="mung" thuyen />}>
      {ket.title.trim() && <p className="viec">{ket.title}</p>}
      <p className="tt">
        {tomTat}
        {suaDuoc && (
          <button type="button" className="suag" onClick={() => setBot(phien.minutes)}>
            Sửa giờ
          </button>
        )}
      </p>
      {mucTieu && mucTieu.dich > 0 && (
        <div className="muc">
          <SongTienDo cu={Math.max(0, mucTieu.tong - phien.minutes)} moi={phien.minutes} dich={mucTieu.dich} />
          <small>{mucTieu.tong >= mucTieu.dich ? 'Đủ mục tiêu hôm nay rồi!' : `Còn ${fmtDuration(mucTieu.dich - mucTieu.tong)} nữa là đủ mục tiêu.`}</small>
        </div>
      )}
      {bat && !len && them.themSao && (
        <p className="hangm sao">
          <Sao n={hang.sao} />
          Bạn vừa lên {HANG[hang.b].ten} {hang.sao} sao
        </p>
      )}
      {bat && them.chamTran && <p>Hôm nay đã đủ 10 giờ tính hạng, nghỉ ngơi nhé.</p>}
      {!!(typeof coVu === 'number' ? coVu : coVu?.length) && <p className="covu">{typeof coVu === 'number' ? `${coVu} người` : keTen(coVu!)} đã cổ vũ bạn</p>}
      {/* lên hạng là tin chính, câu danh ngôn nhường chỗ */}
      {!len && (
        <blockquote>
          <p>“{cau}”</p>
          <cite>{tacGia}</cite>
        </blockquote>
      )}
      <div className="nut">
        {/* tin lên hạng nằm ngay trên nút xem, không nói hai lần */}
        {len && (
          <Button className="len" onClick={() => onXemHang(hang.b)}>
            <HuyHieu b={hang.b} co={64} />
            Lên hạng {HANG[hang.b].ten}, xem ngay
          </Button>
        )}
        {[...buoc, ...(phu ? [phu] : [])].map((n, i) => (
          <Button key={n.chu} variant={i || len ? 'text' : 'primary'} onClick={() => n.lam()}>
            {nhan(n)}
          </Button>
        ))}
      </div>
    </Sheet>
  );
}
