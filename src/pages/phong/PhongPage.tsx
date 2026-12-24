import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useCanh } from '../../lib/useCanh';
import { docNhanVat } from '../../lib/nhanVat';
import { CHU_DE, MA_CHON, MA_MO, TEN_PHONG_MAX, TEN_TOI_MAX, laMaPhong, laPin } from '../../lib/phong';
import { useAuth } from '../../store/auth';
import { dungDuocPhong, nhoLinkCho, taiPhong, taoPhong, timMa, usePhong, vaoPhong, xemLink, type XemPhong } from '../../store/phong';
import { moPhong } from '../../store/phongMo';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { CanhPhong } from './CanhPhong';
import { ChonPhong } from './ChonPhong';
import { Hop, type San } from './Hop';
import { moCua } from './moCua';
import { PhongMo } from './PhongMo';
import { TrongPhong } from './TrongPhong';
import { tanRa } from '../../ui/truot';
import '../focus/focus.css';
import './phong.css';

const TAP_TRUNG = '/tap-trung';
const LOI_MANG = 'Chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.';

/** Bạn mèo chào ở hộp mở đầu, khi chưa có phòng nào. */
const CHAO: San = { nv: docNhanVat('meo,trang,tai,do,khong,trang,len,reu')!, dang: 'vay', w: 560, day: 680 };

/** Học cùng bạn: /phong là phòng của mình (chưa có thì chọn phòng), /phong/chon là chọn phòng, /phong/mo là phòng có người lạ, /phong/<mã> là link mời. */
export function PhongPage() {
  const { code } = useParams();
  const canh = useCanh();
  const navigate = useNavigate();
  const { search } = useLocation();
  const trang = useRef<HTMLElement>(null);
  const { tai, phong } = usePhong();
  const vao = useAuth((s) => !!s.user) || usePhong((s) => s.gia);
  const openAuth = useAuth((s) => s.openAuthModal);
  const ve = () => tanRa(document.querySelector('.phg'), () => navigate(TAP_TRUNG));
  const [lai, setLai] = useState(false);

  useEffect(() => {
    document.body.classList.add('nhip-phong');
    return () => document.body.classList.remove('nhip-phong');
  }, []);
  useEffect(() => {
    if (vao) void taiPhong();
  }, [vao]);

  const trong = phong && !code;
  const mo = code === MA_MO;
  const chon = vao && !mo && (code === MA_CHON ? tai === 'xong' || tai === 'loi' : !code && !phong && tai === 'xong');
  useLayoutEffect(() => {
    if (mo) moCua(trang.current);
  }, [mo]);
  const hop = (() => {
    if (trong || chon) return null;
    if (!vao)
      return (
        <Hop title={mo ? 'Học cùng mọi người' : code ? 'Bạn được mời vào phòng học' : 'Học cùng bạn bè'} onClose={ve} san={CHAO}>
          <p>{mo ? 'Đăng nhập để có chỗ ngồi. Mọi người thấy biệt danh và nhân vật của bạn, không thấy tên thật hay ảnh.' : code ? 'Đăng nhập để bạn bè nhận ra bạn. Xong là vào thẳng phòng này.' : 'Rủ bạn vào chung một phòng, thấy ai đang học và còn bao lâu. Đăng nhập để bạn bè nhận ra bạn.'}</p>
          <div className="nut">
            <Button onClick={() => { if (mo || laMaPhong(code)) nhoLinkCho(code! + (mo ? search : '')); openAuth(); }}>Đăng nhập</Button>
            <Button variant="quiet" onClick={ve}>
              Để sau
            </Button>
          </div>
        </Hop>
      );
    if (tai === 'chuaMo' && !mo)
      return (
        <Hop title="Phòng học chưa mở" onClose={ve}>
          <p>Phần này đang được chuẩn bị. Bạn quay lại sau nhé.</p>
          <div className="nut">
            <Button onClick={ve}>Về trang Tập trung</Button>
          </div>
        </Hop>
      );
    if (mo) return null;
    if (code && code !== MA_CHON) return <LinkMoi key={code} code={code} onVe={ve} onTao={() => navigate('/phong', { replace: true })} />;
    if (tai === 'loi')
      return (
        <Hop title="Chưa mở được phòng" onClose={ve}>
          <p>{LOI_MANG}</p>
          <div className="nut">
            <Button disabled={lai} onClick={() => { setLai(true); void taiPhong().finally(() => setLai(false)); }}>
              Thử lại
            </Button>
            <Button variant="quiet" onClick={ve}>
              Về trang Tập trung
            </Button>
          </div>
        </Hop>
      );
    return null;
  })();

  return createPortal(
    <main ref={trang} className="phg">
      {mo && vao ? <PhongMo canh={canh} onVe={ve} /> : trong ? <TrongPhong phong={phong} canh={canh} /> : chon ? <ChonPhong canh={canh} phong={phong} onVe={ve} /> : <CanhPhong canh={canh} members={[]} now={0} />}
      {hop}
    </main>,
    document.body,
  );
}

/** Tên gợi sẵn: tên gọi trong app, cắt vừa ô. */
function useTenToi(): [string, (v: string) => void] {
  const dat = useStore((s) => s.data.settings.displayName);
  const hoSo = useAuth((s) => s.profile?.displayName);
  return useState(() => (dat?.trim() || hoSo?.trim() || '').slice(0, TEN_TOI_MAX).trim());
}

function useGui(gui: () => Promise<string>, xong?: () => void) {
  const [dang, setDang] = useState(false);
  const [loi, setLoi] = useState('');
  const chay = async () => {
    if (dang) return;
    setDang(true);
    setLoi('');
    const r = await gui();
    setDang(false);
    if (r === 'ok') xong?.();
    else setLoi(r === 'loi' || r === 'chuaMo' ? LOI_MANG : r);
  };
  return { dang, loi, chay };
}

const OTen = ({ ten, onTen, focus }: { ten: string; onTen: (v: string) => void; focus?: boolean }) => (
  <label>
    Tên hiện trong phòng
    <input value={ten} onChange={(e) => onTen(e.target.value)} maxLength={TEN_TOI_MAX} required autoComplete="off" autoFocus={focus} />
  </label>
);

/** Tạo phòng bạn bè, hoặc phòng ai cũng vào được theo chủ đề có sẵn (không tự đặt tên, nên không cần lọc lời lẽ). */
export function TaoPhong({ onVe, coChuDe = false, phongBan }: { onVe: () => void; /** máy chủ đã có phòng theo chủ đề */ coChuDe?: boolean; /** đang ở phòng bạn bè này nên chỉ mở được phòng theo chủ đề */ phongBan?: string }) {
  const navigate = useNavigate();
  const [ai, setAi] = useState<'ban' | 'mo'>(phongBan && coChuDe ? 'mo' : 'ban');
  const [chuDe, setChuDe] = useState(1);
  const [phong, setPhong] = useState('');
  const [ten, setTen] = useTenToi();
  const { dang, loi, chay } = useGui(async () => {
    if (ai === 'ban') {
      const r = await taoPhong(phong, ten);
      if (r === 'ok') navigate('/phong');
      return r;
    }
    const id = await moPhong(chuDe);
    if (id) navigate(`/phong/${MA_MO}?p=${id}`);
    return id ? 'ok' : 'loi';
  });
  if (phongBan && !coChuDe)
    return (
      <Hop title="Tạo phòng" onClose={onVe}>
        <p>Bạn đang ở phòng “{phongBan}”. Mỗi người ở một phòng bạn bè, nên muốn tạo phòng mới thì rời phòng đó trước.</p>
        <div className="nut">
          <Button onClick={() => navigate('/phong')}>Về phòng “{phongBan}”</Button>
        </div>
      </Hop>
    );
  const gui = (e: FormEvent) => {
    e.preventDefault();
    if (ai === 'mo' || (phong.trim() && ten.trim())) void chay();
  };
  return (
    <Hop title="Tạo phòng" onClose={onVe}>
      <form className="phg-form" onSubmit={gui}>
        {coChuDe && !phongBan && (
          <div className="nhom" role="group" aria-label="Ai vào được?">
            <b>Ai vào được?</b>
            <div className="phg-ai">
              <button type="button" aria-pressed={ai === 'ban'} onClick={() => setAi('ban')}>
                <b>Bạn bè có mã</b>
                <span>Phòng không hiện trong danh sách.</span>
              </button>
              <button type="button" aria-pressed={ai === 'mo'} onClick={() => setAi('mo')}>
                <b>Ai cũng vào được</b>
                <span>Phòng hiện trong danh sách khi có người học.</span>
              </button>
            </div>
          </div>
        )}
        {ai === 'ban' ? (
          <>
            {!coChuDe && <p>Rủ tối đa 7 người bạn vào học cùng. Chỉ ai có mã phòng hoặc link mời mới vào được.</p>}
            <label>
              Tên phòng
              <input value={phong} onChange={(e) => setPhong(e.target.value)} maxLength={TEN_PHONG_MAX} required placeholder="Ví dụ: Ôn thi cuối kỳ" autoComplete="off" autoFocus={!coChuDe} />
            </label>
            <OTen ten={ten} onTen={setTen} />
            <small>Bạn bè chỉ thấy tên này, ảnh Google, hạng và số phút bạn học.</small>
          </>
        ) : (
          <>
            {phongBan && <p>Ai cũng vào được phòng này. Chỗ của bạn ở phòng “{phongBan}” vẫn giữ nguyên.</p>}
            <div className="nhom" role="group" aria-label="Cùng học gì?">
              <b>Cùng học gì?</b>
              <div className="chon" style={{ ['--c' as string]: 3 }}>
                {CHU_DE.map((t, i) => (
                  <button key={t} type="button" aria-pressed={chuDe === i + 1} onClick={() => setChuDe(i + 1)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <small>Mọi người thấy biệt danh app đặt và nhân vật của bạn, không thấy tên thật hay ảnh Google.</small>
          </>
        )}
        {loi && <p role="alert" className="loi">{loi}</p>}
        <div className="nut doi chan">
          <Button variant="quiet" onClick={onVe}>
            Để sau
          </Button>
          <Button type="submit" disabled={dang}>
            {dang ? 'Đang tạo…' : 'Tạo phòng'}
          </Button>
        </div>
      </form>
      {!coChuDe && !phongBan && <NhapMa />}
    </Hop>
  );
}

const LOI_MA: Record<string, string> = {
  broken: 'Không có phòng nào dùng mã này. Bạn xem lại 6 số nhé.',
  wait: 'Bạn nhập sai nhiều lần rồi. Đợi 10 phút rồi thử lại, hoặc mở link mời nhé.',
  chuaMo: 'Chưa nhập mã được lúc này. Bạn mở link mời nhé.',
};
/** Gõ mã 6 số để vào phòng; đủ 6 số là tự tìm, dán cả "482 915" cũng được. */
export function NhapMa({ focus }: { focus?: boolean }) {
  const navigate = useNavigate();
  const [ma, setMa] = useState('');
  const [dang, setDang] = useState(false);
  const [loi, setLoi] = useState('');
  const tim = async (pin: string) => {
    if (dang) return;
    if (!laPin(pin)) return setLoi('Mã phòng có đủ 6 số.');
    setDang(true);
    const r = await timMa(pin);
    setDang(false);
    if (r.status === 'ok') navigate(`/phong/${r.code}`);
    else setLoi(LOI_MA[r.status] ?? LOI_MANG);
  };
  return (
    <form
      className="phg-ma"
      onSubmit={(e) => {
        e.preventDefault();
        void tim(ma);
      }}
    >
      <label htmlFor="phg-ma">Có mã phòng của bạn bè?</label>
      <div>
        <input
          id="phg-ma"
          value={ma}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 6);
            setMa(v);
            setLoi('');
            if (v.length === 6 && v !== ma) void tim(v);
          }}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Nhập 6 số"
          autoFocus={focus}
          aria-invalid={!!loi}
          aria-describedby={loi ? 'phg-ma-loi' : undefined}
        />
        <Button type="submit" variant="quiet" disabled={dang}>
          {dang ? 'Đang tìm…' : 'Vào phòng'}
        </Button>
      </div>
      {loi && <p role="alert" id="phg-ma-loi" className="loi">{loi}</p>}
    </form>
  );
}

const HONG: XemPhong = { status: 'broken', name: '', inviter: '', count: 0, studying: 0, myRoom: '' };

function LinkMoi({ code, onVe, onTao }: { code: string; onVe: () => void; onTao: () => void }) {
  const navigate = useNavigate();
  const say = useStore((s) => s.say);
  const [xem, setXem] = useState<XemPhong | null>(null);
  const [luot, setLuot] = useState(0);
  const [ten, setTen] = useTenToi();
  const vaoTrong = () => navigate('/phong', { replace: true });
  useEffect(() => {
    let bo = false;
    if (!dungDuocPhong()) return;
    void (laMaPhong(code) ? xemLink(code) : Promise.resolve(HONG)).then((x) => {
      if (bo) return;
      if (x.status === 'member') navigate('/phong', { replace: true });
      else setXem(x);
    });
    return () => {
      bo = true;
    };
  }, [code, luot, navigate]);
  const { dang, loi, chay } = useGui(
    async () => {
      const r = await vaoPhong(code, ten, !!xem?.myRoom);
      // trong lúc đang gõ tên thì phòng đầy hoặc link đổi: hiện đúng màn đó
      if (r === 'full' || r === 'broken' || r === 'other_room') {
        setXem(null);
        setLuot((n) => n + 1);
        return 'ok';
      }
      if (r === 'ok') {
        vaoTrong();
        say(`Bạn đã vào phòng “${xem?.name}”.`);
      }
      return r;
    },
  );

  if (!xem) return null;
  if (xem.status === 'full')
    return (
      <Hop title="Phòng này đã đủ 8 người" onClose={onVe}>
        <p>Khi có người rời đi, bạn mở lại link là vào được. Hoặc tạo phòng mới rồi mời nhau.</p>
        <div className="nut">
          <Button onClick={() => { setXem(null); setLuot((n) => n + 1); }}>Thử vào lại</Button>
          <Button variant="quiet" onClick={onTao}>
            {xem.myRoom ? 'Về phòng của bạn' : 'Tạo phòng mới'}
          </Button>
        </div>
      </Hop>
    );
  if (xem.status === 'broken')
    return (
      <Hop title="Link này không còn dùng được" onClose={onVe}>
        <p>Phòng đã đóng hoặc link đã đổi. Bạn nhờ bạn bè gửi mã hoặc link mới nhé.</p>
        <div className="nut">
          <Button onClick={onVe}>Về trang Tập trung</Button>
        </div>
      </Hop>
    );
  if (xem.status !== 'ok')
    return (
      <Hop title="Chưa mở được link" onClose={onVe}>
        <p>{xem.status === 'chuaMo' ? 'Phòng học đang được chuẩn bị. Bạn quay lại sau nhé.' : LOI_MANG}</p>
        <div className="nut">
          <Button onClick={() => { setXem(null); setLuot((n) => n + 1); }}>Thử lại</Button>
          <Button variant="quiet" onClick={onVe}>
            Về trang Tập trung
          </Button>
        </div>
      </Hop>
    );
  return (
    <Hop title={`${xem.inviter} mời bạn vào phòng “${xem.name}”`} onClose={onVe} san={CHAO}>
      <form
        className="phg-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ten.trim()) void chay();
        }}
      >
        <p>
          {xem.count} người trong phòng, {xem.studying ? `${xem.studying} người đang học` : 'chưa ai học lúc này'}.
        </p>
        <OTen ten={ten} onTen={setTen} focus={!ten} />
        <small>Mọi người chỉ thấy tên này, ảnh Google, hạng và số phút bạn học. Tên việc và nhật ký của bạn không ai thấy.</small>
        {xem.myRoom && <p className="chuy">Mỗi người ở một phòng. Vào phòng này thì bạn rời phòng “{xem.myRoom}”.</p>}
        {loi && <p role="alert" className="loi">{loi}</p>}
        <div className="nut">
          <Button type="submit" disabled={dang}>
            {dang ? 'Đang vào…' : xem.myRoom ? 'Chuyển sang phòng này' : 'Vào phòng'}
          </Button>
          {xem.myRoom && (
            <Button variant="quiet" onClick={vaoTrong}>
              Ở lại phòng cũ
            </Button>
          )}
        </div>
      </form>
    </Hop>
  );
}
