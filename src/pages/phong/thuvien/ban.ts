// Bàn mình: căn góc vẽ sẵn bằng ánh sáng thật (reports/ben-ho-chieu/ngay/ban-minh-28-12/nguon/ban.py), chia bốn nhóm đèn
// để đổi buổi và bật tắt đèn được. Con vật, chữ trên thẻ, mưa và mặt nước là vẽ sống.
import * as THREE from 'three';
import SO from './ban-so.json';

type Gio = 'sang' | 'ngay' | 'chieu' | 'dem' | 'mua' | 'tuyet';
const HO: Record<Gio, string> = { sang: 'dawn', ngay: 'day', chieu: 'sunset', dem: 'night', mua: 'rain', tuyet: 'snow' };
const { nhin: N, xa: XA, doc: DOC, rong: RONG, cao: CAO } = SO.may;
export const SACH_MAX = 8;

const tai = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Không tải được ${url}`);
  const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(b as unknown as HTMLImageElement);
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 2;
  t.needsUpdate = true;
  return t;
};

/** `Z`: chỗ đặt căn góc trong cảnh; `U`: các màu theo buổi dùng chung với cả phòng. */
export function dungBan(U: Record<string, THREE.IUniform>, Z: number, cuoi: string, nhe: boolean) {
  const nhom = new THREE.Group();
  nhom.visible = false;
  const trong = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  trong.needsUpdate = true;
  const u = {
    ...U,
    tTroi: { value: trong as THREE.Texture },
    tDen: { value: trong as THREE.Texture },
    tHat: { value: trong as THREE.Texture },
    tDay: { value: trong as THREE.Texture },
    cTroi: { value: trong as THREE.Texture },
    cDen: { value: trong as THREE.Texture },
    cHat: { value: trong as THREE.Texture },
    ho: { value: trong as THREE.Texture },
    /** chỗ nào trong tranh hồ là nước (trừ hoa, cỏ, nhà thủy tạ) */
    mat: { value: trong as THREE.Texture },
    /** màn điện thoại nhỏ nên sóng lắc rộng hơn mới thấy */
    lac: { value: nhe ? 0.030 : 0.020 },
    /** phần của tranh đang thấy trên màn: tâm và nửa cỡ, 0..1, gốc trên trái */
    khung: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) },
    /** phần ngang của tranh nằm trong tệp ảnh (bản điện thoại cắt hai bên) */
    cat: { value: new THREE.Vector2(0, 1) },
    vung: { value: new THREE.Vector4(SO.vung[0], 1 - SO.vung[3]!, SO.vung[2]! - SO.vung[0]!, SO.vung[3]! - SO.vung[1]!) },
    dich: { value: 0 },
    cuon: { value: 0 },
    co: { value: 0 },
  };
  const nen = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 q;void main(){q=vec2(position.x,-position.y);gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 q;uniform sampler2D tTroi,tDen,tHat,tDay,cTroi,cDen,cHat,ho,mat;uniform vec4 khung,vung;uniform vec2 cat;uniform vec3 nang,anh;uniform float dg,den,sao,gap,mua,tuyet,t,cuon,co,dich,lac;
      float bam(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float nh(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bam(i),bam(i+vec2(1,0)),f.x),mix(bam(i+vec2(0,1)),bam(i+vec2(1,1)),f.x),f.y);}
      vec3 o8(sampler2D s,vec2 p,float n){p=clamp(p,.004,.996);return texture2D(s,vec2((mod(n,4.)+p.x)*.25,(floor(n*.25+.01)+p.y)*.5)).rgb;}
      void main(){vec2 p=khung.xy+q*khung.zw,v=vec2((p.x-cat.x)/(cat.y-cat.x),p.y);
      vec4 A=texture2D(tTroi,v);vec3 a=A.rgb,b=texture2D(tDen,v).rgb,c=texture2D(tHat,v).rgb,d=texture2D(tDay,v).rgb;
      // chồng sách: mỗi số quyển là một ô ảnh nhỏ chép đè lên đúng chỗ
      vec2 w=(p-vung.xy)/vung.zw;if(cuon>.001&&w.x>0.&&w.y>0.&&w.x<1.&&w.y<1.){float n=ceil(cuon)-1.,k=cuon-n;
      vec3 a0=n<.5?a:o8(cTroi,w,n-1.),b0=n<.5?b:o8(cDen,w,n-1.),c0=n<.5?c:o8(cHat,w,n-1.);// mép hòa dần vào tranh lớn
      vec2 e=smoothstep(0.,.07,min(w,1.-w));float m=e.x*e.y;a=mix(a,mix(a0,o8(cTroi,w,n),k),m);b=mix(b,mix(b0,o8(cDen,w,n),k),m);c=mix(c,mix(c0,o8(cHat,w,n),k),m);}
      a*=a*${SO.muc.troi.toFixed(1)};b*=b*${SO.muc.den.toFixed(1)};c*=c*${SO.muc.hat.toFixed(1)};d*=d*${SO.muc.day.toFixed(1)};
      vec3 am=vec3(1.,.70,.40);b=b*1.6/(1.+1.4*dot(b,vec3(.33)));
      vec3 x=a*nang*mix(1.05,.50,sao)+c*(anh*mix(.80,.62,sao)+am*.34*den)+b*am*dg*2.1*clamp(.40+.55*den,0.,1.)+d*am*(.10*den+1.5*gap);
      // ngoài cửa sổ: tranh hồ của app, gợn sóng theo phối cảnh và nắng, trăng lấp lánh như hồ ở Hôm nay (components/ho/shaders.ts)
      vec2 h=vec2((p.x-.158+dich)/.58,.25+(p.y-.232)*1.953);vec3 H=texture2D(ho,h).rgb;float nuoc=A.a<.99?texture2D(mat,h).g:0.;
      if(nuoc>.01){float z=.10+clamp((h.y-.641)/.2,0.,1.7)*.95;vec2 w2=vec2((h.x-.6)*1.6/z,.42/z);
        vec2 n=vec2(nh(vec2(w2.x*7.+t*.12,w2.y*30.-t*.55)),nh(vec2(w2.x*5.-t*.1+9.,w2.y*24.+t*.42)))-.5;
        vec2 e=h+n*lac*z*nuoc;e.y=max(e.y,.6425);H=mix(H,texture2D(ho,e).rgb,nuoc*smoothstep(.2,.7,texture2D(mat,e).g));
        float lap=nh(vec2(w2.x*24.,w2.y*70.-t*.9))*nh(vec2(w2.x*41.+3.,w2.y*52.+t*.7)),sg=dot(H,vec3(.3,.59,.11));
        H*=1.+nuoc*(n.x+n.y)*.34;H+=H*nuoc*smoothstep(.34,.66,lap)*(.22+1.15*smoothstep(.12,.55,sg));}
      vec2 g=vec2(p.x*620.+p.y*40.,p.y*11.+t*3.4);float r=bam(floor(vec2(g.x,1.))),s=fract(g.y*(.6+r*.5)+r*17.);H+=mua*(1.-tuyet)*vec3(.55,.62,.68)*step(.80,r)*smoothstep(.0,.06,s)*smoothstep(.30,.06,s)*smoothstep(.5,.15,abs(fract(g.x)-.5))*.24;
      if(tuyet>.01)for(int j=0;j<3;j++){float e=float(j),m=26.+e*16.;vec2 z=vec2(p.x*m*1.6+sin(t*.5+e*2.)*.35+p.y*.8,p.y*m-t*(1.5-e*.25)),i=floor(z),f=fract(z)-.5,y=(vec2(bam(i+3.7),bam(i+8.1))-.5)*.6;H+=tuyet*vec3(.80,.86,.96)*step(.66,bam(i+e*31.))*smoothstep(.13-e*.02,.03,length(f-y))*(.75-e*.16);}
      gl_FragColor=vec4(x/max(A.a,.25)*mix(1.,.93,gap),1.);${cuoi}
      gl_FragColor.rgb=mix(H*mix(1.,.86,gap),gl_FragColor.rgb,A.a)*co;}`,
    }),
  );
  nen.frustumCulled = false;
  nen.renderOrder = -10;
  nhom.add(nen);

  /* thẻ giấy: chữ của mình viết lên */
  const the = document.createElement('canvas');
  [the.width, the.height] = [896, 608];
  const chuT = new THREE.CanvasTexture(the);
  chuT.colorSpace = THREE.SRGBColorSpace;
  chuT.anisotropy = 8;
  const giay = new THREE.Mesh(
    new THREE.PlaneGeometry(SO.the.rong, SO.the.cao),
    new THREE.MeshBasicMaterial({ map: chuT, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
  );
  giay.renderOrder = 6;
  {
    const M = SO.the.m as number[][];
    const xoay = new THREE.Matrix4().set(...(M.flat() as Parameters<THREE.Matrix4['set']>));
    // tấm phẳng của three đứng theo x, y; thẻ trong Blender đứng theo x, z
    xoay.multiply(new THREE.Matrix4().makeTranslation(0, -0.004, SO.the.cao / 2)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    giay.matrixAutoUpdate = false;
    giay.matrix.makeRotationX(-Math.PI / 2).multiply(xoay);
    const g = new THREE.Group();
    g.position.z = Z;
    g.add(giay);
    nhom.add(g);
  }
  let chuCu = '';
  const viet = async (chu: string) => {
    if (chu === chuCu) return;
    chuCu = chu;
    const f = getComputedStyle(document.documentElement).getPropertyValue('--serif') || 'serif';
    await document.fonts?.load(`64px ${f}`, chu).catch(() => undefined);
    if (chu !== chuCu) return;
    const x = the.getContext('2d')!;
    x.clearRect(0, 0, 896, 608);
    x.fillStyle = '#3a2216';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    let co = 132;
    let dong: string[] = [];
    // chữ to nhất mà vẫn vừa thẻ, nhiều nhất ba dòng
    for (; co >= 54; co -= 6) {
      x.font = `${co}px ${f}`;
      dong = [];
      let d = '';
      for (const tu of chu.split(/\s+/)) {
        const thu = d ? `${d} ${tu}` : tu;
        if (d && x.measureText(thu).width > 780) {
          dong.push(d);
          d = tu;
        } else d = thu;
      }
      dong.push(d);
      if (dong.length <= 3 && dong.every((e) => x.measureText(e).width <= 800)) break;
    }
    if (dong.length > 3) dong = [...dong.slice(0, 2), `${dong[2]}…`];
    const cach = co * 1.16;
    dong.forEach((e, i) => x.fillText(e, 448, 348 + (i - (dong.length - 1) / 2) * cach, 800));
    chuT.needsUpdate = true;
  };

  /* tải ảnh: chỉ khi cần tới */
  // màn dọc chỉ thấy khúc giữa nên có bản cắt nhỏ riêng; xoay ngang thì tải bản đủ
  let nho = nhe && window.innerWidth < window.innerHeight;
  let dangTai: Promise<void> | null = null;
  const nap = () =>
    (dangTai ??= Promise.all(
      (['tTroi', 'tDen', 'tHat', 'tDay', 'cTroi', 'cDen', 'cHat'] as const).map(async (k) => {
        const chong = k[0] === 'c';
        if (chong && u[k].value !== trong) return null;
        return [k, await tai(`/phong/tv/ban-${chong ? 'chong-' : ''}${k.slice(1).toLowerCase()}${!chong && nho ? '-nho' : ''}.webp`)] as const;
      }),
    ).then(
      (ds) => {
        // đủ cả bộ mới thay, kẻo nửa cũ nửa mới lệch nhau
        for (const d of ds)
          if (d) {
            const cu = u[d[0]].value;
            u[d[0]].value = d[1];
            if (cu !== trong) cu.dispose();
          }
        if (u.mat.value === trong) void tai('/phong/tv/nuoc.webp').then((m) => (u.mat.value = m), () => undefined);
        u.cat.value.fromArray(nho ? SO.nho : [0, 1]);
        san = true;
      },
      (e: unknown) => {
        dangTai = null;
        throw e;
      },
    ));
  let san = false;
  const doiLon = () => {
    if (!nho) return;
    nho = false;
    dangTai = null;
    void nap().catch(() => undefined);
  };
  let hoCu: Gio | null = null;
  const datHo = (g: Gio) => {
    if (g === hoCu) return;
    hoCu = g;
    void tai(`/canh/${HO[g]}-1600.webp`).then(
      (t) => {
        if (hoCu !== g) return t.dispose();
        const cu = u.ho.value;
        u.ho.value = t;
        if (cu !== trong) cu.dispose();
      },
      () => (hoCu = null),
    );
  };

  /* máy ảnh: đứng yên đúng chỗ đã vẽ, chỉ đổi phần tranh được thấy */
  const goc = new THREE.PerspectiveCamera((2 * Math.atan(CAO / 2 / XA) * 180) / Math.PI, RONG / CAO, 0.1, 400);
  goc.position.set(N[0]!, N[2]! + XA * Math.sin(DOC), Z - (N[1]! - XA * Math.cos(DOC)));
  goc.lookAt(N[0]!, N[2]!, Z - N[1]!);
  goc.updateMatrixWorld();
  goc.updateProjectionMatrix();
  const K = { x: 0, y: 0, u: 0 };
  const dat = (W: number, H: number, o: { tren: number; duoi: number }) => {
    const doc = W < 900 && W < H * 1.05;
    // tâm và cỡ phần cần thấy, đơn vị cảnh ở mặt phẳng nhìn, gốc giữa tranh, y hướng lên
    const can = doc ? { x: -0.19, y: 0.14, w: 3.08, h: 3.1 } : { x: 0, y: 0.13, w: H < 480 ? 5 : 5.7, h: H < 480 ? 2.9 : 3.36 };
    const trongH = Math.max(H * 0.3, H - o.tren - o.duoi);
    let don = Math.max(can.w / W, can.h / trongH);
    // điện thoại thấp: thà gần hơn một chút còn hơn thu nhỏ cả bàn, và nhìn xuống mặt bàn nhiều hơn
    // không rộng hơn bản cắt nhỏ, kẻo mép bị kéo vệt
    const kep0 = doc ? Math.min(3.5, (SO.nho[1]! - SO.nho[0]!) * RONG) / W : Infinity;
    if (don > kep0) can.y -= Math.min(0.95, (don - kep0) * trongH * 0.95);
    don = Math.min(don, kep0, RONG / W, CAO / H);
    const nw = (don * W) / 2,
      nh = (don * H) / 2;
    if (!doc && san) doiLon();
    const gioiX = nho ? [(SO.nho[0]! - 0.5) * RONG, (SO.nho[1]! - 0.5) * RONG] : [-RONG / 2, RONG / 2];
    const kep = (v: number, a: number, b: number) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
    return { x: kep(can.x, gioiX[0]! + nw, gioiX[1]! - nw), y: kep(can.y + ((o.tren - o.duoi) / 2) * don, -CAO / 2 + nh, CAO / 2 - nh), u: don, doc };
  };
  const may = (cam: THREE.PerspectiveCamera, W: number, H: number, o: { tren: number; duoi: number }, dt: number, dau: boolean) => {
    const d = dat(W, H, o);
    if (dau || !K.u) Object.assign(K, { x: d.x, y: d.y, u: d.u * (dau ? 0.955 : 1) });
    const e = 1 - Math.exp(-2.4 * dt);
    K.x += (d.x - K.x) * e;
    K.y += (d.y - K.y) * e;
    K.u += (d.u - K.u) * e;
    const sx = RONG / (K.u * W),
      sy = CAO / (K.u * H);
    cam.position.copy(goc.position);
    cam.quaternion.copy(goc.quaternion);
    cam.updateMatrixWorld();
    cam.projectionMatrix
      .makeScale(sx, sy, 1)
      .setPosition((-K.x * 2 * sx) / RONG, (-K.y * 2 * sy) / CAO, 0)
      .multiply(goc.projectionMatrix);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    u.khung.value.set(0.5 + K.x / RONG, 0.5 - K.y / CAO, 0.5 / sx, 0.5 / sy);
    u.dich.value = d.doc ? 0.1 : 0;
  };
  return {
    nhom,
    may,
    nap,
    datHo,
    viet,
    /** số quyển trên khay, đổi dần */
    buoc: (dt: number, sach: number, gap: number, dg: number) => {
      const c = u.cuon.value;
      u.cuon.value = Math.abs(sach - c) < 0.002 ? sach : c + Math.sign(sach - c) * Math.min(Math.abs(sach - c), dt * 1.1);
      u.co.value += ((san ? 1 : 0) - u.co.value) * (1 - Math.exp(-9 * dt));
      (giay.material as THREE.MeshBasicMaterial).opacity = (0.62 + 0.3 * Math.max(dg, 0.4)) * u.co.value * (1 - gap * 0.2);
    },
    datSach: (n: number) => void (u.cuon.value = n),
    huy: () => {
      for (const k of ['tTroi', 'tDen', 'tHat', 'tDay', 'cTroi', 'cDen', 'cHat', 'ho', 'mat'] as const) u[k].value.dispose();
      chuT.dispose();
    },
  };
}
