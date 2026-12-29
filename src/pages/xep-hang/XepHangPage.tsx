import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { HuyHieu, HuyHieuTen } from '../../components/hang/HuyHieu';
import { GoogleMark } from '../../components/AuthModal';
import { Icon } from '../../components/Icon';
import { copyText } from '../../lib/clipboard';
import { HANG } from '../../lib/hang';
import { BANG, conNgay, conVuot, diem, type HangBang, type LoaiBang } from '../../lib/xepHang';
import { useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { guiPhien, taiBang, useXepHang } from '../../store/xepHang';
import { Button } from '../../ui/Button';
import { HopCachTinh, HopDuyet, HopNguoi, HopTen } from './HopXepHang';
import '../focus/focus.css';
import { useHuong, useTruot } from '../../ui/truot';
import './xep-hang.css';

const LOAI = Object.keys(BANG) as LoaiBang[];
const TAI_LAI_MS = 2 * 60_000;
type Hop = { k: 'ten' } | { k: 'luat' } | { k: 'duyet' } | { k: 'nguoi'; r: HangBang } | null;

const gio = (luc: number) => new Date(luc).toLocaleTimeString('vi', { hour: 'numeric', minute: '2-digit' });
/** Ảnh trong khung hạng; không có ảnh thì là huy hiệu, ẩn cả hạng thì chữ cái đầu của tên. */
export const Khung = ({ r, co }: { r: Pick<HangBang, 'rank' | 'name' | 'photo'>; co: number }) => (
  <span className="xh-kh" style={{ width: co, height: co }}>
    {r.photo || r.rank === null ? <HuyHieuTen ten={r.name.replace(/\d+/g, '').trim() || r.name} b={r.rank} anh={r.photo} /> : <HuyHieu b={r.rank} co={co} />}
  </span>
);

/** Xếp hạng: ba người dẫn đầu là ba con thuyền trên hồ, cả bảng nằm trên một tấm. */
export function XepHangPage() {
  const [loai, setLoai] = useState<LoaiBang>('focus');
  const [hop, setHop] = useState<Hop>(null);
  const { tai, toi, bang, gia } = useXepHang();
  const vao = useAuth((s) => !!s.user) || gia;
  const openAuth = useAuth((s) => s.openAuthModal);
  const say = useStore((s) => s.say);
  const navigate = useNavigate();
  const b = bang[loai];
  const cuon = useRef<HTMLDivElement>(null);

  const tai1 = useCallback(() => {
    void taiBang(loai);
  }, [loai]);
  useEffect(() => {
    if (!vao) return;
    tai1();
    // giờ vừa học xong mà chưa kịp gửi: gửi rồi tải lại cho đúng
    void guiPhien().then((doi) => doi && tai1());
    const lai = () => document.visibilityState === 'visible' && tai1();
    const id = window.setInterval(lai, TAI_LAI_MS);
    window.addEventListener('online', lai);
    document.addEventListener('visibilitychange', lai);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', lai);
      document.removeEventListener('visibilitychange', lai);
    };
  }, [vao, tai1]);

  const doiBang = (l: LoaiBang) => {
    setLoai(l);
    cuon.current?.scrollTo?.(0, 0);
    document.getElementById('xh-ds')?.scrollTo?.(0, 0);
  };
  const phim = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const l = LOAI[(LOAI.indexOf(loai) + (e.key === 'ArrowRight' ? 1 : LOAI.length - 1)) % LOAI.length];
    doiBang(l);
    document.getElementById(`xh-t-${l}`)?.focus();
  };

  const rows = b?.rows ?? [];
  const coToi = rows.some((r) => r.me);
  /** bảng mới có vài người: điện thoại chỉ hiện thuyền có người; có mình trong đó thì thêm một câu và hai nút */
  const it = rows.length > 0 && rows.length < 4;
  const xem = (r: HangBang) => setHop(r.me ? { k: 'ten' } : { k: 'nguoi', r });
  const x = BANG[loai];
  const ds = useRef<HTMLDivElement>(null);
  useTruot(ds, `${loai}:${!!b}`, useHuong(LOAI.indexOf(loai)));

  return (
    <div className={it ? 'xh it' : 'xh'} data-n={it ? rows.length : undefined} ref={cuon}>
      <section className="xh-bang">
        <header className="xh-dau">
          <h1>Xếp hạng</h1>
          <div>
            {toi?.admin && (
              <button type="button" className="xh-chu" onClick={() => setHop({ k: 'duyet' })}>
                Duyệt tên{toi.waiting ? ` (${toi.waiting})` : ''}
              </button>
            )}
            {toi?.joined && !toi.banned && (
              <button type="button" className="xh-chu" onClick={() => setHop({ k: 'ten' })}>
                <Icon name="user" />
                Tên của bạn
              </button>
            )}
          </div>
        </header>
        <div className="xh-khung">
          <div className="xh-loai" role="tablist" aria-label="Loại bảng" onKeyDown={phim}>
            {LOAI.map((l) => (
              <button key={l} id={`xh-t-${l}`} type="button" role="tab" aria-selected={l === loai} aria-controls="xh-ds" tabIndex={l === loai ? 0 : -1} onClick={() => doiBang(l)}>
                {BANG[l].ten}
              </button>
            ))}
          </div>
          <div className="xh-nghia">
            <span>
              {tai === 'loi' && b ? `Mất mạng. Đây là bảng lúc ${gio(b.luc)}, có mạng lại sẽ tự cập nhật.` : `${x.nghia}${x.tuan && b ? `, ${conNgay(b.today)}` : ''}`}
            </span>
            <button type="button" onClick={() => setHop({ k: 'luat' })}>
              Cách tính
            </button>
          </div>
          <div ref={ds} className="xh-ds" id="xh-ds" role="tabpanel" aria-labelledby={`xh-t-${loai}`}>
            {it && coToi && <ItNguoi loai={loai} rows={rows} />}
            {!vao ? (
              <div className="xh-moi">
                <b>Xem ai đang học chăm nhất</b>
                <p>Học càng nhiều, hạng càng cao.</p>
                <ol aria-label="Tám hạng, từ thấp tới cao">
                  {HANG.map((h, k) => (
                    <li key={h.ten}>
                      <HuyHieu b={k} co={64} />
                      {h.ten}
                      <small>{h.gio ? `${h.gio.toLocaleString('vi-VN')} giờ` : 'Bắt đầu'}</small>
                    </li>
                  ))}
                </ol>
                <Button onClick={openAuth}>
                  <GoogleMark />
                  Đăng nhập để xem bảng
                </Button>
                <small>Tên bạn chỉ hiện khi bạn bấm Tham gia.</small>
              </div>
            ) : tai === 'chuaMo' ? (
              <Trong ten="Bảng xếp hạng chưa mở" chu="Phần này đang được chuẩn bị. Bạn quay lại sau nhé." />
            ) : !b ? (
              tai === 'loi' ? (
                <Trong ten="Chưa tải được bảng" chu="Bạn kiểm tra mạng rồi thử lại nhé.">
                  <Button onClick={tai1}>Thử lại</Button>
                </Trong>
              ) : (
                <p className="xh-cho" role="status">
                  Đang tải bảng…
                </p>
              )
            ) : !rows.length ? (
              <Trong ten="Chưa thuyền nào rời bến" chu="Học một phiên từ 10 phút là bạn đứng đầu bảng.">
                <Button onClick={() => navigate('/tap-trung')}>Bắt đầu học</Button>
              </Trong>
            ) : (
              <DanhSach key={loai} loai={loai} rows={rows} up={b.up} onXem={xem} />
            )}
            {vao && b && rows.length > 0 && rows.length < 4 && <p className="xh-it">Bảng mới có {rows.length} người. Ai tham gia sẽ hiện ở đây.</p>}
            {vao && b && rows.length > 3 && <p className="xh-cau">Giờ học này là của bạn. Ghi đúng để thấy mình tiến bộ thật.</p>}
          </div>
          {vao && b && toi && !toi.joined && (
            <button type="button" className="xh-minh" onClick={() => setHop({ k: 'ten' })}>
              <span>
                <b>Bạn chưa có tên trên bảng</b>
                <small>Tham gia để thấy mình đang ở đâu</small>
              </span>
              <i>Tham gia</i>
            </button>
          )}
          {toi?.banned && (
            <button type="button" className="xh-minh" onClick={() => navigate('/gop-y')}>
              <span>
                <b>Bạn bị cấm lên bảng</b>
                <small>Vì tên vi phạm. Lịch, việc và giờ học vẫn còn nguyên.</small>
              </span>
              <i>Nhắn Góp ý</i>
            </button>
          )}
          {toi?.joined && toi.renamed && !toi.banned && (
            <button type="button" className="xh-minh" onClick={() => setHop({ k: 'ten' })}>
              <span>
                <b>Tên của bạn đã đổi thành {toi.name}</b>
                <small>Tên cũ bị nhiều người báo. Bạn đặt tên khác nhé.</small>
              </span>
              <i>Đổi tên</i>
            </button>
          )}
          {b && toi?.joined && !toi.banned && !toi.renamed && !coToi && rows.length > 0 && (
            <div className="xh-minh">
              <span>
                <b>{toi.name}</b>
                <small>Học một phiên từ 10 phút là có tên trên bảng</small>
              </span>
            </div>
          )}
        </div>
      </section>
      <section className="xh-ho" aria-label="Ba người dẫn đầu">
        {rows.slice(0, 3).map((r) => (
          <button key={r.id} type="button" className={`xh-th t${r.n}`} onClick={() => xem(r)}>
            <span className="than">
              <i className="vat bong" />
              <Khung r={r} co={0} />
              <i className="vat" />
            </span>
            <span className="ten">
              <b>
                <em>{r.n}</em>
                {r.me ? 'Bạn' : r.name}
              </b>
              {diem(loai, r)}
            </span>
          </button>
        ))}
        {b && [1, 2, 3].slice(rows.length).map((n) => (
          <span key={n} className={`xh-th t${n} rong`} aria-hidden="true">
            <span className="than">
              <i className="vat bong" />
              <i className="vat" />
            </span>
          </span>
        ))}
      </section>

      {hop?.k === 'ten' && toi && !toi.banned && (
        <HopTen
          toi={toi}
          onDong={() => setHop(null)}
          onXong={(cau) => {
            setHop(null);
            tai1();
            say(cau);
          }}
        />
      )}
      {hop?.k === 'luat' && <HopCachTinh loai={loai} onDong={() => setHop(null)} />}
      {hop?.k === 'nguoi' && <HopNguoi r={hop.r} loai={loai} onDong={() => setHop(null)} onBao={tai1} />}
      {hop?.k === 'duyet' && <HopDuyet onDong={() => { setHop(null); tai1(); }} />}
    </div>
  );
}

const CAU_RU = 'Vào Nhịp học rồi đua thuyền với mình nhé';
function ItNguoi({ loai, rows }: { loai: LoaiBang; rows: HangBang[] }) {
  const navigate = useNavigate();
  const say = useStore((s) => s.say);
  const motMinh = rows.length === 1;
  const tuan = BANG[loai].tuan;
  const ru = async () => {
    const url = `${location.origin}/xep-hang`;
    if (typeof navigator.share === 'function') return void navigator.share({ text: CAU_RU, url }).catch(() => undefined); // đóng bảng chia sẻ thì thôi
    say((await copyText(`${CAU_RU}: ${url}`)) ? 'Đã chép lời mời. Bạn dán vào tin nhắn để gửi.' : 'Chưa chép được. Bạn thử lại nhé.');
  };
  return (
    <div className="xh-loi">
      <b>{conVuot(loai, rows)}</b>
      <p>{motMinh ? `${tuan ? 'Tuần này mới' : 'Mới'} có mình bạn trên bảng.` : `Bảng ${tuan ? 'tuần này ' : ''}mới có ${rows.length} người.`}</p>
      <div>
        <Button variant={motMinh ? 'quiet' : 'primary'} onClick={() => navigate('/tap-trung')}>
          Học một phiên
        </Button>
        <Button variant={motMinh ? 'primary' : 'quiet'} onClick={() => void ru()}>
          Rủ bạn bè
        </Button>
      </div>
    </div>
  );
}

const Trong = ({ ten, chu, children }: { ten: string; chu: string; children?: React.ReactNode }) => (
  <div className="xh-trong">
    <b>{ten}</b>
    <p>{chu}</p>
    {children}
  </div>
);

/** Dòng của mình dính ở mép danh sách cho tới khi cuộn tới đúng chỗ. */
function DanhSach({ loai, rows, up, onXem }: { loai: LoaiBang; rows: HangBang[]; up: number; onXem: (r: HangBang) => void }) {
  const moc = useRef<HTMLLIElement>(null);
  const cho = useRef<HTMLLIElement>(null);
  const [dinh, setDinh] = useState<'' | 'tren' | 'duoi'>('');
  useEffect(() => {
    const do1 = () => {
      const m = moc.current?.getBoundingClientRect();
      const c = cho.current?.getBoundingClientRect();
      if (m && c) setDinh(m.bottom - c.top > 8 ? 'duoi' : c.top - m.bottom > 8 ? 'tren' : '');
    };
    do1();
    // hai cỡ màn cuộn ở hai khung khác nhau, nghe chung ở pha bắt
    window.addEventListener('scroll', do1, { capture: true, passive: true });
    window.addEventListener('resize', do1);
    return () => {
      window.removeEventListener('scroll', do1, true);
      window.removeEventListener('resize', do1);
    };
  }, [rows]);
  const toiCho = () => {
    // chỉ cuộn đúng khung danh sách; scrollIntoView kéo lệch cả trang
    let khung = moc.current?.parentElement;
    while (khung && !/auto|scroll/.test(getComputedStyle(khung).overflowY)) khung = khung.parentElement;
    if (!khung || !moc.current) return;
    const o = khung.getBoundingClientRect();
    khung.scrollBy({ top: moc.current.getBoundingClientRect().top - o.top - o.height / 2 + 42, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <ol aria-label={`Bảng ${BANG[loai].ten}`}>
      {rows.flatMap((r, i) => {
        const dong = r.me ? (
          <li key="toi" ref={cho} className={`xh-cho-toi ${dinh}${r.n < 4 ? ' dau' : ''}`}>
            <button type="button" className="xh-dg toi" onClick={() => (dinh ? toiCho() : onXem(r))}>
              <em>{r.n}</em>
              <Khung r={r} co={56} />
              <b>
                Bạn{up > 0 && <span className="len">, lên {up} bậc</span>}
                <small>{conVuot(loai, rows)}</small>
              </b>
              <strong>
                {diem(loai, r)}
                {dinh && <i>Xem quanh bạn</i>}
              </strong>
            </button>
          </li>
        ) : (
          <li key={r.id} className={r.n < 4 ? 'ba' : undefined}>
            <button type="button" className="xh-dg" onClick={() => onXem(r)}>
              <em>{r.n}</em>
              <Khung r={r} co={52} />
              <b>{r.name}</b>
              <strong>{diem(loai, r)}</strong>
            </button>
          </li>
        );
        return [
          i > 0 && r.n > rows[i - 1].n + 1 && (
            <li key="quanh" className="xh-quanh">
              Quanh bạn
            </li>
          ),
          r.me && <li key="moc" ref={moc} aria-hidden="true" />,
          dong,
        ];
      })}
    </ol>
  );
}
