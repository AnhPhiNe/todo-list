import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { canhTheoGio } from '../../lib/canh';
import type { NhanVat } from '../../lib/nhanVat';
import { useCanh } from '../../lib/useCanh';
import { Sheet } from '../../ui/Sheet';
import { AnhNhanVat } from './AnhNhanVat';
import { BUOI } from './CanhPhong';
import { giuaGhe, MEP_BAN } from './canhGL';
import { CO_NV, catBan, type Dang } from './nhanVatGL';
import { San3D } from './thuvien/HinhNho';
import { useCoBa } from './thuvien/kho';

export interface San {
  /** người trong phòng; không có thì là mình */
  id?: string;
  /** không có thì chỉ là chiếc ghế trống */
  nv?: NhanVat;
  dang?: Dang;
  den?: boolean;
  /** ghế nào, để cảnh sau lưng khớp với chỗ ngồi thật */
  g?: number;
  /** cảnh theo giờ này (phút từ 0h) thay vì giờ hiện tại */
  luc?: number;
  /** bề ngang và mép dưới của khoảng cảnh nhìn thấy, theo cảnh 1600x1000 */
  w?: number;
  day?: number;
  /** ngồi cao hơn thường lệ để thấy rõ áo */
  cao?: number;
  /** đổi số này thì nhân vật nảy lên */
  nay?: number;
}
/** Khung cảnh nhỏ ở đầu hộp: phóng vào đúng căn phòng, đúng nhân vật. */
export function KhungSan(p: San) {
  const canh = useCanh({ giuNight: false });
  if (!useCoBa()) return <KhungSanCu {...p} />;
  return (
    <div className="phg-san" aria-hidden="true">
      <San3D id={p.id} nv={p.nv} vay={p.dang === 'vay'} canh={p.luc === undefined ? canh : canhTheoGio(p.luc)} xemTruoc={p.luc !== undefined} />
    </div>
  );
}

function KhungSanCu({ nv, dang = 'dung', den = false, g = 3, luc, w = 400, day = 690, cao, nay }: San) {
  const ref = useRef<HTMLDivElement>(null);
  const [co, setCo] = useState([468, 216]);
  useLayoutEffect(() => {
    const e = ref.current;
    if (!e) return;
    const do_ = () => e.clientWidth && setCo((c) => (c[0] === e.clientWidth && c[1] === e.clientHeight ? c : [e.clientWidth, e.clientHeight]));
    do_();
    const ro = new ResizeObserver(do_);
    ro.observe(e);
    return () => ro.disconnect();
  }, []);
  const canh = useCanh({ giuNight: false });
  const c = luc === undefined ? canh : canhTheoGio(luc);
  const buoi = BUOI[c];
  const [W, H] = co as [number, number];
  const t = Math.max(W / w, H / (day - 60));
  const ban = { top: 540, height: 460 };
  return (
    <div ref={ref} className="phg-san" aria-hidden="true">
      <div className="canh" style={{ transform: `translate(${W / 2 - giuaGhe(g) * t}px,${H - day * t}px) scale(${t})` }}>
        <img src={`/canh/${c}-1600.webp`} style={{ left: 230, top: -89, width: 1408, height: 881 }} alt="" />
        <img src={`/phong/rong-${buoi}.webp`} alt="" />
        {den && <img className="phg-sang" src={`/phong/rong-den${g}.webp`} alt="" />}
        {nv && (
          <div key={nay} className={`nv ${dang}${nay ? ' nay' : ''}`} style={{ left: giuaGhe(g) - CO_NV / 2, top: MEP_BAN - (cao ?? catBan(dang)) * CO_NV }}>
            <AnhNhanVat nv={nv} dang={dang} sang={buoi} den={den ? 0.62 : 0.3} />
          </div>
        )}
        <img src={`/phong/ban-${buoi}.webp`} style={ban} alt="" />
        {/* cùng ánh đèn đó trên mặt bàn, cắt theo hình bàn */}
        {den && <span className="phg-sang den" style={{ ...ban, ['--den' as string]: `url(/phong/rong-den${g}.webp)`, ['--ban' as string]: `url(/phong/ban-${buoi}.webp)` }} />}
      </div>
    </div>
  );
}

/** Hộp giữa phòng, màu giấy; `san` là khung cảnh nhỏ ở đầu hộp. */
export function Hop({ title, onClose, children, san, trenSan, phu, rong, lop }: { title: string; onClose: () => void; children: ReactNode; san?: San; trenSan?: ReactNode; phu?: ReactNode; rong?: number; lop?: string }) {
  return (
    <Sheet open onClose={onClose} title={title} mid={rong ?? 468} className={`phg-hop${san ? ' co-san' : ''}${lop ? ` ${lop}` : ''}`} tren={san && <KhungSan {...san} />}>
      {phu && <p className="phu">{phu}</p>}
      {children}
      {/* nằm trên khung cảnh, nhưng xếp cuối để mở hộp không trỏ sẵn vào đây */}
      {trenSan}
    </Sheet>
  );
}
