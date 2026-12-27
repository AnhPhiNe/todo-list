import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { HANG } from '../../lib/hang';
import { BANG, TEN_MAX, cauLoiTen, diem, gonTen, loiTen, tenNgau, type HangBang, type LoaiBang, type TenToi } from '../../lib/xepHang';
import { baoTen, dsDuyet, duyetTen, roiBang, thamGia, type TenChoDuyet } from '../../store/xepHang';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Khung } from './XepHangPage';

const LOI_MANG = 'Chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.';

const Hop = ({ title, onDong, className = '', children }: { title: string; onDong: () => void; className?: string; children: ReactNode }) => (
  <Sheet open onClose={onDong} title={title} mid={440} className={`fcv-ket xh-hop ${className}`}>
    {children}
  </Sheet>
);

/** Tham gia, đổi tên, hoặc rời bảng. */
export function HopTen({ toi, onDong, onXong }: { toi: TenToi; onDong: () => void; onXong: (cau: string) => void }) {
  const moi = !toi.joined;
  const [ten, setTen] = useState(() => (moi ? tenNgau() : toi.name));
  const [ep, setEp] = useState(false);
  const [mayChu, setMayChu] = useState('');
  const [dang, setDang] = useState(false);
  const [roi, setRoi] = useState(false);
  const ma = loiTen(ten);
  const loi = mayChu || (ma && (ep || gonTen(ten).length > 1) ? cauLoiTen(ma) : '');
  const doi = (v: string) => {
    setTen(v);
    setMayChu('');
  };
  const chay = async (viec: () => Promise<string>, cau: string) => {
    if (dang) return;
    setDang(true);
    const r = await viec();
    setDang(false);
    if (r === 'ok') onXong(cau);
    else setMayChu(cauLoiTen(r));
  };
  const gui = (e: FormEvent) => {
    e.preventDefault();
    if (ma) {
      setEp(true);
      document.getElementById('xh-ten')?.focus();
      return;
    }
    const t = gonTen(ten);
    if (!moi && t === toi.name && !toi.renamed) return onDong();
    void chay(() => thamGia(t), moi ? `Bạn đã lên bảng với tên ${t}.` : 'Đã lưu tên.');
  };

  if (roi)
    return (
      <Hop title="Rời bảng xếp hạng?" onDong={onDong}>
        <p>Tên và giờ học của bạn sẽ được xóa khỏi bảng. Lịch sử tập trung và hạng của bạn trong app vẫn còn. Tham gia lại lúc nào cũng được, nhưng bảng chỉ tính giờ học từ 3 ngày trước đó.</p>
        {mayChu && <p role="alert" className="loi">{mayChu}</p>}
        <div className="nut hoi">
          <Button variant="quiet" disabled={dang} onClick={() => void chay(roiBang, 'Bạn đã rời bảng. Giờ học và hạng của bạn vẫn còn.')}>
            {dang ? 'Đang rời…' : 'Rời bảng'}
          </Button>
          <Button autoFocus onClick={() => { setRoi(false); setMayChu(''); }}>Ở lại</Button>
        </div>
      </Hop>
    );
  return (
    <Hop title={moi ? 'Tham gia xếp hạng' : 'Tên của bạn trên bảng'} onDong={onDong}>
      <form className="xh-form" onSubmit={gui} noValidate>
        <label htmlFor="xh-ten">Mọi người thấy bạn là</label>
        <div className="o">
          <input id="xh-ten" value={ten} onChange={(e) => doi(e.target.value)} maxLength={TEN_MAX} autoComplete="off" spellCheck={false} aria-describedby="xh-ten-chu" aria-invalid={!!loi} />
          <Button variant="text" onClick={() => doi(tenNgau(ten))}>
            Tên khác
          </Button>
        </div>
        <p id="xh-ten-chu" role="status" className={loi ? 'loi' : undefined}>
          {loi || 'Không dùng tên tục hoặc xúc phạm.'}
        </p>
        <dl className="rieng">
          <div>
            <dt>Mọi người thấy</dt>
            <dd>Tên này, ảnh Google, hạng và điểm</dd>
          </div>
          {moi && (
            <div>
              <dt>Nhịp gửi lên</dt>
              <dd>Giờ học từ 3 ngày trước trở đi</dd>
            </div>
          )}
          <div>
            <dt>Không gửi</dt>
            <dd>Tên việc, nhật ký</dd>
          </div>
        </dl>
        <div className="nut">
          <Button type="submit" disabled={dang}>
            {moi ? (dang ? 'Đang tham gia…' : 'Tham gia') : dang ? 'Đang lưu…' : 'Lưu tên'}
          </Button>
          {moi && (
            <Button variant="quiet" onClick={onDong}>
              Để sau
            </Button>
          )}
        </div>
        {!moi && (
          <div className="chu nguy">
            <Button variant="text" onClick={() => { setRoi(true); setMayChu(''); }}>
              Rời bảng xếp hạng
            </Button>
          </div>
        )}
      </form>
    </Hop>
  );
}

export const HopCachTinh = ({ loai, onDong }: { loai: LoaiBang; onDong: () => void }) => (
  <Hop title={`Cách tính bảng ${BANG[loai].ten}`} onDong={onDong}>
    <ul className="xh-luat">
      {BANG[loai].luat.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
    <div className="nut">
      <Button onClick={onDong}>Đã hiểu</Button>
    </div>
  </Hop>
);

/** Thẻ một người trên bảng, có nút báo tên. */
export function HopNguoi({ r, loai, onDong, onBao }: { r: HangBang; loai: LoaiBang; onDong: () => void; onBao: () => void }) {
  const [bao, setBao] = useState<'chua' | 'dang' | 'roi'>(r.reported ? 'roi' : 'chua');
  const [loi, setLoi] = useState('');
  const gui = async () => {
    setBao('dang');
    const k = await baoTen(r.id, r.name);
    if (k === 'ok') {
      setBao('roi');
      onBao();
      return;
    }
    setBao('chua');
    setLoi(k === 'limit' ? 'Hôm nay bạn đã báo 10 tên, mai báo tiếp nhé.' : k === 'gone' ? 'Người này vừa đổi tên hoặc rời bảng.' : LOI_MANG);
  };
  return (
    <Hop title={r.name} onDong={onDong} className="the">
      <div className="xh-lon">
        <Khung r={r} co={168} />
      </div>
      {r.rank !== null && <p className="hgg">Hạng {HANG[r.rank].ten}</p>}
      <p>
        Thứ {r.n} bảng {BANG[loai].ten}, {diem(loai, r)}
      </p>
      {loi && <p role="alert" className="loi">{loi}</p>}
      <div className="nut">
        <Button onClick={onDong}>Đóng</Button>
      </div>
      {bao === 'roi' ? (
        <p className="roi" role="status">
          Đã báo. Tên này sẽ được xem lại.
        </p>
      ) : (
        <div className="chu">
          <Button variant="text" disabled={bao === 'dang'} onClick={() => void gui()}>
            Báo tên không phù hợp
          </Button>
        </div>
      )}
    </Hop>
  );
}

function luc(iso: string): string {
  const g = Math.floor((Date.now() - Date.parse(iso)) / 3600_000);
  return g < 1 ? 'vừa xong' : g < 24 ? `${g} giờ trước` : g < 48 ? 'hôm qua' : `${Math.floor(g / 24)} ngày trước`;
}

/** Chỉ tài khoản quản trị: máy chủ từ chối người khác. */
export function HopDuyet({ onDong }: { onDong: () => void }) {
  const say = useStore((s) => s.say);
  const [ds, setDs] = useState<TenChoDuyet[] | null | 'loi'>(null);
  const [xong, setXong] = useState<Record<string, 'ok' | 'ban'>>({});
  const [dang, setDang] = useState('');
  useEffect(() => {
    void dsDuyet().then((d) => setDs(d ?? 'loi'));
  }, []);
  const lam = async (id: string, y: 'ok' | 'ban' | 'undo') => {
    if (dang) return;
    setDang(id);
    const r = await duyetTen(id, y);
    setDang('');
    if (r !== 'ok') return say(r === 'gone' ? 'Người này đã rời bảng.' : LOI_MANG);
    setXong(({ [id]: _bo, ...con }) => (y === 'undo' ? con : { ...con, [id]: y }));
  };
  const con = Array.isArray(ds) ? ds.filter((x) => !xong[x.id]).length : 0;
  return (
    <Hop title="Duyệt tên" onDong={onDong} className="duyet">
      <p className="hgg" role="status">
        {ds === null ? 'Đang tải…' : ds === 'loi' ? LOI_MANG : con ? `Chỉ bạn thấy trang này. Còn ${con} tên chờ duyệt.` : 'Chỉ bạn thấy trang này. Đã duyệt hết.'}
      </p>
      {Array.isArray(ds) && ds.length > 0 && (
        <ul className="xh-duyet">
          {ds.map((x) => (
            <li key={x.id}>
              <b>{x.name}</b>
              <small>
                {x.count} người báo, {luc(x.last)}.{x.held && !xong[x.id] ? ' Đang tạm hiện tên app đặt.' : ''}
              </small>
              {xong[x.id] ? (
                <div className="kq">
                  <span>{xong[x.id] === 'ban' ? 'Đã cấm lên bảng' : x.held ? 'Tên ổn, đã trả lại' : 'Tên ổn'}</span>
                  <Button variant="text" disabled={!!dang} onClick={() => void lam(x.id, 'undo')}>
                    Hoàn tác
                  </Button>
                </div>
              ) : (
                <div className="hai">
                  <Button variant="quiet" disabled={!!dang} onClick={() => void lam(x.id, 'ok')}>
                    Tên ổn
                  </Button>
                  <Button variant="quiet" disabled={!!dang} onClick={() => void lam(x.id, 'ban')}>
                    Cấm lên bảng
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="nut">
        <Button onClick={onDong}>Xong</Button>
      </div>
    </Hop>
  );
}
