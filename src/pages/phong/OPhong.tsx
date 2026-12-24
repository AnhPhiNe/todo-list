import { useEffect, useRef } from 'react';
import type { Canh } from '../../lib/canh';
import { ghiNhanVat, type NhanVat } from '../../lib/nhanVat';
import { PHONG_TOI_DA, type KhuonMat } from '../../lib/phong';
import { veNhanVat } from './AnhNhanVat';
import { GHE_NGANG } from './boCuc';
import { BUOI } from './CanhPhong';
import { giuaGhe, MEP_BAN } from './canhGL';
import { CO_NV, catBan } from './nhanVatGL';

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

interface Ngoi { g: number; hoc: boolean; dang: 'doc' | 'lim' | 'vay'; nv: NhanVat }
/** Ghế giữa để dành cho mình; phòng đủ người thì ai cũng có ghế. */
const choNgoi = (nguoi: KhuonMat[], toi: NhanVat | null): Ngoi[] => {
  const day = nguoi.length >= PHONG_TOI_DA;
  const ds = nguoi.slice(0, PHONG_TOI_DA).map((n, i): Ngoi => ({ g: GHE_NGANG[day ? i : i + 1]!, hoc: n.hoc, dang: n.hoc ? 'doc' : 'lim', nv: n.nv }));
  return toi && !day ? [...ds, { g: GHE_NGANG[0]!, hoc: true, dang: 'vay', nv: toi }] : ds;
};

/** Ô cửa nhìn vào một phòng: ai đang học thì đèn sáng, ghế trống là chỗ còn lại. `toi` là mình ngồi thử vào ghế giữa. */
export function OPhong({ nguoi, canh, toi = null }: { nguoi: KhuonMat[]; canh: Canh; toi?: NhanVat | null }) {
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
      const s = Math.max(W / 1400, H / 620);
      if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) {
        cv.width = Math.round(W * d);
        cv.height = Math.round(H * d);
      }
      nhap ??= document.createElement('canvas');
      nhap.width = cv.width;
      nhap.height = cv.height;
      const y = nhap.getContext('2d')!;
      for (const c of [x, y]) c.setTransform(d * s, 0, 0, d * s, d * (W / 2 - 847 * s), d * (H - 712 * s));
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
