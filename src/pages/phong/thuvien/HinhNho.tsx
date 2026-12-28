import { useEffect, useRef, useState } from 'react';
import type { Canh } from '../../../lib/canh';
import { ghiNhanVat, type NhanVat } from '../../../lib/nhanVat';
import { PHONG_TOI_DA, type KhuonMat } from '../../../lib/phong';
import { dangVao, nhoToan } from '../moCua';
import type { Ngoi, ThuVien } from './canh';
import { GHE_TOI, giuGhe } from './ghe';
import { GIO, muon, xepHang } from './kho';

const netMay = () => Math.min(window.devicePixelRatio || 1, 2);

/** Mặt nhân vật trong ô tròn. */
export function Mat3D({ nv, ca = false }: { nv: NhanVat; ca?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const khoa = ghiNhanVat(nv);
  const moi = useRef(nv);
  moi.current = nv;
  useEffect(() => {
    let bo = false;
    const tra = muon((c) => xepHang(c, () => !bo && ref.current && c.chanDung(ref.current, moi.current, ca)));
    return () => {
      bo = true;
      tra();
    };
  }, [khoa, ca]);
  return <canvas ref={ref} width={192} height={192} className="ba" aria-hidden="true" />;
}

export interface San3DProps {
  /** người đang ngồi trong phòng; không có thì lấy mình */
  id?: string;
  /** không có thì chỉ là chiếc ghế trống */
  nv?: NhanVat;
  vay?: boolean;
  /** xem trước cảnh vào buổi khác */
  canh: Canh;
  xemTruoc?: boolean;
}
/** Khung cảnh nhỏ ở đầu hộp: nhìn vào đúng chiếc ghế trong thư viện, nhân vật vẫn cử động. */
export function San3D({ id, nv, vay, canh, xemTruoc }: San3DProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [san, setSan] = useState(false);
  const p = useRef({ id, nv, canh, xemTruoc });
  p.current = { id, nv, canh, xemTruoc };
  const vayDau = useRef(vay);
  useEffect(() => {
    let khung = 0;
    let rieng: Ngoi | null = null;
    let c: ThuVien | null = null;
    const tra = muon((x) => {
      c = x;
      let truoc = 0;
      let dau = true;
      const vong = (luc: number) => {
        khung = requestAnimationFrame(vong);
        const e = ref.current;
        if (!e || luc - truoc < 40 || document.hidden) return;
        const [w, h] = [Math.round(e.clientWidth * netMay()), Math.round(e.clientHeight * netMay())];
        if (!w || !h) return;
        if (e.width !== w || e.height !== h) [e.width, e.height] = [w, h];
        const { id, nv, canh, xemTruoc } = p.current;
        const trongPhong = x.cv.isConnected;
        let n = id ? x.NHOM.find((k) => k.id === id) : x.NHOM.find((k) => k.toi);
        const trong = [0, 3, 2, 5, 4, 7, 6].find((g) => !x.NHOM.some((k) => k.goc === g)) ?? 0;
        if (nv && !n) {
          rieng ??= Object.assign(x.thu(trong, nv, false, 'cho'), { an: true });
          n = rieng;
        }
        if (dau) {
          dau = false;
          if (n && vayDau.current) x.lam(n, 'chao', 0.5);
        }
        const dt = Math.min(0.06, (luc - truoc) / 1000);
        truoc = luc;
        x.T.t += dt;
        x.buoc(dt, x.T.t);
        if (x.chupGhe(e, nv && n ? n.goc : trong, !trongPhong || xemTruoc ? GIO[canh] : null)) setSan(true);
        x.ve();
      };
      khung = requestAnimationFrame(vong);
    });
    return () => {
      cancelAnimationFrame(khung);
      if (rieng) c?.bo(rieng);
      tra();
    };
  }, []);
  return <canvas ref={ref} className={`tv-san${san ? ' co' : ''}`} aria-hidden="true" />;
}

/** Ô cửa nhìn vào một phòng: ai đang học thì đèn sáng, ghế trống là chỗ còn lại. `toi` là mình ngồi thử. */
export function OPhong3D({ nguoi, canh, son, toi }: { nguoi: KhuonMat[]; canh: Canh; son: string; toi: NhanVat | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ghe = giuGhe(new Map(), nguoi.slice(0, PHONG_TOI_DA).map((_, i) => ({ id: String(i) })));
  const ds = nguoi.slice(0, PHONG_TOI_DA).flatMap((n, i) => (ghe.has(String(i)) ? [{ g: ghe.get(String(i))!, nv: n.nv, dang: n.hoc ? ('hoc' as const) : ('cho' as const), toi: false }] : []));
  if (toi && nguoi.length < PHONG_TOI_DA) ds.push({ g: GHE_TOI, nv: toi, dang: 'hoc', toi: true });
  const khoa = JSON.stringify(ds);
  const moi = useRef({ canh, son });
  moi.current = { canh, son };
  const ve = useRef<(k: string) => void>(() => undefined);
  const cho = useRef(khoa);
  cho.current = khoa;
  useEffect(() => {
    const cv = ref.current;
    if (!cv || typeof IntersectionObserver !== 'function') return;
    const co = new Map<string, Ngoi>();
    let c: ThuVien | null = null;
    let tra: (() => void) | undefined;
    let bo = false;
    let ngoi: Ngoi[] = [];
    /* phòng sống: chụp xong thì vẽ tiếp 30 khung mỗi giây; khuất màn, có hộp che hay đang bước vào phòng thì nghỉ, máy không kịp thì đứng yên ở khung cuối */
    let khung = 0;
    let truoc = 0;
    let t = 0;
    let tb = 33;
    let dem = 0;
    let thay = true;
    const dungYen = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const vong = (luc: number) => {
      khung = requestAnimationFrame(vong);
      const cach = luc - truoc;
      if (cach < 31) return;
      truoc = luc;
      if (!c || c.T.bo || !thay || cach > 400 || dangVao() || document.querySelector('[role=dialog]')) return;
      tb += (cach - tb) * 0.05;
      if (++dem > 90 && tb > 58) return cancelAnimationFrame(khung);
      const dt = Math.min(0.05, cach / 1000);
      t += dt;
      c.vePhong(cv, ngoi, dt, t);
    };
    const xem = new IntersectionObserver((e) => (thay = e.at(-1)!.isIntersecting));
    xem.observe(cv);
    ve.current = (k) => {
      const x = c;
      if (!x) return;
      const can = JSON.parse(k) as typeof ds;
      const khoaCua = (d: (typeof can)[number]) => `${d.g}|${ghiNhanVat(d.nv)}`;
      // mỗi người một việc, chụp là việc cuối
      for (const d of can)
        if (!co.has(khoaCua(d))) xepHang(x, () => !bo && !co.has(khoaCua(d)) && co.set(khoaCua(d), x.soan(d.g, d.nv, d.toi, d.dang)));
      xepHang(x, () => {
        if (bo || cho.current !== k) return;
        ngoi = can.map((d) => Object.assign(co.get(khoaCua(d))!, { dang: d.dang }));
        const [w, h] = [Math.round(cv.clientWidth * netMay()), Math.round(cv.clientHeight * netMay())];
        if (!w || !h) return;
        if (cv.width !== w || cv.height !== h) [cv.width, cv.height] = [w, h];
        if (x.chupPhong(cv, ngoi, GIO[moi.current.canh], moi.current.son)) {
          cv.classList.add('co');
          if (!khung && !dungYen) khung = requestAnimationFrame(vong);
          // đang cử động mà đổi người hay đổi cỡ thì vẽ đè ngay đúng dáng đang có, kẻo giật về hình đầu
          else if (t) x.vePhong(cv, ngoi, 0, t);
        }
        for (const [kn, n] of co)
          if (!ngoi.includes(n) && !n.toi) {
            x.bo(n);
            co.delete(kn);
          }
      });
    };
    // hình cả phòng để bước vào: đúng ghế, đúng chỗ đứng của camera; mình vào tới nơi mới ngồi xuống
    nhoToan(cv, () => {
      if (!c || !cv.classList.contains('co')) return null;
      const [W, H] = [window.innerWidth, window.innerHeight];
      const doc = W < 900 && W < H * 1.05;
      const e = document.createElement('canvas');
      const d = Math.min(netMay(), doc ? 1.5 : 1);
      [e.width, e.height] = [Math.round(W * d), Math.round(H * d)];
      return c.chupPhong(e, ngoi.filter((n) => !n.toi), GIO[moi.current.canh], moi.current.son, { W, H, o: { tren: doc ? 75 : 60, duoi: doc ? 262 : 130, trai: 0, phai: 0 } }) ? e : null;
    });
    const io = new IntersectionObserver((e) => {
      if (!e.some((v) => v.isIntersecting)) return;
      io.disconnect();
      tra = muon((x) => {
        c = x;
        ve.current(cho.current);
      }, () => location.reload());
    }, { rootMargin: '240px' });
    io.observe(cv);
    let hen = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(hen);
      hen = window.setTimeout(() => ve.current(cho.current), 120);
    });
    ro.observe(cv);
    return () => {
      bo = true;
      cancelAnimationFrame(khung);
      xem.disconnect();
      window.clearTimeout(hen);
      io.disconnect();
      ro.disconnect();
      if (c && !c.T.bo) for (const n of co.values()) c.bo(n);
      tra?.();
    };
  }, []);
  useEffect(() => ve.current(khoa), [khoa, canh, son]);
  return <canvas ref={ref} aria-hidden="true" />;
}
