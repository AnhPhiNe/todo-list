import { ghiNhanVat, type NhanVat } from '../../lib/nhanVat';
import { BAT_DEN, SANG, anhCua, catBan, chuoiDang, dichMa, giaoMa, giaoMaNhanVat, khungCua, napAnh, nhipKhung, phanCua, taiAnh, taoBoVe, type Dang } from './nhanVatGL';

/**
 * Bộ vẽ phòng học (WebGL2): căn phòng, nhân vật, đèn, hồ sau cửa sổ, thuyền, vịt thở, hơi trà, tất cả trong một khung vẽ.
 * Trước đây mỗi thứ là một tấm ảnh phủ kín màn chồng lên nhau nên card hình phải trộn lại cả chồng ở mỗi hình, dễ khựng.
 * Máy không vẽ được thì tranh tĩnh trong CanhPhong vẫn hiện.
 */
export interface GocNhin {
  /** tranh phòng (chỗ cửa sổ trong suốt) */
  anh: string;
  /** ánh đèn của từng ghế; góc bàn chỉ có một */
  den: readonly string[];
  /** cỡ tranh gốc */
  co: readonly [number, number];
  /** chỗ đặt tranh trên màn, px */
  khung: { left: number; top: number; width: number; height: number };
  /** tâm phóng, theo tỉ lệ tranh */
  tam: readonly [number, number];
  /** chỗ đặt hồ trong tranh: x, y, rộng, cao, theo tỉ lệ */
  ho: readonly [number, number, number, number];
}
/** Một người ngồi sau bàn. */
export interface NguoiVe {
  id: string;
  nv: NhanVat;
  /** hàng bàn (điện thoại có hai hàng) và ghế 0 đến 7 */
  h: 0 | 1;
  g: number;
  dang: Dang;
  /** đang học: vẫy tay một cái thì đèn vẫn sáng */
  hoc?: boolean;
}
export interface VatBan {
  coc: readonly [number, number];
  den: readonly [number, number];
  /** tâm và bán kính vịt, phần trăm */
  vit: readonly [number, number, number, number];
  /** thuyền: x (phần trăm), y, rộng */
  thuyen: readonly [number, number, number];
  u: number;
}
export interface CanhVe {
  W: number;
  H: number;
  ho: string;
  buoi: 'ngay' | 'chieu' | 'dem' | 'mua';
  dem: boolean;
  /** mép dưới góc bàn tan vào nền (điện thoại) */
  mep: boolean;
  phong: GocNhin & {
    /** mặt bàn cắt rời, che trước nhân vật */
    mat: string;
    nguoi: readonly NguoiVe[];
    /** hàng bàn thứ hai nằm thấp hơn ngần này (theo cảnh 1600x1000); 0 là chỉ một hàng */
    cach: number;
    /** số bóng đèn đang sáng trên dây */
    bong: number;
  };
  ban: GocNhin;
  vat: VatBan;
  taiBan: boolean;
  hoc: boolean;
}
export interface VeCanh {
  /** `sanCho`: mọi người đã ngồi sẵn từ trước, chỉ người này mới ngồi xuống */
  dat(c: CanhVe, sanCho?: string): void;
  /** đã vẽ được hết mọi người (trừ `boQua`) */
  du(boQua?: string): boolean;
  /** người này nhảy lên mừng */
  mung(id: string): void;
  /** đèn của người này bừng lên; không có mã là đèn trên bàn mình */
  loe(id?: string): void;
  /** người này nảy lên một cái */
  nay(id: string): void;
  /** đang mở hộp thì đứng yên cho nhẹ máy */
  nghi(v: boolean): void;
  huy(): void;
}

const VS = `#version 300 es
in vec2 p;out vec2 u;void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0,1);}`;

const FS = `#version 300 es
precision highp float;in vec2 u;out vec4 o;
uniform sampler2D a,anh,sang,buom;uniform float t,mua,dem,mo,phong,mep,tho,thuyen,lac;
uniform vec2 man,tam;uniform vec4 khung,tranh,vit,cho,mau;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
// tranh hồ: nước gợn dưới đường chân trời, mây trôi rất chậm phía trên
vec3 ho(vec2 q,float lod){
  const float C=.637;vec2 v=q;float s=0.;
  if(q.y>C){float d=(q.y-C)/(1.-C),k=1./(d+.07);
    vec2 w=vec2(q.x*26.*k*.35,k*9.);float g=n(w+vec2(t*.22,t*.75))+.5*n(w*2.1-vec2(t*.3,-t*1.05));
    v+=vec2((g-.75)*.0075,(g-.75)*.011)*smoothstep(0.,.06,d)*(.4+d);
    float l=n(vec2(q.x*70.*k*.4,k*22.+t*1.1))*n(vec2(q.x*52.*k*.4-t*.35,k*17.-t*.7));s=smoothstep(.46,.72,l)*smoothstep(0.,.05,d);}
  else{float m=smoothstep(.44,.2,q.y);v.x+=m*(sin(t*.021)*.012+(n(vec2(q.x*4.-t*.02,q.y*7.))-.5)*.012);}
  vec3 c=textureLod(a,v,lod).rgb;float b=dot(c,vec3(.3,.5,.2));
  c+=s*(.12+.9*b*b)*mix(vec3(.9,1.,1.),vec3(1.,.93,.82),dem)*(1.-mua*.8);
  return c;}
// một lớp giọt chảy trên kính: xy = độ khúc xạ, z = vệt nước
vec3 giot(vec2 p,float k){
  p*=k;vec2 g=vec2(2.,.72);p.y-=t*.055*k*.12;float cot=floor(p.x*g.x);p.y-=h1(vec2(cot,3.7))*7.;
  vec2 id=floor(p*g),f=fract(p*g)-.5;float r=h1(id),tt=t*.16+r*6.28;f.x-=(r-.5)*.55+sin(p.y*7.+r*9.)*.05;
  float y=-sin(tt+sin(tt+sin(tt)*.5))*.4;vec2 e=(f-vec2(0,-y))/g*vec2(1.,.8);float d=smoothstep(.062,.03,length(e))*step(.45,r);
  float tr=smoothstep(.03,.0,abs(f.x)/g.x)*smoothstep(-y,-y-.45,f.y)*smoothstep(-.5,-.3,f.y)*step(.45,r);
  return vec3(e*d*-9.,max(d,tr*.6));}
vec3 li(vec2 p){p*=34.;vec2 i=floor(p);vec2 q=fract(p)-.5-(vec2(h1(i),h1(i+7.))-.5)*.6;float r=h1(i+3.),f=fract(t*.05+r);float d=smoothstep(.2*r+.04,.0,length(q))*smoothstep(0.,.06,f)*smoothstep(1.,.5,f);return vec3(-q*d*1.6,d);}
vec3 cua(vec2 q){
  if(mua<.5)return ho(q,0.);
  vec2 p=q*vec2(1.6,1.);vec3 g=giot(p,3.4)+giot(p*1.4+7.3,4.6)+li(p);float lod=mix(2.6,.2,clamp(g.z*1.5,0.,1.));
  return ho(clamp(q+g.xy*.05,0.,1.),lod)+clamp(g.x*.2-g.y*.34,-.14,.3)+g.z*.035;}
vec4 tamBuom(vec2 v){
  if(v.x<0.||v.x>1.||v.y<0.||v.y>1.)return vec4(0);
  vec4 c=textureLod(buom,vec2((5.+clamp(v.x,.004,.996))/6.,v.y),mua);float x=dot(c.rgb,vec3(.3,.59,.11));
  return vec4(mix(vec3(x),c.rgb,mau.w)*mau.rgb,c.a);}
void main(){
  vec2 q=((u*man-khung.xy)/khung.zw-tam)/phong+tam;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.){o=vec4(0);return;}
  // vịt thở: phồng lên xẹp xuống rất nhẹ quanh chân
  vec2 z=(q-vit.xy)/vit.zw;float m=1.-smoothstep(.62,1.,length(z+vec2(0.,.42)));
  vec2 p=mix(q,vit.xy+(q-vit.xy)/vec2(1.+.006*tho,1.+.022*tho),m);
  vec4 r=texture(anh,p);vec3 c=r.rgb;
  if(r.a<.996){
    vec2 l=(q-tranh.xy)/tranh.zw;vec3 b=l.x>=0.&&l.x<=1.&&l.y>=0.&&l.y<=1.?cua(l):vec3(0);
    if(thuyen>.5){
      vec2 d=(q-cho.xy)*khung.zw/(cho.z*khung.z),e=d-vec2(0.,.015*lac);float k=-.0384*lac;
      vec4 s=tamBuom(vec2(e.x*cos(k)-e.y*sin(k),e.x*sin(k)+e.y*cos(k))+vec2(.5,.75));b=b*(1.-s.a)+s.rgb;
      vec2 v=vec2(d.x+.5,.75-d.y/.45);s=tamBuom(v)*.3*clamp((v.y-.25)/.6,0.,1.);b=b*(1.-s.a)+s.rgb;}
    c+=b*(1.-r.a);}
  // chỗ nắng đã sáng sẵn thì đèn cộng ít lại, kẻo mặt bàn ngả xanh rồi cháy trắng
  c=1.-(1.-min(c,1.))*(1.-texture(sang,p).rgb*(1.-.85*smoothstep(.62,.95,c.r)));
  float f=mo*mix(1.,clamp((1.-q.y)/.12,0.,1.),mep);o=vec4(c*f,f);}`;

/** cộng ánh từng ngọn đèn vào một tấm, chỉ chạy lúc có đèn đổi độ sáng */
const FS_DEN = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D a;uniform float k,s;void main(){o=vec4(min(texture(a,vec2(u.x,1.-u.y)).rgb*s,1.)*k,1);}`;

/** Mặt bàn che trước nhân vật, cùng cách cộng ánh đèn với căn phòng nên không thấy vết ghép. */
const VS_BAN = `#version 300 es
in vec2 p;out vec2 v;out vec2 w;uniform vec4 khung;uniform vec2 tam,man;uniform float phong,cach;
void main(){v=vec2(p.x,p.y);w=vec2(p.x,.54+p.y*.46);vec2 q=khung.xy+((w+vec2(0.,cach)-tam)*phong+tam)*khung.zw;gl_Position=vec4(q.x/man.x*2.-1.,1.-q.y/man.y*2.,0.,1.);}`;
const FS_BAN = `#version 300 es
precision highp float;in vec2 v,w;out vec4 o;uniform sampler2D a,sang;
void main(){vec4 c=texture(a,v);if(c.a<.004)discard;vec3 k=1.-texture(sang,w).rgb*(1.-.85*smoothstep(.62,.95,c.r/c.a));o=vec4(c.a-(c.a-min(c.rgb,vec3(c.a)))*k,c.a);}`;

const VS_HAT = `#version 300 es
in vec4 h;out float a,l;uniform vec2 man;void main(){a=abs(h.w);l=step(h.w,0.);gl_Position=vec4(h.x/man.x*2.-1.,1.-h.y/man.y*2.,0,1);gl_PointSize=h.z;}`;
const FS_HAT = `#version 300 es
precision highp float;in float a,l;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(mix(vec3(1.,.94,.88)*max(0.,1.-d),vec3(1.,.84,.59)*smoothstep(1.,.6,d),l)*a,0);}`;

/** cubic-bezier(.45,.05,.2,1), cùng nhịp với lớp tên người trong phong.css */
function em(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let s = x;
  for (let i = 0; i < 6; i++) {
    const f = 3 * (1 - s) ** 2 * s * 0.45 + 3 * (1 - s) * s * s * 0.2 + s ** 3 - x;
    const d = 3 * (1 - s) ** 2 * 0.45 + 6 * (1 - s) * s * -0.25 + 3 * s * s * 0.8;
    s = Math.min(1, Math.max(0, s - f / Math.max(d, 0.05)));
  }
  return 3 * (1 - s) ** 2 * s * 0.05 + 3 * (1 - s) * s * s + s ** 3;
}
const muot = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const CHUYEN = 1.7;
const LOE = 3.2;
const loeLuc = (f: number) => (f < 0.3 ? muot(f / 0.3) : f < 0.55 ? 1 - 0.45 * muot((f - 0.3) / 0.25) : 0.55 * (1 - muot((f - 0.55) / 0.45)));
const MAU = { ngay: [1, 1, 1, 1], chieu: [0.74, 0.7, 0.62, 1.05], dem: [0.5, 0.5, 0.5, 0.8], mua: [0.72, 0.72, 0.72, 0.55] } as const;
const HAT = 38;
const BONG = 24;
const DO_BONG = [0, 4, 7.5, 10.5, 13, 14.5, 15, 14.5, 13, 10.5, 7.5, 4];
/** giữa ghế g, theo cảnh 1600x1000 */
export const giuaGhe = (g: number): number => 273 + 164 * g;
export const MEP_BAN = 636;
const VAO = 0.6;
const NAY = 0.5;
const MUNG = 1.3;

interface Tam { tex: WebGLTexture | null }

interface Bao { san: () => void; hong: () => void }
interface Gui { cv: HTMLCanvasElement; e: VeCanh; dong: boolean; san: boolean; hong: boolean; bao: Bao; hen: number }
let gui: Gui | null = null;
/** Vào phòng là đổi từ màn mời sang phòng: giữ lại bộ vẽ cũ một lúc để màn sau dùng tiếp, khỏi dựng và nạp ảnh lại từ đầu. */
export function muonCanh(o: HTMLElement, dong: boolean, bao: Bao): { e: VeCanh; tra: () => void } | null {
  let g = gui as Gui | null;
  gui = null;
  if (g) window.clearTimeout(g.hen);
  if (g && (g.dong !== dong || g.hong)) {
    g.e.huy();
    g = null;
  }
  if (g) {
    g.bao = bao;
    o.appendChild(g.cv);
    if (g.san) bao.san();
  } else {
    // khung vẽ mới cho mỗi lần dựng: khung đã hủy thì không xin lại bộ vẽ được
    const cv = o.appendChild(document.createElement('canvas'));
    const m = { cv, dong, san: false, hong: false, bao, hen: 0 } as Gui;
    const e = taoCanh(cv, dong, {
      san: () => { m.san = true; m.bao.san(); },
      hong: () => { m.hong = true; m.bao.hong(); },
    });
    if (!e) {
      cv.remove();
      return null;
    }
    m.e = e;
    g = m;
  }
  const h = g;
  return {
    e: h.e,
    tra: () => {
      h.cv.remove();
      h.bao = { san: () => undefined, hong: () => undefined };
      gui?.e.huy();
      gui = h;
      h.hen = window.setTimeout(() => {
        h.e.huy();
        if (gui === h) gui = null;
      }, 1500);
    },
  };
}

let daNam = false;
/**
 * Dịch sẵn mã vẽ phòng khi còn ở màn chọn phòng. Lần đầu trên mỗi máy việc này mất chừng 150ms,
 * để tới lúc phóng vào phòng mới làm thì hình đứng lại giữa chừng. Trình duyệt nhớ bản dịch, nên bộ vẽ thật dùng lại được.
 */
export function namMa(): void {
  if (daNam || typeof WebGL2RenderingContext === 'undefined') return;
  daNam = true;
  const gl = document.createElement('canvas').getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!gl) return;
  const song = gl.getExtension('KHR_parallel_shader_compile');
  const ds = [giaoMa(gl, VS, FS, 'p'), giaoMa(gl, VS, FS_DEN, 'p'), giaoMa(gl, VS_HAT, FS_HAT, 'h'), giaoMa(gl, VS_BAN, FS_BAN, 'p'), giaoMaNhanVat(gl)];
  gl.flush();
  const het = performance.now() + 4000;
  const xem = () => {
    if (performance.now() < het && !(song && ds.every((P) => gl.getProgramParameter(P, song.COMPLETION_STATUS_KHR)))) return void setTimeout(xem, 100);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  setTimeout(xem, 100);
}

/** `dong`: hồ, vịt và hơi trà chuyển động liên tục; không thì chỉ vẽ khi có gì đổi. */
function taoCanh(cv: HTMLCanvasElement, dong: boolean, o: Bao): VeCanh | null {
  const ngoiYen = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const chay = dong && !ngoiYen;
  const gl = cv.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const ma = (vs: string, fs: string, vao: string) => dichMa(gl, vs, fs, vao);
  const chinh = ma(VS, FS, 'p');
  const den = ma(VS, FS_DEN, 'p');
  const hat = ma(VS_HAT, FS_HAT, 'h');
  const matBan = ma(VS_BAN, FS_BAN, 'p');
  if (!chinh || !den || !hat || !matBan) return null;
  const vao = (co: number, dl: AllowSharedBufferSource) => {
    const v = gl.createVertexArray();
    const b = gl.createBuffer();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, dl, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, co, gl.FLOAT, false, 0, 0);
    return { v, b };
  };
  const phu = vao(2, new Float32Array([-1, -1, 3, -1, -1, 3]));
  const vuong = vao(2, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]));
  const dlHat = new Float32Array((HAT + BONG * 2) * 4);
  const diem = vao(4, dlHat);
  gl.enable(gl.BLEND);
  gl.useProgram(chinh.P);
  (['a', 'anh', 'sang', 'buom'] as const).forEach((n, i) => gl.uniform1i(chinh.U[n]!, i));
  gl.useProgram(matBan.P);
  (['a', 'sang'] as const).forEach((n, i) => gl.uniform1i(matBan.U[n]!, i));

  let bo = false;
  let xongLan1 = false;
  let c: CanhVe | null = null;
  let raf = 0;
  let truoc = 0;
  let nghi = false;
  let net = 1.5;
  let coW = 0;
  let coH = 0;
  let tNuoc = 40;
  /** 0 nhìn cả phòng, 1 ngồi bàn mình */
  let goc = 0;
  let hoi = 0;
  let cham = 0;

  /* ảnh: tải và giải nén ngoài luồng chính, nạp vào card hình mỗi khung hình một tấm */
  const kho = new Map<string, Tam>();
  let hang: Promise<unknown> = Promise.resolve();
  let soNho = 0;
  const lay = (url: string): Tam => {
    const co = kho.get(url);
    if (co) return co;
    const t: Tam = { tex: null };
    kho.set(url, t);
    const nho = url.startsWith('/phong/nv2/');
    // mạng chậm thì người ngồi học hiện ra trước, ánh đèn từng bàn tới sau; tấm nào về trước nạp trước, không đợi nhau
    taiAnh(url, nho ? 'high' : url.includes('-den') ? 'low' : 'auto')
      .then((b) => (hang = hang
        // ảnh nhân vật nhỏ: ba tấm một khung hình
        .then(() => (nho && ++soNho % 3 ? undefined : new Promise<void>((xong) => {
          // thẻ ẩn thì không có khung hình, đừng chờ mãi
          const h = window.setTimeout(xong, 60);
          requestAnimationFrame(() => { window.clearTimeout(h); xong(); });
        })))
        .then(() => {
          if (bo) return;
          t.tex = napAnh(gl, b, !nho);
          ve();
        })))
      .catch(() => {
        window.setTimeout(() => kho.delete(url), 5000); // chốc nữa thử lại; tranh tĩnh vẫn hiện
      });
    return t;
  };

  /* ánh đèn: mỗi góc nhìn một tấm */
  const taoAnh = () => ({ tex: gl.createTexture(), fbo: gl.createFramebuffer(), w: 0, h: 0, luc: [] as number[], loe: [] as number[], cu: '' });
  type Anh = ReturnType<typeof taoAnh>;
  /** ánh đèn của hai hàng bàn */
  const anhHang = [taoAnh(), taoAnh()] as const;
  const anhBan = taoAnh();
  /** đưa độ sáng từng đèn tới đích, vẽ lại nếu có đổi; trả về true khi vẫn còn đang đổi */
  const capDen = (A: Anh, g: GocNhin, dich: readonly boolean[], dt: number): boolean => {
    let con = false;
    const luc = g.den.map((u, i) => {
      const toi = dich[i] ? 1 : 0;
      const cu = A.luc[i] ?? 0;
      const co = toi || cu > 0 || A.loe[i] !== undefined ? lay(u) : null;
      A.luc[i] = !co?.tex ? 0 : cu + Math.max(-dt / 1.1, Math.min(dt / 1.1, toi - cu));
      if (co && (A.luc[i] !== toi || !co.tex)) con = true;
      let f = 0;
      if (A.loe[i] !== undefined && co?.tex) {
        A.loe[i]! += dt / LOE;
        if (A.loe[i]! >= 1) delete A.loe[i];
        else f = loeLuc(A.loe[i]!);
        con = true;
      }
      return [muot(A.luc[i]!), f] as const;
    });
    const khoa = `${g.den[0]}|${luc.map((l) => l.map((v) => v.toFixed(3)).join()).join('|')}`;
    if (khoa === A.cu) return con;
    A.cu = khoa;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, A.tex);
    if (A.w !== g.co[0] || A.h !== g.co[1]) {
      [A.w, A.h] = g.co;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, A.w, A.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, A.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, A.tex, 0);
    gl.viewport(0, 0, A.w, A.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(den.P);
    gl.bindVertexArray(phu.v);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    luc.forEach((l, i) => l.forEach((k, j) => {
      const tex = kho.get(g.den[i]!)?.tex;
      if (k <= 0 || !tex) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1f(den.U.k!, k);
      gl.uniform1f(den.U.s!, j ? 1.35 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return con;
  };

  /* nhân vật */
  const boNv = taoBoVe(gl, (u) => lay(u).tex);
  if (!boNv) return null;
  interface DienVien {
    nv: NhanVat;
    khoa: string;
    /** bộ đồ mới đang tải; tải xong mới thay */
    moi: NhanVat | null;
    h: 0 | 1;
    g: number;
    /** nhảy mừng: 0 đến 1, 1 là đang đứng yên */
    mung: number;
    dich: Dang;
    khung: string;
    /** các bước còn phải đi */
    buoc: string[];
    /** đã chờ ở bước này bao lâu, ms; âm là còn đợi tới lượt */
    cho: number;
    den: boolean;
    hien: boolean;
    vao: number;
    nay: number;
    pha: number;
    nhay: number;
  }
  const dv = new Map<string, DienVien>();
  const du = (n: NhanVat, phan: 0 | 1) => anhCua(n, phan).reduce((ok, u) => !!lay(u).tex && ok, true);
  const xepNguoi = (ds: readonly NguoiVe[], sanCho?: string) => {
    const con = new Set(ds.map((d) => d.id));
    for (const k of dv.keys()) if (!con.has(k)) dv.delete(k);
    let tre = 0;
    ds.forEach((d, i) => {
      const k = ghiNhanVat(d.nv);
      const v = dv.get(d.id);
      if (!v) {
        dv.set(d.id, { nv: d.nv, khoa: k, moi: null, h: d.h, g: d.g, dich: d.dang, khung: khungCua(d.dang), buoc: [], cho: 0, den: d.dang === 'doc' || !!d.hoc, hien: false, vao: ngoiYen || (sanCho !== undefined && d.id !== sanCho) ? 1 : 0, nay: 1, mung: 1, pha: i * 0.7, nhay: 0 });
        return;
      }
      v.h = d.h;
      v.g = d.g;
      if (v.khoa !== k) {
        v.khoa = k;
        v.moi = d.nv;
      }
      if (v.dich === d.dang) return;
      v.dich = d.dang;
      v.nhay = 0;
      if (d.dang !== 'doc' && !d.hoc) v.den = false;
      if (ngoiYen) {
        v.khung = khungCua(d.dang);
        v.den = d.dang === 'doc' || !!d.hoc;
        v.buoc = [];
        return;
      }
      v.buoc = chuoiDang(v.khung, d.dang, v.den);
      // cả nhóm cùng bắt đầu thì lần lượt từng người
      v.cho = -(tre++ * 190);
    });
  };
  /** đi tiếp một nhịp; true là còn cử động dở */
  const dienNguoi = (dt: number): boolean => {
    let con = false;
    for (const v of dv.values()) {
      if (v.moi && du(v.moi, phanCua(v.khung))) {
        v.nv = v.moi;
        v.moi = null;
        if (v.hien && !ngoiYen) v.nay = 0;
      }
      if (v.buoc.length) {
        con = true;
        v.cho += dt * 1000;
        const thieu = v.buoc.some((k) => k !== BAT_DEN && phanCua(k) === 1) && !du(v.nv, 1);
        if (thieu && v.cho < 1500) continue;
        if (thieu) {
          // mạng chậm: sang thẳng dáng cuối, đèn vẫn sáng đúng lúc
          v.buoc = [];
          v.khung = khungCua(v.dich);
          v.den = v.den || v.dich === 'doc';
          continue;
        }
        if (v.cho > 400 && !v.nhay) v.cho = Math.min(v.cho, 46);
        while (v.buoc.length && v.cho >= 0) {
          const k = v.buoc.shift()!;
          if (k === BAT_DEN) v.den = true;
          else v.khung = k;
          v.cho -= nhipKhung(k);
        }
      } else if (chay && !nghi) {
        // chớp mắt
        if (v.nhay > 0) {
          v.nhay -= dt;
          if (v.nhay <= 0) v.khung = v.khung.replace(/0$/, '');
        } else if ((v.khung === 'dung' || v.khung === 'doc') && Math.random() < dt * 0.21) {
          v.khung += '0';
          v.nhay = 0.12;
        }
      }
      if (v.hien && v.vao < 1) v.vao = Math.min(1, v.vao + dt / VAO);
      if (v.nay < 1) v.nay = Math.min(1, v.nay + dt / NAY);
      if (v.mung < 1) v.mung = Math.min(1, v.mung + dt / MUNG);
      if (v.vao < 1 || v.nay < 1 || v.mung < 1 || (v.khung === 'vay' && !ngoiYen)) con = true;
    }
    return con;
  };
  /** co giãn của từng người: thở, vẫy tay thì nhún, mới tới thì trồi lên, nảy khi thay đồ */
  const coNguoi = (v: DienVien): [number, number, number, number] => {
    let [x, y, r, d] = [1, 1, 0, 0];
    const song = (T: number) => 0.5 - 0.5 * Math.cos(((tNuoc + v.pha) * 2 * Math.PI) / T);
    if (v.khung === 'vay' && !ngoiYen) {
      const k = song(0.62);
      d = -9 * k;
      r = 0.035 * k;
    } else if (chay) {
      const k = song(v.dich === 'lim' ? 5.2 : 3.6);
      x = 1 + 0.008 * k;
      y = 1 + 0.022 * k;
    }
    if (v.nay < 1) {
      const k = Math.sin(v.nay * Math.PI * 2) * (1 - v.nay);
      x *= 1 + 0.07 * k;
      y *= 1 - 0.1 * k;
    }
    if (v.mung < 1) {
      // nhảy hai cái, cái sau thấp hơn; chạm ghế thì lún xuống một chút
      const p = v.mung * 2;
      const cao = Math.sin(Math.PI * (p % 1)) * (p < 1 ? 1 : 0.6);
      d -= 30 * cao;
      x *= 1.04 - 0.07 * cao;
      y *= 0.95 + 0.09 * cao;
      r += 0.05 * Math.sin(Math.PI * p) * (1 - v.mung);
    }
    if (v.vao < 1) {
      const u = 1 - (1 - v.vao) ** 3;
      d += 120 * (1 - u) - 8 * Math.sin(Math.PI * v.vao) * v.vao;
    }
    return [x, y, r, d];
  };
  const veNguoi = (phong: number) => {
    const { khung, tam, cach, mat } = c!.phong;
    const tMat = lay(mat).tex;
    if (!tMat) return;
    for (const h of cach ? ([0, 1] as const) : ([0] as const)) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const v of dv.values()) {
        if (v.h !== h) continue;
        const [x, y, r, d] = coNguoi(v);
        const ok = boNv.ve(v.nv, {
          khung: v.khung,
          goc: [giuaGhe(v.g) - 118, MEP_BAN + h * cach - catBan(v.khung) * 236],
          o: khung, tam, phong, man: [c!.W, c!.H], sang: SANG[c!.buoi], den: 0.62 * muot(anhHang[h].luc[v.g] ?? 0), co: [x, y, r, d],
          mo: Math.min(1, v.vao * 3),
        });
        if (ok && !v.hien) {
          v.hien = true;
          ve();
        }
      }
      gl.useProgram(matBan.P);
      gl.bindVertexArray(vuong.v);
      [tMat, anhHang[h].tex].forEach((x, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, x);
      });
      const U = matBan.U;
      gl.uniform4f(U.khung!, khung.left, khung.top, khung.width, khung.height);
      gl.uniform2f(U.tam!, tam[0], tam[1]);
      gl.uniform2f(U.man!, c!.W, c!.H);
      gl.uniform1f(U.phong!, phong);
      gl.uniform1f(U.cach!, (h * cach) / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };
  /** dây bóng đèn: mỗi giờ cả phòng học trong tuần sáng một bóng */
  let soBong = -1;
  let bongMoi = 1;
  const veBong = (dpr: number, phong: number, dt: number): boolean => {
    const { khung, tam, bong } = c!.phong;
    const n = Math.min(BONG, bong);
    if (soBong >= 0 && n > soBong && !ngoiYen) bongMoi = 0;
    soBong = n;
    bongMoi = Math.min(1, bongMoi + dt / 1.4);
    if (!n) return false;
    const u = (khung.width / 1600) * phong * dpr;
    for (let i = 0; i < n; i++) {
      const x = khung.left + (((342 + 38.35 * i) / 1600 - tam[0]) * phong + tam[0]) * khung.width;
      const y = khung.top + (((258 + DO_BONG[i % 12]!) / 1000 - tam[1]) * phong + tam[1]) * khung.height;
      const k = i === n - 1 && bongMoi < 1 ? Math.min(1, bongMoi * 3) * (1 + 1.2 * Math.sin(Math.PI * bongMoi)) : 1;
      dlHat.set([x, y, Math.max(6, 38 * u * k), -0.34 * Math.min(1, k)], (HAT + i * 2) * 4);
      dlHat.set([x, y, Math.max(3, 13 * u * k), Math.min(1, k)], (HAT + i * 2 + 1) * 4);
    }
    gl.useProgram(hat.P);
    gl.bindVertexArray(diem.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, diem.b);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dlHat);
    gl.uniform2f(hat.U.man!, c!.W, c!.H);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, HAT, n * 2);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return bongMoi < 1;
  };

  const veGoc = (g: GocNhin, A: Anh, mo: number, phong: number, laBan: boolean) => {
    const v = c!;
    const U = chinh.U;
    const tex = [lay(v.ho).tex, lay(g.anh).tex, A.tex, lay('/ho/form-thuyen.webp').tex];
    tex.forEach((x, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, x);
    });
    gl.uniform1f(U.mo!, mo);
    gl.uniform1f(U.phong!, phong);
    gl.uniform2f(U.tam!, g.tam[0], g.tam[1]);
    gl.uniform4f(U.khung!, g.khung.left, g.khung.top, g.khung.width, g.khung.height);
    gl.uniform4f(U.tranh!, ...g.ho);
    const [x, y, rx, ry] = v.vat.vit;
    if (laBan) gl.uniform4f(U.vit!, x / 100, y / 100, rx / 100, ry / 100);
    else gl.uniform4f(U.vit!, -9, -9, 0.1, 0.1);
    gl.uniform1f(U.tho!, chay ? 0.5 - 0.5 * Math.cos((tNuoc * 2 * Math.PI) / 5.2) : 0);
    gl.uniform1f(U.thuyen!, laBan ? 1 : 0);
    gl.uniform1f(U.mep!, laBan && v.mep ? 1 : 0);
    gl.uniform4f(U.cho!, v.vat.thuyen[0] / 100, v.vat.thuyen[1] / 100, v.vat.thuyen[2] / 100, 0);
    gl.uniform1f(U.lac!, chay ? 0.5 - 0.5 * Math.cos((tNuoc * 2 * Math.PI) / 5) : 0);
    const [m1, m2, m3, m4] = MAU[v.buoi];
    gl.uniform4f(U.mau!, m1, m2, m3, m4);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const veHat = (dpr: number, luc: number) => {
    const { vat, ban, buoi } = c!;
    const { left, top, width: w, height: h } = ban.khung;
    const s = tNuoc;
    const u = vat.u * w;
    const px = (X: number, Y: number) => [left + (ban.tam[0] + (X - ban.tam[0]) * 1.05) * w, top + (ban.tam[1] + (Y - ban.tam[1]) * 1.05) * h] as const;
    // hơi trà: các cụm mờ bốc lên, uốn nhẹ rồi tan
    for (let i = 0; i < 16; i++) {
      const f = (s * 0.13 + i / 16) % 1;
      const [x, y] = px(vat.coc[0] + (Math.sin(f * 5 + s * 0.5 + i * 0.4) * u * 0.03 * f) / w, vat.coc[1] - (f * u * 0.3) / h);
      dlHat.set([x, y, u * (0.018 + f * 0.05) * 2 * dpr, Math.max(0.0001, Math.sin(Math.PI * Math.min(1, f * 1.15)) * 0.075 * (buoi === 'ngay' ? 0.7 : 1) * luc)], i * 4);
    }
    // bụi li ti trong vùng sáng của đèn
    for (let i = 0; i < 22; i++) {
      const p = i * 2.399;
      const q = 0.35 + 0.65 * ((i * 0.618) % 1);
      const [x, y] = px(vat.den[0] + (Math.cos(p + s * 0.03) * u * 0.42 * q + Math.sin(s * 0.11 + i) * u * 0.03) / w, vat.den[1] + (u * 0.1 + Math.sin(p * 1.7 + s * 0.05) * u * 0.24 * q - Math.cos(s * 0.09 + i * 2) * u * 0.02) / h);
      dlHat.set([x, y, Math.max(2, u * (0.0016 + 0.0016 * ((i * 0.37) % 1)) * 2.4 * dpr), -(0.25 + 0.25 * Math.sin(s * 0.6 + i * 1.9)) * (1 - q * 0.55) * luc], (16 + i) * 4);
    }
    gl.useProgram(hat.P);
    gl.bindVertexArray(diem.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, diem.b);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dlHat);
    gl.uniform2f(hat.U.man!, c!.W, c!.H);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, HAT);
  };

  const duAnh = () => !!c && [c.ho, c.phong.anh, c.phong.mat, c.ban.anh, '/ho/form-thuyen.webp'].map(lay).every((t) => t.tex);
  /** trả về true khi còn chuyển động dở, phải vẽ tiếp */
  const buoc = (dt: number): boolean => {
    if (!c || bo || gl.isContextLost() || !duAnh()) return false;
    const dich = c.taiBan ? 1 : 0;
    goc = ngoiYen || !xongLan1 ? dich : goc + Math.max(-dt / CHUYEN, Math.min(dt / CHUYEN, dich - goc));
    if (chay) tNuoc += dt;
    let con = goc !== dich;
    con = dienNguoi(dt) || con;
    for (const h of c.phong.cach ? [0, 1] : [0]) {
      const dich = Array<boolean>(8).fill(false);
      for (const v of dv.values()) if (v.h === h && v.den) dich[v.g] = true;
      con = capDen(anhHang[h]!, c.phong, dich, xongLan1 ? dt : 9) || con;
    }
    con = capDen(anhBan, c.ban, [c.hoc], xongLan1 ? dt : 9) || con;
    // hơi trà đợi ngồi yên rồi mới bốc
    const dichHoi = c.hoc && goc === 1 && chay ? 1 : 0;
    hoi += Math.max(-dt / 0.4, Math.min(dt / 1.2, dichHoi - hoi));

    const dpr = Math.min(window.devicePixelRatio || 1, net);
    const w = Math.round(c.W * dpr);
    const h = Math.round(c.H * dpr);
    if (coW !== w || coH !== h) {
      cv.width = coW = w;
      cv.height = coH = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(chinh.P);
    gl.bindVertexArray(phu.v);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(chinh.U.man!, c.W, c.H);
    gl.uniform1f(chinh.U.t!, tNuoc);
    gl.uniform1f(chinh.U.mua!, c.buoi === 'mua' ? 1 : 0);
    gl.uniform1f(chinh.U.dem!, c.dem ? 1 : 0);
    // đi tới bàn: cả phòng tiến lại gần, góc bàn hiện dần lên trên
    const di = c.taiBan ? em(goc) : 1 - em(1 - goc);
    const hien = c.taiBan ? muot((goc * CHUYEN) / 1.1) : 1 - muot(((1 - goc) * CHUYEN) / 1.1);
    if (hien < 1) {
      veGoc(c.phong, anhHang[0], 1, 1 + 0.55 * di, false);
      con = veBong(dpr, 1 + 0.55 * di, dt) || con;
      veNguoi(1 + 0.55 * di);
      gl.useProgram(chinh.P);
      gl.bindVertexArray(phu.v);
    }
    if (hien > 0) veGoc(c.ban, anhBan, hien, 1 + 0.05 * di, true);
    if (hoi > 0.01) veHat(dpr, hoi);
    if (!xongLan1) {
      xongLan1 = true;
      o.san();
    }
    return con;
  };
  const vong = (now: number) => {
    raf = 0;
    if (bo || document.hidden) return;
    const khoang = now - truoc;
    // màn hình nhanh thì vẽ khoảng 60 đến 72 hình mỗi giây là đủ mượt, để máy còn sức cho thao tác
    if (khoang < 12.5) return void (raf = requestAnimationFrame(vong));
    truoc = now;
    const con = buoc(Math.min(khoang, 50) / 1000);
    // chậm liền một lúc thì giảm độ nét, cảnh vẫn chuyển động đủ
    cham = khoang > 24 && khoang < 400 ? cham + 1 : Math.max(0, cham - 0.5);
    if (cham > 30 && net > 0.75) {
      net = Math.max(0.75, Math.min(net, window.devicePixelRatio || 1) * 0.8);
      cham = 0;
    }
    if (con || (chay && !nghi)) raf = requestAnimationFrame(vong);
  };
  function ve() {
    if (raf || bo || document.hidden) return;
    truoc = performance.now() - 16;
    raf = requestAnimationFrame(vong);
  }
  const hien = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    ve();
  };
  const mat = (e: Event) => {
    e.preventDefault();
    if (!bo) o.hong();
  };
  document.addEventListener('visibilitychange', hien);
  cv.addEventListener('webglcontextlost', mat);

  return {
    dat(m, sanCho) {
      c = m;
      xepNguoi(m.phong.nguoi, sanCho);
      duAnh();
      ve();
    },
    loe(id) {
      if (ngoiYen) return;
      const v = id === undefined ? null : dv.get(id);
      if (id === undefined) anhBan.loe[0] = 0;
      else if (v) anhHang[v.h].loe[v.g] = 0;
      ve();
    },
    nay(id) {
      const v = dv.get(id);
      if (!v || ngoiYen) return;
      v.nay = 0;
      ve();
    },
    du(boQua) {
      for (const [id, v] of dv) if (id !== boQua && !v.hien) return false;
      return xongLan1;
    },
    mung(id) {
      const v = dv.get(id);
      if (!v || ngoiYen) return;
      v.mung = 0;
      ve();
    },
    nghi(v) {
      nghi = v;
      ve();
    },
    huy() {
      bo = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', hien);
      cv.removeEventListener('webglcontextlost', mat);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
