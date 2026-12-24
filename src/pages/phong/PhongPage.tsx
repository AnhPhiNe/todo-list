import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import { useCanh } from '../../lib/useCanh';
import { MA_MO, TEN_PHONG_MAX, TEN_TOI_MAX, laMaPhong, laPin } from '../../lib/phong';
import { useAuth } from '../../store/auth';
import { dungDuocPhong, nhoLinkCho, taiPhong, taoPhong, timMa, usePhong, vaoPhong, xemLink, type XemPhong } from '../../store/phong';
import { demMo } from '../../store/phongMo';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { CanhPhong } from './CanhPhong';
import { PhongMo } from './PhongMo';
import { TrongPhong } from './TrongPhong';
import { tanRa } from '../../ui/truot';
import '../focus/focus.css';
import './phong.css';

const TAP_TRUNG = '/tap-trung';
const LOI_MANG = 'Chưa kết nối được. Bạn kiểm tra mạng rồi thử lại nhé.';

/** Hộp giữa phòng, có tranh hồ ở đầu như hộp hết phiên. */
export function Hop({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet open onClose={onClose} title={title} mid={440} className="fcv-ket phg-hop">
      {children}
    </Sheet>
  );
}

/** Học cùng bạn: /phong là phòng của mình (hoặc tạo phòng), /phong/<mã> là link mời. */
export function PhongPage() {
  const { code } = useParams();
  const canh = useCanh();
  const navigate = useNavigate();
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
  const hop = (() => {
    if (trong) return null;
    if (!vao)
      return (
        <Hop title={mo ? 'Học cùng mọi người' : code ? 'Bạn được mời vào phòng học' : 'Học cùng bạn bè'} onClose={ve}>
          <p>{mo ? 'Đăng nhập để có chỗ ngồi. Mọi người thấy ảnh Google của bạn, không thấy tên thật.' : code ? 'Đăng nhập để bạn bè nhận ra bạn. Xong là vào thẳng phòng này.' : 'Rủ bạn vào chung một phòng, thấy ai đang học và còn bao lâu. Đăng nhập để bạn bè nhận ra bạn.'}</p>
          <div className="nut">
            <Button onClick={() => { if (mo || laMaPhong(code)) nhoLinkCho(code!); openAuth(); }}>Đăng nhập</Button>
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
    if (code) return <LinkMoi key={code} code={code} onVe={ve} onTao={() => navigate('/phong', { replace: true })} />;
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
    return tai === 'xong' ? <ChonHoc onVe={ve} onMo={() => navigate(`/phong/${MA_MO}`)} /> : null;
  })();

  return createPortal(
    <main className="phg">
      {mo && vao ? <PhongMo canh={canh} onVe={ve} /> : trong ? <TrongPhong phong={phong} canh={canh} /> : <CanhPhong canh={canh} members={[]} now={0} goc="phong" hoc={false} qua={0} sang={0} sangBan={{ id: '', n: 0 }} moi={false} onNguoi={() => undefined} onMoi={() => undefined} />}
      {hop}
    </main>,
    document.body,
  );
}

/** Dưới số này thì không nói mấy người đang học, kẻo trông vắng. */
const DU_DONG = 3;

/** Chưa ở phòng nào: học ngay cùng người lạ, hoặc tạo phòng cho bạn bè. Máy chủ chưa bật phòng mở thì vào thẳng phần tạo phòng. */
function ChonHoc({ onVe, onMo }: { onVe: () => void; onMo: () => void }) {
  const [so, setSo] = useState<number | null | undefined>(undefined);
  const [tao, setTao] = useState(false);
  useEffect(() => {
    let bo = false;
    void demMo().then((n) => !bo && setSo(n));
    return () => {
      bo = true;
    };
  }, []);
  if (so === undefined) return null;
  if (so === null || tao) return <TaoPhong onVe={onVe} onLui={tao ? () => setTao(false) : undefined} />;
  return (
    <Hop title="Bạn muốn học với ai?" onClose={onVe}>
      <div className="phg-hai">
        <button type="button" className="chinh" onClick={onMo}>
          <b>Vào học ngay</b>
          <span>{so >= DU_DONG ? `${so} người đang học. ` : 'Ngồi cùng những người đang học. '}Không chat. Họ thấy ảnh Google của bạn, không thấy tên thật.</span>
        </button>
        <button type="button" onClick={() => setTao(true)}>
          <b>Tạo phòng cho bạn bè</b>
          <span>Chỉ ai có mã hoặc link mới vào được.</span>
        </button>
      </div>
      <NhapMa />
      <div className="chu">
        <Button variant="text" onClick={onVe}>
          Để sau
        </Button>
      </div>
    </Hop>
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

function TaoPhong({ onVe, onLui }: { onVe: () => void; onLui?: () => void }) {
  const [phong, setPhong] = useState('');
  const [ten, setTen] = useTenToi();
  const { dang, loi, chay } = useGui(() => taoPhong(phong, ten));
  const gui = (e: FormEvent) => {
    e.preventDefault();
    if (phong.trim() && ten.trim()) void chay();
  };
  return (
    <Hop title="Tạo phòng học" onClose={onVe}>
      <form className="phg-form" onSubmit={gui}>
        <p>Rủ tối đa 7 người bạn vào học cùng. Chỉ ai có mã phòng hoặc link mời mới vào được.</p>
        <label>
          Tên phòng
          <input value={phong} onChange={(e) => setPhong(e.target.value)} maxLength={TEN_PHONG_MAX} required placeholder="Ví dụ: Ôn thi cuối kỳ" autoComplete="off" autoFocus />
        </label>
        <OTen ten={ten} onTen={setTen} />
        {loi && <p role="alert" className="loi">{loi}</p>}
        <div className="nut">
          <Button type="submit" disabled={dang}>
            {dang ? 'Đang tạo…' : 'Tạo phòng'}
          </Button>
          <Button variant="quiet" onClick={onLui ?? onVe}>
            {onLui ? 'Quay lại' : 'Để sau'}
          </Button>
        </div>
        <small>Bạn bè chỉ thấy tên này, ảnh Google, hạng và số phút bạn học.</small>
      </form>
      {!onLui && <NhapMa />}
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
        <Button type="submit" variant="quiet" className="nen" disabled={dang}>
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
    <Hop title={`${xem.inviter} mời bạn vào phòng “${xem.name}”`} onClose={onVe}>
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
