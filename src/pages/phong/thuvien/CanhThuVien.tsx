import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { useAnyDialogOpen } from '../../../components/useDialogFocus';
import type { Canh } from '../../../lib/canh';
import { useHieuUng } from '../../../lib/mayYeu';
import { chuTrangThai, dangHoc, tenGon, type ThanhVien } from '../../../lib/phong';
import type { CanhPhongProps } from '../CanhPhong';
import { bayGiay } from '../mayBay';
import { dangVao, vaoXong } from '../moCua';
import { dungCanh, type Dang, type Gio, type Ngoi, type ThuVien } from './canh';
import { giuGhe, GHE_TOI } from './ghe';
import './thuvien.css';

const GIO: Record<Canh, Gio> = { dawn: 'sang', day: 'ngay', sunset: 'chieu', night: 'dem', rain: 'mua' };
const KHONG_AI: ReadonlySet<string> = new Set();
/** Góc bàn mình đổi sau một nhịp mờ */
const MO_MS = 240;
/** Để yên ngần này thì vẽ 30 khung mỗi giây cho mát máy */
const LANG_MS = 6000;

const dangCua = (m: ThanhVien, now: number, hocToi: boolean): Dang => {
  if (m.me ? hocToi : dangHoc(m, now)) return 'hoc';
  return m.state === 'break' && (m.het === null || m.het > now) ? 'nghi' : 'cho';
};

/** Thư viện 3D bên hồ: cả phòng ngồi hai dãy bàn, và bàn mình nhìn ra cửa sổ. `onHong`: máy không vẽ nổi, để trang dùng căn phòng cũ. */
export default function CanhThuVien({ canh, members, now, goc = 'phong', hoc = false, vay = KHONG_AI, mung, bay, moi, chuToi, doiDuoc, onNguoi, onMoi, onHong }: CanhPhongProps & { onHong: () => void }) {
  const khung = useRef<HTMLDivElement>(null);
  const oVe = useRef<HTMLDivElement>(null);
  const oBay = useRef<HTMLDivElement>(null);
  const nhan = useRef(new Map<string, HTMLElement>());
  const nguoi = useRef(new Map<string, Ngoi>());
  const [C, setC] = useState<ThuVien | null>(null);
  const [san, setSan] = useState(false);
  const [mo, setMo] = useState(false);
  const taiBan = goc === 'ban';
  const nhe = useHieuUng() !== 'full';
  const hopMo = useAnyDialogOpen();

  const ghe = useRef<ReadonlyMap<string, number>>(new Map());
  const ngoi = useMemo(() => {
    ghe.current = giuGhe(ghe.current, members);
    return members.filter((m) => ghe.current.has(m.id)).map((m) => ({ m, g: ghe.current.get(m.id)! }));
  }, [members]);
  const tenCa = members.map((m) => m.name);

  /* dựng cảnh một lần, rời trang thì trả hết bộ nhớ */
  const hong = useRef(onHong);
  hong.current = onHong;
  const nheDau = useRef(nhe);
  const gioDau = useRef(GIO[canh]);
  const giam = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    let bo = false;
    let c: ThuVien | null = null;
    const ng = nguoi.current;
    const cv = document.createElement('canvas');
    cv.addEventListener('webglcontextlost', () => !bo && hong.current());
    oVe.current!.append(cv);
    dungCanh(cv, { nhe: nheDau.current || window.innerWidth < 900, giam: giam.current, gio: gioDau.current }).then(
      (x) => {
        if (bo) return x.huy();
        c = x;
        setC(x);
      },
      () => !bo && hong.current(),
    );
    return () => {
      bo = true;
      ng.clear();
      c?.huy();
      cv.remove();
      setC(null);
      setSan(false);
    };
  }, []);

  /* người, bộ đồ, trạng thái */
  const khoa = JSON.stringify(ngoi.map(({ m, g }) => [m.id, g, m.nv, dangCua(m, now, hoc), !!m.me]));
  useEffect(() => {
    if (!C) return;
    const ds = JSON.parse(khoa) as [string, number, ThanhVien['nv'], Dang, boolean][];
    const co = nguoi.current;
    for (const [id, n] of co)
      if (!ds.some((d) => d[0] === id)) {
        C.bo(n);
        co.delete(id);
      }
    for (const [id, g, nv, dang, me] of ds) {
      const n = co.get(id);
      if (!n) {
        co.set(id, C.thu(g, nv, me, dang));
        continue;
      }
      if (n.goc !== g) C.datCho(n, g);
      if (JSON.stringify(n.nguoi.nv) !== JSON.stringify(nv)) {
        n.nguoi.mac(nv);
        C.lam(n, 'gat', 0.2);
      }
      if (n.dang !== dang) {
        n.dang = dang;
        if (dang === 'hoc') C.lam(n, 'bat', 0.35);
      }
    }
  }, [C, khoa]);

  const coNguoi = ngoi.length > 0;
  useEffect(() => {
    if (!C || !coNguoi) return;
    let bo = false;
    // dịch xong chương trình vẽ rồi mới hiện, kẻo khựng ngay lúc bước vào
    void C.san().catch(() => undefined).then(() => !bo && setSan(true));
    return () => {
      bo = true;
    };
  }, [C, coNguoi]);
  useEffect(() => {
    if (!san) return;
    if (dangVao()) vaoXong();
  }, [san]);

  useEffect(() => {
    if (C) C.T.gio = GIO[canh];
  }, [C, canh]);

  /* bàn mình hay cả phòng */
  const doiLuc = useRef(0);
  const gocCu = useRef<boolean | null>(null);
  useEffect(() => {
    if (!C) return;
    doiLuc.current = performance.now();
    const doi = () => {
      const toi = C.NHOM.find((n) => n.toi);
      C.T.nhin = taiBan ? 'cua' : 'thap';
      if (toi) C.vaoGoc(toi, taiBan);
    };
    const dau = gocCu.current === null;
    if (gocCu.current === taiBan) return;
    gocCu.current = taiBan;
    if (dau) return doi();
    if (giam.current) return doi();
    setMo(true);
    const hen = window.setTimeout(() => {
      doi();
      setMo(false);
    }, MO_MS);
    return () => window.clearTimeout(hen);
  }, [C, taiBan]);
  useEffect(() => () => void (gocCu.current = null), []);
  useEffect(() => void (doiLuc.current = performance.now()), [khoa]);

  /* chừa đúng chỗ cụm nút và đầu trang đang chiếm, cảnh nằm trong phần còn trống */
  useEffect(() => {
    const cha = khung.current?.parentElement;
    if (!C || !cha) return;
    const [dau, day] = [cha.querySelector<HTMLElement>('.phg-dau'), cha.querySelector<HTMLElement>('.phg-dk')];
    const do_ = () => {
      C.T.o = { tren: (dau?.offsetHeight ?? 60) * 0.7, duoi: (day?.offsetHeight ?? 90) + 8, trai: 0, phai: 0 };
    };
    do_();
    const ro = new ResizeObserver(do_);
    for (const e of [dau, day]) if (e) ro.observe(e);
    return () => ro.disconnect();
  }, [C]);

  /* cử động theo chuyện trong phòng */
  const vayCu = useRef<ReadonlySet<string>>(KHONG_AI);
  const khoaVay = [...vay].sort().join();
  useEffect(() => {
    if (!C || !san) return;
    let i = 0;
    for (const id of vay) {
      const n = nguoi.current.get(id);
      if (n && !vayCu.current.has(id)) C.lam(n, 'chao', 0.25 * i++);
    }
    vayCu.current = new Set(vay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [C, san, khoaVay]);
  useEffect(() => {
    if (!C) return;
    for (const id of mung ?? []) {
      const n = nguoi.current.get(id);
      if (!n) continue;
      C.lam(n, 'vuon', 0.3);
      if (n.toi) C.ketPhien();
    }
  }, [C, mung]);
  const bayCu = useRef(bay);
  const cho = useRef({ taiBan });
  cho.current = { taiBan };
  useEffect(() => {
    if (!bay || bay === bayCu.current) return;
    bayCu.current = bay;
    const den = nguoi.current.get(bay.den);
    const tu = bay.tu ? nguoi.current.get(bay.tu) : undefined;
    if (!C || !den) return;
    const toiNoi = () => C.lam(den, 'gat');
    if (cho.current.taiBan || !oBay.current) return toiNoi();
    const { W, HH: H } = C.T;
    const dich = C.dauNguoi(den.goc);
    const nguon = tu ? C.dauNguoi(tu.goc) : ([dich[0] < W / 2 ? W + 30 : -30, dich[1] - 90] as const);
    void bayGiay(oBay.current, nguon, dich, { W, H, s: 0.5, doc: false, x: 0, y: 0, cach: 0 }, bay.chu, toiNoi);
  }, [C, bay]);

  /* vòng vẽ: nhãn tên bám theo ghế, máy chậm thì tự nhẹ dần rồi mới bỏ cuộc */
  const nghiVe = useRef(false);
  nghiVe.current = hopMo;
  useEffect(() => {
    if (!C || !san) return;
    let id = 0;
    let truoc = performance.now();
    let t = 20;
    let muc = 0;
    let tb = 0;
    let dem = 0;
    const vong = (luc: number) => {
      id = requestAnimationFrame(vong);
      const cach = luc - truoc;
      const cham = muc > 0 || luc - doiLuc.current > LANG_MS;
      if (cach < (cham ? 1000 / 30 : 0) - 2) return;
      truoc = luc;
      if (nghiVe.current || document.hidden || cach > 400) return;
      // trung bình khung hình so với nhịp đang đặt; đổi nhịp thì đo lại từ đầu
      tb += (cach - tb) * (dem < 20 ? 0.2 : 0.03);
      if (++dem > 120) {
        const qua = muc === 0 ? (cham ? 45 : 21) : muc === 1 ? 45 : 62;
        if (tb > qua) {
          dem = 0;
          if (++muc === 2) C.haNet(0.7);
          if (muc > 2) return hong.current();
        }
      }
      const dt = Math.min(0.05, cach / 1000);
      if (!giam.current) t += dt;
      C.buoc(giam.current ? 1 : dt, t);
      C.ve();
      // từ bàn gần tới bàn xa: màn thấp thì đẩy nhãn phía sau lên, không để đè nhau
      const tran = [Infinity, Infinity];
      for (const e of [...nhan.current.values()].sort((a, b) => Number(a.dataset.ghe) - Number(b.dataset.ghe))) {
        const g = Number(e.dataset.ghe);
        const phai = g % 2 === 1;
        const [x, y0] = C.choTen(g);
        const [w, h] = [e.offsetWidth, e.offsetHeight];
        const y = Math.min(y0, tran[g % 2]! - h / 2 - 2);
        tran[g % 2] = y - h / 2;
        const X = phai ? Math.min(x, C.T.W - w - 8) : Math.max(x - w, 8);
        e.style.transform = `translate(${X.toFixed(1)}px,${y.toFixed(1)}px) translateY(-50%)`;
      }
    };
    id = requestAnimationFrame(vong);
    return () => cancelAnimationFrame(id);
  }, [C, san]);

  const giuNhan = (id: string) => (e: HTMLElement | null) => {
    if (e) nhan.current.set(id, e);
    else nhan.current.delete(id);
  };
  /** Chạm thẳng vào nhân vật cũng như chạm tên. */
  const cham = (x: number, y: number) => {
    if (!C || taiBan || !khung.current) return;
    const r = khung.current.getBoundingClientRect();
    let gan: string | null = null;
    let d = 50;
    for (const [id, n] of nguoi.current) {
      const [a, b] = C.dauNguoi(n.goc);
      const k = Math.hypot(a - (x - r.left), b - (y - r.top));
      if (k < d) [d, gan] = [k, id];
    }
    if (gan) bam(gan);
  };
  const bam = (id: string) => {
    if (nguoi.current.get(id)?.toi && !doiDuoc) return;
    onNguoi?.(id);
  };

  return (
    <div ref={khung} className={`phg-canh tv${taiBan ? ' ngoi' : ''}${san ? ' san' : ''}`}>
      <div ref={oVe} className="tv-ve" aria-hidden="true" onClick={(e) => cham(e.clientX, e.clientY)} />
      <div className="phg-bong" aria-hidden="true" />
      <div className={`tv-mo${mo ? ' co' : ''}`} aria-hidden="true" />
      {!san && coNguoi && (
        <p className="tv-tai" role="status">
          Đang mở thư viện…
        </p>
      )}
      <div className="phg-ten" inert={taiBan || !san}>
        {ngoi.map(({ m, g }) => {
          const chu = m.me && chuToi ? chuToi : chuTrangThai(m, now);
          return (
            <button key={m.id} ref={giuNhan(m.id)} data-ghe={g} type="button" className={`tv-ng${m.me ? ' toi' : ''}`} aria-label={`${m.me ? 'Bạn' : m.name}, ${chu}`} onClick={() => bam(m.id)}>
              <b>{m.me ? 'Bạn' : tenGon(m.name, tenCa)}</b>
              <span>{chu}</span>
            </button>
          );
        })}
        {moi && (
          <button ref={giuNhan('+')} data-ghe={GHE_TOI - 1} type="button" className="tv-ng moi" onClick={onMoi}>
            <Icon name="plus" />
            <b>Mời bạn</b>
          </button>
        )}
      </div>
      <div ref={oBay} className="phg-bay" aria-hidden="true" />
    </div>
  );
}
