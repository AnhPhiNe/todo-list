import { AO, CO, KINH, LONG, MU, VAI, type NhanVat } from '../../lib/nhanVat';
import bang from './hinh.json';

/**
 * Vẽ nhân vật phòng học bằng card hình: thân và từng món đồ là các lớp ảnh chồng lên nhau, nhuộm màu ngay lúc vẽ.
 * Mỗi món có hai tấm ghép: "0" là bảy dáng chính (luôn tải), "1" là các bước trung gian (chỉ tải khi sắp cử động).
 * Ảnh do scripts/phong-nhan-vat.py đóng gói.
 */
/** `lim`: ngồi thẳng, nhắm mắt lim dim, dành cho người chưa học (thấy rõ mặt và đồ hơn gục xuống bàn) */
export type Dang = 'dung' | 'doc' | 'nghi' | 'lim' | 'vay';
/** Hình của một dáng khi đã yên vị. */
export const khungCua = (d: Dang): string => (d === 'lim' ? 'dung0' : d);
/** Cỡ một nhân vật trong cảnh 1600x1000 */
export const CO_NV = 236;

type O = [x: number, y: number, w: number, h: number, dx: number, dy: number];
type TamGhep = [W: number, H: number, nhuom: number, o: (O | 0)[]];
const DANG = bang.dang as [string[], string[]];
const HINH = bang.hinh as unknown as Record<string, Record<string, [TamGhep | 0, TamGhep | 0]>>;
const CHO = new Map<string, readonly [0 | 1, number]>();
DANG.forEach((ds, phan) => ds.forEach((d, i) => CHO.set(d, [phan as 0 | 1, i])));
export const phanCua = (khung: string): 0 | 1 => CHO.get(khung)?.[0] ?? 0;

/* cử động */
const NHIP: Record<string, number> = { doc: 4, nghi: 4, vay: 4, den: 4 };
const CAT: Record<string, number> = { nghi: 0.77 };
const GOC_CAT = 0.735;
const tach = (k: string): [string, number] => {
  const g = k.replace(/\d+$/, '');
  const s = k.slice(g.length);
  return [g, s === '' || s === '0' ? (NHIP[g] ?? 0) : Number(s)];
};
/** Mép bàn cắt nhân vật ở đâu (tỉ lệ chiều cao): ngả ra nghỉ thì người thấp xuống. */
export function catBan(khung: string): number {
  // nhận cả tên dáng ("lim") lẫn tên khung hình ("dung0")
  const [g, n] = tach(khungCua(khung as Dang));
  const u = g === 'dung' ? 0 : n / NHIP[g]!;
  return GOC_CAT + ((CAT[g] ?? GOC_CAT) - GOC_CAT) * u * u * (3 - 2 * u);
}
const lui = (k: string): string[] => {
  const [g, n] = tach(k);
  if (g === 'dung') return k === 'dung' ? [] : ['dung'];
  return [...Array.from({ length: Math.max(0, n - 1) }, (_, i) => `${g}${n - 1 - i}`), 'dung'];
};
const tien = (g: string): string[] => (g === 'dung' ? [] : g === 'lim' ? ['dung0'] : [...Array.from({ length: NHIP[g]! - 1 }, (_, i) => `${g}${i + 1}`), g]);
export const BAT_DEN = '*';
/** Các bước từ dáng đang có tới dáng mới; vào học thì với tay bật đèn trước (dấu *). */
export function chuoiDang(tu: string, den: Dang, denSang: boolean): string[] {
  return [...lui(tu), ...(den === 'doc' && !denSang ? [...tien('den'), BAT_DEN, ...lui('den')] : []), ...tien(den)];
}
export const nhipKhung = (k: string): number => (k === BAT_DEN ? 170 : 46);

/* các lớp */
/** Mũ che tai nên thân có hình tai khác. Vịt không có tai: 1 là hình đã giấu chỏm lông trên đầu. */
const TAI: Record<string, number> = { ngu: 1, len: 1, noi: 1, la: 2 };
const CHOM: Record<string, number> = { ngu: 1, len: 1, noi: 1, la: 1, tai: 1, quyt: 1 };
/** Từ dưới lên: thân, áo, đồ cổ, kính, mũ. */
export function lopCua(n: NhanVat): string[] {
  const mon = [['ao', n.ao], ['co', n.co], ['kinh', n.kinh], ['mu', n.doi]].filter((x) => x[1] !== 'khong').map((x) => x.join('.'));
  return [`than${(n.loai === 'vit' ? CHOM : TAI)[n.doi] ?? 0}`, ...mon].filter((m) => HINH[n.loai]?.[m]);
}
const duong = (loai: string, mon: string, phan: number, lop: string) => `/phong/nv2/${loai}/${mon}-${phan}${lop}.webp`;
interface LopVe { t: TamGhep; url: string[] }
/** Mỗi khung hình hỏi lại cho từng người, nên nhớ theo bộ đồ (bộ đồ không bao giờ bị sửa tại chỗ). */
const NHO = new WeakMap<NhanVat, [LopVe[], LopVe[]]>();
function lopVe(n: NhanVat, phan: 0 | 1): LopVe[] {
  let x = NHO.get(n);
  if (!x) {
    const mot = (p: 0 | 1) =>
      lopCua(n).flatMap((m) => {
        const t = HINH[n.loai]![m]![p];
        return t ? [{ t, url: ['a', 'd', ...(t[2] ? ['m'] : [])].map((l) => duong(n.loai, m, p, l)) }] : [];
      });
    x = [mot(0), mot(1)];
    NHO.set(n, x);
  }
  return x[phan];
}
/** Các ảnh cần có để vẽ bộ này ở phần `phan`. */
export const anhCua = (n: NhanVat, phan: 0 | 1): string[] => lopVe(n, phan).flatMap((l) => l.url);
/** Mọi món có ảnh, để kiểm bảng ảnh khớp với danh sách đồ. */
export const thieuHinh = (): string[] =>
  Object.keys(HINH).flatMap((loai) =>
    [['ao', AO], ['co', CO], ['kinh', KINH], ['mu', MU]].flatMap(([k, o]) => Object.keys(o as object).filter((v) => v !== 'khong' && !HINH[loai]![`${k as string}.${v}`]).map((v) => `${loai}:${k as string}.${v}`)),
  );

/* card hình */
const VS = `#version 300 es
in vec2 p;out vec2 v;uniform vec4 o,uv,khung,co;uniform vec2 goc,tam,man;uniform float phong;
void main(){v=uv.xy+p*uv.zw;
  const vec2 T=vec2(.5,.72);vec2 l=((o.xy+p*o.zw)/320.-T)*co.xy;float s=sin(co.z),c=cos(co.z);
  l=vec2(l.x*c-l.y*s,l.x*s+l.y*c)+T;
  vec2 z=((goc+l*${CO_NV}.+vec2(0.,co.w))/vec2(1600.,1000.)-tam)*phong+tam,q=khung.xy+z*khung.zw;
  gl_Position=vec4(q.x/man.x*2.-1.,1.-q.y/man.y*2.,0.,1.);}`;
const FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D a,d,m;uniform vec3 s,n0,n1,n2;uniform float den,mo,nhuom;
void main(){vec4 A=texture(a,v);vec3 c=A.rgb*s+texture(d,v).rgb*den*A.a;
  if(nhuom>.5){vec3 M=max(texture(m,v).rgb-.012,0.);c*=(1.-M.r*(1.-n0))*(1.-M.g*(1.-n1))*(1.-M.b*(1.-n2));}
  o=vec4(min(c,vec3(A.a)),A.a)*mo;}`;

export interface CachVe {
  khung: string;
  /** góc trên trái trong cảnh 1600x1000 */
  goc: readonly [number, number];
  /** chỗ đặt cảnh trên màn, px */
  o: { left: number; top: number; width: number; height: number };
  tam: readonly [number, number];
  phong: number;
  man: readonly [number, number];
  /** sáng của căn phòng */
  sang: readonly [number, number, number];
  /** sáng của đèn, 0 đến 1 */
  den: number;
  mo?: number;
  /** co ngang, co dọc, nghiêng, nhích xuống */
  co?: readonly [number, number, number, number];
}
export interface BoVeNhanVat {
  /** Người gọi đã bật blend ONE, ONE_MINUS_SRC_ALPHA. Trả về false nếu còn thiếu ảnh. */
  ve(n: NhanVat, c: CachVe): boolean;
}

/** Đưa mã cho card hình dịch, chưa hỏi kết quả (hỏi ngay thì trang đứng lại chờ). */
export function giaoMa(gl: WebGL2RenderingContext, vs: string, fs: string, vao: string) {
  const P = gl.createProgram();
  for (const [loai, m] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(loai)!;
    gl.shaderSource(s, m);
    gl.compileShader(s);
    gl.attachShader(P, s);
  }
  gl.bindAttribLocation(P, 0, vao);
  gl.linkProgram(P);
  return P;
}
/** Mã vẽ nhân vật, để dịch trước. */
export const giaoMaNhanVat = (gl: WebGL2RenderingContext) => giaoMa(gl, VS, FS, 'p');

export function dichMa(gl: WebGL2RenderingContext, vs: string, fs: string, vao: string) {
  const P = giaoMa(gl, vs, fs, vao);
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) return null;
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (let i = 0; i < (gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS) as number); i++) {
    const n = gl.getActiveUniform(P, i)!.name;
    U[n] = gl.getUniformLocation(P, n);
  }
  return { P, U };
}

/** `lay` trả về ảnh đã nạp, hoặc null và tự tải. */
export function taoBoVe(gl: WebGL2RenderingContext, lay: (url: string) => WebGLTexture | null): BoVeNhanVat | null {
  const ma = dichMa(gl, VS, FS, 'p');
  if (!ma) return null;
  const { P, U } = ma;
  const v = gl.createVertexArray();
  gl.bindVertexArray(v);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(P);
  (['a', 'd', 'm'] as const).forEach((n, i) => gl.uniform1i(U[n]!, i));
  const mau = (u: string, m: readonly number[]) => gl.uniform3f(U[u]!, m[0]! / 255, m[1]! / 255, m[2]! / 255);
  return {
    ve(n, c) {
      const [phan, i] = CHO.get(c.khung)!;
      // tải hết rồi mới vẽ, kẻo áo hiện trước thân
      const lop = lopVe(n, phan);
      let du = true;
      for (const l of lop) for (const u of l.url) if (!lay(u)) du = false;
      if (!du) return false;
      gl.useProgram(P);
      gl.bindVertexArray(v);
      gl.uniform2f(U.goc!, c.goc[0], c.goc[1]);
      gl.uniform4f(U.khung!, c.o.left, c.o.top, c.o.width, c.o.height);
      gl.uniform2f(U.tam!, c.tam[0], c.tam[1]);
      gl.uniform2f(U.man!, c.man[0], c.man[1]);
      gl.uniform1f(U.phong!, c.phong);
      gl.uniform3f(U.s!, ...c.sang);
      gl.uniform1f(U.den!, c.den);
      gl.uniform1f(U.mo!, c.mo ?? 1);
      gl.uniform4f(U.co!, ...(c.co ?? [1, 1, 0, 0]));
      mau('n0', VAI[n.vai][1]);
      mau('n1', LONG[n.long][1]);
      mau('n2', VAI[n.mau][1]);
      for (const { t, url } of lop) {
        const o = t[3][i];
        if (!o) continue;
        for (let k = 0; k < url.length; k++) {
          gl.activeTexture(gl.TEXTURE0 + k);
          gl.bindTexture(gl.TEXTURE_2D, lay(url[k]!));
        }
        gl.uniform1f(U.nhuom!, t[2]);
        gl.uniform4f(U.o!, o[4], o[5], o[2], o[3]);
        gl.uniform4f(U.uv!, o[0] / t[0], o[1] / t[1], o[2] / t[0], o[3] / t[1]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      return true;
    },
  };
}

/** Nạp một ảnh vào card hình; `min` là có tạo các cỡ nhỏ dần (cho tranh lớn). */
export function napAnh(gl: WebGL2RenderingContext, b: ImageBitmap, min: boolean): WebGLTexture {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
  b.close();
  if (min) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
export const taiAnh = (url: string, priority: RequestPriority = 'auto'): Promise<ImageBitmap> =>
  fetch(url, { priority })
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(url))))
    .then((b) => createImageBitmap(b, { premultiplyAlpha: 'premultiply' }));

/** Sáng của căn phòng theo buổi; `hop` là trong ô chọn đồ và ảnh tròn. */
export const SANG = { ngay: [1.02, 0.96, 0.91], chieu: [1, 0.79, 0.68], dem: [0.58, 0.53, 0.62], mua: [0.72, 0.73, 0.78], hop: [1.22, 1.18, 1.14] } as const;
