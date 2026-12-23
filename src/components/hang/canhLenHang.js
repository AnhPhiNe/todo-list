/* Cảnh Lên hạng: ánh sáng tụ vào huy hiệu cũ, vỡ ra, huy hiệu mới hiện. Lấy từ mockup phong-hoc-22-12 (canhgioi.js). */
import { HANG } from "../../lib/hang";
import { NhipRanks as HR } from "./nhipRanks";
const BAC = HANG;
const CAU = ["255,110,150", "255,190,110", "190,255,170", "130,225,255", "190,160,255"];
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
let song = [];
const doi = (c) => {
  const o = song.find((x) => x.c === c);
  o?.h.destroy();
  song = song.filter((x) => x !== o);
}, chay = (c, b, z) => {
  doi(c);
  const h = HR.mount(c, b + 1, z, false);
  song.push({ c, b, z, h });
  return h;
};
const giam = () => matchMedia("(prefers-reduced-motion:reduce)").matches, ng = (i) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
const DOM = {};
function tron(x, X, Y, r, c, a) {
  if (!(r > 0) || !(a > 0)) return;
  const k = DOM[c] ??= (() => {
    const k2 = document.createElement("canvas");
    k2.width = k2.height = 64;
    const y = k2.getContext("2d"), g = y.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgb(${c})`);
    g.addColorStop(1, `rgba(${c},0)`);
    y.fillStyle = g;
    y.fillRect(0, 0, 64, 64);
    return k2;
  })(), t = x.globalAlpha;
  x.globalAlpha = t * Math.min(1, a);
  x.drawImage(k, X - r, Y - r, 2 * r, 2 * r);
  x.globalAlpha = t;
}
function sao4(x, X, Y, r, c, a) {
  x.fillStyle = `rgba(${c},${a})`;
  x.beginPath();
  for (let i = 0; i < 8; i++) {
    const q = i % 2 ? r * 0.16 : r, g = i * Math.PI / 4;
    x.lineTo(X + q * sin(g), Y - q * cos(g));
  }
  x.fill();
}
const co = (c, m = 2) => {
  const d = Math.min(m, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d);
  if (!w || !h) return false;
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return true;
};
let dpk = null, chayVong = false, tr = 0;
function vong(now) {
  if (!dpk) {
    chayVong = false;
    return;
  }
  requestAnimationFrame(vong);
  if (document.hidden || now - tr < 30) return;
  tr = now;
  dpk(now);
}
function canhLenHang(c, o, b, xongHet) {
  const G = giam(), CHO = 1.4, NO = CHO + 1;
  let het = false, T0 = null, chayRoi = false;
  co(c, 1.5);
  const W = c.clientWidth, H = c.clientHeight, Z = Math.round(Math.min(W * 0.94, H * 0.54, 470)), lop = () => {
    const k = document.createElement("canvas");
    k.className = "hb";
    k.style.left = (W - Z) / 2 + "px";
    k.style.top = H * o.tam - Z / 2 + "px";
    c.after(k);
    return k;
  };
  const c1 = lop(), p = HR.promote(c1, b + 1, Z);
  song.push({ c: c1, b, z: Z, h: p });
  if (!G) p.stop();
  p.ready.then(() => {
    T0 ??= performance.now() - (G ? 9e3 : 0);
  }, () => {
    T0 ??= performance.now() - 9e3;
  });
  p.finished.then((l) => {
    if (l === "destroyed" || !c1.isConnected) return;
    const k = lop();
    k.style.animation = "none";
    chay(k, b, Z).ready.then(() => {
      doi(c1);
      c1.remove();
    }, () => {
    });
  });
  const net = (x, p2, rong, mau) => {
    x.strokeStyle = mau;
    x.lineWidth = rong;
    x.lineJoin = "round";
    x.beginPath();
    p2.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]));
    x.stroke();
  }, E = (v) => 1 - Math.pow(1 - Math.min(1, Math.max(0, v)), 3), m = BAC[b], S = b;
  dpk = (now) => {
    if (!c.isConnected || c.closest("[hidden]")) {
      dpk = null;
      return;
    }
    co(c, 1.5);
    const x = c.getContext("2d"), w = c.width, h = c.height, d = w / c.clientWidth, t = T0 === null ? 0 : (now - T0) / 1e3, n = t - NO, X = w / 2, Y = h * o.tam, R = Z * 0.34 * d, xo = G ? 1 : t;
    if (t >= CHO && !chayRoi) {
      chayRoi = true;
      p.resume();
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = "source-over";
    x.clearRect(0, 0, w, h);
    x.fillStyle = `rgba(8,6,20,${0.86 * E((t + 0.2) / 0.8)})`;
    x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "lighter";
    if (n < 0) {
      const k = t / NO;
      tron(x, X, Y, R * (1.4 + 1.2 * k), m.a, 0.5 * k);
      for (let i = 0; i < 150; i++) {
        const f = (t - ng(i) * 1.35) / 0.95;
        if (f < 0 || f > 1) continue;
        const v = f * f * (3 - 2 * f), g0 = ng(i) * TAU, ho = i % 2, ax = ho ? (o.h[0] + (o.h[1] - o.h[0]) * ng(i * 7)) * d : o.x * d + cos(g0) * o.u * 0.8 * d, ay = ho ? (o.h[2] + (o.h[3] - o.h[2]) * ng(i * 3)) * d : o.y * d + sin(g0) * o.u * 0.6 * d, g = v * (3 + 3 * ng(i * 5)) + g0, r = (1 - v) * v * R * 1.3;
        tron(x, ax + (X - ax) * v + r * cos(g), ay + (Y - ay) * v + r * sin(g), R * (0.04 + 0.05 * ng(i * 11)), i % 4 ? m.a : "255,255,255", (ho ? 0.8 : 0.5) * sin(Math.PI * Math.min(1, f * 1.1)));
      }
      for (let i = 0; i < S; i++) {
        const f = (t - 0.7 - i * 1.5 / S) / 0.3;
        if (f < 0 || f > 1) continue;
        const X0 = X + (ng(i * 17 + b) - 0.5) * w * 0.75, q = [[X0, -10]];
        for (let j = 1; j < 11; j++) q.push([X0 + (X - X0) * j / 11 + (ng(i * 31 + j) - 0.5) * R * 0.6, Y * j / 11]);
        q.push([X, Y]);
        const a = (1 - f) * (1 - f);
        net(x, q, 11 * d, `rgba(${m.a},${0.28 * a})`);
        net(x, q, 4 * d, `rgba(${m.a},${0.7 * a})`);
        net(x, q, 1.6 * d, `rgba(255,255,255,${a})`);
        tron(x, X, Y, R * 2, m.a, 0.35 * a);
      }
    } else {
      const hq = E((n - 0.1) / 0.9), rr = Math.max(w, h) * 0.62;
      x.save();
      x.translate(X, Y);
      x.rotate(xo * 0.12);
      const q = x.createRadialGradient(0, 0, R * 0.6, 0, 0, rr);
      q.addColorStop(0, `rgba(${m.a},${(0.12 + 0.03 * b) * hq})`);
      q.addColorStop(1, `rgba(${m.a},0)`);
      x.fillStyle = q;
      const N = 6 + b * 2;
      for (let i = 0; i < N; i++) {
        const g = i / N * TAU, l = (i % 2 ? 0.05 : 0.09) * (1 + 0.25 * sin(xo * 1.3 + i * 2));
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(rr * cos(g - l), rr * sin(g - l));
        x.lineTo(rr * cos(g + l), rr * sin(g + l));
        x.fill();
      }
      x.restore();
      if (n < 1.4) {
        tron(x, X, Y, Math.max(w, h) * (0.25 + 0.5 * E(n / 0.5)), m.a, 0.7 * (1 - n / 1.4) * (1 - n / 1.4));
        for (let i = 0; i < 1 + (b >> 1); i++) {
          const f = E((n - i * 0.13) / 1.2);
          if (f <= 0) continue;
          x.strokeStyle = `rgba(${i % 2 ? "255,255,255" : m.a},${0.7 * (1 - f)})`;
          x.lineWidth = (9 - 8 * f) * d;
          x.beginPath();
          x.arc(X, Y, R * 0.6 + f * Math.max(w, h) * 0.6, 0, TAU);
          x.stroke();
        }
      }
      for (let i = 0; i < 14 + b * 6; i++) {
        const f = (xo * 0.08 + ng(i)) % 1, a = sin(Math.PI * f) * Math.min(1, n), A = w * ng(i * 7) + sin(f * 9 + i) * R * 0.12, B = h * (1.05 - 1.1 * f), l = b === 7 ? CAU[i % 5] : m.a;
        tron(x, A, B, (4 + 6 * ng(i * 3)) * d, l, 0.55 * a);
        if (b > 3 && i % 3 === 0) sao4(x, A, B, (4 + 5 * ng(i)) * d, "255,255,255", 0.8 * a);
      }
    }
    x.globalCompositeOperation = "source-over";
    if (n > 0.65 && !het) {
      het = true;
      xongHet();
    }
  };
  dpk(performance.now());
  if (!chayVong) {
    chayVong = true;
    requestAnimationFrame(vong);
  }
  return { boQua() {
    T0 = Math.min(T0 ?? 1e15, performance.now() - (NO + 1.2) * 1e3);
    chayRoi = true;
    p.skip();
  }, huy() {
    dpk = null;
    song.forEach((o2) => o2.h.destroy());
    song = [];
  } };
}
export {
  canhLenHang
};
