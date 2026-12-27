import { useEffect, useRef } from 'react';
import { ghiNhanVat, type NhanVat } from '../../lib/nhanVat';
import { CO_NV, SANG, anhCua, khungCua, napAnh, taiAnh, taoBoVe, type BoVeNhanVat, type Dang } from './nhanVatGL';
import { Mat3D } from './thuvien/HinhNho';
import { useCoBa } from './thuvien/kho';

/* Mở một thẻ là hơn chục hình cùng cần vẽ: mỗi khung hình chỉ nạp ảnh hoặc vẽ vài hình cho khỏi khựng. */
const viec: (() => void)[] = [];
let chay = 0;
const lam = () => {
  const het = performance.now() + 5;
  do viec.shift()?.();
  while (viec.length && performance.now() < het);
  chay = viec.length ? requestAnimationFrame(lam) : 0;
};
const xepHang = (f: () => void) => {
  viec.push(f);
  chay ||= requestAnimationFrame(lam);
};

/* Một khung vẽ ẩn dùng chung cho mọi hình nhỏ: vẽ xong chép sang canvas của từng hình. */
const CO = 320;
interface Chung {
  cv: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  bo: BoVeNhanVat;
  tai: (url: string) => Promise<void>;
}
let chung: Chung | null | undefined;
function layChung(): Chung | null {
  if (chung && !chung.gl.isContextLost()) return chung;
  if (chung === null) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = CO;
  const gl = cv.getContext('webgl2', { alpha: true, antialias: false });
  const kho = new Map<string, { tex: WebGLTexture | null; cho: Promise<void> }>();
  const bo = gl && taoBoVe(gl, (u) => kho.get(u)?.tex ?? null);
  if (!gl || !bo) return (chung = null);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  chung = {
    cv,
    gl,
    bo,
    tai: (u) => {
      const co = kho.get(u);
      if (co) return co.cho;
      const o: { tex: WebGLTexture | null; cho: Promise<void> } = { tex: null, cho: Promise.resolve() };
      kho.set(u, o);
      o.cho = taiAnh(u).then(
        (b) => new Promise<void>((xong) => xepHang(() => { o.tex = napAnh(gl, b, false); xong(); })),
        () => void kho.delete(u),
      );
      return o.cho;
    },
  };
  return chung;
}

/** Vẽ một nhân vật rồi trao khung vẽ cho `nhan` chép đi. Trả về hàm thôi không vẽ nữa. */
export function veNhanVat(n: NhanVat, dang: Dang, sang: keyof typeof SANG, den: number, nhan: (cv: HTMLCanvasElement) => void): (() => void) | undefined {
  const c = layChung();
  if (!c) return;
  let bo = false;
  const ve = () => {
    if (bo) return;
    c.gl.viewport(0, 0, CO, CO);
    c.gl.clearColor(0, 0, 0, 0);
    c.gl.clear(c.gl.COLOR_BUFFER_BIT);
    if (c.bo.ve(n, { khung: khungCua(dang), goc: [0, 0], o: { left: 0, top: 0, width: 1600, height: 1000 }, tam: [0, 0], phong: 1, man: [CO_NV, CO_NV], sang: SANG[sang], den })) nhan(c.cv);
  };
  void Promise.all(anhCua(n, 0).map(c.tai)).then(() => !bo && xepHang(ve));
  return () => {
    bo = true;
  };
}

/** Hình một nhân vật đứng yên. Bộ mới chưa tải xong thì giữ hình cũ. */
export function AnhNhanVat({ nv, dang = 'dung', sang = 'hop', den = 0.12, className }: { nv: NhanVat; dang?: Dang; sang?: keyof typeof SANG; den?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const khoa = ghiNhanVat(nv);
  const cu = useRef(nv);
  if (ghiNhanVat(cu.current) !== khoa) cu.current = nv;
  const n = cu.current;
  useEffect(() => {
    return veNhanVat(n, dang, sang, den, (cv) => {
      const x = ref.current?.getContext('2d');
      x?.clearRect(0, 0, CO, CO);
      x?.drawImage(cv, 0, 0);
    });
  }, [n, dang, sang, den]);
  return <canvas ref={ref} width={CO} height={CO} className={className} aria-hidden="true" />;
}

/** Mặt nhân vật trong ô tròn; `ca`: thấy cả áo và khăn. */
export const MatNhanVat = ({ nv, co, ca }: { nv: NhanVat; co?: number; ca?: boolean }) => (
  <span className="phg-mnv" style={co ? { ['--c' as string]: `${co}px` } : undefined} aria-hidden="true">
    {useCoBa() ? <Mat3D nv={nv} ca={ca} /> : <AnhNhanVat nv={nv} />}
  </span>
);
