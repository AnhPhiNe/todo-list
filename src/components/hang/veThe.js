/* Nền cảnh theo hạng và thẻ khoe, vẽ bằng canvas ngay trên máy. Lấy từ mockup phong-hoc-22-12 (the.js). */
import { HANG } from "../../lib/hang";
import { NhipRanks } from "./nhipRanks";
const AN = {}, anhLon = (b) => AN[b] ??= (() => {
  const i = new Image();
  i.src = `/ranks/the/${NhipRanks.names[b]}.webp`;
  return i.decode().then(() => i, (e) => {
    delete AN[b];
    throw e;
  });
})();
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, ng = (i) => {
  const v = sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
const C = [
  { t: ["#1d2450", "#6f6796", "#f6cda6"], n: ["#7f7597", "#1d1e3a"], a: "255,214,170", k: 0.4 },
  { t: ["#1a1238", "#8c3350", "#ffb066"], n: ["#b4566a", "#241433"], a: "255,150,80", k: 0.5 },
  { t: ["#050b28", "#1d4788", "#b9e0ff"], n: ["#6f9fd0", "#0a1838"], a: "150,200,255", k: 1.5 },
  { t: ["#3c1030", "#cf5f1c", "#ffe9a0"], n: ["#e08a3a", "#3a1220"], a: "255,205,95", k: 0.7 },
  { t: ["#031c20", "#0f7560", "#c8ffdf"], n: ["#4fae90", "#04211f"], a: "95,240,180", k: 1.35 },
  { t: ["#060318", "#3a2189", "#e09bff"], n: ["#7d54c4", "#100832"], a: "190,140,255", k: 0.8 },
  { t: ["#1c0414", "#8a1430", "#ffc08a"], n: ["#a8324a", "#22081c"], a: "255,95,100", k: 1.1 },
  { t: ["#081640", "#3f78cc", "#eaf8ff"], n: ["#8dbdf0", "#12244f"], a: "200,232,255", k: 1.45 }
];
const CAU = ["255,120,160", "255,200,120", "170,255,190", "130,225,255", "195,165,255"];
function tron(x, X, Y, r, c, a) {
  const g = x.createRadialGradient(X, Y, 0, X, Y, r);
  g.addColorStop(0, `rgba(${c},${a})`);
  g.addColorStop(0.4, `rgba(${c},${a * 0.35})`);
  g.addColorStop(1, `rgba(${c},0)`);
  x.fillStyle = g;
  x.fillRect(X - r, Y - r, 2 * r, 2 * r);
}
function cham(x, X, Y, r, c, a) {
  x.fillStyle = `rgba(${c},${a})`;
  x.beginPath();
  x.arc(X, Y, r, 0, TAU);
  x.fill();
}
function sao4(x, X, Y, r, a) {
  x.fillStyle = `rgba(255,255,255,${a})`;
  x.beginPath();
  for (let i = 0; i < 8; i++) {
    const q = i % 2 ? r * 0.13 : r, g = i * TAU / 8;
    x.lineTo(X + q * sin(g), Y - q * cos(g));
  }
  x.fill();
}
function canh(x, X, Y, r, g, c, a) {
  x.save();
  x.translate(X, Y);
  x.rotate(g);
  x.fillStyle = `rgba(${c},${a})`;
  x.beginPath();
  x.moveTo(-r, 0);
  x.bezierCurveTo(-r * 0.4, -r * 0.75, r * 0.7, -r * 0.6, r, 0);
  x.bezierCurveTo(r * 0.6, r * 0.5, -r * 0.4, r * 0.55, -r, 0);
  x.fill();
  x.restore();
}
const tron2 = (a, b, f) => {
  const h = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), p = h(a), q = h(b);
  return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * f))})`;
};
function nui(x, W, hz, cao, hat, mau, mo, k) {
  const g = x.createLinearGradient(0, hz - cao * 1.25, 0, hz);
  g.addColorStop(0, mau);
  g.addColorStop(1, mo);
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(0, hz);
  for (let i = 0; i <= W; i += 4) {
    const u = i / W;
    let y = 0.34 * sin(u * 5 + hat) + 0.22 * sin(u * 11.3 + hat * 2.1) + 0.1 * sin(u * 27 + hat * 3.7) + 0.04 * sin(u * 71 + hat);
    if (k > 1) for (let j = 0; j < 7; j++) {
      const m = ng(j * 5 + hat * 9), r = 0.035 + 0.04 * ng(j * 7 + hat), d = Math.abs(u - m) / r;
      if (d < 1.6) y = Math.max(y, (0.35 + 0.75 * ng(j * 11 + hat)) * (k - 0.3) * (1 - Math.pow(d / 1.6, 3.2)) + 0.03 * sin(u * 160 + j));
    }
    const giua = 0.42 + 0.58 * Math.min(1, Math.abs(u - 0.5) * 2.5);
    x.lineTo(i, hz - cao * (0.28 + 0.62 * Math.max(0, y + 0.25)) * giua);
  }
  x.lineTo(W, hz);
  x.fill();
}
function may(x, X, Y, r, c, a, n = 9) {
  x.save();
  x.translate(X, Y);
  x.scale(1, 0.2);
  for (let i = 0; i < n; i++) {
    const q = (i / (n - 1) - 0.5) * 2;
    tron(x, q * r, -(1 - q * q) * r * 0.5 * ng(i * 3 + X), r * (0.38 + 0.3 * ng(i + Y)), c, a);
  }
  x.restore();
}
function tia(x, X, Y, n, l, c, a, r = 0.06, g0 = 0) {
  for (let i = 0; i < n; i++) {
    const g = g0 + i / n * TAU, q = r * (0.6 + 0.8 * ng(i * 3)), L = l * (0.7 + 0.5 * ng(i * 7)), h = x.createRadialGradient(X, Y, 0, X, Y, L);
    h.addColorStop(0.15, `rgba(${c},${a})`);
    h.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = h;
    x.beginPath();
    x.moveTo(X, Y);
    x.arc(X, Y, L, g - q, g + q);
    x.fill();
  }
}
function set(x, p, r, c) {
  x.lineJoin = "round";
  x.lineCap = "round";
  for (const [k, a] of [[9, 0.12], [4, 0.4], [1, 1]]) {
    x.lineWidth = r * k;
    x.strokeStyle = `rgba(${k === 1 ? "255,255,255" : c},${a})`;
    x.beginPath();
    p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q));
    x.stroke();
  }
}
const TROI = [
  (x, W, hz, X, Y, R) => {
    tron(x, X, hz, W * 0.6, "255,205,150", 0.6);
    for (let i = 0; i < 5; i++) may(x, W * ng(i * 3), hz * (0.35 + 0.5 * ng(i * 7)), W * 0.24, "255,200,180", 0.12);
  },
  (x, W, hz, X, Y, R, c) => {
    tron(x, X, hz, W * 0.75, "255,190,110", 0.75);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 90; i++) {
      const f = i / 90, g = f * 8 + j * TAU / 3, r = R * (2.3 - 1.1 * f);
      tron(x, X + r * cos(g), hz - (hz - Y + R * 1.5) * f, R * (0.42 - 0.15 * f), "255,205,170", 0.09 * sin(Math.PI * f));
    }
  },
  (x, W, hz, X, Y, R, c) => {
    tron(x, X, Y, R * 3.6, c.a, 0.55);
    const g = x.createRadialGradient(X - R * 0.5, Y - R * 0.5, 0, X, Y, R * 1.95);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.7, "#cfe6ff");
    g.addColorStop(1, "#8fbdf2");
    x.globalCompositeOperation = "source-over";
    x.fillStyle = g;
    x.beginPath();
    x.arc(X, Y, R * 1.95, 0, TAU);
    x.fill();
    for (let i = 0; i < 9; i++) cham(x, X + R * 3 * (ng(i * 3) - 0.5), Y + R * 3 * (ng(i * 5) - 0.5), R * (0.1 + 0.25 * ng(i)), "120,165,220", 0.16);
    x.globalCompositeOperation = "lighter";
  },
  (x, W, hz, X, Y, R, c) => {
    tia(x, X, Y, 26, W * 1.15, "255,225,140", 0.34, 0.05, 0.1);
    tron(x, X, Y, R * 4.2, "255,214,110", 0.95);
    const g = x.createRadialGradient(X, Y, 0, X, Y, R * 2.1);
    g.addColorStop(0, "rgba(255,250,215,.95)");
    g.addColorStop(0.85, "rgba(255,215,105,.9)");
    g.addColorStop(1, "rgba(255,190,70,.55)");
    x.fillStyle = g;
    x.beginPath();
    x.arc(X, Y, R * 2.1, 0, TAU);
    x.fill();
    for (let i = 0; i < 9; i++) may(x, W * ng(i * 3), Y + (hz - Y) * (0.1 + 0.8 * ng(i * 7)), W * (0.16 + 0.16 * ng(i)), i % 2 ? "255,190,110" : "255,130,70", 0.2);
  },
  (x, W, hz, X, Y, R, c) => {
    tron(x, X, Y, R * 4, c.a, 0.7);
    tia(x, X, Y, 18, W, "190,255,220", 0.17, 0.07);
    for (let j = 0; j < 3; j++) {
      x.lineWidth = R * 0.012;
      x.strokeStyle = `rgba(200,255,225,${0.4 - 0.1 * j})`;
      x.beginPath();
      x.arc(X, Y, R * (1.75 + 0.28 * j), 0, TAU);
      x.stroke();
    }
    for (let i = 0; i < 70; i++) {
      const f = i / 70, g = f * TAU * 2.2;
      tron(x, X + R * (1.5 + 1.5 * f) * cos(g), Y + R * (1.5 + 1.5 * f) * sin(g) * 0.8, R * 0.16, "150,255,205", 0.28 * (1 - f));
    }
  },
  (x, W, hz, X, Y, R, c) => {
    tron(x, X, Y, R * 4.5, "150,90,255", 0.7);
    x.save();
    x.translate(X, Y);
    x.rotate(-0.42);
    for (let i = 0; i < 5200; i++) {
      const f = Math.pow(ng(i), 0.62), j = i % 3, g2 = j * TAU / 3 + f * 6.6 + (ng(i * 3) - 0.5) * (1.05 - 0.5 * f), r = R * (0.6 + 4 * f), px = r * cos(g2), py = r * sin(g2) * 0.5, s = ng(i * 7);
      cham(x, px, py, W * (8e-4 + 22e-4 * s * s), i % 5 === 0 ? "255,205,235" : i % 3 ? "205,180,255" : "170,215,255", (0.35 + 0.6 * ng(i * 11)) * (1.1 - f));
    }
    for (let i = 0; i < 150; i++) {
      const f = i / 150, j = i % 3, g2 = j * TAU / 3 + f * 6.6, r = R * (0.6 + 4 * f);
      x.save();
      x.scale(1, 0.5);
      tron(x, r * cos(g2), r * sin(g2), R * 0.75, i % 2 ? "185,110,255" : "255,120,215", 0.12 * (1.05 - f));
      x.restore();
    }
    x.restore();
    const g = x.createLinearGradient(W * 0.1, Y - R * 2.1, W * 0.34, Y - R * 1.55);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(255,255,255,.95)");
    x.strokeStyle = g;
    x.lineWidth = W * 4e-3;
    x.lineCap = "round";
    x.beginPath();
    x.moveTo(W * 0.1, Y - R * 2.1);
    x.lineTo(W * 0.34, Y - R * 1.55);
    x.stroke();
    sao4(x, W * 0.34, Y - R * 1.55, W * 0.022, 1);
  },
  (x, W, hz, X, Y, R, c) => {
    x.globalCompositeOperation = "source-over";
    const g = x.createLinearGradient(0, Y, W, Y);
    g.addColorStop(0, "rgba(230,40,30,.8)");
    g.addColorStop(0.46, "rgba(150,30,70,.25)");
    g.addColorStop(0.54, "rgba(170,60,30,.25)");
    g.addColorStop(1, "rgba(240,140,30,.8)");
    x.fillStyle = g;
    x.fillRect(0, 0, W, hz);
    x.globalCompositeOperation = "lighter";
    tron(x, X - R * 1.6, Y, R * 3.2, "255,95,50", 0.6);
    tron(x, X + R * 1.6, Y, R * 3.2, "255,180,70", 0.65);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 260; i++) {
      const f = i / 260, g2 = j * Math.PI + f * 5.2 + 0.6, r = R * (1.35 + 3.6 * f * f), l = (ng(i * 3) - 0.5) * R * 0.3 * (1 + f);
      tron(x, X + (r + l) * cos(g2), Y + (r + l) * sin(g2) * 0.82, R * (0.13 + 0.4 * f), j ? "255,190,85" : "255,55,75", 0.5 * (1 - f * 0.75));
    }
    for (let j = 0; j < 4; j++) {
      const tr = j < 2, X0 = tr ? W * (0.05 + 0.13 * j) : W * (0.95 - 0.13 * (j - 2)), X1 = X + (tr ? -1 : 1) * R * 1.1, p = [];
      for (let i = 0; i <= 12; i++) {
        const f = i / 12;
        p.push([X0 + (X1 - X0) * f + (i && i < 12 ? (ng(i * 31 + j * 7) - 0.5) * R * 0.55 : 0), (Y - R * 0.5) * f + (i ? (ng(i * 17 + j) - 0.5) * R * 0.2 : -20)]);
      }
      set(x, p, W * 28e-4, tr ? "255,80,95" : "255,200,110");
    }
  },
  (x, W, hz, X, Y, R, c) => {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 150; i++) {
      const f = i / 149, px = W * (f * 1.1 - 0.05), y0 = Y + R * (0.5 - 1 * j) + R * 0.5 * sin(f * 7 + j * 2.1) + R * 0.2 * sin(f * 17 + j), h = R * (1.9 + 0.9 * sin(f * 9 + j)), q = CAU[(Math.floor(f * 4.2) + j) % 5], g = x.createLinearGradient(0, y0, 0, y0 - h);
      g.addColorStop(0, `rgba(${q},0)`);
      g.addColorStop(0.12, `rgba(${q},${0.2 + 0.1 * sin(f * 60 + j * 3)})`);
      g.addColorStop(1, `rgba(${q},0)`);
      x.fillStyle = g;
      x.fillRect(px, y0 - h, W / 100, h);
    }
    for (let i = 0; i < 30; i++) tia(x, X, Y, 1, W * 0.95, CAU[i % 5], 0.3, 0.045, i / 30 * TAU);
    tron(x, X, Y, R * 3.4, "205,232,255", 0.5);
    CAU.forEach((q, i) => {
      x.lineWidth = R * 0.075;
      x.strokeStyle = `rgba(${q},.55)`;
      x.beginPath();
      x.arc(X, Y, R * (2.28 - 0.075 * i), 0, TAU);
      x.stroke();
    });
  }
];
const TRUOC = [
  (x, W, hz) => {
    for (let i = 0; i < 3; i++) may(x, W * ng(i * 3 + 1), hz * 0.97, W * 0.3, "255,225,205", 0.16);
  },
  (x, W, hz, X, Y, R) => {
    for (let i = 0; i < 90; i++) {
      const px = W * ng(i), py = hz * (0.08 + 0.95 * ng(i * 7)), r = W * (15e-4 + 4e-3 * ng(i * 3));
      tron(x, px, py, r * 5, "255,140,60", 0.7);
      cham(x, px, py, r, "255,230,180", 0.95);
    }
  },
  (x, W, hz, X, Y, R) => {
    for (let i = 0; i < 7; i++) may(x, W * ng(i * 3), hz - R * (0.1 + 1 * ng(i * 5)), W * (0.26 + 0.2 * ng(i)), "205,228,255", 0.24);
  },
  (x, W, hz, X, Y, R) => {
    for (let i = 0; i < 110; i++) {
      const px = W * ng(i), py = hz * ng(i * 7), r = W * (1e-3 + 35e-4 * ng(i * 3));
      tron(x, px, py, r * 5, "255,205,90", 0.65);
      cham(x, px, py, r, "255,248,210", 0.95);
    }
  },
  (x, W, hz, X, Y, R) => {
    for (let i = 0; i < 4; i++) may(x, W * ng(i * 3 + 2), hz - R * 0.5 * ng(i * 5), W * 0.35, "170,255,215", 0.17);
    x.globalCompositeOperation = "source-over";
    for (let i = 0; i < 46; i++) {
      const g = ng(i) * TAU, r = R * (1.55 + 2.3 * ng(i * 5));
      canh(x, X + r * cos(g), Y + r * sin(g) * 1.05, W * (7e-3 + 0.013 * ng(i * 2)), g * 3 + i, i % 4 ? "90,235,165" : "215,255,235", 0.9);
    }
    x.globalCompositeOperation = "lighter";
    for (let i = 0; i < 36; i++) tron(x, W * ng(i * 13), hz * (0.35 + 0.7 * ng(i * 17)), W * 0.011, "205,255,170", 0.8);
  },
  (x, W, hz, X, Y, R) => {
    for (let i = 0; i < 16; i++) sao4(x, W * ng(i * 3), hz * 0.75 * ng(i * 7), W * (6e-3 + 0.016 * ng(i)), 0.9);
  },
  (x, W, hz, X, Y, R) => {
    for (let i = 0; i < 110; i++) {
      const px = W * ng(i), t = px < X, r = W * (1e-3 + 35e-4 * ng(i * 3)), py = hz * (0.05 + 0.95 * ng(i * 7));
      tron(x, px, py, r * 5, t ? "255,75,85" : "255,200,95", 0.75);
      cham(x, px, py, r, "255,245,240", 0.95);
    }
  },
  (x, W, hz, X, Y, R) => {
    for (let i = 0; i < 9; i++) may(x, W * (i / 8), hz - R * (0.05 + 0.3 * ng(i * 5)), W * 0.24, i % 2 ? "205,235,255" : "225,225,255", 0.42);
    for (let i = 0; i < 24; i++) sao4(x, W * ng(i * 3 + 1), hz * 0.8 * ng(i * 7), W * (5e-3 + 0.018 * ng(i)), 0.95);
  }
];
function thuyen(x, X, Y, s, toi, a) {
  x.globalCompositeOperation = "lighter";
  tron(x, X + s * 0.05, Y - s * 0.3, s * 1.5, "255,190,110", 0.75);
  x.globalCompositeOperation = "source-over";
  x.save();
  x.translate(X, Y);
  x.scale(s, s);
  x.fillStyle = toi;
  x.beginPath();
  x.moveTo(-0.72, -0.17);
  x.quadraticCurveTo(0, 0.03, 0.78, -0.22);
  x.quadraticCurveTo(0.6, 0.16, 0.32, 0.17);
  x.lineTo(-0.36, 0.17);
  x.quadraticCurveTo(-0.62, 0.12, -0.72, -0.17);
  x.fill();
  x.fillRect(-0.02, -1.42, 0.035, 1.4);
  const g = x.createLinearGradient(0, -1.35, 0, -0.2);
  g.addColorStop(0, "#fff3e0");
  g.addColorStop(1, "#ffc58a");
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(0.05, -1.36);
  x.quadraticCurveTo(0.66, -0.8, 0.6, -0.3);
  x.quadraticCurveTo(0.3, -0.22, 0.05, -0.26);
  x.fill();
  x.globalAlpha = 0.86;
  x.beginPath();
  x.moveTo(-0.06, -1.16);
  x.quadraticCurveTo(-0.42, -0.7, -0.5, -0.3);
  x.quadraticCurveTo(-0.3, -0.24, -0.06, -0.27);
  x.fill();
  x.globalAlpha = 1;
  x.restore();
  x.globalCompositeOperation = "lighter";
  tron(x, X - s * 0.58, Y - s * 0.3, s * 0.35, "255,215,150", 1);
  x.globalCompositeOperation = "source-over";
}
// chữ "Nhịp" của logo, khớp NhipChu trong NhipMark.tsx
const CHU = "M17 77V44C17 19 37 17 44.5 38L53 62C60 82 83 80 83 55V25M109 17V77M109 57C109 35 141 35 141 57V77M165 45V77M189 43V101M189 60C189 37 226 37 226 60C226 83 189 83 189 60";
function veNen(b, { W, H, hz, Y, R, khung = false, bs = 50, tx = 0.8, dam = false }) {
  const X = W / 2, c = C[b], u = W / 1080, k = document.createElement("canvas");
  k.width = W;
  k.height = H;
  const x = k.getContext("2d");
  let g = x.createLinearGradient(0, 0, 0, hz);
  c.t.forEach((m, i) => g.addColorStop([0, 0.55, 1][i], m));
  x.fillStyle = g;
  x.fillRect(0, 0, W, hz);
  x.globalCompositeOperation = "lighter";
  for (let i = 0; i < 260; i++) cham(x, W * ng(i * 3), hz * 0.7 * ng(i * 5), (0.6 + 1.7 * ng(i)) * Math.max(0.6, u), "255,255,255", (b === 3 || b === 1 ? 0.35 : 0.8) * ng(i * 11) * (1 - ng(i * 5) * 0.8));
  TROI[b](x, W, hz, X, Y, R, c);
  x.globalCompositeOperation = "source-over";
  for (let i = 0; i < 4; i++) {
    const f = i / 3;
    nui(x, W, hz, hz * 0.42 * (1 - 0.2 * i), b * 3.1 + i * 1.7, tron2(c.n[0], c.n[1], f), tron2(tron2(c.n[0], c.n[1], f).replace(/rgb\(|\)/g, "").split(",").reduce((s2, v) => s2 + (+v).toString(16).padStart(2, "0"), "#"), c.t[2], 0.42 * (1 - f * 0.75)), c.k);
  }
  x.globalCompositeOperation = "lighter";
  TRUOC[b](x, W, hz, X, Y, R);
  x.globalCompositeOperation = "source-over";
  {
    const m = [1, 3, 5].map((i) => parseInt(c.n[1].slice(i, i + 2), 16)), r1 = b === 7 ? 2.15 : 1.7;
    g = x.createRadialGradient(X, Y, R * 0.6, X, Y, R * r1);
    g.addColorStop(0, `rgba(${m},${b === 7 ? 0.95 : 0.6})`);
    if (b === 7) g.addColorStop(0.72, `rgba(${m},.72)`);
    g.addColorStop(1, `rgba(${m},0)`);
    x.fillStyle = g;
  }
  x.fillRect(0, 0, W, hz);
  if (khung) x.drawImage(khung, X - R * 1.76, Y - R * 1.76, R * 3.52, R * 3.52);
  const s = document.createElement("canvas");
  s.width = W;
  s.height = hz;
  s.getContext("2d").drawImage(k, 0, 0);
  for (let y = 0; y < H - hz; y += 2) {
    const f = y / (H - hz), d = (2 + 30 * f) * u * sin(y / u * 0.16 / (1 + 2.4 * f) + 2 * sin(y / u * 0.021)), sy = Math.max(0, hz - 2 - y * 1.22);
    x.drawImage(s, 0, sy, W, 2, d - W * 0.03, hz + y, W * 1.06, 2.6);
  }
  g = x.createLinearGradient(0, hz, 0, H);
  g.addColorStop(0, `rgba(14,12,44,${dam ? 0.5 : 0.16})`);
  g.addColorStop(dam ? 0.12 : 0.22, `rgba(12,10,38,${dam ? 0.78 : 0.62})`);
  g.addColorStop(1, "rgba(8,6,26,.93)");
  x.fillStyle = g;
  x.fillRect(0, hz, W, H - hz);
  x.globalCompositeOperation = "lighter";
  g = x.createLinearGradient(0, hz - 6, 0, hz + 14);
  g.addColorStop(0, `rgba(${c.a},0)`);
  g.addColorStop(0.4, `rgba(${c.a},.7)`);
  g.addColorStop(1, `rgba(${c.a},0)`);
  x.fillStyle = g;
  x.fillRect(0, hz - 6, W, 20);
  for (let i = 0; i < 120; i++) {
    const f = ng(i * 3), l = W * (0.012 + 0.05 * ng(i)) * (1 + f), q = X + (ng(i * 7) - 0.5) * W * (0.35 + 0.8 * f);
    x.fillStyle = `rgba(${c.a},${0.5 * (1 - f) * ng(i * 11)})`;
    x.beginPath();
    x.ellipse(q, hz + 8 + (H - hz) * 0.42 * f * f, l, 1 + 2 * f, 0, 0, TAU);
    x.fill();
  }
  const bx = W * tx, by = hz + bs * 0.72;
  x.save();
  x.translate(0, 2 * by + bs * 0.3);
  x.scale(1, -1);
  x.globalAlpha = 0.3;
  thuyen(x, bx, by, bs, "#1a1230");
  x.restore();
  thuyen(x, bx, by, bs, "#2a1626");
  {
    const q = Math.hypot(W, H);
    g = x.createRadialGradient(X, H * 0.45, q * 0.26, X, H * 0.45, q * 0.6);
  }
  ;
  g.addColorStop(0, "rgba(5,3,16,0)");
  g.addColorStop(1, "rgba(5,3,16,.5)");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  return k;
}
async function veThe(b, { ten, gio, doc = true }) {
  const hinh = await anhLon(b);
  await Promise.all([document.fonts?.load('600 40px "DM Sans"', "Đạ"), document.fonts?.load("400 190px Newsreader", "Đạ")]).catch(() => {
  });
  const W = 1080, H = doc ? 1920 : 1350, X = W / 2, c = C[b], k = veNen(b, { W, H, hz: doc ? 1085 : 790, Y: doc ? 610 : 425, R: doc ? 232 : 182, khung: hinh, bs: doc ? 62 : 50 }), x = k.getContext("2d");
  let g;
  const T = doc ? [1262, 1424, 1512, 1640] : [912, 1050, 1126, 1254];
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  x.shadowColor = "rgba(6,4,22,.8)";
  x.shadowBlur = 24;
  x.fillStyle = "#ffe8cf";
  x.font = '600 42px "DM Sans",sans-serif';
  x.fillText(`${ten} đã lên hạng`, X, T[0]);
  let co = doc ? 186 : 158;
  do {
    x.font = `400 ${co}px Newsreader,serif`;
    co -= 6;
  } while (x.measureText(HANG[b].ten).width > W * 0.88);
  g = x.createLinearGradient(0, T[1] - 130, 0, T[1] + 10);
  g.addColorStop(0.2, "#fff");
  g.addColorStop(1, HANG[b].m[0] === "#ffffff" ? `rgb(${c.a})` : HANG[b].m[0]);
  x.fillStyle = g;
  x.shadowColor = `rgba(${c.a},.6)`;
  x.shadowBlur = 46;
  x.fillText(HANG[b].ten, X, T[1]);
  x.shadowColor = "rgba(6,4,22,.8)";
  x.shadowBlur = 20;
  x.fillStyle = "#fff";
  x.font = '500 44px "DM Sans",sans-serif';
  x.fillText(`${gio.toLocaleString("vi")} giờ tập trung`, X, T[2]);
  x.font = '500 34px "DM Sans",sans-serif';
  const w2 = x.measureText("nhip.io.vn").width, tl = 0.62, w1 = 222 * tl, tong = w1 + 28 + w2;
  let q = X - tong / 2;
  x.save();
  x.translate(q - 10 * tl, T[3] - 77 * tl);
  x.scale(tl, tl);
  x.lineWidth = 12.5;
  x.lineCap = x.lineJoin = "round";
  x.strokeStyle = "#fff3e0";
  x.stroke(new Path2D(CHU));
  x.fillStyle = "#ffd694";
  for (const [cy, r] of [[20, 10], [99, 7]]) {
    x.beginPath();
    x.arc(165, cy, r, 0, TAU);
    x.fill();
  }
  x.restore();
  x.textAlign = "left";
  x.fillStyle = "#ffe2c0";
  x.font = '500 34px "DM Sans",sans-serif';
  x.fillText("nhip.io.vn", q + w1 + 28, T[3] - 2);
  return new Promise((r) => k.toBlob(r, "image/jpeg", 0.93));
}
export {
  veNen,
  veThe
};
