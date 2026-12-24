/**
 * Bộ vẽ phòng học (WebGL2): căn phòng, đèn, hồ sau cửa sổ, thuyền, vịt thở, hơi trà, tất cả trong một khung vẽ.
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
  /** mép dưới tan vào nền (điện thoại) */
  mep: boolean;
  phong: GocNhin;
  ban: GocNhin;
  vat: VatBan;
  taiBan: boolean;
  /** ghế nào đang sáng đèn */
  sang: readonly boolean[];
  hoc: boolean;
}
export interface VeCanh {
  dat(c: CanhVe): void;
  /** đèn ghế `g` bừng lên; -1 là đèn trên bàn mình */
  loe(g: number): void;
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

interface Tam { tex: WebGLTexture | null }

/** `dong`: hồ, vịt và hơi trà chuyển động liên tục; không thì chỉ vẽ khi có gì đổi. */
export function taoCanh(cv: HTMLCanvasElement, dong: boolean, o: { san: () => void; hong: () => void }): VeCanh | null {
  const ngoiYen = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const chay = dong && !ngoiYen;
  const gl = cv.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const ma = (vs: string, fs: string, vao: string) => {
    const P = gl.createProgram();
    for (const [loai, m] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(loai)!;
      gl.shaderSource(s, m);
      gl.compileShader(s);
      gl.attachShader(P, s);
    }
    gl.bindAttribLocation(P, 0, vao);
    gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) return null;
    const U: Record<string, WebGLUniformLocation | null> = {};
    for (let i = 0; i < (gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS) as number); i++) {
      const n = gl.getActiveUniform(P, i)!.name;
      U[n] = gl.getUniformLocation(P, n);
    }
    return { P, U };
  };
  const chinh = ma(VS, FS, 'p');
  const den = ma(VS, FS_DEN, 'p');
  const hat = ma(VS_HAT, FS_HAT, 'h');
  if (!chinh || !den || !hat) return null;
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
  const dlHat = new Float32Array(HAT * 4);
  const diem = vao(4, dlHat);
  gl.enable(gl.BLEND);
  gl.useProgram(chinh.P);
  (['a', 'anh', 'sang', 'buom'] as const).forEach((n, i) => gl.uniform1i(chinh.U[n]!, i));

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
  const lay = (url: string): Tam => {
    const co = kho.get(url);
    if (co) return co;
    const t: Tam = { tex: null };
    kho.set(url, t);
    const tai = fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(url))))
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'premultiply' }));
    tai.catch(() => undefined);
    hang = hang
      .then(() => tai)
      .then((b) => new Promise<ImageBitmap>((xong) => {
        // thẻ ẩn thì không có khung hình, đừng chờ mãi
        const h = window.setTimeout(() => xong(b), 60);
        requestAnimationFrame(() => { window.clearTimeout(h); xong(b); });
      }))
      .then((b) => {
        if (bo) return;
        t.tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
        b.close();
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        ve();
      })
      .catch(() => {
        window.setTimeout(() => kho.delete(url), 5000); // chốc nữa thử lại; tranh tĩnh vẫn hiện
      });
    return t;
  };

  /* ánh đèn: mỗi góc nhìn một tấm */
  const taoAnh = () => ({ tex: gl.createTexture(), fbo: gl.createFramebuffer(), w: 0, h: 0, luc: [] as number[], loe: [] as number[], cu: '' });
  type Anh = ReturnType<typeof taoAnh>;
  const anhPhong = taoAnh();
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

  const duAnh = () => !!c && [c.ho, c.phong.anh, c.ban.anh, '/ho/form-thuyen.webp'].map(lay).every((t) => t.tex);
  /** trả về true khi còn chuyển động dở, phải vẽ tiếp */
  const buoc = (dt: number): boolean => {
    if (!c || bo || gl.isContextLost() || !duAnh()) return false;
    const dich = c.taiBan ? 1 : 0;
    goc = ngoiYen || !xongLan1 ? dich : goc + Math.max(-dt / CHUYEN, Math.min(dt / CHUYEN, dich - goc));
    if (chay) tNuoc += dt;
    let con = goc !== dich;
    con = capDen(anhPhong, c.phong, c.sang, xongLan1 ? dt : 9) || con;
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
    gl.uniform1f(chinh.U.mep!, c.mep ? 1 : 0);
    // đi tới bàn: cả phòng tiến lại gần, góc bàn hiện dần lên trên
    const di = c.taiBan ? em(goc) : 1 - em(1 - goc);
    const hien = c.taiBan ? muot((goc * CHUYEN) / 1.1) : 1 - muot(((1 - goc) * CHUYEN) / 1.1);
    if (hien < 1) veGoc(c.phong, anhPhong, 1, 1 + 0.55 * di, false);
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
    dat(m) {
      c = m;
      duAnh();
      ve();
    },
    loe(g) {
      if (ngoiYen) return;
      if (g < 0) anhBan.loe[0] = 0;
      else anhPhong.loe[g] = 0;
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
