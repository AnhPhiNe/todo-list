import * as THREE from 'three';
import type { NhanVat } from '../../../lib/nhanVat';
import { coDuoi, KHOP_VS, taoNguoi, type Khoi, type Nguoi } from './nguoi';

/* ---------- đọc khối ---------- */
interface KhoiTep {
  ten: string;
  o: number;
  v: number;
  i: number;
  uv?: boolean;
  lo: [number, number, number];
  k: number;
  at: [number, number, number];
}
type B3 = [number, number, number];
type Hang = [number, number, number, number];
interface Cho {
  m: [Hang, Hang, Hang, Hang];
  den: [number, number, number];
}
/** cả phòng, bàn mình nhìn ra cửa sổ, hay một bàn */
export type Nhin = 'thap' | 'cua' | 'goc';
export type Dang = 'hoc' | 'nghi' | 'cho';
export type DongTac = 'chao' | 'bat' | 'gat' | 'vuon' | 'tai' | 'duoi';
/** Một người đang ngồi trong thư viện. */
export interface Ngoi {
  id?: string;
  /** chỉ hiện trong khung nhỏ ở đầu hộp */
  an?: boolean;
  goc: number;
  toi: boolean;
  g: THREE.Group;
  nguoi: Nguoi;
  m: THREE.ShaderMaterial;
  dang: Dang;
  pha: number;
  e: { gat: number; vay: number; nhin: number };
  hd: { ten: DongTac; t: number } | null;
  rieng: number;
}
/** nhường một nhịp cho trang vẽ */
const nhip = () => new Promise<void>((r) => window.setTimeout(r, 0));
/** Tệp khối nén gzip sẵn, vì máy chủ không tự nén loại tệp này. */
async function doc(ten: string): Promise<{ goc: Cho[]; khoi: Record<string, Khoi> }> {
  const r = await fetch(`/phong/tv/${ten}.tv`);
  if (!r.ok || !r.body) throw new Error(`Không tải được ${ten}`);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    n = new DataView(b).getUint32(0, true),
    d = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { goc: Cho[]; khoi: KhoiTep[] },
    g0 = 4 + n;
  const ra: Record<string, Khoi> = {};
  let het = performance.now() + 8;
  for (const k of d.khoi) {
    if (performance.now() > het) {
      await nhip();
      het = performance.now() + 8;
    }
    let o = g0 + k.o;
    const g = new THREE.BufferGeometry(),
      v = k.v;
    const lay = (co: number, m: number) => {
      const c = b.slice(o, o + v * m * co);
      o += c.byteLength;
      return c;
    };
    g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(lay(2, 4)), 4));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(lay(1, 4)), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(lay(1, 4)), 4, true));
    if (k.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(lay(2, 2)), 2, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(b.slice(o, o + k.i * 4)), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(16383, 16383, 16383), 30000);
    ra[k.ten] = { g, lo: new THREE.Vector3(...k.lo), k: k.k / 32767, at: k.at };
  }
  return { ...d, khoi: ra };
}

/* ---------- màu theo giờ ---------- */
const MAUG = ['dinh', 'giua', 'chan', 'nuiXa', 'nuiGan', 'anh', 'nang', 'cau'] as const;
const C = (h: string) => new THREE.Color(h);
// dinh, giua, chan trời; núi xa, núi gần; ánh chung, ánh mặt trời (trăng); đèn; sao
interface Mau extends Record<(typeof MAUG)[number], string> {
  den: number;
  sao: number;
  mua: number;
  tam: [number, number];
}
export type Gio = 'sang' | 'ngay' | 'chieu' | 'dem' | 'mua';
const GIO: Record<Gio, Mau> = {
  sang: {
    dinh: '#6fa3d6',
    giua: '#f6c3ae',
    chan: '#ffe9c4',
    nuiXa: '#cfa8ba',
    nuiGan: '#5b7f7c',
    anh: '#e8dbe0',
    nang: '#ffd9a8',
    den: 0.62,
    sao: 0,
    tam: [-0.05, 0.2],
    cau: '#fff0c8',
    mua: 0,
  },
  ngay: {
    dinh: '#3f97dc',
    giua: '#9ad2f0',
    chan: '#e9f6ee',
    nuiXa: '#8fbccf',
    nuiGan: '#3f8068',
    anh: '#f3f3ee',
    nang: '#fff1d6',
    den: 0.42,
    sao: 0,
    tam: [0.5, 0.7],
    cau: '#fffbe6',
    mua: 0,
  },
  chieu: {
    dinh: '#5a4d97',
    giua: '#e5838b',
    chan: '#ffc987',
    nuiXa: '#a8668c',
    nuiGan: '#4a3a63',
    anh: '#c9a3a8',
    nang: '#ffb679',
    den: 0.95,
    sao: 0.1,
    tam: [0.06, 0.125],
    cau: '#fff0b0',
    mua: 0,
  },
  dem: {
    dinh: '#0d1540',
    giua: '#253577',
    chan: '#5a6cab',
    nuiXa: '#34427f',
    nuiGan: '#141c45',
    anh: '#5d638c',
    nang: '#7f92d0',
    den: 1.15,
    sao: 1,
    tam: [-0.07, 0.3],
    cau: '#f4f1df',
    mua: 0,
  },
  mua: {
    dinh: '#4b5f73',
    giua: '#7d929f',
    chan: '#b3c0c2',
    nuiXa: '#7f939d',
    nuiGan: '#3c5557',
    anh: '#a3b0b4',
    nang: '#9db0b8',
    den: 1.05,
    sao: 0,
    tam: [0, -0.5],
    cau: '#93a3aa',
    mua: 1,
  },
};
const NHIEU = `float bam(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float nh(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bam(i),bam(i+vec2(1,0)),f.x),mix(bam(i+vec2(0,1)),bam(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*nh(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const CUOI = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
const TROI = `uniform vec3 dinh,giua,chan,cau;uniform vec2 tam;uniform float sao,t,mua;
vec3 mauTroi(vec3 d){float h=max(d.y+.13,0.);float a=atan(d.x,-d.z);vec3 c=mix(chan,giua,smoothstep(0.,.13,h));c=mix(c,dinh,smoothstep(.06,.42,h));
float r=distance(vec2(a,h*1.05),tam);c+=cau*(.30*exp(-r*5.)+.22*exp(-r*16.))*(1.-mua);return c;}`;

/* ---------- cảnh ---------- */
export async function dungCanh(cv: HTMLCanvasElement, { nhe = false, giam = false, gio = 'chieu' as Gio } = {}) {
  const U: Record<string, THREE.IUniform> = {
    t: { value: 0 },
    den: { value: 1 },
    sao: { value: 1 },
    mua: { value: 0 },
    tam: { value: new THREE.Vector2() },
    hai: { value: 0.25 },
    goc: { value: 0 },
    k: { value: new Float32Array(8) },
    L: { value: [] },
    son: { value: C('#7fa394') },
    cam2: { value: 0 },
    gap: { value: 0 },
  };
  for (const m of MAUG) U[m] = { value: C('#000') };

  const [A, B, Gb] = await Promise.all([doc('canh'), doc('thu'), doc('goc')]);
  // giải nén và lật ảnh ở luồng khác, trang không phải chờ
  const tx = new THREE.ImageBitmapLoader();
  tx.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const anh = async (i: number) => {
    const a = new THREE.Texture(await tx.loadAsync(`/phong/tv/sang${i}.webp`));
    a.flipY = false;
    a.needsUpdate = true;
    return a;
  };
  U.L!.value = await Promise.all([0, 1, 2, 3, 4].map(anh));
  for (const m of U.L!.value) m.anisotropy = 4;
  U.Lg = { value: U.L!.value.pop() };
  U.dg = { value: 1 };
  const ve = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  ve.toneMapping = THREE.ACESFilmicToneMapping;
  ve.toneMappingExposure = 1.08;
  const s = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(32, 1, 0.1, 400);
  const dat = <E extends THREE.Object3D>(e: E, m: Khoi) => {
    e.scale.setScalar(m.k);
    e.position.copy(m.lo);
    return e;
  };
  const truc = new THREE.Group();
  truc.rotation.x = -Math.PI / 2;
  s.add(truc); // Blender đưa lên là Z

  // phòng: màu đỉnh nhân bốn ảnh sáng nướng sẵn; mỗi đèn bàn một kênh màu nên bật tắt riêng được
  const mPhong = new THREE.ShaderMaterial({
    uniforms: U,
    vertexColors: true,
    vertexShader: `varying vec3 vP,vN;varying vec4 vC;varying vec2 vU;void main(){vec4 w=modelMatrix*vec4(position.xyz,1.);vP=w.xyz;vN=mat3(modelMatrix)*normal;vC=color;vU=uv;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 vP,vN;varying vec4 vC;varying vec2 vU;uniform sampler2D L[4];uniform vec3 anh,nang,son,chan;uniform float k[8],den,hai,sao,cam2;
    void main(){if(cam2>.5&&vP.y>6.9&&vP.z>-4.5)discard;
    vec3 a=texture2D(L[0],vU).rgb,b=texture2D(L[1],vU).rgb,c=texture2D(L[2],vU).rgb,d=texture2D(L[3],vU).rgb;a*=a*2.;b*=b*2.;c*=c*2.;d*=d*2.;
    vec3 al=pow(vC.a<.3?son:vC.rgb,vec3(2.2));float q=b.r*k[0]+b.g*k[1]+b.b*k[2]+c.r*k[3]+c.g*k[4]+c.b*k[5]+d.r*k[6]+d.g*k[7];
    q=q*.62/(1.+.55*q);vec3 am=vec3(1.,.70,.40);vec3 S=nang*a.r*mix(1.25,.5,sao)+anh*(a.b*.95+a.r*.18)+am*a.g*hai*2.6+mix(am,vec3(1.,.82,.58),clamp(q*.8,0.,1.))*q*2.2;
    vec3 o=al*S;
    if(vC.a>.55&&vC.a<.65)o=vec3(1.,.58,.22)*(.30+1.7*hai);
    if(vC.a>.65&&vC.a<.75){int j=int(floor((2.25-(-vP.z)*-1.)/1.5+.5));int i=(3-j)*0;float g=0.;for(int n=0;n<8;n++){float z=2.25-floor(float(n)*.5)*1.5-.3;float x=mod(float(n),2.)*2.-1.;if(abs(vP.z-z)<.45&&vP.x*x>0.)g=k[n];}o=al*(S*.6+.12)+vec3(1.,.56,.20)*g*(.85+.55*smoothstep(1.17,1.0,vP.y));}
    if(vP.z<-5.6)o=al*(anh*.75+nang*.35);
    gl_FragColor=vec4(o,1.);${CUOI}}`,
  });
  const phong = dat(new THREE.Mesh(A.khoi.phong.g, mPhong), A.khoi.phong);
  phong.frustumCulled = false;
  truc.add(phong);

  // góc bàn mình: một cảnh riêng, cửa sổ trùng mặt cửa sổ thư viện nên dùng chung trời, hồ, mưa
  const DAY = -2,
    mGoc = new THREE.ShaderMaterial({
      uniforms: U,
      vertexColors: true,
      // lúc nghỉ, nửa trái cuốn sách lật sang phải: gập quanh gáy sách
      vertexShader: `varying vec3 vP,vN;varying vec4 vC;varying vec2 vU;varying float vG;uniform float gap;void main(){vec4 w=modelMatrix*vec4(position.xyz,1.);vN=mat3(modelMatrix)*normal;vG=0.;
    vec2 b=vec2(w.x-.14,-w.z+(${DAY.toFixed(1)})-.10);b=vec2(b.x*.99756-b.y*.06976,b.x*.06976+b.y*.99756);float z=w.y-.78;
    if(abs(b.x)<.375&&abs(b.y)<.265&&z>.0035&&z<.11){z*=mix(1.,.62,gap);if(b.x<-.0002){float q=gap*3.14159,Z=z-.052;z=.052+Z*cos(q)-b.x*sin(q);b.x=b.x*cos(q)+Z*sin(q);vN.xy*=cos(q);vG=gap;}
    w.x=.14+b.x*.99756+b.y*.06976;w.z=(${DAY.toFixed(1)})-(.10-b.x*.06976+b.y*.99756);w.y=.78+z;}
    vP=w.xyz;vC=color;vU=uv;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying vec3 vP,vN;varying vec4 vC;varying vec2 vU;varying float vG;uniform sampler2D Lg;uniform vec3 anh,nang,son,bu,bv;uniform float dg,den,sao,gap;
    vec3 banTrong(vec2 q){return texture2D(Lg,vec2(dot(bu,vec3(q,1.)),dot(bv,vec3(q,1.)))).rgb;}
    void main(){vec3 a=texture2D(Lg,vU).rgb;
    // chỗ mặt bàn vừa lộ ra khi gấp sách: lấy ánh sáng ở mép bên cạnh thay cho bóng cũ của sách
    if(gap>.01&&vG==0.&&vP.y<.7835){vec2 m=vec2(vP.x,-vP.z+(${DAY.toFixed(1)}))-vec2(.14,.10);vec2 b=vec2(m.x*.99756-m.y*.06976,m.x*.06976+m.y*.99756);
    if(b.x>-.405&&b.x<.02&&abs(b.y)<.295){vec3 T=vec3(1./(.03+b.x+.405),1./(.03+b.y+.295),1./(.03+.295-b.y));T/=T.x+T.y+T.z;
    #define VE(X,Y) banTrong(vec2(.14+(X)*.99756+(Y)*.06976,.10-(X)*.06976+(Y)*.99756))
    a=mix(a,VE(-.41,b.y)*T.x+VE(b.x,-.30)*T.y+VE(b.x,.30)*T.z,smoothstep(0.,.35,gap));}}a*=a*2.;a=mix(a,vec3(.22,.62,.40),vG*.9);vec3 al=pow(vC.a<.3?son:vC.rgb,vec3(2.2));float q=a.g*dg;q=q/(1.+.35*q);vec3 am=vec3(1.,.70,.40);
    vec3 o=al*(nang*a.r*mix(1.15,.55,sao)+anh*(a.b*.85+a.r*.15)+am*(.05+.10*den)+mix(am,vec3(1.,.82,.58),clamp(q*.7,0.,1.))*q*1.7);
    o*=mix(1.,.80,gap);if(vC.a>.55&&vC.a<.65)o=vec3(1.,.62,.26)*(.45+1.1*den+1.6*gap);
    if(vC.a>.65&&vC.a<.75)o=al*(.12+.5*a.b)+vec3(1.,.56,.20)*dg*(1.0+.5*smoothstep(1.55,1.25,vP.y));
    gl_FragColor=vec4(o,1.);${CUOI}}`,
    });
  // mặt bàn phẳng nên toạ độ ảnh sáng là hàm bậc nhất của vị trí: tính sẵn từ tam giác nằm dưới cuốn sách
  {
    const { g, k, lo } = Gb.khoi.goc!,
      P = g.attributes.position!,
      T2 = g.attributes.uv!,
      I = g.index!,
      d = (i: number): B3 => [P.getX(i) * k + lo.x, P.getY(i) * k + lo.y, P.getZ(i) * k + lo.z];
    let nhat = 0;
    for (let i = 0; i < I.count; i += 3) {
      const j: B3 = [I.getX(i), I.getX(i + 1), I.getX(i + 2)],
        q = j.map(d) as [B3, B3, B3];
      if (q.some((x) => Math.abs(x[2] - 0.78) > 0.004)) continue;
      const s2 = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      if (Math.abs(s2) <= nhat) continue;
      nhat = Math.abs(s2);
      const M = new THREE.Matrix3().set(q[0][0], q[0][1], 1, q[1][0], q[1][1], 1, q[2][0], q[2][1], 1).invert();
      U.bu = { value: new THREE.Vector3(T2.getX(j[0]), T2.getX(j[1]), T2.getX(j[2])).applyMatrix3(M) };
      U.bv = { value: new THREE.Vector3(T2.getY(j[0]), T2.getY(j[1]), T2.getY(j[2])).applyMatrix3(M) };
    }
  }
  const gocBan = new THREE.Group();
  gocBan.position.z = DAY;
  {
    const q = new THREE.Group();
    q.rotation.x = -Math.PI / 2;
    q.add(dat(new THREE.Mesh(Gb.khoi.goc.g, mGoc), Gb.khoi.goc));
    gocBan.add(q);
  }
  gocBan.visible = false;
  s.add(gocBan);
  {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), new THREE.MeshBasicMaterial({ color: '#6b2c14' }));
    e.position.set(0, -2.9, 1.16);
    gocBan.add(e);
  } // vách trước bàn, che khoảng trống khi màn cao
  // hơi nóng trên cốc
  const hoi = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.75),
    new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform float t;${NHIEU}void main(){float x=u.x-.5+(nh(vec2(u.y*3.-t*.5,1.))-.5)*.5*u.y;float a=smoothstep(.20,.0,abs(x))*smoothstep(0.,.15,u.y)*smoothstep(1.,.35,u.y)*nh(vec2(u.x*5.,u.y*4.-t*.8));gl_FragColor=vec4(1.,.95,.88,a*.34);}`,
    }),
  );
  hoi.position.set(1.12, 1.37, -0.72);
  gocBan.add(hoi);

  /* bạn học: đất nặn mềm, sáng bằng đèn bàn của chính họ */
  const mThu = () =>
    new THREE.ShaderMaterial({
      vertexColors: true,
      uniforms: { ...U, den0: { value: new THREE.Vector3() }, sang: { value: 1 }, bo: { value: 0 } },
      vertexShader: `${KHOP_VS}varying vec3 vP,vN;varying vec4 vC;varying float vK;void main(){float k=khop.z/255.;mat4 M=J[int(khop.x+.5)]*(1.-k)+J[int(khop.y+.5)]*k;vK=khop.w/254.;vec4 w=M*vec4(position,1.);vP=w.xyz;vN=mat3(M)*normal;vC=color;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying vec3 vP,vN;varying vec4 vC;varying float vK;uniform vec3 den0,anh,nang,giua;uniform float sang,den,bo,hai;${NHIEU}
    void main(){vec3 n=normalize(vN);vec3 c=pow(vC.rgb,vec3(2.2));
    if(vC.a<.25){float s=sin(vP.y*190.)*.5+.5;c*=.86+.14*s;}
    vec3 l=den0-vP;float r=length(l);l/=r;float w=clamp((dot(n,l)+.45)/1.45,0.,1.);float d=w*w*1.5/(.35+r*r*1.6);
    vec3 v=normalize(cameraPosition-vP);float rim=pow(1.-max(dot(n,v),0.),3.);
    vec3 L=anh*(.40+.22*n.y+.22*max(dot(n,normalize(vec3(-.2,.5,.8))),0.))+vec3(1.,.74,.46)*hai*(.42+.40*max(n.y,0.))+vec3(1.,.70,.40)*(d*1.45+.10)*sang+nang*rim*(.55+.6*max(-n.z,0.))+vec3(1.,.86,.62)*step(.25,vC.a)*step(vC.a,.75)*pow(w,14.)*sang*.9;
    vec3 kh=mix(vec3(.50,.36,.34),vec3(1.),smoothstep(.15,.95,vK));gl_FragColor=vec4(c*L*kh+vec3(1.,.72,.4)*bo*rim,1.);${CUOI}}`,
    });
  const NHOM: Ngoi[] = [];
  let trongGoc = false;
  const datCho = (n: Ngoi, goc: number) => {
    n.goc = goc;
    const { m: M, den: q } = A.goc[goc]!;
    n.g.matrix.set(...M[0], ...M[1], ...M[2], ...M[3]);
    (n.m.uniforms.den0!.value as THREE.Vector3).set(q[0], q[2] + 0.02, -q[1]);
  };
  /** Người dựng sẵn nhưng chưa ngồi trong phòng: dùng để chụp ô phòng. */
  const soan = (goc: number, nv: NhanVat, toi: boolean, dang: Dang): Ngoi => {
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    truc.add(g);
    const m = mThu(),
      nguoi = taoNguoi(B.khoi, m, nv);
    g.add(nguoi.than);
    const n: Ngoi = { goc, toi, g, nguoi, m, dang, pha: Math.random() * 9, e: { gat: 0, vay: 0, nhin: 0 }, hd: null, rieng: 20 + Math.random() * 70 };
    datCho(n, goc);
    g.visible = false;
    return n;
  };
  const thu = (...a: Parameters<typeof soan>): Ngoi => {
    const n = soan(...a);
    NHOM.push(n);
    return n;
  };
  const bo = (n: Ngoi) => {
    const i = NHOM.indexOf(n);
    if (i >= 0) NHOM.splice(i, 1);
    truc.remove(n.g);
    n.nguoi.luoi.geometry.dispose();
    n.m.dispose();
  };
  // động tác một lần, dài bao nhiêu giây
  const DAI: Record<DongTac, number> = { chao: 1.9, bat: 1.7, gat: 1.6, vuon: 2.8, tai: 0.8, duoi: 1.9 };
  const lam = (n: Ngoi, ten: DongTac, tre = 0) => {
    if (!giam) n.hd = { ten, t: -tre };
  };

  /* trời, núi, nước */
  const troi = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 24),
    new THREE.ShaderMaterial({
      uniforms: U,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 d;${NHIEU}${TROI}void main(){vec3 n=normalize(d);vec3 c=mauTroi(n);float a=atan(n.x,-n.z),h=max(n.y+.13,0.);float r=distance(vec2(a,h*1.05),tam);
    c=mix(c,cau*1.5,smoothstep(.024,.0215,r)*(1.-mua));
    float m=fbm(vec2(a*3.2+t*.004,h*13.))*fbm(vec2(a*7.-t*.003,h*22.+3.));m=smoothstep(.20,.46,m)*smoothstep(.02,.12,h)*smoothstep(.75,.25,h);c=mix(c,mix(giua,chan,.62)+cau*.10,m*mix(.55,.9,mua)*mix(1.,.35,sao));
    vec2 g=vec2(a*46.,h*62.),i=floor(g);float b=bam(i);vec2 q=fract(g)-.5-(vec2(bam(i+3.),bam(i+9.))-.5)*.7;c+=vec3(.95,.95,1.)*sao*step(.86,b)*smoothstep(.085*(b-.55)*2.,.0,length(q))*(.55+.45*sin(t*(1.+b*2.)+b*40.))*smoothstep(.05,.22,h);
    gl_FragColor=vec4(c,1.);${CUOI}}`,
    }),
  );
  s.add(troi);
  const nui = (z: number, cao: number, buoc: number, hat: number, tl: number, thong: number) => {
    const n = 420,
      r = 230,
      v: number[] = [],
      ix: number[] = [];
    const f = (u: number) => {
      let a = 0,
        k = 1,
        q = hat;
      for (let i = 0; i < 5; i++) {
        a += Math.sin(u * k * buoc + q) / k;
        k *= 2.07;
        q = q * 1.7 + 2;
      }
      return a;
    };
    for (let i = 0; i <= n; i++) {
      const X = (i / n - 0.5) * r;
      let y = cao * (0.62 + 0.3 * f(X * 0.05));
      if (thong) y += (i % 2 ? 0.0 : 1) * (0.5 + 0.7 * Math.abs(Math.sin(i * 12.9))) * thong;
      v.push(X, -3.5, z, X, Math.max(0.2, y) - 2.6, z);
      if (i < n) {
        const j = i * 2;
        ix.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(ix);
    s.add(
      new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          uniforms: { ...U, tl: { value: tl }, cao: { value: cao } },
          vertexShader: 'varying float y;varying vec3 p;void main(){y=position.y+2.6;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader: `varying float y;varying vec3 p;uniform vec3 nuiXa,nuiGan,chan;uniform float tl,cao,sao;${NHIEU}void main(){vec3 c=mix(nuiGan,nuiXa,tl);c=mix(mix(c,chan,.50+.25*tl),c,smoothstep(0.,cao*.75,y));
      float w=step(.988,bam(floor(p.xy*vec2(9.,10.))))*step(y,1.5)*step(.35,y)*step(.5,1.-tl);c+=vec3(1.,.62,.25)*w*sao*1.4;gl_FragColor=vec4(c,1.);${CUOI}}`,
        }),
      ),
    );
  };
  nui(-96, 13, 1.7, 1.3, 1, 0);
  nui(-78, 8, 2.4, 4.1, 0.62, 0);
  nui(-62, 4.2, 3.1, 2.2, 0.3, 0.25);
  nui(-49, 1.7, 4.2, 7.7, 0.02, 0.45);

  // nước: soi trời bằng công thức, không vẽ cảnh lần hai
  const nuoc = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 46),
    new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: 'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader: `uniform vec3 nuiGan,nuiXa;varying vec3 p;${NHIEU}${TROI}void main(){vec3 v=normalize(p-cameraPosition);vec2 q=p.xz;float r=length(p-cameraPosition);
    float a=nh(vec2(q.x*.8+t*.2,q.y*2.6+t*.5))-.5,b=nh(vec2(q.x*2.1-t*.35,q.y*6.-t*.6))-.5;float u=clamp((-6.-p.z)/42.,0.,1.);
    vec3 d=normalize(vec3(v.x+a*.05,.02+(1.-u)*.42+(a+b)*.10,v.z));vec3 c=mauTroi(vec3(d.x,d.y-.13,d.z));c=mix(c,mix(nuiGan,nuiXa,.35),smoothstep(.70,.98,u+a*.16)*.8);c=mix(c,mix(dinh,nuiGan,.4),.30*(1.-u));
    c+=mix(chan,cau,.5)*smoothstep(.34,.55,a+b*.6+.12)*mix(.20,.07,sao);float g=abs(v.x/max(.001,-v.z)-tam.x);c+=cau*smoothstep(.09,.0,g)*smoothstep(-.12,.38,a+b)*mix(.55,.22,sao)*(1.-mua);gl_FragColor=vec4(c*mix(1.,.55,sao),1.);${CUOI}}`,
    }),
  );
  nuoc.rotation.x = -Math.PI / 2;
  nuoc.position.set(0, -2.6, -28.5);
  s.add(nuoc);

  /* hào quang quanh đèn: tấm mờ cộng sáng, rẻ hơn hậu kỳ */
  const quang = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!,
      g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,150,1)');
    g.addColorStop(0.18, 'rgba(255,180,96,.46)');
    g.addColorStop(0.5, 'rgba(255,150,70,.12)');
    g.addColorStop(1, 'rgba(255,140,60,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const hao = (x: number, y: number, z: number, r: number, a = 1) => {
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: quang, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: a, toneMapped: false }),
    );
    m.position.set(x, y, z);
    m.scale.setScalar(r);
    s.add(m);
    return m;
  };
  const HG = A.goc.map(({ den }) => hao(den[0], den[2] + 0.08, -den[1] + 0.12, 0.95, 0.5));
  const yD = 5.0,
    HD = hao(0, yD, -0.6, 5, 0.3),
    HT = [-1, 1].flatMap((x) => [-3, 0, 3.05].map((y) => hao(x * 3.12, 2.72, -y, 0.9, 0.4)));
  const HB = hao(-0.62, 1.4, -0.9 + DAY, 1.9, 0),
    noc = new THREE.Group();
  s.add(noc);
  // dây đèn quanh cửa sổ ở bàn mình, sáng lên lúc nghỉ
  const HD2: THREE.Sprite[] = [];
  for (let i = 2; i < 39; i += 3) {
    const q = (Math.PI * i) / 40;
    HD2.push(hao(2.75 * Math.cos(q), 2.805 + 0.62 * Math.sin(q) - 0.05 * Math.abs(Math.sin((i * Math.PI) / 4)), DAY - 2.84, 0.62, 0));
  }
  // vệt nắng từ cửa sổ đổ xuống bàn
  const mV = new THREE.ShaderMaterial({
    uniforms: { ...U, m: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;uniform vec3 nang;uniform float t,m;${NHIEU}void main(){float a=smoothstep(0.,.18,u.x)*smoothstep(1.,.82,u.x)*smoothstep(0.,.55,u.y)*smoothstep(1.,.94,u.y)*(.55+.6*nh(vec2(u.x*7.+t*.05,u.y*1.5)));gl_FragColor=vec4(nang*a*m,1.);}`,
  });
  for (let i = 0; i < 3; i++) {
    const x = -1.3 + i * 1.3,
      w = 0.6,
      g = new THREE.BufferGeometry(),
      dx = -0.3 * 8,
      dz = 8,
      dy = -0.62 * 8;
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([x - w + dx, 5.6 + dy, -4.9 + dz, x + w + dx, 5.6 + dy, -4.9 + dz, x - w, 5.9, -4.9, x + w, 5.9, -4.9], 3),
    );
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const e = new THREE.Mesh(g, mV);
    e.renderOrder = 5;
    noc.add(e);
  }

  /* cánh hoa, đom đóm, mưa: một lượt vẽ mỗi loại */
  const hat = (n: number, vs: string, fs: string, them: THREE.ShaderMaterialParameters = {}) => {
    const g = new THREE.BufferGeometry(),
      a = new Float32Array(n * 4),
      p = new Float32Array(n * 3);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('h', new THREE.BufferAttribute(a, 4));
    const m = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...U, px: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: 'attribute vec4 h;uniform float t,px,sao,mua;varying float a;varying vec4 k;' + vs,
        fragmentShader: 'varying float a;varying vec4 k;' + fs,
        ...them,
      }),
    );
    m.frustumCulled = false;
    s.add(m);
    return m;
  };
  const R = Math.random,
    hoa = hat(
      nhe ? 26 : 54,
            'void main(){k=h;float q=fract(h.x+t*(.018+.014*h.y));vec3 p=vec3(-3.+q*7.+sin(t*.5+h.z*20.)*.4,5.6+h.y-q*(6.+h.w*2.),-6.4-h.z*2.);a=smoothstep(0.,.06,q)*smoothstep(1.,.85,q);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=px*.11/-m.z;}',
      `uniform vec3 anh;uniform float t;void main(){float r=t*(1.+k.y)+k.x*30.;vec2 p=(gl_PointCoord-.5)*mat2(cos(r),-sin(r),sin(r),cos(r));p.y/=.35+.6*abs(sin(r*.7+k.z*9.));if(length(p)>.45||a<.02)discard;gl_FragColor=vec4(vec3(.96,.55,.66)*(anh*.9+.25),a);${CUOI}}`,
    );
  const dom = hat(
    nhe ? 22 : 46,
        'void main(){k=h;vec3 p=vec3((h.x-.5)*6.,.9+h.y*4.4,(h.z-.5)*8.)+vec3(sin(t*.11+h.w*30.),sin(t*.09+h.x*20.)*.7,cos(t*.1+h.z*30.))*.5;a=.5*pow(.5+.5*sin(t*(.3+h.y*.3)+h.w*30.),2.);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=px*.045/-m.z;}',
    'void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.86,.45)*a*smoothstep(.5,0.,r)*smoothstep(.5,0.,r)*1.4,1.);}',
    { blending: THREE.AdditiveBlending },
  );
  const vMua: number[] = [];
  for (let i = 0; i < (nhe ? 260 : 600); i++) {
    const x = (R() - 0.5) * 9,
      y = R() * 16,
      z = -5.6 - R() * 7;
    vMua.push(x, y, z, x + 0.05, y + 0.55, z);
  }
  const gM = new THREE.BufferGeometry();
  gM.setAttribute('position', new THREE.Float32BufferAttribute(vMua, 3));
  const muaV = new THREE.LineSegments(
    gM,
    new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      vertexShader: 'uniform float t;void main(){vec3 p=position;p.y=mod(p.y-t*9.,16.)-6.;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader: 'uniform float mua;void main(){gl_FragColor=vec4(.75,.84,.9,.20*mua);}',
    }),
  );
  muaV.frustumCulled = false;
  s.add(muaV);

  // đốm sáng gửi lên đỉnh tháp khi xong phiên
  const dom2 = hao(0, 0, 0, 0.9, 0);

  /* ---------- camera: vừa khung vào phần màn trống ---------- */
  const T = { t: 20, bo: false, gio, nhin: 'thap' as Nhin, goc: 1, sang: 0, quet: 0, o: { tren: 90, duoi: 90, trai: 0, phai: 0 }, W: 1, HH: 1 };
  const doc_ = () => T.W < 900 && T.W < T.HH * 1.05;
  const NHIN: Record<Nhin, () => { c: B3; r: number; h: number; p: number; y: number }> = {
    thap: () => (T.HH < 480 ? { c: [0, 1.25, 0.1], r: 4.6, h: 3.3, p: 0.29, y: 0.06 } : doc_() ? { c: [0, 1.75, 0], r: 5.0, h: 6.2, p: 0.34, y: 0 } : { c: [0, 1.55, 0.1], r: 5.6, h: 5.0, p: 0.29, y: 0.06 }),
    cua: () => (doc_() ? { c: [-0.3, 2.02, -2.9], r: 3.05, h: 3.2, p: 0.13, y: 0 } : { c: [0, 1.86, -2.9], r: 5.6, h: 3.15, p: 0.115, y: 0 }),
    goc: () => {
      const q = A.goc[T.goc]!.m,
        sx = T.goc % 2 ? 1 : -1,
        dau = T.goc < 2;
      return {
        c: [q[0][3] - sx * (doc_() ? 0.34 : dau ? 0.62 : 0.1), dau ? 1.08 : 1.0, -q[1][3] + (dau ? 0 : -0.1)],
        r: 1.9,
        h: doc_() ? 1.72 : dau ? 1.5 : 1.7,
        p: dau ? 0.1 : 0.4,
        y: sx * (dau ? (doc_() ? -0.3 : -0.2) : -0.42),
      };
    },
  };
  const V = { c: new THREE.Vector3(3, 6, -8), d: 90, p: 0.1, y: 0.1, sx: 0, sy: 0 },
    dich = { c: new THREE.Vector3(), d: 1, p: 0, y: 0, sx: 0, sy: 0 };
  type Khung = ReturnType<(typeof NHIN)[Nhin]>;
  const tinh = (n: Khung, W: number, H: number, o: typeof T.o, ra: typeof dich) => {
    const w = Math.max(W * 0.3, W - o.trai - o.phai),
      h = Math.max(H * 0.3, H - o.tren - o.duoi),
      tg = Math.tan((cam.fov * Math.PI) / 360);
    ra.c.set(...n.c);
    ra.d = Math.max(n.h / (h / H), n.r / (w / H)) / (2 * tg);
    ra.p = n.p;
    ra.y = n.y;
    ra.sx = (o.trai - o.phai) / W;
    ra.sy = (o.duoi - o.tren) / H;
    return ra;
  };
  const ngam = () => tinh(NHIN[T.nhin](), T.W, T.HH, T.o, dich);
  const damp = (a: number, b: number, l: number, dt: number) => b + (a - b) * Math.exp(-l * dt);
  const cho = (dt: number, l = 2.6) => {
    V.c.x = damp(V.c.x, dich.c.x, l, dt);
    V.c.y = damp(V.c.y, dich.c.y, l, dt);
    V.c.z = damp(V.c.z, dich.c.z, l, dt);
    V.d = Math.exp(damp(Math.log(V.d), Math.log(dich.d), l, dt));
    for (const k of ['p', 'y', 'sx', 'sy'] as const) V[k] = damp(V[k], dich[k], l, dt);
  };
  const datMay = (m: THREE.PerspectiveCamera, v: typeof dich) => {
    const { y, p } = v;
    m.position.set(v.c.x + v.d * Math.sin(y) * Math.cos(p), Math.max(0.5, v.c.y + v.d * Math.sin(p)), v.c.z + v.d * Math.cos(y) * Math.cos(p));
    m.lookAt(v.c);
    m.updateProjectionMatrix();
    m.projectionMatrix.elements[8] = -v.sx;
    m.projectionMatrix.elements[9] = -v.sy;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    m.updateMatrixWorld();
  };

  const tayNghi = new THREE.Vector3(0.275, 0, -0.195).normalize(),
    h1 = new THREE.Vector3(),
    h2 = new THREE.Vector3(),
    qv = new THREE.Quaternion(),
    q2 = new THREE.Quaternion(),
    q3 = new THREE.Quaternion();
  /** Đưa cánh tay về hướng `a`, cẳng tay về hướng `b` (trong hệ của thân), nhiều ít theo `m`. */
  const gap = (tay: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, m: number, to: number) => {
    a.normalize();
    b.normalize();
    qv.setFromUnitVectors(tayNghi, a);
    q2.setFromUnitVectors(a, b);
    q3.copy(qv).invert().multiply(q2).multiply(qv);
    tay.quaternion.slerp(qv, m);
    tay.children[0]!.quaternion.slerp(q3, m);
    tay.scale.setScalar(1 + (to - 1) * m);
  };
  const cur = Object.fromEntries(MAUG.map((m) => [m, C(GIO[gio][m])])) as Record<(typeof MAUG)[number], THREE.Color>;
  const so = { ...GIO[gio], tam: [...GIO[gio].tam] as [number, number] };
  let xong: { t: number } | null = null,
    net = 1;
  const datMinh = (n: Ngoi) =>
    n.g.matrix.compose(
      new THREE.Vector3(-1.62, 0.6 - DAY, 0.655),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.72),
      new THREE.Vector3(0.62, 0.62, 0.62),
    );
  const k8 = U.k!.value as Float32Array;
  const buoc = (dt: number, t: number) => {
    U.t!.value = t;
    const g = GIO[T.gio],
      e = 1 - Math.exp(-1.8 * dt);
    for (const m of MAUG) {
      cur[m].lerp(C(g[m]), e);
      U[m]!.value.copy(cur[m]);
    }
    for (const k of ['den', 'sao', 'mua'] as const) {
      so[k] += (g[k] - so[k]) * e;
      U[k]!.value = so[k];
    }
    so.tam[0] += (g.tam[0] - so.tam[0]) * e;
    so.tam[1] += (g.tam[1] - so.tam[1]) * e;
    U.tam!.value.set(...so.tam);
    ngam();
    cho(dt);
    datMay(cam, V);
    const co = new Array<number>(8).fill(0),
      a = 1 - Math.exp(-4 * dt);
    for (const n of NHOM) {
      if (n.hd) {
        n.hd.t += dt;
        if (n.hd.t > DAI[n.hd.ten]) n.hd = null;
      }
      const hd = n.hd && n.hd.t >= 0 ? n.hd : null,
        q = (ten: DongTac) => (hd?.ten === ten ? hd.t : -1),
        len = (ten: DongTac, v = 0.3, r = 0.4) => {
          const x = q(ten);
          if (x < 0) return 0;
          const y = Math.min(1, x / v, (DAI[ten] - x) / r);
          return y * y * (3 - 2 * y);
        };
      const hoc = n.dang === 'hoc',
        vay = q('chao') >= 0,
        chuaBat = q('bat') >= 0 && q('bat') < 0.75;
      n.g.visible = !n.an && (!trongGoc || n.toi);
      co[n.goc] = hoc ? (chuaBat || (n.hd?.ten === 'bat' && n.hd.t < 0) ? 0 : 1) : n.dang === 'nghi' ? (trongGoc ? 0.22 : 0.55) : 0;
      const c = t + n.pha,
        x = n.e,
        nhin = Math.sin(c * 0.13) > 0.93 ? 1 : 0,
        ngoi = hoc || (trongGoc && n.dang === 'nghi');
      x.gat += ((ngoi && !vay && !chuaBat ? 1 : 0) - x.gat) * a;
      x.vay += ((vay ? 1 : 0) - x.vay) * a;
      x.nhin += ((hoc ? nhin : 0) - x.nhin) * a * 0.5;
      const { dau, tayp, tayt, cangp, cangt, than, duoi, taip, tait, mat, cuoi, but } = n.nguoi.p,
        tho = Math.sin(c * 1.5),
        vuon = len('vuon', 0.7, 0.7),
        gat = len('gat'),
        bat = len('bat'),
        phia = n.goc % 2 ? 1 : -1;
      than.scale.set(0.93 * (1 + tho * 0.006), 0.93 * (1 + tho * 0.006), 0.93 * (1 + tho * 0.01 + vuon * 0.055));
      // chào thì xoay cả người về phía mình, không chỉ ngoái đầu
      than.rotation.z = trongGoc ? 0 : phia * 0.75 * x.vay;
      const gd = gat * Math.sin(Math.max(0, q('gat')) * 8.2) ** 2; // gật hai cái
      dau.rotation.set(
        Math.sin(c * 0.31) * 0.03,
        0.1 + 0.3 * x.gat * (1 - 0.8 * x.nhin) - 0.16 * x.vay - 0.3 * vuon - 0.1 * bat + 0.24 * gd + tho * 0.008,
        Math.sin(c * 0.23) * 0.1 * x.gat +
          (trongGoc ? 0 : phia) * (0.3 * x.vay + 0.34 * (1 - x.gat)) +
          bat * (trongGoc ? 0.12 : 0.2) +
          gat * phia * (trongGoc ? 0 : 0.5) +
          x.nhin * 0.5 * Math.sin(n.pha),
      );
      dau.position.z = B.khoi[n.nguoi.nv.loai + '.dau']!.at[2] + tho * 0.004 - 0.03 * x.gat + 0.02 * vuon;
      dau.position.x = 0.045 + 0.05 * x.gat;
      const viet = hoc ? x.gat * (1 - x.nhin) * (1 - gat) * (1 - vuon) : 0,
        l = Math.sin(c * 0.5) > -0.35 ? 1 : 0;
      tayp.scale.setScalar(1);
      tayt.scale.setScalar(1);
      cangp.quaternion.identity();
      cangt.quaternion.identity();
      tayp.rotation.set(0, Math.sin(c * 9) * 0.02 * viet * l, 0.22 + (Math.sin(c * 11.3) * 0.03 + (((c * 0.22) % 1) - 0.5) * 0.16) * viet * l);
      tayt.rotation.set(0, 0, -0.22);
      // ở bàn mình: hai tay đỡ hai mép sách, lâu lâu lật trang
      if (n.nguoi.bet) {
        const lat = viet * Math.max(0, Math.sin(c * 0.4) - 0.93) * 14;
        tayp.rotation.set(0, 0.05 + tho * 0.008 - lat * 0.12, 0.02 + lat * 0.3);
        tayt.rotation.set(0, 0.05 + tho * 0.008, -0.02);
      }
      const tay = n.goc % 2 ? tayt : tayp;
      n.nguoi.an(but, (tay === tayp && x.vay > 0.12) || vuon > 0.05 || n.dang === 'cho'); /* vẫy hay vươn vai thì đặt bút xuống */
      if (x.vay > 0.01) {
        const ben = tay === tayp ? -1 : 1,
          lac = Math.sin(Math.max(0, q('chao')) * 9 - 1.2);
        // cánh tay chỉ đưa ngang ra, cẳng tay dựng lên rồi vẫy
        gap(tay, h1.set(-0.08, ben * 0.9, 0.26), h2.set(-0.12, ben * (0.55 + 0.36 * lac), 0.85), x.vay, 1.06);
      }
      // bật đèn: với tay về phía đèn rồi mới cầm bút
      if (bat > 0.001 && !n.nguoi.bet) gap(tay, h1.set(0.8, (tay === tayp ? -1 : 1) * 0.42, -0.16), h2.set(0.94, (tay === tayp ? -1 : 1) * 0.22, 0.14), bat, 1.04);
      // vươn vai: hai tay đi vòng ra ngoài rồi mới lên cao, không lướt qua mặt
      if (vuon > 0.001)
        for (const [e, b] of [
          [tayp, -1],
          [tayt, 1],
        ] as const) {
          const g = -0.45 + 1.1 * vuon;
          h1.set(0.4 * (1 - vuon) + 0.04, b * Math.cos(g), Math.sin(g));
          h2.set(0.3 * (1 - vuon) - 0.05, b * (1 - 0.52 * vuon), -0.35 + 1.3 * vuon);
          gap(e, h1, h2, Math.min(1, vuon * 2.2), 1 + 0.08 * vuon);
        }
      // nét riêng: vài chục giây mới có một lần, chỉ tai hoặc đuôi
      if ((n.rieng -= dt) < 0) {
        if (!n.hd) lam(n, coDuoi(n.nguoi.nv.loai) ? 'duoi' : 'tai');
        n.rieng = 50 + Math.random() * 70;
      }
      const rt = len('tai', 0.1, 0.2) * Math.sin(Math.max(0, q('tai')) * 26) * 0.2,
        vt = n.nguoi.nv.loai === 'vit' ? 15 : 6;
      duoi.rotation.z = len('duoi') * Math.sin(Math.max(0, q('duoi')) * vt) * (vt > 9 ? 0.38 : 0.3);
      (n.pha > 4.5 ? taip : tait).rotation.x = rt;
      // mắt: chớp nhẹ, cười nhắm mắt khi được cổ vũ, khi chào và khi vươn vai
      const vui = gat > 0.3 || vuon > 0.35 || x.vay > 0.5,
        ch = c % (4.4 + n.pha * 0.3) < 0.13;
      n.nguoi.an(cuoi, !vui);
      if (vui) n.nguoi.an(mat, true);
      else mat.scale.set(1, 1, ch ? 0.12 : 1);
      than.position.z = 0.455;
      const { sang, bo: vien } = n.m.uniforms as { sang: THREE.IUniform<number>; bo: THREE.IUniform<number> };
      sang.value += (co[n.goc]! * k8[n.goc]! - sang.value) * Math.min(1, a * 3);
      vien.value = damp(vien.value, gat > 0 ? 0.22 : 0, 4, dt);
    }
    for (let i = 0; i < 8; i++) {
      k8[i]! += (co[i]! * (0.45 + 0.55 * so.den) * (1 + 0.015 * Math.sin(t * 7 + i * 9) * Math.sin(t * 3.1 + i)) - k8[i]!) * a;
      HG[i]!.material.opacity = k8[i]! * 0.28;
    }
    const q = T.quet,
      ng = co.filter((x) => x > 0.9).length / 8;
    T.sang += (ng - T.sang) * a * 0.4;
    U.hai!.value = (0.16 + 0.62 * T.sang) * so.den + q * 0.55;
    HD.material.opacity = Math.min(0.8, U.hai!.value * 0.42 + q * 0.4);
    HD.scale.setScalar(4.5 + q * 4);
    mV.uniforms.m!.value = 0.16 * (1 - so.sao) * (1 - so.mua);
    U.cam2!.value = cam.position.y > 6.6 ? 1 : 0;
    for (const h of HT) h.material.opacity = 0.6 * U.hai!.value;
    {
      const n = NHOM.find((x) => x.toi),
        dang = n?.dang,
        bat = n?.hd?.ten === 'bat' && n.hd.t < 0.75,
        f = 1 - Math.exp(-(dang === 'hoc' ? 6 : 1.7) * dt);
      U.dg!.value += ((bat ? 0 : dang === 'hoc' ? 1 : dang === 'nghi' ? 0.16 : 0) - U.dg!.value) * f;
      U.gap!.value += ((dang === 'nghi' ? 1 : 0) - U.gap!.value) * f;
    }
    HB.material.opacity = trongGoc ? 0.42 * U.dg!.value : 0;
    for (const h of HD2) h.material.opacity = trongGoc ? (0.12 + 0.5 * so.den) * U.gap!.value : 0;
    if (xong) {
      xong.t += dt / 2.6;
      const v = Math.min(1, xong.t),
        w = v * v * (3 - 2 * v),
        p0 = A.goc[NHOM.find((x) => x.toi)?.goc ?? T.goc]!.den;
      dom2.position.set(p0[0] * (1 - w) + Math.sin(w * 9) * 0.5 * (1 - w), p0[2] + (yD - p0[2]) * w, -p0[1] * (1 - w) - 0.6 * w + 0.5 * Math.sin(Math.PI * w));
      dom2.material.opacity = Math.sin(Math.PI * Math.min(1, v * 1.02)) * 1;
      if (v >= 1) {
        T.quet = 1;
        xong = null;
        dom2.material.opacity = 0;
      }
    } else if (T.quet > 0.12) T.quet = Math.max(0.12, T.quet - dt * 0.055);
    hoa.visible = so.mua < 0.5;
    dom.visible = so.mua < 0.5;
    muaV.visible = so.mua > 0.02;
  };
  const coHat = (h: number) => {
    const px = h / (2 * Math.tan((cam.fov * Math.PI) / 360));
    for (const e of [hoa, dom]) e.material.uniforms.px!.value = px;
  };
  /** khung vẽ đang nằm trên trang (trong phòng) hay chỉ dùng để chụp */
  const coCho = () => cv.isConnected && cv.clientWidth > 0;
  const doi = () => {
    if (!coCho()) return;
    T.W = cv.clientWidth;
    T.HH = cv.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, nhe ? 1.5 : 2) * net;
    ve.setPixelRatio(dpr);
    ve.setSize(T.W, T.HH, false);
    cam.aspect = T.W / T.HH;
    coHat(T.HH * dpr);
  };
  const xemCo = new ResizeObserver(doi);
  xemCo.observe(cv);
  const nhay = (xa = 1) => {
    ngam();
    V.c.copy(dich.c);
    for (const k of ['p', 'y', 'sx', 'sy'] as const) V[k] = dich[k];
    V.d = dich.d * xa;
  };
  /** Đổi buổi ngay, không chuyển màu dần. */
  const apGio = (g: Gio) => {
    T.gio = g;
    for (const m of MAUG) cur[m].set(GIO[g][m]);
    Object.assign(so, GIO[g], { tam: [...GIO[g].tam] });
  };
  const veChinh = () => {
    if (coCho()) ve.render(s, cam);
  };

  /* chụp hình nhỏ: vẽ vào một góc của khung vẽ rồi chép ra, xong thì vẽ lại cảnh chính ngay trong cùng một nhịp */
  const cam3 = new THREE.PerspectiveCamera(cam.fov, 1, 0.1, 400);
  const V3 = { c: new THREE.Vector3(), d: 1, p: 0, y: 0, sx: 0, sy: 0 };
  const vung = (ra: HTMLCanvasElement, canh: THREE.Scene, may: THREE.PerspectiveCamera) => {
    let [w, h] = [ra.width, ra.height];
    if (coCho()) {
      const k = Math.min(1, cv.width / w, cv.height / h);
      [w, h] = [Math.floor(w * k), Math.floor(h * k)];
    } else if (cv.width < w || cv.height < h) {
      ve.setPixelRatio(1);
      ve.setSize(Math.max(w, cv.width), Math.max(h, cv.height), false);
    }
    const pr = ve.getPixelRatio();
    ve.setScissorTest(true);
    ve.setScissor(0, 0, w / pr, h / pr);
    ve.setViewport(0, 0, w / pr, h / pr);
    ve.render(canh, may);
    const x = ra.getContext('2d')!;
    x.drawImage(cv, 0, cv.height - h, w, h, 0, 0, ra.width, ra.height);
    ve.setScissorTest(false);
    ve.setViewport(0, 0, cv.width / pr, cv.height / pr);
  };
  const KHONG = { tren: 0, duoi: 0, trai: 0, phai: 0 };
  /** Khung nhỏ nhìn vào một ghế. Trả về false khi đang ở bàn mình. */
  const chupGhe = (ra: HTMLCanvasElement, goc: number, gio: Gio | null) => {
    if (trongGoc) return false;
    const cu = [T.gio, MAUG.map((m) => cur[m].clone()), { ...so, tam: [...so.tam] as [number, number] }] as const;
    const cao = ra.height > ra.width;
    const [sx, q] = [goc % 2 ? 1 : -1, A.goc[goc]!.m];
    tinh({ c: [q[0][3] - sx * 0.1, cao ? 1.0 : 1.12, -q[1][3]], r: cao ? 0.95 : 1.5, h: cao ? 1.7 : 1.12, p: 0.13, y: sx * -0.75 }, ra.width, ra.height, KHONG, V3);
    cam3.aspect = ra.width / ra.height;
    datMay(cam3, V3);
    if (gio) {
      apGio(gio);
      for (const m of MAUG) U[m]!.value.copy(cur[m]);
      for (const k of ['den', 'sao', 'mua'] as const) U[k]!.value = so[k];
      U.tam!.value.set(...so.tam);
    }
    // bàn hẹp nên người bên cạnh hay che mất: chỉ để lại người đang xem
    const hien = NHOM.map((x) => x.g.visible);
    for (const x of NHOM) x.g.visible = x.goc === goc;
    U.cam2!.value = 0;
    coHat(ra.height);
    vung(ra, s, cam3);
    NHOM.forEach((x, i) => (x.g.visible = hien[i]!));
    if (gio) {
      T.gio = cu[0];
      MAUG.forEach((m, i) => cur[m].copy(cu[1][i]!));
      Object.assign(so, cu[2]);
      for (const m of MAUG) U[m]!.value.copy(cur[m]);
      for (const k of ['den', 'sao', 'mua'] as const) U[k]!.value = so[k];
      U.tam!.value.set(...so.tam);
    }
    if (coCho()) coHat(cv.height);
    U.cam2!.value = cam.position.y > 6.6 ? 1 : 0;
    return true;
  };
  /** Chụp cả phòng với đúng những người này. `man`: khung hình y như lúc đã vào phòng. Chỉ dùng khi chưa vào phòng nào. */
  const chupPhong = (ra: HTMLCanvasElement, ds: readonly Ngoi[], gio: Gio, son: string, man?: { W: number; H: number; o: typeof T.o }) => {
    if (coCho()) return false;
    NHOM.splice(0, NHOM.length, ...ds);
    apGio(gio);
    datSon(son);
    T.sang = ds.filter((n) => n.dang === 'hoc').length / 8;
    if (man) [T.W, T.HH, T.o, T.nhin] = [man.W, man.H, man.o, 'thap'];
    for (let i = 0; i < 3; i++) buoc(1, 20 + i);
    const rong = ra.width / ra.height;
    if (man) nhay();
    const v = man ? V : tinh({ c: [0, rong > 3 ? 1.3 : 1.2, 0], r: 3.7, h: rong > 3 ? 2.5 : 3.2, p: 0.27, y: 0.05 }, ra.width, ra.height, KHONG, V3);
    cam3.aspect = rong;
    datMay(cam3, v);
    U.cam2!.value = cam3.position.y > 6.6 ? 1 : 0;
    coHat(ra.height);
    vung(ra, s, cam3);
    for (const n of ds) n.g.visible = false;
    NHOM.length = 0;
    return true;
  };
  ve.setClearAlpha(1);
  const s2 = new THREE.Scene(),
    c2 = new THREE.PerspectiveCamera(19, 1, 0.1, 20),
    g2 = new THREE.Group();
  g2.rotation.x = -Math.PI / 2;
  s2.add(g2);
  /** Mặt nhân vật trong ô tròn; `ca`: thấy cả áo và khăn. */
  const chanDung = (ra: HTMLCanvasElement, nv: NhanVat, ca: boolean) => {
    const luu = [U.anh!.value.clone(), U.nang!.value.clone(), U.hai!.value] as const;
    U.anh!.value.set('#f1ece4');
    U.nang!.value.set('#fff1d6');
    U.hai!.value = 0.45;
    const m = mThu(),
      n = taoNguoi(B.khoi, m, nv, !ca);
    n.than.position.set(0, 0, 0);
    n.than.scale.setScalar(1);
    n.an(n.p.but, true);
    n.p.tayp.rotation.z = 0.1;
    if (!ca) n.p.dau.position.set(0, 0, 0);
    g2.add(n.than);
    (m.uniforms.den0!.value as THREE.Vector3).set(1.2, ca ? 1.6 : 1, 0.9);
    m.uniforms.sang!.value = 0.7;
    if (ca) {
      c2.position.set(2.75, 0.56, 0.7);
      c2.lookAt(0, 0.43, 0);
    } else {
      const k = nv.loai === 'tho' || ['ngu', 'la', 'len', 'quyt'].includes(nv.doi) ? 1.22 : 1;
      c2.position.set(2.15 * k, 0.14, 0.5 * k);
      c2.lookAt(0, k > 1 ? 0.13 : 0.06, 0);
    }
    ra.getContext('2d')!.clearRect(0, 0, ra.width, ra.height);
    ve.setClearAlpha(0);
    vung(ra, s2, c2);
    ve.setClearAlpha(1);
    g2.remove(n.than);
    n.luoi.geometry.dispose();
    m.dispose();
    U.anh!.value.copy(luu[0]);
    U.nang!.value.copy(luu[1]);
    U.hai!.value = luu[2];
  };
  const datSon = (h: string) => {
    U.son!.value = C(h).convertLinearToSRGB();
  };
  const diem = new THREE.Vector3();
  /** Điểm trong phòng nằm ở đâu trên màn, px. */
  const chieu = (x: number, y: number, z: number): [number, number] => {
    diem.set(x, y, z).project(cam);
    return [(diem.x * 0.5 + 0.5) * T.W, (-diem.y * 0.5 + 0.5) * T.HH];
  };
  /** Vào hay rời bàn mình: đổi cảnh ngay, giao diện che bằng một nhịp mờ. */
  const vaoGoc = (n: Ngoi, vao: boolean) => {
    if (trongGoc !== vao) {
      trongGoc = vao;
      phong.visible = noc.visible = !vao;
      gocBan.visible = vao;
      for (const h of [HD, ...HT, ...HG]) h.visible = !vao;
      if (!vao) datCho(n, n.goc);
      n.nguoi.bet = vao;
      n.nguoi.mac(n.nguoi.nv);
    }
    if (vao) {
      datMinh(n);
      (n.m.uniforms.den0!.value as THREE.Vector3).set(-0.75, 1.45, -0.75 + DAY);
    }
    nhay(vao && !giam ? 1.1 : 1);
  };
  /** Đặt khung vẽ vào trang. `tiep`: camera đang ở đúng chỗ của hình bước vào phòng thì đi tiếp từ đó. */
  const ganVao = (o: HTMLElement, g: Gio, tiep: boolean) => {
    o.append(cv);
    T.nhin = 'thap';
    doi();
    apGio(g);
    T.quet = 0;
    xong = null;
    dom2.material.opacity = 0;
    if (!tiep) nhay(giam ? 1 : 1.2);
  };
  const goRa = () => {
    for (const n of [...NHOM]) {
      if (n.toi) vaoGoc(n, false);
      bo(n);
    }
    cv.remove();
  };
  return {
    T,
    cv,
    NHOM,
    thu,
    soan,
    ganVao,
    goRa,
    chupGhe,
    chupPhong,
    chanDung,
    bo,
    datCho: (n: Ngoi, goc: number) => (trongGoc && n.toi ? void (n.goc = goc) : datCho(n, goc)),
    lam,
    vaoGoc,
    buoc,
    /** dịch sẵn mọi chương trình vẽ và nạp ảnh góc bàn */
    san: async () => {
      const mau: NhanVat = { loai: 'vit', long: 'vang', doi: 'khong', vai: 'mo', kinh: 'khong', co: 'khong', ao: 'khong', mau: 'cham' };
      const n = soan(0, mau, false, 'cho');
      await ve.compileAsync(s, cam).catch(() => undefined);
      for (const a of [...(U.L!.value as THREE.Texture[]), U.Lg!.value as THREE.Texture]) {
        await nhip();
        ve.initTexture(a);
      }
      // nạp khối dần dần: vẽ một điểm ảnh, mỗi nhịp thêm một phần cảnh
      const phan = [truc, gocBan, noc, ...s.children.filter((e) => ![truc, gocBan, noc].includes(e as THREE.Group))];
      const hien = phan.map((e) => e.visible);
      ve.setSize(1, 1, false);
      for (const e of phan) e.visible = false;
      for (const [i, e] of phan.entries()) {
        if (i < 6) await nhip();
        e.visible = true;
        ve.render(s, cam);
        e.visible = false;
      }
      phan.forEach((e, i) => (e.visible = hien[i]!));
      bo(n);
    },
    ve: veChinh,
    dauNguoi: (goc: number) => chieu(A.goc[goc]!.m[0][3], 1.45, -A.goc[goc]!.m[1][3]),
    choTen: (goc: number) => chieu((goc % 2 ? 1 : -1) * 1.6, 0.92, -A.goc[goc]!.m[1][3]),
    ketPhien: () => {
      if (!giam) xong = { t: 0 };
    },
    son: datSon,
    /** máy chậm: vẽ ít điểm hơn */
    haNet: (n: number) => {
      net = n;
      doi();
    },
    huy: () => {
      T.bo = true;
      xemCo.disconnect();
      cv.remove();
      s.traverse((e) => {
        const m = e as THREE.Mesh;
        m.geometry?.dispose();
        for (const x of [m.material].flat()) (x as THREE.Material | undefined)?.dispose();
      });
      for (const a of [...(U.L!.value as THREE.Texture[]), U.Lg!.value as THREE.Texture, quang]) a.dispose();
      ve.dispose();
      ve.forceContextLoss();
    },
  };
}
export type ThuVien = Awaited<ReturnType<typeof dungCanh>>;
