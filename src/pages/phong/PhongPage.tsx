import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useCanh } from '../../lib/useCanh';
import { docNhanVat } from '../../lib/nhanVat';
import { MA_CHON, MA_MO, laMaPhong } from '../../lib/phong';
import { useAuth } from '../../store/auth';
import { dungDuocPhong, nhoLinkCho, taiPhong, useManPhong, usePhong, vaoPhong, xemLink, type XemPhong } from '../../store/phong';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { giam } from '../../ui/truot';
import { LOI_MANG, OTen, useGui, useTenToi } from './bieuMau';
import { NenPhong } from './CanhHoc';
import { ChonPhong, Nen } from './ChonPhong';
import { Hop, type San } from './Hop';
import { PhongMo } from './PhongMo';
import { TrongPhong } from './TrongPhong';
import { dangVao, raNgoai } from './moCua';
import '../focus/focus.css';
import './phong.css';

const TAP_TRUNG = '/tap-trung';
/** Đợi danh sách phòng về rồi mới hiện màn, để chỉ có một lần chuyển hình; mạng chậm hơn chừng này thì hiện luôn. */
const DOI_MS = 900;
/** Màn hiện dần xong (.35s ở phong.css). */
const HIEN_MS = 400;
/** Nền gỗ phủ kín trang cũ trong chừng này (phgVao ở phong.css) rồi căn phòng mới sáng lên. */
const PHU_MS = 240;

/** Bạn mèo chào ở hộp mở đầu, khi chưa có phòng nào. */
const CHAO: San = { nv: docNhanVat('meo,trang,tai,do,khong,trang,len,reu')!, dang: 'vay', w: 560, day: 680 };

/** Học cùng bạn: /phong là phòng của mình (chưa có thì chọn phòng), /phong/chon là chọn phòng, /phong/mo là phòng có người lạ, /phong/<mã> là link mời. */
export function PhongPage() {
  const { code } = useParams();
  const canh = useCanh();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { tai, phong } = usePhong();
  const vao = useAuth((s) => !!s.user) || usePhong((s) => s.gia);
  const openAuth = useAuth((s) => s.openAuthModal);
  const ve = () => raNgoai(() => navigate(TAP_TRUNG));
  const [lai, setLai] = useState(false);

  const [hien, setHien] = useState(dangVao);
  const [vaoTu] = useState(() => (dangVao() || giam() ? 0 : performance.now()));
  const hen = useRef(0);
  const san = useCallback(() => {
    const con = vaoTu ? vaoTu + PHU_MS - performance.now() : 0;
    window.clearTimeout(hen.current);
    if (con <= 0) setHien(true);
    else hen.current = window.setTimeout(() => setHien(true), con);
  }, [vaoTu]);
  useEffect(() => () => window.clearTimeout(hen.current), []);
  const [vuaVao, setVuaVao] = useState(vaoTu > 0);
  useEffect(() => {
    if (!hien || !vuaVao) return;
    const id = window.setTimeout(() => setVuaVao(false), 1300);
    return () => window.clearTimeout(id);
  }, [hien, vuaVao]);
  useEffect(() => {
    const id = window.setTimeout(san, DOI_MS);
    return () => window.clearTimeout(id);
  }, [san]);
  useEffect(() => {
    if (!hien) return;
    document.body.classList.add('nhip-phong');
    const id = window.setTimeout(() => useManPhong.setState({ kin: true }), HIEN_MS);
    return () => {
      window.clearTimeout(id);
      document.body.classList.remove('nhip-phong');
      useManPhong.setState({ kin: false });
    };
  }, [hien]);
  useEffect(() => {
    if (vao) void taiPhong();
  }, [vao]);
  // có mạng lại thì tự mở phòng, không bắt bấm Thử lại
  useEffect(() => {
    if (!vao || tai !== 'loi') return;
    const noi = () => void (document.visibilityState === 'visible' && taiPhong());
    window.addEventListener('online', noi);
    // mạng vừa bật có khi chưa thông ngay, nên vẫn hỏi lại vài giây một lần
    const id = window.setInterval(noi, 6000);
    return () => {
      window.removeEventListener('online', noi);
      window.clearInterval(id);
    };
  }, [vao, tai]);

  const trong = phong && !code;
  const mo = code === MA_MO;
  const chon = vao && !mo && (code === MA_CHON ? tai === 'xong' || tai === 'loi' : !code && !phong && tai === 'xong');
  const hop = (() => {
    if (trong || chon) return null;
    if (!vao)
      return (
        <Hop title={mo ? 'Vào Phòng chung' : code ? 'Bạn được mời vào phòng học' : 'Học cùng bạn bè'} onClose={ve} san={CHAO}>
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
            <Button dang={lai} onClick={() => { setLai(true); void taiPhong().finally(() => setLai(false)); }}>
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
  // màn chọn phòng tự báo khi có danh sách; các màn khác có gì hiện nấy
  const coHinh = !!hop || !!trong || (mo && vao);
  useEffect(() => {
    if (coHinh) san();
  }, [coHinh, san]);

  return createPortal(
    <main className={'phg' + (hien ? (vuaVao ? ' vua-vao' : '') : ' doi')}>
      {mo && vao ? <PhongMo canh={canh} onVe={ve} /> : trong ? <TrongPhong phong={phong} canh={canh} /> : chon ? <ChonPhong canh={canh} phong={phong} onVe={ve} onSan={san} /> : /* chưa biết có phòng hay chưa thì để nền mờ của màn chọn phòng, kẻo căn phòng hiện lên rồi bị thay ngay */ vao && (!code || code === MA_CHON) ? <Nen canh={canh} /> : <NenPhong canh={canh} />}
      {hop}
    </main>,
    document.body,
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
          <Button type="submit" dang={dang} chuDang="Đang vào…">
            {xem.myRoom ? 'Chuyển sang phòng này' : 'Vào phòng'}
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
