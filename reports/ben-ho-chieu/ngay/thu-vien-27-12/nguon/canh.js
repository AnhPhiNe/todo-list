import * as THREE from 'three';
import { taoNguoi, coDuoi, KHOP_VS } from './nguoi.js';

/* ---------- đọc khối ---------- */
async function doc(url) {
  const b = await (await fetch(url)).arrayBuffer(), n = new DataView(b).getUint32(0, true), d = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), g0 = 4 + n;
  const ra = {};
  for (const k of d.khoi) {
    let o = g0 + k.o; const g = new THREE.BufferGeometry(), v = k.v;
    const lay = (T, m) => { const c = b.slice(o, o + v * m * T.BYTES_PER_ELEMENT); o += c.byteLength; return new T(c); };
    g.setAttribute('position', new THREE.BufferAttribute(lay(Int16Array, 4), 4)); g.setAttribute('normal', new THREE.BufferAttribute(lay(Int8Array, 4), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(lay(Uint8Array, 4), 4, true));
    if (k.uv) g.setAttribute('uv', new THREE.BufferAttribute(lay(Uint16Array, 2), 2, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(b.slice(o, o + k.i * 4)), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(16383, 16383, 16383), 30000);
    ra[k.ten] = { g, lo: new THREE.Vector3(...k.lo), k: k.k / 32767, at: k.at };
  }
  return { ...d, khoi: ra };
}

/* ---------- màu theo giờ ---------- */
const C = (h) => new THREE.Color(h);
// dinh, giua, chan trời; núi xa, núi gần; ánh chung, ánh mặt trời (trăng); đèn; sao
export const GIO = {
  sang: { dinh: '#6fa3d6', giua: '#f6c3ae', chan: '#ffe9c4', nuiXa: '#cfa8ba', nuiGan: '#5b7f7c', anh: '#e8dbe0', nang: '#ffd9a8', den: .62, sao: 0, tam: [-.05, .20], cau: '#fff0c8', mua: 0 },
  ngay: { dinh: '#3f97dc', giua: '#9ad2f0', chan: '#e9f6ee', nuiXa: '#8fbccf', nuiGan: '#3f8068', anh: '#f3f3ee', nang: '#fff1d6', den: .42, sao: 0, tam: [.5, .7], cau: '#fffbe6', mua: 0 },
  chieu: { dinh: '#5a4d97', giua: '#e5838b', chan: '#ffc987', nuiXa: '#a8668c', nuiGan: '#4a3a63', anh: '#c9a3a8', nang: '#ffb679', den: .95, sao: .1, tam: [.06, .125], cau: '#fff0b0', mua: 0 },
  dem: { dinh: '#0d1540', giua: '#253577', chan: '#5a6cab', nuiXa: '#34427f', nuiGan: '#141c45', anh: '#5d638c', nang: '#7f92d0', den: 1.15, sao: 1, tam: [-.07, .30], cau: '#f4f1df', mua: 0 },
  mua: { dinh: '#4b5f73', giua: '#7d929f', chan: '#b3c0c2', nuiXa: '#7f939d', nuiGan: '#3c5557', anh: '#a3b0b4', nang: '#9db0b8', den: 1.05, sao: 0, tam: [0, -.5], cau: '#93a3aa', mua: 1 },
};
const MAUG = ['dinh', 'giua', 'chan', 'nuiXa', 'nuiGan', 'anh', 'nang', 'cau'], U = { t: { value: 0 }, den: { value: 1 }, sao: { value: 1 }, mua: { value: 0 }, tam: { value: new THREE.Vector2() }, hai: { value: .25 }, goc: { value: 0 }, k: { value: new Float32Array(8) }, L: { value: [] }, son: { value: C('#7fa394') }, cam2: { value: 0 }, gap: { value: 0 } };
for (const m of MAUG) U[m] = { value: C('#000') };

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

const vatTinh = (them) => ({ uniforms: U, vertexShader: `varying vec3 vP,vN;varying vec4 vC;varying vec2 vU;varying float vF;void main(){vec4 w=modelMatrix*vec4(position.xyz,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vC=color;vU=uv;vec4 m=viewMatrix*w;vF=-m.z;gl_Position=projectionMatrix*m;}`, ...them });

/* ---------- cảnh ---------- */
export async function dungCanh(cv, { nhe = false } = {}) {
  const [A, B, Gb] = await Promise.all([doc('mo/canh.bin'), doc('mo/thu.bin'), doc('mo/goc.bin')]);
  const tx = new THREE.TextureLoader(); U.L.value = await Promise.all([0, 1, 2, 3, 4].map((i) => tx.loadAsync(`mo/sang${i}.webp`)));
  for (const m of U.L.value) m.anisotropy = 4;
  U.Lg = { value: U.L.value.pop() }; U.dg = { value: 1 };
  const ve = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); ve.toneMapping = THREE.ACESFilmicToneMapping; ve.toneMappingExposure = 1.08;
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .1, 400);
  const dat = (e, m) => { e.scale.setScalar(m.k); e.position.copy(m.lo); return e; };
  const truc = new THREE.Group(); truc.rotation.x = -Math.PI / 2; s.add(truc); // Blender đưa lên là Z

  // phòng: màu đỉnh nhân bốn ảnh sáng nướng sẵn; mỗi đèn bàn một kênh màu nên bật tắt riêng được
  const mPhong = new THREE.ShaderMaterial({ uniforms: U, vertexColors: true, vertexShader: `varying vec3 vP,vN;varying vec4 vC;varying vec2 vU;void main(){vec4 w=modelMatrix*vec4(position.xyz,1.);vP=w.xyz;vN=mat3(modelMatrix)*normal;vC=color;vU=uv;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 vP,vN;varying vec4 vC;varying vec2 vU;uniform sampler2D L[4];uniform vec3 anh,nang,son,chan;uniform float k[8],den,hai,sao,cam2;
    void main(){if(cam2>.5&&vP.y>6.9&&vP.z>-4.5)discard;
    vec3 a=texture2D(L[0],vU).rgb,b=texture2D(L[1],vU).rgb,c=texture2D(L[2],vU).rgb,d=texture2D(L[3],vU).rgb;a*=a*2.;b*=b*2.;c*=c*2.;d*=d*2.;
    vec3 al=pow(vC.a<.3?son:vC.rgb,vec3(2.2));float q=b.r*k[0]+b.g*k[1]+b.b*k[2]+c.r*k[3]+c.g*k[4]+c.b*k[5]+d.r*k[6]+d.g*k[7];
    q=q*.62/(1.+.55*q);vec3 am=vec3(1.,.70,.40);vec3 S=nang*a.r*mix(1.25,.5,sao)+anh*(a.b*.95+a.r*.18)+am*a.g*hai*2.6+mix(am,vec3(1.,.82,.58),clamp(q*.8,0.,1.))*q*2.2;
    vec3 o=al*S;
    if(vC.a>.55&&vC.a<.65)o=vec3(1.,.58,.22)*(.30+1.7*hai);
    if(vC.a>.65&&vC.a<.75){int j=int(floor((2.25-(-vP.z)*-1.)/1.5+.5));int i=(3-j)*0;float g=0.;for(int n=0;n<8;n++){float z=2.25-floor(float(n)*.5)*1.5-.3;float x=mod(float(n),2.)*2.-1.;if(abs(vP.z-z)<.45&&vP.x*x>0.)g=k[n];}o=al*(S*.6+.12)+vec3(1.,.56,.20)*g*(.85+.55*smoothstep(1.17,1.0,vP.y));}
    if(vP.z<-5.6)o=al*(anh*.75+nang*.35);
    gl_FragColor=vec4(o,1.);${CUOI}}` });
  const phong = dat(new THREE.Mesh(A.khoi.phong.g, mPhong), A.khoi.phong); phong.frustumCulled = false; truc.add(phong);

  // góc bàn mình: một cảnh riêng, cửa sổ trùng mặt cửa sổ thư viện nên dùng chung trời, hồ, mưa
  const DAY = -2, mGoc = new THREE.ShaderMaterial({ uniforms: U, vertexColors: true,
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
    gl_FragColor=vec4(o,1.);${CUOI}}` });
  // mặt bàn phẳng nên toạ độ ảnh sáng là hàm bậc nhất của vị trí: tính sẵn từ tam giác nằm dưới cuốn sách
  { const { g, k, lo } = Gb.khoi.goc, P = g.attributes.position, T2 = g.attributes.uv, I = g.index, d = (i) => [P.getX(i) * k + lo.x, P.getY(i) * k + lo.y, P.getZ(i) * k + lo.z]; let nhat = 0;
    for (let i = 0; i < I.count; i += 3) { const j = [I.getX(i), I.getX(i + 1), I.getX(i + 2)], q = j.map(d); if (q.some((x) => Math.abs(x[2] - .78) > .004)) continue; const s2 = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(s2) <= nhat) continue; nhat = Math.abs(s2); const M = new THREE.Matrix3().set(...q.flatMap((x) => [x[0], x[1], 1])).invert(); U.bu = { value: new THREE.Vector3(...j.map((x) => T2.getX(x))).applyMatrix3(M) }; U.bv = { value: new THREE.Vector3(...j.map((x) => T2.getY(x))).applyMatrix3(M) }; } }
  const gocBan = new THREE.Group(); gocBan.position.z = DAY; { const q = new THREE.Group(); q.rotation.x = -Math.PI / 2; q.add(dat(new THREE.Mesh(Gb.khoi.goc.g, mGoc), Gb.khoi.goc)); gocBan.add(q); } gocBan.visible = false; s.add(gocBan);
  { const e = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), new THREE.MeshBasicMaterial({ color: '#6b2c14' })); e.position.set(0, -2.9, 1.16); gocBan.add(e); } // vách trước bàn, che khoảng trống khi màn cao
  // hơi nóng trên cốc
  const hoi = new THREE.Mesh(new THREE.PlaneGeometry(.26, .75), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform float t;${NHIEU}void main(){float x=u.x-.5+(nh(vec2(u.y*3.-t*.5,1.))-.5)*.5*u.y;float a=smoothstep(.20,.0,abs(x))*smoothstep(0.,.15,u.y)*smoothstep(1.,.35,u.y)*nh(vec2(u.x*5.,u.y*4.-t*.8));gl_FragColor=vec4(1.,.95,.88,a*.34);}` })); hoi.position.set(1.12, 1.37, -.72); gocBan.add(hoi);

  /* bạn học: đất nặn mềm, sáng bằng đèn bàn của chính họ */
  const mThu = () => new THREE.ShaderMaterial({ vertexColors: true, uniforms: { ...U, den0: { value: new THREE.Vector3() }, sang: { value: 1 }, bo: { value: 0 } },
    vertexShader: `${KHOP_VS}varying vec3 vP,vN;varying vec4 vC;void main(){mat4 M=J[int(khop.x+.5)];vec4 w=M*vec4(position,1.);vP=w.xyz;vN=mat3(M)*normal;vC=color;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 vP,vN;varying vec4 vC;uniform vec3 den0,anh,nang,giua;uniform float sang,den,bo,hai;${NHIEU}
    void main(){vec3 n=normalize(vN);vec3 c=pow(vC.rgb,vec3(2.2));
    if(vC.a<.25){float s=sin(vP.y*190.)*.5+.5;c*=.86+.14*s;}
    vec3 l=den0-vP;float r=length(l);l/=r;float w=clamp((dot(n,l)+.45)/1.45,0.,1.);float d=w*w*1.5/(.35+r*r*1.6);
    vec3 v=normalize(cameraPosition-vP);float rim=pow(1.-max(dot(n,v),0.),3.);
    vec3 L=anh*(.40+.22*n.y+.22*max(dot(n,normalize(vec3(-.2,.5,.8))),0.))+vec3(1.,.74,.46)*hai*(.42+.40*max(n.y,0.))+vec3(1.,.70,.40)*(d*1.45+.10)*sang+nang*rim*(.55+.6*max(-n.z,0.))+vec3(1.,.86,.62)*step(.25,vC.a)*step(vC.a,.75)*pow(w,14.)*sang*.9;
    gl_FragColor=vec4(c*L+vec3(1.,.72,.4)*bo*rim,1.);${CUOI}}` });
  const NHOM = [];
  const thu = (goc, o) => {
    const g = new THREE.Group(); g.matrixAutoUpdate = false; const M = A.goc[goc].m; g.matrix.set(...M[0], ...M[1], ...M[2], ...M[3]); truc.add(g);
    const m = mThu(), nv = taoNguoi(B.khoi, m, o.nv); g.add(nv.than);
    m.uniforms.den0.value.set(A.goc[goc].den[0], A.goc[goc].den[2] + .02, -A.goc[goc].den[1]);
    const n = { goc, o, g, than: nv.than, p: nv.p, nguoi: nv, m, dang: o.dang, pha: Math.random() * 9, e: { gat: 0, vay: 0, nhin: 0, vuon: 0 }, hd: null, rieng: 20 + Math.random() * 70 }; NHOM.push(n); return n;
  };
  // động tác một lần, dài bao nhiêu giây
  const DAI = { chao: 1.9, bat: 1.7, gat: 1.6, vuon: 2.8, tai: .8, duoi: 1.9 };
  const lam = (n, ten, tre = 0) => { if (!T.giam) n.hd = { ten, t: -tre }; };

  /* trời, núi, nước */
  const troi = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 24), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;${NHIEU}${TROI}void main(){vec3 n=normalize(d);vec3 c=mauTroi(n);float a=atan(n.x,-n.z),h=max(n.y+.13,0.);float r=distance(vec2(a,h*1.05),tam);
    c=mix(c,cau*1.5,smoothstep(.024,.0215,r)*(1.-mua));
    float m=fbm(vec2(a*3.2+t*.004,h*13.))*fbm(vec2(a*7.-t*.003,h*22.+3.));m=smoothstep(.20,.46,m)*smoothstep(.02,.12,h)*smoothstep(.75,.25,h);c=mix(c,mix(giua,chan,.62)+cau*.10,m*mix(.55,.9,mua)*mix(1.,.35,sao));
    vec2 g=vec2(a*46.,h*62.),i=floor(g);float b=bam(i);vec2 q=fract(g)-.5-(vec2(bam(i+3.),bam(i+9.))-.5)*.7;c+=vec3(.95,.95,1.)*sao*step(.86,b)*smoothstep(.085*(b-.55)*2.,.0,length(q))*(.55+.45*sin(t*(1.+b*2.)+b*40.))*smoothstep(.05,.22,h);
    gl_FragColor=vec4(c,1.);${CUOI}}` })); s.add(troi);
  const nui = (z, cao, buoc, hat, tl, thong) => {
    const n = 420, r = 230, v = [], x = [], ix = []; const f = (u) => { let a = 0, k = 1, q = hat; for (let i = 0; i < 5; i++) { a += Math.sin(u * k * buoc + q) / k; k *= 2.07; q = q * 1.7 + 2; } return a; };
    for (let i = 0; i <= n; i++) { const X = (i / n - .5) * r; let y = cao * (.62 + .30 * f(X * .05)); if (thong) y += (i % 2 ? .0 : 1) * (.5 + .7 * Math.abs(Math.sin(i * 12.9))) * thong; v.push(X, -3.5, z, X, Math.max(.2, y) - 2.6, z); x.push(0, 1); if (i < n) { const j = i * 2; ix.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix);
    s.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, tl: { value: tl }, cao: { value: cao } }, vertexShader: 'varying float y;varying vec3 p;void main(){y=position.y+2.6;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying float y;varying vec3 p;uniform vec3 nuiXa,nuiGan,chan;uniform float tl,cao,sao;${NHIEU}void main(){vec3 c=mix(nuiGan,nuiXa,tl);c=mix(mix(c,chan,.50+.25*tl),c,smoothstep(0.,cao*.75,y));
      float w=step(.988,bam(floor(p.xy*vec2(9.,10.))))*step(y,1.5)*step(.35,y)*step(.5,1.-tl);c+=vec3(1.,.62,.25)*w*sao*1.4;gl_FragColor=vec4(c,1.);${CUOI}}` })));
  };
  nui(-96, 13, 1.7, 1.3, 1, 0); nui(-78, 8, 2.4, 4.1, .62, 0); nui(-62, 4.2, 3.1, 2.2, .30, .25); nui(-49, 1.7, 4.2, 7.7, .02, .45);

  // nước: soi trời bằng công thức, không vẽ cảnh lần hai
  const nuoc = new THREE.Mesh(new THREE.PlaneGeometry(160, 46), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
    fragmentShader: `uniform vec3 nuiGan,nuiXa;varying vec3 p;${NHIEU}${TROI}void main(){vec3 v=normalize(p-cameraPosition);vec2 q=p.xz;float r=length(p-cameraPosition);
    float a=nh(vec2(q.x*.8+t*.2,q.y*2.6+t*.5))-.5,b=nh(vec2(q.x*2.1-t*.35,q.y*6.-t*.6))-.5;float u=clamp((-6.-p.z)/42.,0.,1.);
    vec3 d=normalize(vec3(v.x+a*.05,.02+(1.-u)*.42+(a+b)*.10,v.z));vec3 c=mauTroi(vec3(d.x,d.y-.13,d.z));c=mix(c,mix(nuiGan,nuiXa,.35),smoothstep(.70,.98,u+a*.16)*.8);c=mix(c,mix(dinh,nuiGan,.4),.30*(1.-u));
    c+=mix(chan,cau,.5)*smoothstep(.34,.55,a+b*.6+.12)*mix(.20,.07,sao);float g=abs(v.x/max(.001,-v.z)-tam.x);c+=cau*smoothstep(.09,.0,g)*smoothstep(-.12,.38,a+b)*mix(.55,.22,sao)*(1.-mua);gl_FragColor=vec4(c*mix(1.,.55,sao),1.);${CUOI}}` }));
  nuoc.rotation.x = -Math.PI / 2; nuoc.position.set(0, -2.6, -28.5); s.add(nuoc);

  /* hào quang quanh đèn: tấm mờ cộng sáng, rẻ hơn hậu kỳ */
  const quang = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,214,150,1)'); g.addColorStop(.18, 'rgba(255,180,96,.46)'); g.addColorStop(.5, 'rgba(255,150,70,.12)'); g.addColorStop(1, 'rgba(255,140,60,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const hao = (x, y, z, r, a = 1) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: quang, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: a, toneMapped: false })); m.position.set(x, y, z); m.scale.setScalar(r); s.add(m); return m; };
  const HG = A.goc.map(({ den }) => hao(den[0], den[2] + .08, -den[1] + .12, .95, .5));
  const yD = 5.0, HD = hao(0, yD, -.6, 5, .3), HT = [-1, 1].flatMap((x) => [-3, 0, 3.05].map((y) => hao(x * 3.12, 2.72, -y, .9, .4)));
  const HB = hao(-.62, 1.40, -.90 + DAY, 1.9, 0), noc = new THREE.Group(); s.add(noc);
  // dây đèn quanh cửa sổ ở bàn mình, sáng lên lúc nghỉ
  const HD2 = []; for (let i = 2; i < 39; i += 3) { const q = Math.PI * i / 40; HD2.push(hao(2.75 * Math.cos(q), 2.805 + .62 * Math.sin(q) - .05 * Math.abs(Math.sin(i * Math.PI / 4)), DAY - 2.84, .62, 0)); }
  // vệt nắng từ cửa sổ đổ xuống bàn
  const mV = new THREE.ShaderMaterial({ uniforms: { ...U, m: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform vec3 nang;uniform float t,m;${NHIEU}void main(){float a=smoothstep(0.,.18,u.x)*smoothstep(1.,.82,u.x)*smoothstep(0.,.55,u.y)*smoothstep(1.,.94,u.y)*(.55+.6*nh(vec2(u.x*7.+t*.05,u.y*1.5)));gl_FragColor=vec4(nang*a*m,1.);}` });
  for (let i = 0; i < 3; i++) { const x = -1.3 + i * 1.3, w = .6, g = new THREE.BufferGeometry(), dx = -.30 * 8, dz = 8, dy = -.62 * 8; g.setAttribute('position', new THREE.Float32BufferAttribute([x - w + dx, 5.6 + dy, -4.9 + dz, x + w + dx, 5.6 + dy, -4.9 + dz, x - w, 5.9, -4.9, x + w, 5.9, -4.9], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); g.setIndex([0, 1, 2, 2, 1, 3]); const e = new THREE.Mesh(g, mV); e.renderOrder = 5; noc.add(e); }

  /* cánh hoa, đom đóm, mưa: một lượt vẽ mỗi loại */
  const hat = (n, f, vs, fs, them = {}) => { const g = new THREE.BufferGeometry(), a = new Float32Array(n * 4), p = new Float32Array(n * 3); for (let i = 0; i < n; i++) f(a, i * 4); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('h', new THREE.BufferAttribute(a, 4)); const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, px: { value: 1 } }, transparent: true, depthWrite: false, vertexShader: 'attribute vec4 h;uniform float t,px,sao,mua;varying float a;varying vec4 k;' + vs, fragmentShader: 'varying float a;varying vec4 k;' + fs, ...them })); m.frustumCulled = false; s.add(m); return m; };
  const R = Math.random, hoa = hat(nhe ? 26 : 54, (a, i) => a.set([R(), R(), R(), R()], i), 'void main(){k=h;float q=fract(h.x+t*(.018+.014*h.y));vec3 p=vec3(-3.+q*7.+sin(t*.5+h.z*20.)*.4,5.6+h.y-q*(6.+h.w*2.),-6.4-h.z*2.);a=smoothstep(0.,.06,q)*smoothstep(1.,.85,q);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=px*.11/-m.z;}',
    `uniform vec3 anh;uniform float t;void main(){float r=t*(1.+k.y)+k.x*30.;vec2 p=(gl_PointCoord-.5)*mat2(cos(r),-sin(r),sin(r),cos(r));p.y/=.35+.6*abs(sin(r*.7+k.z*9.));if(length(p)>.45||a<.02)discard;gl_FragColor=vec4(vec3(.96,.55,.66)*(anh*.9+.25),a);${CUOI}}`);
  const dom = hat(nhe ? 22 : 46, (a, i) => a.set([R(), R(), R(), R()], i), 'void main(){k=h;vec3 p=vec3((h.x-.5)*6.,.9+h.y*4.4,(h.z-.5)*8.)+vec3(sin(t*.11+h.w*30.),sin(t*.09+h.x*20.)*.7,cos(t*.1+h.z*30.))*.5;a=.5*pow(.5+.5*sin(t*(.3+h.y*.3)+h.w*30.),2.);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=px*.045/-m.z;}', 'void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.86,.45)*a*smoothstep(.5,0.,r)*smoothstep(.5,0.,r)*1.4,1.);}', { blending: THREE.AdditiveBlending });
  const vMua = []; for (let i = 0; i < (nhe ? 260 : 600); i++) { const x = (R() - .5) * 9, y = R() * 16, z = -5.6 - R() * 7; vMua.push(x, y, z, x + .05, y + .55, z); }
  const gM = new THREE.BufferGeometry(); gM.setAttribute('position', new THREE.Float32BufferAttribute(vMua, 3)); const muaV = new THREE.LineSegments(gM, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: 'uniform float t;void main(){vec3 p=position;p.y=mod(p.y-t*9.,16.)-6.;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: 'uniform float mua;void main(){gl_FragColor=vec4(.75,.84,.9,.20*mua);}' })); muaV.frustumCulled = false; s.add(muaV);

  // đốm sáng gửi lên đỉnh tháp khi xong phiên
  const dom2 = hao(0, 0, 0, .9, 0);

  /* ---------- camera: vừa khung vào phần màn trống ---------- */
  const T = { gio: 'chieu', nhin: 'xa', goc: 1, che: -1, sang: 0, quet: 0, o: { tren: 90, duoi: 90, trai: 0, phai: 0 }, W: 1, HH: 1 };
  const NHIN = {
    xa: () => T.W < 900 ? { c: [0, 3.0, -1.2], r: 7.0, h: 7.6, p: .16, y: .0 } : { c: [0, 2.9, -1.0], r: 9.2, h: 6.9, p: .11, y: .03 },
    thap: () => T.W < 900 ? { c: [0, 1.75, 0], r: 5.0, h: 6.2, p: .34, y: 0 } : { c: [0, 1.55, .1], r: 5.6, h: 5.0, p: .29, y: .06 },
    cua: () => T.W < 900 ? { c: [-.30, 2.02, -2.9], r: 3.05, h: 3.2, p: .13, y: 0 } : { c: [0, 1.86, -2.9], r: 5.6, h: 3.15, p: .115, y: 0 },
    do: () => ({ c: [-1.60, T.W < 900 ? 1.30 : 1.28, -2.70], r: 1.25, h: T.W < 900 ? 1.12 : 1.5, p: .07, y: 0 }),
    goc: () => { const q = A.goc[T.goc].m, sx = T.goc % 2 ? 1 : -1, dau = T.goc < 2; return { c: [q[0][3] - sx * (T.W < 900 ? .34 : dau ? .62 : .1), dau ? 1.08 : 1.0, -q[1][3] + (dau ? 0 : -.1)], r: 1.9, h: T.W < 900 ? 1.72 : dau ? 1.5 : 1.7, p: dau ? .10 : .40, y: sx * (dau ? (T.W < 900 ? -.30 : -.20) : -.42) }; },
  };
  let trongGoc = false; const V = { c: new THREE.Vector3(3, 6, -8), d: 90, p: .1, y: .1, sx: 0, sy: 0 }, dich = { c: new THREE.Vector3(), d: 1, p: 0, y: 0, sx: 0, sy: 0 };
  const ngam = () => { const n = NHIN[T.nhin](), o = T.o, w = Math.max(120, T.W - o.trai - o.phai), h = Math.max(160, T.HH - o.tren - o.duoi), tg = Math.tan(cam.fov * Math.PI / 360); const dv = Math.max(n.h / (h / T.HH), n.r / (w / T.HH)) / (2 * tg); dich.c.set(...n.c); dich.d = dv; dich.p = n.p; dich.y = n.y; dich.sx = ((o.trai - o.phai) / T.W); dich.sy = ((o.duoi - o.tren) / T.HH); };
  const damp = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt);
  const cho = (dt, l = 2.6) => { V.c.x = damp(V.c.x, dich.c.x, l, dt); V.c.y = damp(V.c.y, dich.c.y, l, dt); V.c.z = damp(V.c.z, dich.c.z, l, dt); V.d = Math.exp(damp(Math.log(V.d), Math.log(dich.d), l, dt)); for (const k of ['p', 'y', 'sx', 'sy']) V[k] = damp(V[k], dich[k], l, dt); };
  const datCam = () => { const { y, p } = V; cam.position.set(V.c.x + V.d * Math.sin(y) * Math.cos(p), Math.max(.5, V.c.y + V.d * Math.sin(p)), V.c.z + V.d * Math.cos(y) * Math.cos(p)); cam.lookAt(V.c); cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] = -V.sx; cam.projectionMatrix.elements[9] = -V.sy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(); };

  const tayNghi = new THREE.Vector3(.275, 0, -.195).normalize(), huong = new THREE.Vector3(), qv = new THREE.Quaternion();
  const cur = {}; for (const m of MAUG) cur[m] = C(GIO.chieu[m]); const so = { ...GIO.chieu, tam: [...GIO.chieu.tam] };
  let khong = false, dpr = 1, xong = null;
  const datMinh = (n, quay) => n.g.matrix.compose(new THREE.Vector3(-1.62, .60 - DAY, .655), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), quay), new THREE.Vector3(.62, .62, .62));
  const buoc = (dt, t) => {
    U.t.value = t; const g = GIO[T.gio], e = 1 - Math.exp(-1.8 * dt); for (const m of MAUG) { cur[m].lerp(C(g[m]), e); U[m].value.copy(cur[m]); }
    for (const k of ['den', 'sao', 'mua']) { so[k] += (g[k] - so[k]) * e; U[k].value = so[k]; } so.tam[0] += (g.tam[0] - so.tam[0]) * e; so.tam[1] += (g.tam[1] - so.tam[1]) * e; U.tam.value.set(...so.tam);
    ngam(); cho(dt); datCam();
    const co = new Array(8).fill(.0), a = 1 - Math.exp(-4 * dt);
    for (const n of NHOM) {
      if (n.hd) { n.hd.t += dt; if (n.hd.t > DAI[n.hd.ten]) n.hd = null; }
      const hd = n.hd?.t >= 0 ? n.hd : null, q = (ten) => (hd?.ten === ten ? hd.t : -1), len = (ten, v = .3, r = .4) => { const x = q(ten); if (x < 0) return 0; const y = Math.min(1, x / v, (DAI[ten] - x) / r); return y * y * (3 - 2 * y); };
      const hoc = n.dang === 'hoc', vay = q('chao') >= 0, chuaBat = q('bat') >= 0 && q('bat') < .75; n.g.visible = n.dang !== 'vang' && !(n.goc === T.che) && !(trongGoc && !n.o.toi); if (n.dang === 'vang') continue; co[n.goc] = hoc ? (chuaBat || n.hd?.ten === 'bat' && n.hd.t < 0 ? 0 : 1) : n.dang === 'nghi' ? (trongGoc ? .22 : .55) : 0;
      if (trongGoc && n.o.toi) datMinh(n, n.quay = damp(n.quay ?? -.72, T.nhin === 'do' ? -1.32 : -.72, 5, dt));
      const c = t + n.pha, x = n.e, nhin = Math.sin(c * .13) > .93 ? 1 : 0, ngoi = hoc || (trongGoc && n.dang === 'nghi'); x.gat += ((ngoi && !vay && !chuaBat ? 1 : 0) - x.gat) * a; x.vay += ((vay ? 1 : 0) - x.vay) * a; x.nhin += ((hoc ? nhin : 0) - x.nhin) * a * .5;
      const { dau, tayp, tayt, than, duoi, taip, tait, mat, cuoi, but } = n.p, tho = Math.sin(c * 1.5), vuon = len('vuon', .7, .7), gat = len('gat'), bat = len('bat'), phia = n.goc % 2 ? 1 : -1;
      than.scale.set(.93 * (1 + tho * .006), .93 * (1 + tho * .006), .93 * (1 + tho * .010 + vuon * .055));
      const gd = gat * Math.sin(Math.max(0, q('gat')) * 8.2) ** 2;   // gật hai cái
      dau.rotation.set(Math.sin(c * .31) * .03, .10 + .30 * x.gat * (1 - .8 * x.nhin) - .16 * x.vay - .30 * vuon - .10 * bat + .24 * gd + tho * .008, Math.sin(c * .23) * .10 * x.gat + (trongGoc ? 0 : phia) * (.95 * x.vay + .34 * (1 - x.gat)) + bat * (trongGoc ? .12 : .20) + gat * phia * (trongGoc ? 0 : .5) + x.nhin * .5 * Math.sin(n.pha));
      dau.position.z = B.khoi[n.nguoi.nv.loai + '.dau'].at[2] + tho * .004 - .03 * x.gat + .02 * vuon; dau.position.x = .045 + .05 * x.gat;
      const viet = hoc ? x.gat * (1 - x.nhin) * (1 - gat) * (1 - vuon) : 0, l = Math.sin(c * .5) > -.35 ? 1 : 0; tayp.scale.setScalar(1); tayt.scale.setScalar(1); tayp.rotation.set(0, Math.sin(c * 9) * .020 * viet * l, .22 + (Math.sin(c * 11.3) * .030 + ((c * .22) % 1 - .5) * .16) * viet * l); tayt.rotation.set(0, 0, -.22);
      const tay = n.goc % 2 ? tayt : tayp; n.nguoi.an(but, (tay === tayp && x.vay > .12) || vuon > .05 || T.nhin === 'do' || n.dang === 'cho'); /* vẫy hay vươn vai thì đặt bút xuống */
      if (x.vay > .01) { const ben = tay === tayp ? -1 : 1, lac = Math.sin(c * 7) * .16; huong.set(-.80 + lac * .9, ben * .46, .56 + lac).normalize(); tay.scale.setScalar(1 + .26 * x.vay); qv.setFromUnitVectors(tayNghi, huong); tay.quaternion.slerp(qv, x.vay); }
      // vươn vai: hai tay đi vòng ra ngoài rồi mới lên cao, không lướt qua mặt
      if (vuon > .001) for (const [e, b] of [[tayp, -1], [tayt, 1]]) { const g = -.55 + 1.32 * vuon; huong.set(.45 * (1 - vuon) - .10 * vuon, b * Math.cos(g), Math.sin(g)).normalize(); e.scale.setScalar(1 + .16 * vuon); qv.setFromUnitVectors(tayNghi, huong); e.quaternion.slerp(qv, Math.min(1, vuon * 2.2)); }
      // nét riêng: vài chục giây mới có một lần, chỉ tai hoặc đuôi
      if ((n.rieng -= dt) < 0) { if (!n.hd) lam(n, coDuoi(n.nguoi.nv.loai) ? 'duoi' : 'tai'); n.rieng = 50 + Math.random() * 70; }
      const rt = len('tai', .1, .2) * Math.sin(Math.max(0, q('tai')) * 26) * .20, vt = n.nguoi.nv.loai === 'vit' ? 15 : 6; duoi.rotation.z = len('duoi') * Math.sin(Math.max(0, q('duoi')) * vt) * (vt > 9 ? .38 : .30); (n.pha > 4.5 ? taip : tait).rotation.x = rt;
      // mắt: chớp nhẹ, cười nhắm mắt khi được cổ vũ, khi chào và khi vươn vai
      const vui = gat > .3 || vuon > .35 || x.vay > .5, ch = (c % (4.4 + n.pha * .3)) < .13; n.nguoi.an(cuoi, !vui); if (vui) n.nguoi.an(mat, true); else mat.scale.set(1, 1, ch ? .12 : 1);
      than.position.z = .455;
      n.m.uniforms.sang.value += ((co[n.goc] || .0) * U.k.value[n.goc] - n.m.uniforms.sang.value) * Math.min(1, a * 3); n.m.uniforms.bo.value = damp(n.m.uniforms.bo.value, gat > 0 ? .22 : 0, 4, dt);
    }
    for (let i = 0; i < 8; i++) { U.k.value[i] += (co[i] * (.45 + .55 * so.den) * (1 + .015 * Math.sin(t * 7 + i * 9) * Math.sin(t * 3.1 + i)) - U.k.value[i]) * a; HG[i].material.opacity = U.k.value[i] * .28; }
    const q = T.quet, ng = co.filter((x) => x > .9).length / 8; T.sang += (ng - T.sang) * a * .4; U.hai.value = (.16 + .62 * T.sang) * so.den + q * .55; HD.material.opacity = Math.min(.8, U.hai.value * .42 + q * .4); HD.scale.setScalar(4.5 + q * 4); mV.uniforms.m.value = .16 * (1 - so.sao) * (1 - so.mua); U.cam2.value = cam.position.y > 6.6 ? 1 : 0;
    for (const h of HT) h.material.opacity = .6 * U.hai.value;
    { const n = NHOM.find((x) => x.o.toi), bat = n.hd?.ten === 'bat' && n.hd.t < .75, f = 1 - Math.exp(-(n.dang === 'hoc' ? 6 : 1.7) * dt); U.dg.value += ((bat ? 0 : n.dang === 'hoc' ? 1 : n.dang === 'nghi' ? .16 : 0) - U.dg.value) * f; U.gap.value += ((n.dang === 'nghi' ? 1 : 0) - U.gap.value) * f; } HB.material.opacity = trongGoc ? .42 * U.dg.value : 0; for (const h of HD2) h.material.opacity = trongGoc ? (.12 + .5 * so.den) * U.gap.value : 0;
    if (xong) { xong.t += dt / 2.6; const v = Math.min(1, xong.t), w = v * v * (3 - 2 * v), p0 = A.goc[T.goc].den; dom2.position.set(p0[0] * (1 - w) + Math.sin(w * 9) * .5 * (1 - w), p0[2] + (yD - p0[2]) * w, -p0[1] * (1 - w) - .6 * w + .5 * Math.sin(Math.PI * w)); dom2.material.opacity = Math.sin(Math.PI * Math.min(1, v * 1.02)) * 1; if (v >= 1) { T.quet = 1; xong = null; dom2.material.opacity = 0; } } else if (T.quet > .12) T.quet = Math.max(.12, T.quet - dt * .055);
    hoa.visible = so.mua < .5; dom.visible = so.mua < .5; muaV.visible = so.mua > .02;
  };
  const doi = () => { T.W = cv.clientWidth || 1; T.HH = cv.clientHeight || 1; dpr = Math.min(window.devicePixelRatio || 1, nhe ? 1.5 : 2); ve.setPixelRatio(dpr); ve.setSize(T.W, T.HH, false); cam.aspect = T.W / T.HH; const px = T.HH * dpr / (2 * Math.tan(cam.fov * Math.PI / 360)); for (const h of [hoa, dom]) h.material.uniforms.px.value = px; };
  new ResizeObserver(doi).observe(cv); doi(); ngam(); Object.assign(V, { c: dich.c.clone(), d: dich.d * 1.25, p: dich.p, y: dich.y, sx: dich.sx, sy: dich.sy });
  const chieu = (p) => { const v = p.clone().project(cam); return [(v.x * .5 + .5) * T.W, (-v.y * .5 + .5) * T.HH, v.z < 1]; };
  // hình nhỏ cho ô phòng và tủ đồ: vẽ bằng chính nhân vật 3D rồi chép ra ảnh
  const s2 = new THREE.Scene(), c2 = new THREE.PerspectiveCamera(19, 1, .1, 20), g2 = new THREE.Group(); g2.rotation.x = -Math.PI / 2; s2.add(g2);
  const chanDung = (ds, nen, co2 = 96) => {
    const luu = [U.anh.value.clone(), U.nang.value.clone(), U.hai.value]; U.anh.value.set('#f1ece4'); U.nang.value.set('#fff1d6'); U.hai.value = .45; s2.background = C(nen); ve.setPixelRatio(1); ve.setSize(co2, co2, false);
    const ra = ds.map(({ nv, ca }) => {
      const m = mThu(), n = taoNguoi(B.khoi, m, nv, !ca); n.than.position.set(0, 0, 0); n.than.scale.setScalar(1); n.an(n.p.but, true); n.p.tayp.rotation.z = .1; g2.add(n.than); if (!ca) n.p.dau.position.set(0, 0, 0); m.uniforms.den0.value.set(1.2, ca ? 1.6 : 1, .9); m.uniforms.sang.value = .7;
      if (ca) { c2.position.set(3.15, .62, .80); c2.lookAt(0, .46, 0); } else { const k = nv.loai === 'tho' || ['ngu', 'la', 'len', 'quyt'].includes(nv.doi) ? 1.22 : 1; c2.position.set(2.15 * k, .14, .50 * k); c2.lookAt(0, k > 1 ? .13 : .06, 0); }
      ve.render(s2, c2); g2.remove(n.than); n.luoi.geometry.dispose(); m.dispose(); const o = document.createElement('canvas'); o.width = o.height = co2; o.getContext('2d').drawImage(cv, 0, 0); return o;
    });
    U.anh.value.copy(luu[0]); U.nang.value.copy(luu[1]); U.hai.value = luu[2]; doi(); ve.render(s, cam); return ra;
  };
  const doiCho = (n, goc) => { n.goc = goc; const M = A.goc[goc].m, d = A.goc[goc].den; n.g.matrix.set(...M[0], ...M[1], ...M[2], ...M[3]); n.m.uniforms.den0.value.set(d[0], d[2] + .02, -d[1]); };
  // vào hay rời góc bàn: đổi cảnh ngay, giao diện che bằng một nhịp mờ
  const vaoGoc = (n, vao) => {
    if (trongGoc !== vao) { trongGoc = vao; phong.visible = noc.visible = !vao; gocBan.visible = vao; for (const h of [HD, ...HT, ...HG]) h.visible = !vao; if (!vao) doiCho(n, n.goc); }
    if (vao) { datMinh(n, n.quay = T.nhin === 'do' ? -1.32 : -.72); n.m.uniforms.den0.value.set(-.75, 1.45, -.75 + DAY); }
    ngam(); V.c.copy(dich.c); for (const k of ['p', 'y', 'sx', 'sy']) V[k] = dich[k]; V.d = dich.d * (vao ? 1.10 : 1.06);
  };
  return { lam, vaoGoc, doiCho, chanDung, T, NHOM, thu, buoc, ve: () => ve.render(s, cam), chieu, A, thongTin: () => ve.info.render, soi: () => ({ den: +U.dg.value.toFixed(2), sach: +U.gap.value.toFixed(2), cam: cam.position.toArray().map((x) => +x.toFixed(3)).join() }), ketPhien: () => { xong = { t: 0 }; }, son: (h) => { U.son.value = C(h).convertLinearToSRGB(); },
    nguoi: (i) => new THREE.Vector3(A.goc[i].m[0][3], .95, -A.goc[i].m[1][3]),
    choTen: (i) => new THREE.Vector3((i % 2 ? 1 : -1) * 1.60, .92, -A.goc[i].m[1][3]) };
}
