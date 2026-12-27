// Nhân vật: ghép thân, tay, tai, đuôi và bộ đồ đang mặc thành một mảnh vẽ, cử động bằng ma trận khớp.
import * as THREE from 'three';
import type { NhanVat } from '../../../lib/nhanVat';

/* màu cho nhân vật đất nặn; khóa giống src/lib/nhanVat.ts */
const LONG = {
  vang: ['#f6cf5a', '#fae08a'],
  cam: ['#e58440', '#fbeedd'],
  trang: ['#f3ede6', '#fffaf2'],
  nau: ['#a56d43', '#ecd2ac'],
  xam: ['#93a4bd', '#f3eee6'],
  hong: ['#eda39d', '#fde6e0'],
};
const VAI = { cham: '#4f74ad', do: '#c9543f', reu: '#5d8f5c', mo: '#efa958', tim: '#86659f', kem: '#efe0c2' };
export interface Khoi {
  g: THREE.BufferGeometry;
  lo: THREE.Vector3;
  k: number;
  at: [number, number, number];
}
type Kho = Record<string, Khoi>;
const KHOP = ['than', 'dau', 'tayp', 'tayt', 'but', 'duoi', 'taip', 'tait', 'mat', 'cuoi'] as const;
type Khop = (typeof KHOP)[number];
const CON = KHOP.slice(1) as Exclude<Khop, 'than'>[],
  CHA: Record<Exclude<Khop, 'than'>, Khop> = { but: 'tayp', duoi: 'than', dau: 'than', tayp: 'than', tayt: 'than', taip: 'dau', tait: 'dau', mat: 'dau', cuoi: 'dau' };
export const coDuoi = (l: NhanVat['loai']) => l === 'vit' || l === 'meo' || l === 'cao';
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)),
  toi = (c: number[], k: number) => c.map((x) => Math.round(x * k));

// các khối của bộ đồ; chiDau: chỉ lấy đầu, để vẽ mặt tròn
function ghep(kho: Kho, nv: NhanVat, chiDau: boolean) {
  const L = nv.loai;
  const ds: [Khop, string][] = [
    ['dau', `${L}.dau`],
    ['mat', `${L}.mat`],
    ['cuoi', `${L}.cuoi`],
  ];
  if (L !== 'vit') ds.push(['taip', `${L}.taip`], ['tait', `${L}.tait`]);
  if (nv.doi !== 'khong') ds.push(['dau', 'do.' + nv.doi]);
  if (nv.kinh !== 'khong') ds.push(['dau', 'do.' + nv.kinh]);
  if (chiDau) return noi(kho, nv, ds);
  ds.push(['than', `${L}.than`], ['tayp', `${L}.tayp`], ['tayt', `${L}.tayt`], ['but', 'do.but']);
  if (coDuoi(L)) ds.push(['duoi', `${L}.duoi`]);
  if (nv.co !== 'khong') ds.push(['than', 'do.' + nv.co]);
  if (nv.ao !== 'khong') ds.push(['than', 'do.ao' + nv.ao]);
  return noi(kho, nv, ds);
}

function noi(kho: Kho, nv: NhanVat, ds: [Khop, string][]) {
  const lo = hex(LONG[nv.long][0]),
    sa = hex(LONG[nv.long][1]),
    vai = hex(VAI[nv.vai]),
    ao = nv.ao === 'mua' ? hex('#efb73a') : hex(VAI[nv.mau]),
    dam = toi(lo, nv.loai === 'vit' || nv.long === 'trang' ? 0.8 : 0.62);
  let nV = 0,
    nI = 0;
  for (const [, t] of ds) {
    const g = kho[t]!.g;
    nV += g.attributes.position!.count;
    nI += g.index!.count;
  }
  const P = new Float32Array(nV * 3),
    N = new Int8Array(nV * 4),
    M = new Uint8Array(nV * 4),
    J = new Uint8Array(nV * 4),
    I = new Uint32Array(nI);
  let a = 0,
    b = 0;
  // chất liệu nằm ở kênh thứ tư: 0 len đan, 128 vải bóng, 255 thường
  const len = nv.ao === 'len' ? 0 : nv.ao === 'mua' ? 128 : 255;
  for (const [k, t] of ds) {
    const { g, k: tl, lo: o } = kho[t]!,
      p = g.attributes.position!.array,
      n = g.attributes.normal!.array,
      c = g.attributes.color!.array,
      m = g.attributes.position!.count,
      j = KHOP.indexOf(k);
    for (let i = 0; i < m; i++) {
      const x = p[i * 4] * tl + o.x,
        y = p[i * 4 + 1] * tl + o.y,
        z = p[i * 4 + 2] * tl + o.z,
        v = (a + i) * 4;
      P.set([x, y, z], (a + i) * 3);
      N[v] = n[i * 4];
      N[v + 1] = n[i * 4 + 1];
      N[v + 2] = n[i * 4 + 2];
      J[v] = j;
      let q = [c[i * 4], c[i * 4 + 1], c[i * 4 + 2]],
        w = 255;
      if (q[0] === 255 && q[1] === 0)
        switch (q[2]) {
          case 1:
            q = ao;
            w = len;
            break;
          case 2:
            q = lo;
            break;
          case 3:
            q = sa;
            break;
          case 4:
            q = dam;
            break;
          case 5:
            q = vai;
            w = (nv.doi === 'len' && t === 'do.len') || t === 'do.khan' ? 0 : 255;
            break;
          case 8:
            q = toi(vai, 0.78);
            break;
          case 9:
            q = toi(ao, 0.74);
            break;
          case 6:
            if (len === 255) q = lo;
            else {
              q = ao;
              w = len;
            }
            break;
          case 7:
            if (len !== 255) {
              q = ao;
              w = len;
            } else if (nv.ao === 'yem' && z < 0.262) q = ao;
            else {
              const e = Math.max(0, Math.min(1, (1.25 - Math.hypot(y / 0.15, (z - 0.25) / 0.19)) / 0.5)) * Math.min(1, Math.max(0, (x - 0.02) / 0.1));
              q = lo.map((v, h) => v + (sa[h] - v) * e * e * (3 - 2 * e));
            }
        }
      M.set(q, v);
      M[v + 3] = w;
    }
    const ix = g.index!.array;
    for (let i = 0; i < ix.length; i++) I[b + i] = ix[i] + a;
    a += m;
    b += ix.length;
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(P, 3));
  r.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
  r.setAttribute('color', new THREE.BufferAttribute(M, 4, true));
  r.setAttribute('khop', new THREE.BufferAttribute(J, 4));
  r.setIndex(new THREE.BufferAttribute(I, 1));
  return r;
}

// tai cụp ra sau hay giấu đi khi đội nón rộng vành
const TAI = (nv: NhanVat) => (nv.doi !== 'la' ? 0 : nv.loai === 'tho' ? -1.95 : 9);

export function taoNguoi(kho: Kho, m: THREE.ShaderMaterial, dau: NhanVat, chiDau = false) {
  const p = Object.fromEntries(KHOP.map((k) => [k, new THREE.Group()])) as Record<Khop, THREE.Group>,
    than = p.than,
    J = KHOP.map(() => new THREE.Matrix4());
  than.position.set(0.1, 0, 0.455);
  than.scale.setScalar(0.93);
  m.uniforms.J = { value: J };
  for (const k of CON) p[CHA[k]].add(p[k]);
  const luoi = new THREE.Mesh(new THREE.BufferGeometry(), m);
  luoi.frustumCulled = false;
  than.add(luoi);
  luoi.onBeforeRender = () => {
    KHOP.forEach((k, i) => J[i]!.copy(p[k].matrixWorld));
    m.uniformsNeedUpdate = true;
  };
  const an = (g: THREE.Object3D, b: boolean) => g.scale.setScalar(b ? 1e-4 : 1);
  const r = {
    than,
    p,
    luoi,
    nv: dau,
    an,
    mac(x: NhanVat) {
      r.nv = x;
      luoi.geometry.dispose();
      luoi.geometry = ghep(kho, x, chiDau);
      for (const k of CON) {
        const q = kho[`${x.loai}.${k}`];
        if (q) p[k].position.set(...q.at);
      }
      p.dau.scale.setScalar(x.loai === 'tho' || x.loai === 'cao' ? 0.95 : 1);
      const t = TAI(x);
      for (const k of ['taip', 'tait'] as const) {
        an(p[k], t === 9);
        p[k].rotation.set(0, t === 9 ? 0 : t, 0);
      }
      an(p.cuoi, true);
    },
  };
  r.mac(dau);
  return r;
}
export type Nguoi = ReturnType<typeof taoNguoi>;
export const KHOP_VS = `attribute vec4 khop;uniform mat4 J[${KHOP.length}];`;
