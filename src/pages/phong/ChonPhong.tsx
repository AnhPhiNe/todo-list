import { useCallback, useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Canh } from '../../lib/canh';
import { nhanVatSan } from '../../lib/nhanVat';
import { MA_MO, PHONG_TOI_DA, dangHoc, type DanhSachPhong, type KhuonMat, type Phong } from '../../lib/phong';
import { nhanVatToi, useDo } from '../../store/phong';
import { TEN_MO, xemDanhSach } from '../../store/phongMo';
import { Button } from '../../ui/Button';
import { MatNhanVat } from './AnhNhanVat';
import { anhNen, NenPhong } from './CanhHoc';
import { BUOI } from './CanhPhong';
import { Hop } from './Hop';
import { namMa } from './canhGL';
import { buocVao, vaoXong } from './moCua';
import { OPhong } from './OPhong';
import { NhapMa } from './NhapMa';
import { TaoPhong } from './TaoPhong';
import { sonCua, useCoBa } from './thuvien/kho';

const HOI_LAI_MS = 20_000;
/** Dưới số này thì phòng chung không nói mấy người đang học, kẻo trông vắng. */
const DU_DONG = 3;
const soHoc = (ds: KhuonMat[]) => ds.filter((n) => n.hoc).length;
const conCho = (ds: KhuonMat[]) => PHONG_TOI_DA - ds.length;
const con = (ds: KhuonMat[]) => (conCho(ds) > 0 ? `còn ${conCho(ds)} chỗ` : 'hết chỗ');

/** Một phòng: nhìn vào là biết đông hay vắng. Phòng đầu (`lon`) có hình, các phòng khác là một hàng gọn. Rê chuột hoặc đi tới bằng phím thì mình ngồi thử vào ghế trống. */
function ThePhong({ ten, nguoi, canh, lon, nut, onVao, children }: { ten: string; nguoi: KhuonMat[]; canh: Canh; lon?: boolean; nut: string; onVao: () => void; children: ReactNode }) {
  const [thu, setThu] = useState(false);
  const cua = useRef<HTMLDivElement>(null);
  const het = conCho(nguoi) <= 0;
  const coBa = useCoBa();
  const cho = useDo((s) => s.cho);
  const toi = nhanVatToi({ nv: nhanVatSan('toi'), daChon: false }, cho);
  const re = (v: boolean) => (e: PointerEvent) => e.pointerType === 'mouse' && setThu(v);
  const Ten = lon ? 'h2' : 'h3';
  const vao = () => {
    if (het) return;
    buocVao(cua.current, onVao);
  };
  // cả thẻ nhận bấm; bấm trúng nút thì cũng nổi lên đây, nên chỉ xử lý một chỗ
  return (
    <article onClick={vao} className={`phg-the${lon ? ' lon' : ''}${het ? ' het' : ''}`} onPointerEnter={re(true)} onPointerLeave={re(false)} onFocus={(e: FocusEvent<HTMLElement>) => e.target.matches(':focus-visible') && setThu(true)} onBlur={() => setThu(false)}>
      {lon && (
        <div ref={cua} className="cua" style={coBa ? { backgroundImage: `url(${anhNen(canh)})` } : undefined}>
          <OPhong nguoi={nguoi} canh={canh} son={sonCua()} toi={thu ? toi : null} />
        </div>
      )}
      <div className="loi">
        <div>
          <Ten>{ten}</Ten>
          {!lon ? (
            <div className="ai">
              <span aria-hidden="true">
                {[...nguoi].sort((a, b) => Number(b.hoc) - Number(a.hoc)).slice(0, 5).map((n, i) => (
                  <MatNhanVat key={i} nv={n.nv} co={34} />
                ))}
              </span>
              <p>{children}</p>
            </div>
          ) : (
            <p>{children}</p>
          )}
        </div>
        <Button variant={lon ? 'primary' : 'quiet'} disabled={het} aria-label={`${nut}: ${ten}`}>
          {het ? 'Đủ người' : nut}
        </Button>
      </div>
    </article>
  );
}

/** Chọn phòng để học: phòng bạn bè của mình (nếu có), phòng chung, rồi các phòng đang có người học. */
export function ChonPhong({ canh, phong, onVe }: { canh: Canh; phong: Phong | null; onVe: () => void }) {
  const navigate = useNavigate();
  const [ds, setDs] = useState<DanhSachPhong | 'loi' | null | undefined>(undefined);
  const [hop, setHop] = useState<'tao' | 'ma' | null>(null);
  const [dang, setDang] = useState(false);
  const song = useRef(true);
  const hoi = useCallback(async () => {
    const v = await xemDanhSach();
    // mất mạng thoáng qua thì giữ danh sách đang có
    if (song.current) setDs((cu) => (v === 'loi' && cu ? cu : v));
  }, []);
  useEffect(() => namMa(), []);
  // từ trong phòng ra: danh sách có rồi thì sáng lên
  useEffect(() => {
    if (ds !== undefined) vaoXong();
  }, [ds]);
  useEffect(() => {
    song.current = true;
    const lai = () => document.visibilityState === 'visible' && void hoi();
    void hoi();
    const id = window.setInterval(lai, HOI_LAI_MS);
    window.addEventListener('online', lai);
    document.addEventListener('visibilitychange', lai);
    return () => {
      song.current = false;
      window.clearInterval(id);
      window.removeEventListener('online', lai);
      document.removeEventListener('visibilitychange', lai);
    };
  }, [hoi]);

  if (ds === undefined) return <Nen canh={canh} />;
  // máy chủ chưa bật phòng mở: chỉ có phòng bạn bè
  if (ds === null)
    return (
      <>
        <NenPhong canh={canh} />
        <TaoPhong onVe={onVe} />
      </>
    );
  const loi = ds === 'loi';
  const co = ds === 'loi' ? { dangHoc: 0, chung: [], phong: [], coChuDe: false } : ds;
  const now = Date.now();
  const ban = phong?.members.filter((m) => !m.me).map((m) => ({ nv: m.nv, hoc: dangHoc(m, now) }));
  const chung = (lon: boolean) => {
    const n = soHoc(co.chung);
    return (
      <ThePhong ten={TEN_MO} nguoi={co.chung} canh={canh} lon={lon} nut={lon ? 'Vào học ngay' : 'Vào học'} onVao={() => navigate(`/phong/${MA_MO}`)}>
        {!lon ? (n >= DU_DONG ? `${co.chung.length} người, ${con(co.chung)}` : 'Ngồi vào là có chỗ') : `${n >= DU_DONG ? `${n} người đang học, còn ${conCho(co.chung)} chỗ.` : 'Ngồi vào là có chỗ.'} Không chat, chỉ ngồi học cạnh nhau.`}
      </ThePhong>
    );
  };
  return (
    <>
      <Nen canh={canh} />
      <div className="phg-chonp">
        <div className="long">
          <header>
            <div>
              <h1>Chọn phòng</h1>
              {co.dangHoc >= DU_DONG && <p>{co.dangHoc} người đang học</p>}
            </div>
            <Button variant="quiet" className="o-tren" onClick={() => setHop('ma')}>
              Nhập mã phòng
            </Button>
            <Button variant="quiet" className="o-tren" onClick={() => setHop('tao')}>
              Tạo phòng
            </Button>
            <Button variant="quiet" onClick={onVe}>
              Ra ngoài
            </Button>
          </header>
          {phong && ban ? (
            <ThePhong ten={phong.name} nguoi={ban.slice(0, PHONG_TOI_DA - 1)} canh={canh} lon nut="Về phòng" onVao={() => navigate('/phong')}>
              {!ban.length ? 'Phòng của bạn, chưa có ai vào.' : soHoc(ban) ? `${soHoc(ban)} bạn đang học.` : 'Chưa ai học, bạn mở màn nhé.'}
            </ThePhong>
          ) : (
            chung(true)
          )}
          {(phong || co.coChuDe || loi) && <h2 className="muc">{phong ? 'Học cùng người khác' : 'Phòng đang mở'}</h2>}
          {(phong || co.phong.length > 0) && (
            <div className="luoi">
              {phong && chung(false)}
              {co.phong.map((p) => (
                <ThePhong key={p.id} ten={p.ten} nguoi={p.nguoi} canh={canh} nut="Vào học" onVao={() => navigate(`/phong/${MA_MO}?p=${p.id}`)}>
                  {p.cuaToi ? 'Bạn mở' : `${p.nguoi.length} người`}, {con(p.nguoi)}
                </ThePhong>
              ))}
            </div>
          )}
          {loi ? (
            <div className="phg-the trong">
              <div>
                <h3>Chưa tải được danh sách phòng</h3>
                <p>Bạn kiểm tra mạng rồi thử lại nhé.</p>
              </div>
              <Button variant="quiet" dang={dang} onClick={() => { setDang(true); void hoi().finally(() => setDang(false)); }}>
                Thử lại
              </Button>
            </div>
          ) : (
            co.coChuDe &&
            !co.phong.length && (
              <div className="phg-the trong">
                <div>
                  <h3>Chưa có phòng nào khác đang học</h3>
                  <p>Phòng sẽ hiện ở đây khi có người đang học. Bạn mở phòng trước cũng được.</p>
                </div>
                <Button variant="quiet" onClick={() => setHop('tao')}>
                  Tạo phòng
                </Button>
              </div>
            )
          )}
        </div>
      </div>
      <div className="phg-day">
        <Button variant="quiet" onClick={() => setHop('ma')}>
          Nhập mã phòng
        </Button>
        <Button variant="quiet" onClick={() => setHop('tao')}>
          Tạo phòng
        </Button>
      </div>
      {hop === 'ma' && (
        <Hop title="Nhập mã phòng" onClose={() => setHop(null)}>
          <NhapMa focus />
        </Hop>
      )}
      {hop === 'tao' && <TaoPhong onVe={() => setHop(null)} coChuDe={co.coChuDe} phongBan={phong?.name} />}
    </>
  );
}

/** Căn phòng mờ phía sau, chỉ là tranh tĩnh để máy dành sức vẽ các ô cửa. */
export function Nen({ canh }: { canh: Canh }) {
  const ba = useCoBa();
  const b = BUOI[canh];
  if (ba) return <NenPhong canh={canh} />;
  return <div className="phg-nen" style={{ backgroundImage: `linear-gradient(#160b08c4 0 0),url(/phong/ban-${b}.webp),url(/phong/rong-${b}.webp)` }} aria-hidden="true" />;
}
