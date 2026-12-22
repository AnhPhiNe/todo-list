/* eslint-disable */
// @ts-nocheck — chuyển nguyên từ mockup tap-trung-v3/am-thanh.js (đã đo: không chói, không đỉnh đột ngột, nối vòng liền).
/**
 * Bộ tạo âm thanh nền cho Tập trung. Tất cả sinh bằng code, không file ghi âm.
 * - Không dùng ồn trắng thô; luôn lọc bớt âm cao.
 * - Giọt mưa / lách tách nhỏ, vào mềm; cuối cùng nén mềm (tanh) để không vọt đỉnh.
 * - Mọi âm chuẩn hóa cùng độ to (RMS), vòng lặp 30 giây nối bằng crossfade 3 giây.
 */
export type AmKey = 'song' | 'mua' | 'nau' | 'lua' | 'gio';
const LOOP = 30;
const XF = 3;
const TARGET_RMS = 0.11;

// ---------- công cụ ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; }; }
// biquad RBJ
function biquad(type, f, q, sr) {
  const w = 2 * Math.PI * f / sr, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
  else { b0 = a; b1 = 0; b2 = -a; } // bp
  a0 = 1 + a; a1 = -2 * c; a2 = 1 - a;
  const B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const run = (x) => { const y = B0 * x + B1 * x1 + B2 * x2 - A1 * y1 - A2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  run.set = (nf) => { // đổi tần số giữa chừng (gió)
    const w2 = 2 * Math.PI * nf / sr, c2 = Math.cos(w2), s2 = Math.sin(w2), al = s2 / (2 * q), A0 = 1 + al;
    B0n = al / A0; B2n = -al / A0; A1n = -2 * c2 / A0; A2n = (1 - al) / A0;
  };
  let B0n, B2n, A1n, A2n;
  run.bp = (x) => { const y = B0n * x + B2n * x2 - A1n * y1 - A2n * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  return run;
}
// ồn hồng (Paul Kellet)
function pink(r) { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  return () => { const w = r(); b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; const o = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362; b6 = w * .115926; return o * .11; }; }
// ồn nâu (tích phân có rò)
function brown(r) { let v = 0; return () => { v = (v + .02 * r()) / 1.02; return v * 3.5; }; }
// đường lên xuống chậm, ngẫu nhiên mà mượt (tổng vài sin có pha ngẫu nhiên)
function slow(r, freqs) { const ph = freqs.map(() => Math.PI * (r() + 1)); return (t) => freqs.reduce((a, f, i) => a + Math.sin(2 * Math.PI * f * t + ph[i]), 0) / freqs.length; }

// ---------- từng âm ----------
const GEN = {
  // Sóng: như tiếng sóng cũ của Nhịp, nhịp vỗ chậm hơn (~7,5 giây) cho êm
  song(sr, n, ch, r) {
    const x = new Float32Array(n); let lo = 0, mid = 0; const lp = biquad('lp', 1400, .7, sr);
    const sw = slow(r, [1 / 7.5, 1 / 11, 1 / 19]);
    for (let i = 0; i < n; i++) { const w = r(); lo += .018 * (w - lo); mid += .22 * (w - mid);
      const t = i / sr; const e = .55 + .35 * sw(t + ch * .4); x[i] = lp((lo * 2.7 + mid * .3) * e); }
    return x;
  },
  // Mưa nhẹ: nền ồn hồng lọc 250–2600 Hz + giọt mưa nhỏ, mềm
  mua(sr, n, ch, r) {
    const x = new Float32Array(n); const p = pink(r); const lp = biquad('lp', 2600, .7, sr), hp = biquad('hp', 250, .7, sr);
    const am = slow(r, [1 / 13, 1 / 29]);
    for (let i = 0; i < n; i++) x[i] = lp(hp(p())) * (.9 + .1 * am(i / sr));
    // giọt: khoảng 14 giọt/giây mỗi kênh, mỗi giọt là nhiễu lọc bandpass 1.2–2.4 kHz, lên 3ms, tắt 25–60ms
    const drops = Math.round(14 * n / sr);
    for (let k = 0; k < drops; k++) {
      const at = Math.floor((r() + 1) / 2 * n), f = 1200 + (r() + 1) * 600, bp = biquad('bp', f, 2.5, sr);
      const amp = .05 + (r() + 1) * .05, att = Math.floor(.003 * sr), dec = (.025 + (r() + 1) * .018) * sr;
      for (let j = 0; j < dec * 4 && at + j < n; j++) { const env = j < att ? j / att : Math.exp(-(j - att) / dec); x[at + j] += bp(r()) * amp * env; }
    }
    return x;
  },
  // Ồn nâu: trầm, đều, che tiếng ồn xung quanh mà không chói
  nau(sr, n, ch, r) {
    const x = new Float32Array(n); const b = brown(r); const lp = biquad('lp', 650, .7, sr), hp = biquad('hp', 35, .7, sr);
    const am = slow(r, [1 / 23, 1 / 41]);
    for (let i = 0; i < n; i++) x[i] = lp(hp(b())) * (.94 + .06 * am(i / sr));
    return x;
  },
  // Lửa trại: tiếng ồ ồ trầm chập chờn + lách tách nhỏ, thưa
  lua(sr, n, ch, r) {
    const x = new Float32Array(n); const b = brown(r); const lp = biquad('lp', 380, .7, sr), hp = biquad('hp', 45, .7, sr);
    const fl = slow(r, [.37, .81, 1.7, .13]);
    for (let i = 0; i < n; i++) x[i] = lp(hp(b())) * (.7 + .3 * fl(i / sr));
    // lách tách: ~3/giây, thỉnh thoảng thành chùm; mỗi tiếng lên 0.6ms, tắt 2–6ms, lọc 900–2200 Hz
    let t = 0;
    while (t < n) {
      t += Math.floor(sr * (.08 + (r() + 1) * .3));
      const cluster = r() > .6 ? 2 + Math.floor((r() + 1) * 2) : 1;
      for (let c = 0; c < cluster; c++) {
        const at = t + Math.floor(c * sr * (.015 + (r() + 1) * .02)); if (at >= n) break;
        const bp = biquad('bp', 900 + (r() + 1) * 650, 1.4, sr), amp = .1 + (r() + 1) * .09;
        const att = Math.max(1, Math.floor(.0006 * sr)), dec = (.002 + (r() + 1) * .002) * sr;
        for (let j = 0; j < dec * 5 && at + j < n; j++) { const env = j < att ? j / att : Math.exp(-(j - att) / dec); x[at + j] += bp(r()) * amp * env; }
      }
    }
    return x;
  },
  // Gió nhẹ: ồn hồng qua lọc dải có tâm trôi chậm 260–700 Hz, từng cơn lên xuống
  gio(sr, n, ch, r) {
    const x = new Float32Array(n); const p = pink(r); const bq = biquad('bp', 400, 1.1, sr); const lp = biquad('lp', 1800, .7, sr);
    const sweep = slow(r, [1 / 9, 1 / 17, 1 / 31]), gust = slow(r, [1 / 6, 1 / 14, 1 / 27]);
    for (let i = 0; i < n; i++) { const t = i / sr; if (i % 64 === 0) bq.set(480 + 220 * sweep(t));
      x[i] = lp(bq.bp(p()) * 3) * (.55 + .45 * (gust(t) * .5 + .5)); }
    return x;
  },
};

function makeChannel(key, sr, ch, seed) {
  const n = Math.floor((LOOP + XF) * sr), r = rng(seed * 7919 + ch * 104729 + 17);
  const raw = GEN[key](sr, n, ch, r);
  // nối vòng: XF giây cuối trộn dần vào đầu (công suất đều)
  const L = Math.floor(LOOP * sr), X = Math.floor(XF * sr), out = new Float32Array(L);
  for (let i = 0; i < L; i++) out[i] = raw[i];
  for (let i = 0; i < X; i++) { const g = i / X; out[i] = raw[i] * Math.sin(g * Math.PI / 2) + raw[L + i] * Math.cos(g * Math.PI / 2); }
  return out;
}



/** Hai kênh trái/phải, mỗi kênh LOOP giây ở tần số lấy mẫu `sr`. */
export function renderAm(key: AmKey, sr: number, seed = 1): [Float32Array, Float32Array] {
  const chs = [makeChannel(key, sr, 0, seed), makeChannel(key, sr, 1, seed)];
  let s = 0, c = 0; for (const x of chs) for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; c++; }
  const k = TARGET_RMS / Math.sqrt(s / c);
  for (const x of chs) for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k * 1.15) / 1.15;
  return chs as [Float32Array, Float32Array];
}
