// Nhân vật: ghép thân, tay, tai, đuôi và bộ đồ đang mặc thành một mảnh vẽ, cử động bằng ma trận khớp.
import * as THREE from 'three';

// cùng khoá, cùng thứ tự với src/lib/nhanVat.ts của app
export const LOAI = { vit: 'Vịt', meo: 'Mèo', gau: 'Gấu', raica: 'Rái cá', tho: 'Thỏ', cao: 'Cáo' };
export const LONG = { vang: ['Vàng', '#f6cf5a', '#fae08a'], cam: ['Cam', '#e58440', '#fbeedd'], trang: ['Trắng', '#f3ede6', '#fffaf2'], nau: ['Nâu', '#a56d43', '#ecd2ac'], xam: ['Xám', '#93a4bd', '#f3eee6'], hong: ['Hồng', '#eda39d', '#fde6e0'] };
export const MU = { khong: 'Để trần', ngu: 'Mũ ngủ', len: 'Mũ len', la: 'Nón lá', tai: 'Tai nghe', noi: 'Mũ nồi', no: 'Nơ cài', hoa: 'Vòng hoa', quyt: 'Quả quýt' };
export const VAI = { cham: ['Chàm', '#4f74ad'], do: ['Đỏ', '#c9543f'], reu: ['Rêu', '#5d8f5c'], mo: ['Mơ', '#efa958'], tim: ['Tím', '#86659f'], kem: ['Kem', '#efe0c2'] };
export const KINH = { khong: 'Không đeo', tron: 'Kính tròn', vuong: 'Kính vuông', ram: 'Kính râm' };
export const CO = { khong: 'Để trống', khan: 'Khăn len', nocol: 'Nơ cổ', trang: 'Dây trăng' };
export const AO = { khong: 'Không áo', len: 'Áo len', mua: 'Áo mưa', yem: 'Quần yếm' };
const O = ['loai', 'long', 'doi', 'vai', 'kinh', 'co', 'ao', 'mau'];
export const docNV = (s) => Object.fromEntries(s.split(',').map((v, i) => [O[i], v]));
export const ngauNhien = (cu) => {
  const lay = (o, bo) => { const d = Object.keys(o).filter((k) => k !== bo); return d[Math.floor(Math.random() * d.length)]; }, co = (o, p) => (Math.random() < p ? lay(o, 'khong') : 'khong');
  const vai = lay(VAI), { [cu.doi]: _, khong: __, ...mu } = MU; return { ...cu, long: lay(LONG), doi: lay(mu), vai, kinh: co(KINH, .45), co: co(CO, .7), ao: co(AO, .75), mau: lay(VAI, vai) };
};

const KHOP = ['than', 'dau', 'tayp', 'tayt', 'but', 'duoi', 'taip', 'tait', 'mat', 'cuoi'], CHA = { but: 'tayp', duoi: 'than', dau: 'than', tayp: 'than', tayt: 'than', taip: 'dau', tait: 'dau', mat: 'dau', cuoi: 'dau' };
export const coDuoi = (l) => l === 'vit' || l === 'meo' || l === 'cao';
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), toi = (c, k) => c.map((x) => Math.round(x * k));

// ghép các khối của bộ đồ vào một lưới; chiDau: chỉ lấy đầu, để vẽ hình nhỏ
function ghep(kho, nv, chiDau) {
  const L = nv.loai, lo = hex(LONG[nv.long][1]), sa = hex(LONG[nv.long][2]), vai = hex(VAI[nv.vai][1]), ao = nv.ao === 'mua' ? hex('#efb73a') : hex(VAI[nv.mau][1]), dam = toi(lo, L === 'vit' || nv.long === 'trang' ? .80 : .62);
  const ds = [['dau', `${L}.dau`], ['mat', `${L}.mat`], ['cuoi', `${L}.cuoi`]]; if (L !== 'vit') ds.push(['taip', `${L}.taip`], ['tait', `${L}.tait`]);
  if (nv.doi !== 'khong') ds.push(['dau', 'do.' + nv.doi]); if (nv.kinh !== 'khong') ds.push(['dau', 'do.' + nv.kinh]);
  if (!chiDau) { ds.push(['than', `${L}.than`], ['tayp', `${L}.tayp`], ['tayt', `${L}.tayt`], ['but', 'do.but']); if (coDuoi(L)) ds.push(['duoi', `${L}.duoi`]); if (nv.co !== 'khong') ds.push(['than', 'do.' + nv.co]); if (nv.ao !== 'khong') ds.push(['than', 'do.ao' + nv.ao]); }
  let nV = 0, nI = 0; for (const [, t] of ds) { const g = kho[t].g; nV += g.attributes.position.count; nI += g.index.count; }
  const P = new Float32Array(nV * 3), N = new Int8Array(nV * 4), M = new Uint8Array(nV * 4), J = new Uint8Array(nV * 4), I = new Uint32Array(nI); let a = 0, b = 0;
  // chất liệu nằm ở kênh thứ tư: 0 len đan, 128 vải bóng, 255 thường
  const len = nv.ao === 'len' ? 0 : nv.ao === 'mua' ? 128 : 255;
  for (const [k, t] of ds) {
    const { g, k: tl, lo: o } = kho[t], p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, m = g.attributes.position.count, j = KHOP.indexOf(k);
    for (let i = 0; i < m; i++) {
      const x = p[i * 4] * tl + o.x, y = p[i * 4 + 1] * tl + o.y, z = p[i * 4 + 2] * tl + o.z, v = (a + i) * 4; P.set([x, y, z], (a + i) * 3); N[v] = n[i * 4]; N[v + 1] = n[i * 4 + 1]; N[v + 2] = n[i * 4 + 2]; J[v] = j;
      let q = [c[i * 4], c[i * 4 + 1], c[i * 4 + 2]], w = 255;
      if (q[0] === 255 && q[1] === 0) switch (q[2]) {
        case 1: q = ao; w = len; break; case 2: q = lo; break; case 3: q = sa; break; case 4: q = dam; break; case 5: q = vai; w = nv.doi === 'len' && t === 'do.len' || t === 'do.khan' ? 0 : 255; break; case 8: q = toi(vai, .78); break; case 9: q = toi(ao, .74); break;
        case 6: if (len === 255) q = lo; else { q = ao; w = len; } break;
        case 7: if (len !== 255) { q = ao; w = len; } else if (nv.ao === 'yem' && z < .262) q = ao; else { const e = Math.max(0, Math.min(1, (1.25 - Math.hypot(y / .15, (z - .25) / .19)) / .5)) * Math.min(1, Math.max(0, (x - .02) / .10)); q = lo.map((v, h) => v + (sa[h] - v) * e * e * (3 - 2 * e)); }
      }
      M.set(q, v); M[v + 3] = w;
    }
    const ix = g.index.array; for (let i = 0; i < ix.length; i++) I[b + i] = ix[i] + a; a += m; b += ix.length;
  }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); r.setAttribute('color', new THREE.BufferAttribute(M, 4, true)); r.setAttribute('khop', new THREE.BufferAttribute(J, 4)); r.setIndex(new THREE.BufferAttribute(I, 1)); return r;
}

// tai cụp ra sau hay giấu đi khi đội nón rộng vành
const TAI = (nv) => (nv.doi !== 'la' ? 0 : nv.loai === 'tho' ? -1.95 : 9);

export function taoNguoi(kho, m, nv, chiDau = false) {
  const than = new THREE.Group(), p = { than }; than.position.set(.10, 0, .455); than.scale.setScalar(.93); m.uniforms.J = { value: KHOP.map(() => new THREE.Matrix4()) };
  for (const k of KHOP.slice(1)) p[k] = new THREE.Group(); for (const k of KHOP.slice(1)) p[CHA[k]].add(p[k]);
  const luoi = new THREE.Mesh(undefined, m); luoi.frustumCulled = false; than.add(luoi);
  luoi.onBeforeRender = () => { KHOP.forEach((k, i) => m.uniforms.J.value[i].copy(p[k].matrixWorld)); m.uniformsNeedUpdate = true; };
  const r = { than, p, luoi, nv: null, mac(x) { r.nv = x; luoi.geometry?.dispose(); luoi.geometry = ghep(kho, x, chiDau); for (const k of KHOP) { const q = kho[`${x.loai}.${k}`]; if (q && k !== 'than') p[k].position.set(...q.at); } p.dau.scale.setScalar(x.loai === 'tho' || x.loai === 'cao' ? .95 : 1); const t = TAI(x); r.tai = t === 9 ? 0 : t; for (const k of ['taip', 'tait']) { p[k].scale.setScalar(t === 9 ? 1e-4 : 1); p[k].rotation.set(0, r.tai, 0); } an(p.cuoi, true); } };
  const an = (g, b) => g.scale.setScalar(b ? 1e-4 : 1); r.an = an; r.mac(nv); return r;
}
export const KHOP_VS = `attribute vec4 khop;uniform mat4 J[${KHOP.length}];`;
