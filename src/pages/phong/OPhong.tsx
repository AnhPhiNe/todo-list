import { useEffect, useRef } from 'react';
import type { Canh } from '../../lib/canh';
import { ghiNhanVat, type NhanVat } from '../../lib/nhanVat';
import { PHONG_TOI_DA, type KhuonMat } from '../../lib/phong';
import { veNhanVat } from './AnhNhanVat';
import { GHE_NGANG, choNgoi as choTrongPhong, type BoCuc } from './boCuc';
import { BUOI } from './CanhPhong';
import { giuaGhe, MEP_BAN } from './canhGL';
import { nhoVe, trongCua } from './moCua';
import { CO_NV, catBan } from './nhanVatGL';
import { OPhong3D } from './thuvien/HinhNho';
import { useCoBa } from './thuvien/kho';

/* Ảnh căn phòng thu nhỏ, dùng chung cho mọi ô cửa. */
const RONG = 1200;
const kho = new Map<string, Promise<ImageBitmap>>();
const anh = (url: string): Promise<ImageBitmap> => {
  let p = kho.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(url))))
      .then((b) => createImageBitmap(b, { resizeWidth: RONG, resizeQuality: 'high' }));
    kho.set(url, p);
    p.catch(() => kho.delete(url));
  }
  return p;
};
let nhap: HTMLCanvasElement | undefined;

interface Ngoi { toi?: boolean; g: number; hoc: boolean; dang: 'doc' | 'lim' | 'vay'; nv: NhanVat }
/** Ghế giữa để dành cho mình; phòng đủ người thì ai cũng có ghế. */
const choNgoi = (nguoi: KhuonMat[], toi: NhanVat | null): Ngoi[] => {
  const day = nguoi.length >= PHONG_TOI_DA;
  const ds = nguoi.slice(0, PHONG_TOI_DA).map((n, i): Ngoi => ({ g: GHE_NGANG[day ? i : i + 1]!, hoc: n.hoc, dang: n.hoc ? 'doc' : 'lim', nv: n.nv }));
  return toi && !day ? [...ds, { toi: true, g: GHE_NGANG[0]!, hoc: true, dang: 'vay', nv: toi }] : ds;
};

/** Ô cửa nhìn vào một phòng: ai đang học thì đèn sáng, ghế trống là chỗ còn lại. `toi` là mình ngồi thử vào ghế giữa. */
export function OPhong({ son, toi = null, ...p }: { nguoi: KhuonMat[]; canh: Canh; son: string; toi?: NhanVat | null }) {
  return useCoBa() ? <OPhong3D {...p} son={son} toi={toi} /> : <OPhongCu {...p} toi={toi} />;
}

function OPhongCu({ nguoi, canh, toi }: { nguoi: KhuonMat[]; canh: Canh; toi: NhanVat | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const buoi = BUOI[canh];
  const ngoi = choNgoi(nguoi, toi);
  const khoa = ngoi.map((n) => `${n.g}${n.dang}${ghiNhanVat(n.nv)}`).join('|');
  const moi = useRef(ngoi);
  moi.current = ngoi;
  useEffect(() => {
    const cv = ref.current;
    const x = cv?.getContext('2d');
    if (!cv || !x || typeof IntersectionObserver !== 'function' || typeof createImageBitmap !== 'function') return;
    const ds = moi.current;
    const hinh = new Map<number, HTMLCanvasElement>();
    const thoi: ((() => void) | undefined)[] = [];
    let bo = false;
    let nen: ImageBitmap[] | null = null;
    let hen = 0;
    let khung = 0;
    let cho = true;
    const ve = () => {
      khung = 0;
      const [W, H] = [cv.clientWidth, cv.clientHeight];
      if (bo || !nen || !W || !H) return;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const c0 = trongCua(W, H);
      if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) {
        cv.width = Math.round(W * d);
        cv.height = Math.round(H * d);
      }
      nhap ??= document.createElement('canvas');
      nhap.width = cv.width;
      nhap.height = cv.height;
      const y = nhap.getContext('2d')!;
      for (const c of [x, y]) c.setTransform(d * c0.s, 0, 0, d * c0.s, d * c0.x, d * c0.y);
      const [ho, phong, ban, ...den] = nen as [ImageBitmap, ImageBitmap, ImageBitmap, ...ImageBitmap[]];
      x.drawImage(ho, 230, -89, 1408, 881);
      x.drawImage(phong, 0, 0, 1600, 1000);
      x.globalCompositeOperation = 'screen';
      for (const b of den) x.drawImage(b, 0, 0, 1600, 1000);
      x.globalCompositeOperation = 'source-over';
      ds.forEach((n, i) => {
        const h = hinh.get(i);
        if (h) x.drawImage(h, giuaGhe(n.g) - CO_NV / 2, MEP_BAN - catBan(n.dang) * CO_NV, CO_NV, CO_NV);
      });
      // cùng ánh đèn đó trên mặt bàn, cắt theo hình bàn
      y.drawImage(ban, 0, 540, 1600, 460);
      y.globalCompositeOperation = 'screen';
      for (const b of den) y.drawImage(b, 0, 0, 1600, 1000);
      y.globalCompositeOperation = 'destination-in';
      y.drawImage(ban, 0, 540, 1600, 460);
      x.save();
      x.resetTransform();
      x.drawImage(nhap, 0, 0);
      x.restore();
      cv.classList.add('co');
    };
    /** Cả căn phòng xếp ghế đúng như lúc đã vào (điện thoại có hai hàng bàn). Mình chưa ngồi, vào tới nơi mới ngồi xuống. */
    const veToan = (b: BoCuc): HTMLCanvasElement | null => {
      if (!nen || !cv.classList.contains('co')) return null;
      const tam = () => {
        const e = document.createElement('canvas');
        const w = Math.min(1600, Math.round(1600 * b.s * Math.min(window.devicePixelRatio || 1, 2)));
        e.width = w;
        e.height = Math.round((w * (1000 + b.cach)) / 1600);
        const k = e.getContext('2d')!;
        k.scale(w / 1600, w / 1600);
        return [e, k] as const;
      };
      const [ho, phong, ban] = nen as [ImageBitmap, ImageBitmap, ImageBitmap];
      const den = new Map(ds.filter((n) => n.hoc).map((n, i) => [n.g, nen![3 + i]!]));
      const [e, k] = tam();
      const [e2, k2] = tam();
      const cho = ds.flatMap((n, i) => (n.toi || !hinh.has(i) ? [] : [{ n, i }])).map(({ n, i }, thu) => ({ n, i, ...choTrongPhong(b, thu + 1) }));
      k.drawImage(ho, 230, -89, 1408, 881);
      k.drawImage(phong, 0, 0, 1600, 1000);
      for (const h of b.cach ? [0, 1] : [0]) {
        const y = h * b.cach;
        // đèn ở ghế này có thể khác ghế trong ô cửa: dời ánh đèn sang đúng ghế
        const sang = (x: CanvasRenderingContext2D) => {
          x.globalCompositeOperation = 'screen';
          for (const c of cho) if (c.h === h && c.n.hoc && den.has(c.n.g)) x.drawImage(den.get(c.n.g)!, giuaGhe(c.g) - giuaGhe(c.n.g), y, 1600, 1000);
        };
        if (!h) sang(k);
        k.globalCompositeOperation = 'source-over';
        for (const c of cho) if (c.h === h) k.drawImage(hinh.get(c.i)!, giuaGhe(c.g) - CO_NV / 2, MEP_BAN + y - catBan(c.n.dang) * CO_NV, CO_NV, CO_NV);
        k2.globalCompositeOperation = 'copy';
        k2.drawImage(ban, 0, 540 + y, 1600, 460);
        sang(k2);
        k2.globalCompositeOperation = 'destination-in';
        k2.drawImage(ban, 0, 540 + y, 1600, 460);
        k.save();
        k.resetTransform();
        k.drawImage(e2, 0, 0);
        k.restore();
      }
      return e;
    };
    nhoVe(cv, veToan);
    // đợi đủ người rồi vẽ một lần; người nào tải chậm thì vẽ thêm sau
    const goi = () => {
      if (hinh.size === ds.length) cho = false;
      if (!cho && !khung) khung = requestAnimationFrame(ve);
    };
    const mo = () => {
      hen = window.setTimeout(() => { cho = false; goi(); }, 1200);
      void Promise.all([`/canh/${canh}-1600.webp`, `/phong/rong-${buoi}.webp`, `/phong/ban-${buoi}.webp`, ...ds.filter((n) => n.hoc).map((n) => `/phong/rong-den${n.g}.webp`)].map(anh)).then((v) => {
        nen = v;
        goi();
      }, () => undefined);
      ds.forEach((n, i) =>
        thoi.push(
          veNhanVat(n.nv, n.dang, buoi, n.hoc ? 0.62 : 0, (c) => {
            const h = document.createElement('canvas');
            h.width = h.height = c.width;
            h.getContext('2d')?.drawImage(c, 0, 0);
            hinh.set(i, h);
            goi();
          }),
        ),
      );
    };
    const io = new IntersectionObserver((e) => {
      if (!e.some((v) => v.isIntersecting)) return;
      io.disconnect();
      mo();
    }, { rootMargin: '240px' });
    io.observe(cv);
    const ro = new ResizeObserver(() => goi());
    ro.observe(cv);
    return () => {
      bo = true;
      io.disconnect();
      ro.disconnect();
      window.clearTimeout(hen);
      cancelAnimationFrame(khung);
      thoi.forEach((f) => f?.());
    };
  }, [khoa, canh, buoi]);
  return <canvas ref={ref} aria-hidden="true" />;
}
