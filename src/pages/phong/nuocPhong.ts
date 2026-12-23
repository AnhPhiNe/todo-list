/**
 * Hồ và mưa trên kính sau khung cửa phòng học (WebGL2, vẽ một lần rồi chép sang hai khung nhìn), kèm hơi trà và bụi sáng quanh đèn.
 * Máy không vẽ được thì tranh tĩnh nằm sẵn bên dưới vẫn hiện. Lấy từ mockup phong-hoc-22-12/dong.js.
 */
export const NUOC_W = 1152;
export const NUOC_H = 720;

const VS = `#version 300 es
in vec2 p;out vec2 u;void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0,1);}`;
const FS = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D a;uniform float t,mua,dem;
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
void main(){vec2 q=u;float lod=0.;
  if(mua>.5){vec2 p=u*vec2(1.6,1.);vec3 g=giot(p,3.4)+giot(p*1.4+7.3,4.6)+li(p);q+=g.xy*.05;lod=mix(2.6,.2,clamp(g.z*1.5,0.,1.));
    vec3 c=ho(clamp(q,0.,1.),lod);c+=clamp(g.x*.2-g.y*.34,-.14,.3)+g.z*.035;o=vec4(c,1);return;}
  o=vec4(ho(q,0.),1);}`;

export interface HoiTra {
  canvas: HTMLCanvasElement;
  /** miệng cốc và bóng đèn, theo tỉ lệ khung */
  coc: readonly [number, number];
  den: readonly [number, number];
  u: number;
  sang: number;
}
export interface Nuoc {
  nap(url: string, o: { mua: boolean; dem: boolean }): void;
  /** các khung đang nhìn thấy; hơi trà chỉ khi đang học */
  dat(khung: readonly HTMLCanvasElement[], hoi: HoiTra | null): void;
  huy(): void;
}

/** `dong`: vẽ liên tục 30 hình mỗi giây; không thì chỉ vẽ một hình cho mỗi cảnh. */
export function taoNuoc(dong: boolean): Nuoc | null {
  const goc = document.createElement('canvas');
  goc.width = NUOC_W;
  goc.height = NUOC_H;
  const gl = goc.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const P = gl.createProgram();
  for (const [loai, ma] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const s = gl.createShader(loai)!;
    gl.shaderSource(s, ma);
    gl.compileShader(s);
    gl.attachShader(P, s);
  }
  gl.bindAttribLocation(P, 0, 'p');
  gl.linkProgram(P);
  if (!gl.getProgramParameter(P, gl.LINK_STATUS)) return null;
  gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = { t: gl.getUniformLocation(P, 't'), mua: gl.getUniformLocation(P, 'mua'), dem: gl.getUniformLocation(P, 'dem') };

  let bo = false;
  let san = false;
  let anh = '';
  let tex: WebGLTexture | null = null;
  let khung: readonly HTMLCanvasElement[] = [];
  let hoi: HoiTra | null = null;
  let raf = 0;
  let truoc = 0;
  const t0 = performance.now();

  const veHoi = (now: number) => {
    const c = hoi?.canvas;
    const x = c?.getContext('2d');
    if (!hoi || !c || !x) return;
    const w = c.width;
    const h = c.height;
    const s = (now - t0) / 1000;
    const u = hoi.u * w;
    x.clearRect(0, 0, w, h);
    x.globalCompositeOperation = 'lighter';
    // hơi trà: các cụm mờ bốc lên, uốn nhẹ rồi tan
    for (let i = 0; i < 16; i++) {
      const f = (s * 0.13 + i / 16) % 1;
      const r = u * (0.018 + f * 0.05);
      const X = hoi.coc[0] * w + Math.sin(f * 5 + s * 0.5 + i * 0.4) * u * 0.03 * f;
      const Y = hoi.coc[1] * h - f * u * 0.3;
      const a = Math.sin(Math.PI * Math.min(1, f * 1.15)) * 0.075 * hoi.sang;
      if (a <= 0) continue;
      const g = x.createRadialGradient(X, Y, 0, X, Y, r);
      g.addColorStop(0, `rgba(255,240,225,${a})`);
      g.addColorStop(1, 'rgba(255,240,225,0)');
      x.fillStyle = g;
      x.fillRect(X - r, Y - r, 2 * r, 2 * r);
    }
    // bụi li ti trong vùng sáng của đèn
    for (let i = 0; i < 22; i++) {
      const p = i * 2.399;
      const q = 0.35 + 0.65 * ((i * 0.618) % 1);
      const X = hoi.den[0] * w + Math.cos(p + s * 0.03) * u * 0.42 * q + Math.sin(s * 0.11 + i) * u * 0.03;
      const Y = hoi.den[1] * h + u * 0.1 + Math.sin(p * 1.7 + s * 0.05) * u * 0.24 * q - Math.cos(s * 0.09 + i * 2) * u * 0.02;
      x.fillStyle = `rgba(255,214,150,${(0.25 + 0.25 * Math.sin(s * 0.6 + i * 1.9)) * (1 - q * 0.55)})`;
      x.beginPath();
      x.arc(X, Y, u * (0.0016 + 0.0016 * ((i * 0.37) % 1)), 0, 7);
      x.fill();
    }
  };
  const ve = (now: number) => {
    if (san && !gl.isContextLost()) {
      gl.uniform1f(U.t, 40 + (now - t0) / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (const c of khung) {
        c.getContext('2d')?.drawImage(goc, 0, 0);
        c.style.opacity = '1';
      }
    }
    if (dong) veHoi(now);
  };
  const vong = (now: number) => {
    raf = requestAnimationFrame(vong);
    if (document.hidden || now - truoc < 30) return;
    truoc = now;
    ve(now);
  };
  if (dong) raf = requestAnimationFrame(vong);

  return {
    nap(url, { mua, dem }) {
      anh = url;
      void fetch(url)
        .then((r) => r.blob())
        .then((b) => createImageBitmap(b))
        .then((b) => {
          if (bo || anh !== url) return;
          if (tex) gl.deleteTexture(tex);
          tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.uniform1f(U.mua, mua ? 1 : 0);
          gl.uniform1f(U.dem, dem ? 1 : 0);
          san = true;
          ve(performance.now());
        })
        .catch(() => undefined); // tranh tĩnh bên dưới vẫn hiện
    },
    dat(k, h) {
      if (hoi && hoi.canvas !== h?.canvas) hoi.canvas.getContext('2d')?.clearRect(0, 0, hoi.canvas.width, hoi.canvas.height);
      khung = k;
      hoi = h;
      if (!dong) ve(performance.now());
    },
    huy() {
      bo = true;
      cancelAnimationFrame(raf);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
