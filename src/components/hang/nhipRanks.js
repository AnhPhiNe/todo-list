/* Bộ vẽ huy hiệu Thiên Hoa 3.1: ghép các lớp ảnh trong public/ranks thành huy hiệu chuyển động. Nguồn: output/rank-nhip. */
const deps = [[0, 1, 2, 44], [3, 4, 5], [9, 10, 11, 16, 36, 44], [12, 13, 14, 15, 17, 37], [18, 33, 38, 42], [19, 20, 31, 34, 39, 42], [21, 22, 23, 40, 42, 43], [24, 25, 26, 32, 35, 41, 42]];
const names = ["01-sat", "02-dong", "03-bac", "04-vang", "05-luc-bao", "06-thach-anh-tim", "07-hong-ngoc", "08-kim-cuong"];
const labels = ["Sắt", "Đồng", "Bạc", "Vàng", "Lục Bảo", "Thạch Anh Tím", "Hồng Ngọc", "Kim Cương"];
const { sin, cos, PI, pow, abs, max, min } = Math, T = 2 * PI, S = 512;
function renderer(ctx, parts) {
  let offset = 0;
  function line(x, y, u, v, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function glow(x, y, r, color, alpha = 1) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = min(1, alpha);
    let g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.16, color + "cb");
    g.addColorStop(0.5, color + "49");
    g.addColorStop(1, color + "00");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }
  function star(x, y, r, c, a = 0) {
    if (r < 0.1) return;
    glow(x, y, r * 1.6, c, 0.85);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      const m = j % 2 ? r * 0.12 : r;
      ctx.lineTo(m * cos(j * PI / 4), m * sin(j * PI / 4));
    }
    ctx.fillStyle = "#fffef4";
    ctx.fill();
    ctx.restore();
  }
  function part(i, x, y, w, h, ax = 0.5, ay = 0.5, angle = 0, side = 1, yaw = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(side, 1);
    ctx.rotate(angle);
    ctx.transform(cos(yaw), -0.14 * sin(yaw), 0, 1, 0, 0);
    ctx.drawImage(parts[offset + i], -w * ax, -h * ay, w, h);
    ctx.restore();
  }
  function draw(k, t) {
    ctx.save();
    ctx.setTransform(ctx.canvas.width / S, 0, 0, ctx.canvas.height / S, 0, 0);
    render(k, t);
    const x = (t / T + 0.057 * k) % 1 * 1550 - 136;
    if (x < S + 100) {
      ctx.globalCompositeOperation = "source-atop";
      const g = ctx.createLinearGradient(x - 64, 230, x + 64, 187);
      for (const [p, a] of [[0, 0], [0.36, 0.07], [0.49, 0.35], [0.58, 0.12], [1, 0]]) g.addColorStop(p, "rgba(255,254,239," + a + ")");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
    ctx.restore();
  }
  function diamond(x, y, t) {
    const faces = [], n = 12, tilt = 0.24 + 0.14 * sin(t);
    function ring(r, h, off) {
      return Array.from({ length: n }, (_, j) => {
        let a = T * j / n + t * 0.5 + off, z = r * sin(a);
        return [r * cos(a), h * cos(tilt) + z * sin(tilt), z * cos(tilt) - h * sin(tilt)];
      });
    }
    let table = ring(27, -20, 0), neck = ring(48, -3, PI / 16), rim = ring(47, 1, PI / 16), tip = ring(0, 41, 0);
    function face(...v) {
      faces.push({ v, z: v.reduce((s, p) => s + p[2], 0) / v.length });
    }
    for (let i = 0; i < n; i++) {
      let j = (i + 1) % n;
      face(table[i], neck[i], table[j]);
      face(neck[i], table[j], neck[j]);
      face(neck[i], rim[i], rim[j], neck[j]);
      face(rim[i], rim[j], tip[i]);
    }
    face(...table);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.52, 1.52);
    ctx.rotate(0.07 * sin(t));
    const extent = (ring2) => max(...ring2.map((p) => p[0]));
    ctx.beginPath();
    ctx.moveTo(-extent(rim), 1);
    ctx.lineTo(0, tip[0][1]);
    ctx.lineTo(extent(rim), 1);
    ctx.strokeStyle = "#401d82";
    ctx.lineWidth = 2.6;
    ctx.stroke();
    for (let { v } of faces.sort((a, b) => a.z - b.z)) {
      const [a, b, c] = v, u = b.map((p, i) => p - a[i]), w = c.map((p, i) => p - a[i]);
      const nx = u[1] * w[2] - w[1] * u[2], ny = u[2] * w[0] - w[2] * u[0], nz = u[0] * w[1] - w[0] * u[1];
      const f = (nx * 0.56 - ny * 0.65 + nz * 0.52) / Math.hypot(nx, ny, nz), l = abs(f);
      let g = ctx.createLinearGradient(a[0], a[1], c[0], c[1]);
      const flash = 0.5 + 0.5 * cos(14 * f + 2 * t);
      g.addColorStop(0, "hsl(" + (200 + 104 * flash) + ",98%," + (42 + 56 * flash) + "%)");
      g.addColorStop(0.44, "hsl(" + (191 + 88 * l) + ",99%," + (59 + 40 * (1 - flash)) + "%)");
      g.addColorStop(1, "hsl(" + (310 - 120 * l) + ",100%," + (99 - 44 * l) + "%)");
      ctx.fillStyle = g;
      ctx.strokeStyle = "#fffaffec";
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      v.forEach((p) => ctx.lineTo(p[0], p[1]));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    glow(x - 14, y - 17, 37, "#76faff", 0.56);
    star(x + 40 * cos(t * 3), y - 26 + 7 * sin(t * 3), 14 + 9 * cos(t * 6), "#acfaff");
  }
  function render(k, t) {
    offset = k < 4 ? 0 : 18;
    if (k >= 4) return high(k - 4, t);
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    const c = ["#54deff", "#ff7821", "#72c4ff", "#ffa800"][k];
    const q = t * 2, open = 0.5 - 0.5 * cos(q), u = t / T * 3 % 1;
    const pulse = pow(0.5 + 0.5 * cos(t * 3), 16) + 0.6 * pow(0.5 + 0.5 * cos(t * 3 - 1.2), 20);
    ctx.translate(256, 256 + (3 + k) * sin(t));
    glow(0, 0, 193 + k * 11, c, 0.26 + 0.19 * pulse);
    if (k === 0) {
      part(0, 0, 0, 295, 334);
      part(1, 0, -1, 143, 209);
      for (const s of [-1, 1]) {
        part(2, 16 * s, 117, 128, 171, 0.06, 0.96, -0.12 + 0.21 * open, s, 0.16 + 0.35 * open);
        part(2, 11 * s, 108, 93, 106, 0.06, 0.96, 0.24 + 0.11 * sin(q - 0.7), s);
      }
      for (const y of [-132, 118]) part(44, 0, y, 54, 54, 0.5, 0.5, 0.07 * sin(q));
      for (let j = 0; j < 12; j++) {
        const v = (t / T * 3 + 1 - j * 0.012) % 1;
        glow(14 * sin(v * T + 0.35), 47 - 106 * v, 12 - j * 0.6, c, 0.68 * sin(PI * v));
      }
      glow(-3, -6, 46 + 16 * pulse, c, 0.43 + 0.55 * pulse);
      star(0, -10, 5 + 14 * pulse, c, 0.32);
      star(0, -123, 13 * max(0, sin(t)) ** 4, c);
      star(0, 110, 12 * max(0, -sin(t)) ** 4, c);
    }
    if (k === 1) {
      part(3, 0, 0, 384, 349);
      part(4, 0, 39, 158, 151);
      for (const s of [-1, 1]) {
        part(5, 0, -12, 107, 99, 0.07, 0.96, -0.04 + 0.16 * sin(q + s * 0.55), s, 0.19 + 0.28 * sin(t + s));
      }
      for (let j = 0; j < 22; j++) {
        const p = (u + 1 - j * 9e-3) % 1;
        glow(19 * sin(5.6 * p - 0.1) - 2, 94 - 117 * p, 15 - j * 0.5, "#ffb248", sin(PI * p) * 0.65);
      }
      star(0, -10, 9 + 8 * pulse, "#ffe49b");
      star(0, -129, 15 * open, "#ffbf66");
    }
    if (k === 2) {
      part(10, 0, -19, 286, 312);
      for (let side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        for (const [w, color] of [[9, "#463d60"], [6, "#9badd3"], [2, "#e0f6ff"]]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(0, -118);
          ctx.bezierCurveTo(54, -161, 117, -143, 115, -74);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -114);
          ctx.bezierCurveTo(33, -96, 64, 28, 0, 97);
          ctx.stroke();
        }
        ctx.restore();
      }
      part(11, 0, -139, 94, 101, 0.5, 0.5, t);
      for (let j = 0; j < 6; j++) {
        const a = t + T * j / 6, z = cos(a);
        const w = 18 + 6 * z;
        part(11, 180 * sin(a), 141 * z - 14, w, w, 0.5, 0.5, 2 * t + j);
      }
      for (const s of [-1, 1]) {
        part(9, s * 24, 100, 110, 128, 0.095, 0.88, -0.15 + 0.1 * sin(q - 0.5), s, 0.25 + 0.2 * open);
        part(36, s * 115, -80, 72, 94, 0.5, 0.05, 0.16 * sin(2 * t + s * 0.9), 1, 0.19 * cos(q + s));
      }
      part(36, 0, -98, 119, 154, 0.5, 0, 0.11 * sin(q - 0.4));
      part(16, 0, 99, 54, 109, 0.5, 0.05, 0.14 * sin(q - 0.9));
      part(44, 0, 109, 65, 68);
      star(0, -132, 10 + 10 * pulse, c);
      glow(0, 6, 30, c, 0.18 + 0.25 * pulse);
    }
    if (k === 3) {
      for (let j = 0; j < 48; j++) {
        const a = j * T / 48 + t, R = 147 + 24 * cos(4 * a - t) + 12 * sin(8 * a);
        line(85 * cos(a), -37 + 85 * sin(a), R * cos(a), -37 + R * sin(a), "#ffc34c88", j % 3 === 0 ? 2 : 1);
      }
      part(13, 0, -30, 309, 309, 0.5, 0.5, t);
      glow(0, -36, 102, "#ffba24", 0.72);
      for (const s of [-1, 1]) {
        part(14, s * 50, 35, 185, 105, 0.07, 0.78, 0.34 + 0.19 * sin(q - 0.92), s, 0.31 + 0.2 * sin(q));
        part(12, s * 42, 33, 180, 191, 0.1, 0.83, -0.06 + 0.25 * sin(q), s, 0.27 + 0.26 * open);
      }
      part(15, 0, 79, 51, 103, 0.5, 0.05, 0.17 * sin(q - 1));
      part(37, 0, -2, 221, 216, 0.5, 0.5, 0.18 * sin(t));
      part(17, 0, 96, 60, 60);
      part(17, 0, -155 + 5 * sin(q), 54, 54, 0.5, 0.5, 0.1 * sin(q));
      star(0, -155 + 5 * sin(q), 17 * open, c);
      glow(0, 4, 56, c, 0.48 + 0.33 * pulse);
      star(0, 4, 8 + 11 * pulse, "#fffabb", t);
    }
    for (let j = 0; j < [6, 17, 22, 32][k]; j++) {
      let f = (t / T * (k === 1 ? 2 : 1) + j * 0.618034) % 1;
      let x = (j % 2 ? 1 : -1) * (91 + 99 * abs(sin(32 * j)) + 13 * sin(T * f + j)), y = (k === 2 ? 1 : -1) * (f - 0.5) * 351;
      let a = t + j * T / 32;
      if (k === 3 && j % 2) {
        x = 194 * cos(a);
        y = 162 * sin(a) - 14;
      }
      star(x, y, (j % 3 ? 4 : 10) * sin(f * PI) ** 3, c, a);
    }
    ctx.restore();
  }
  function high(k, t) {
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    const col = ["#22ffc4", "#b554ff", "#ff4e0c", "#64baff"][k], lift = 6 * sin(t), burst = pow(0.5 - 0.5 * cos(t), 4);
    ctx.translate(256, 256 + lift);
    glow(0, 0, 221, col, 0.36 + 0.27 * burst);
    for (let j = 0; j < 48; j++) {
      let a = j * T / 48 + t * 0.5, r = 142 + j % 3 * 23 + 30 * burst;
      line(cos(a) * 80, sin(a) * 80, cos(a) * r, sin(a) * r, col + "54", j % 4 ? 1 : 2);
    }
    if (k === 0) {
      for (let j = 4; j >= 0; j--) for (let s of j ? [-1, 1] : [1]) {
        let theta = j * (0.259 + 0.095 * (0.5 - 0.5 * cos(t - j * 0.19))) + 0.032 * sin(t * 2 - j * 0.26);
        let h = 292 - 15 * j;
        part(0, 0, 74, 118 - j * 4, h, 0.46, 1, theta, s);
        let d = h * 0.636;
        star(s * (sin(theta) * d + 6 * cos(theta)), 74 - d * cos(theta) + 6 * sin(theta), 14 * max(0, cos(t * 2 - j * 0.78)) ** 5, col);
      }
      for (let j = -3; j <= 3; j++) {
        let x = j * 41, y = 102 - abs(j) * 23, h = 110 - abs(j) * 8, r = 0.19 * sin(t * 2 + j * 0.39) - 0.055 * sin(3 * t);
        part(15, x, y, 39 - abs(j) * 3, h, 0.5, 0, r);
        star(x - h * 0.73 * sin(r), y + h * 0.73 * cos(r), 11 * max(0, sin(t * 2 + j * 0.75)) ** 4, col);
      }
      part(24, 0, 86, 290, 103);
      part(20, 0, 18, 254, 205, 0.5, 0.5, 0.045 * sin(t * 2), 1, 0.22 * sin(t));
      star(0, 111, 8 + 6 * sin(3 * t), col);
    }
    if (k === 1) {
      const beat = 2 * t + 0.36 * sin(2 * t);
      for (let s of [-1, 1]) {
        part(2, 0, 6, 208, 190, 0.02, 0.04, 0.055 + 0.11 * sin(beat - 0.8), s, 0.16 + 0.73 * (0.5 + 0.5 * cos(beat - 0.65)));
        part(1, 0, 15, 235, 210, 0.01, 0.99, 0.065 * sin(beat), s, 0.11 + 0.92 * (0.5 + 0.5 * cos(beat)));
      }
      glow(0, -140, 78, col, 0.85);
      part(13, 0, -133 + 7 * sin(t * 2), 123, 104, 0.5, 0.5, 0.44 * sin(t));
      for (let j = 0; j < 5; j++) {
        let a = j * T / 5 + t;
        star(70 * cos(a), -140 + 66 * sin(a), 5 + 3 * sin(a), col);
      }
      part(16, 0, 66, 54, 129, 0.5, 0, 0.16 * sin(2 * t - 0.7));
      part(24, 0, 73, 137, 77);
      part(21, 0, 3, 184, 165, 0.5, 0.5, 0.055 * sin(2 * t), 1, 0.21 * sin(t));
    }
    if (k === 2) {
      for (let s of [-1, 1]) {
        part(5, 0, 39, 126, 162, 0.66, 0.08, -0.47 + 0.19 * sin(2 * t + 0.8), s);
        part(5, 0, 53, 96, 169, 0.58, 0.07, -0.08 + 0.19 * sin(2 * t - 0.7), s);
      }
      for (let s of [-1, 1]) {
        const a = -0.12 + 0.24 * sin(2 * t + 0.3);
        part(3, 0, 55, 222, 230, 0.02, 0.96, a, s, 0.32 + 0.27 * cos(2 * t));
        part(3, 0, 45, 210, 168, 0.04, 0.95, 0.38 + 0.2 * sin(2 * t - 0.65), s, 0.45 + 0.24 * cos(2 * t - 0.9));
        ctx.save();
        ctx.translate(0, 55);
        ctx.scale(s, 1);
        ctx.rotate(a);
        const wingYaw = 0.32 + 0.27 * cos(2 * t);
        ctx.transform(cos(wingYaw), -0.14 * sin(wingYaw), 0, 1, 0, 0);
        for (let j = 0; j < 3; j++) for (let i = 0; i < 22; i++) {
          const p = (t * 3 / T + j / 3 + 1 - i * 8e-3) % 1;
          const x = 58 + 81 * p + (51 - j * 13) * sin(PI * p), y = -20 - 187 * p + 22 * sin(PI * p);
          glow(x, y, 16 - i * 0.5, "#ff6304", 0.62 * (1 - i / 22) * sin(PI * p));
        }
        ctx.restore();
      }
      part(4, 0, -4 - 13 * burst, 151, 185, 0.5, 0.94, 0.14 - 0.32 * burst + 0.075 * sin(2 * t));
      part(25, 0, 98, 47, 114, 0.5, 0, 0.17 * sin(2 * t));
      part(24, 0, 101, 166, 94);
      ctx.save();
      ctx.shadowColor = "#450115";
      ctx.shadowBlur = 13;
      ctx.shadowOffsetY = 6;
      part(22, 0, 38, 287, 203, 0.5, 0.5, -0.058 * sin(2 * t));
      ctx.restore();
      for (const s of [-1, 1]) for (let m = 0; m < 3; m++) {
        const x = s * (85 + 20 * m), y = -46 + 26 * m;
        star(x, y, 9 * max(0, cos(3 * t - m)) ** 3, "#ffae39");
      }
    }
    if (k === 3) {
      for (let j = 0; j < 2; j++) {
        ctx.beginPath();
        ctx.ellipse(0, -72, 115 + j * 11, 115 + j * 11, 0, 0, T);
        ctx.strokeStyle = "#ffda8bbf";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        for (let m = 0; m < 12; m++) {
          const a = m * T / 12 + t * (j ? 1 : -1);
          star(cos(a) * (115 + 11 * j), -72 + sin(a) * (115 + 11 * j), m % 3 ? 3 : 9, "#ffcb68", a);
        }
      }
      part(14, 0, -87, 195, 214, 0.5, 0.5, 0.13 * sin(t));
      for (let s of [-1, 1]) {
        part(8, 53 * s, 25, 149, 189, 0.07, 0.08, 0.08 + 0.24 * sin(2 * t - 1.2), s, 0.25 + 0.24 * cos(t * 2));
        part(7, 39 * s, -4, 216, 118, 0.06, 0.53, 0.015 + 0.2 * sin(2 * t - 0.55), s, 0.28 + 0.24 * cos(2 * t + 0.55));
        part(6, 40 * s, -4, 167, 204, 0.13, 0.84, -0.09 + 0.21 * sin(2 * t), s, 0.31 + 0.27 * cos(t * 2 + 0.95));
      }
      part(17, 0, 85, 48, 124, 0.5, 0, 0.17 * sin(t * 2 - 1));
      glow(0, -86, 79, "#a1faff", 0.9);
      diamond(0, -96 + 6 * sin(2 * t), t);
      part(24, 0, 98, 185, 91);
      part(23, 0, 48, 232, 142, 0.5, 0.5, 0.022 * sin(2 * t), 1, 0.12 * cos(t));
    }
    const cy = [35, 15, 40, 38][k];
    glow(0, cy, 57, col, 0.38 + 0.33 * sin(2 * t));
    for (let s of [-1, 1]) {
      const x = (t / T * 2 + 0.16) % 1;
      star(s * (x * 103), cy + 26 * sin(x * PI), 18 * sin(x * PI) ** 4, "#fff5be", t);
    }
    for (let j = 0; j < (k === 2 ? 92 : 30); j++) {
      let f = (j * 0.61803 + t / T * (k === 2 ? 2 : 1)) % 1;
      let a = j * 2.4 + t, r = 174 + 46 * sin(j * 22 + 2 * t);
      let x = r * cos(a), y = r * sin(a);
      if (k === 2) {
        x = (j % 2 ? 1 : -1) * (44 + 142 * abs(sin(j * 17)) + 21 * sin(f * 7 + j));
        y = 140 - f * 349;
        const h = (5 + 18 * abs(cos(j))) * sin(PI * f);
        line(x, y, x + cos(f * 7 + j) * 0.36 * h, y - h, "#ff791b9a", 1.6);
        glow(x, y, h * 0.59, j % 2 ? "#ff3005" : "#ffb20f", 0.92);
      } else {
        if (k === 1) {
          x = 214 * cos(a);
          y = 75 * sin(a) + 0.31 * x;
        }
        star(x, y, (j % 4 ? 4 : 10) * (0.5 + 0.5 * sin(j + 3 * t)), j % 2 && k === 3 ? "#fc97f9" : col, a);
      }
    }
    ctx.restore();
  }
  return draw;
}
const active = /* @__PURE__ */ new WeakMap();
const colors = ["#75eaff", "#ff8740", "#96cdff", "#ffbe28", "#20ffac", "#c57bff", "#ff4724", "#98eaff"];
function index(rank) {
  const k = typeof rank === "number" ? rank - 1 : names.indexOf(rank);
  if (!Number.isInteger(k) || !names[k]) throw new RangeError("Hạng từ 1 đến 8");
  return k;
}
function asset(folder, key) {
  return "/ranks/" + folder + "/" + key + ".webp";
}
function load(folder, key) {
  const img = new Image();
  img.src = asset(folder, key);
  return img.decode().then(() => img);
}
function surface(width) {
  const node = document.createElement("canvas");
  node.width = node.height = width;
  return node;
}
function attach(canvas, rank, size, light, promotion) {
  const k = index(rank);
  if (!Number.isFinite(size) || size < 1) throw new RangeError("Kích thước phải lớn hơn 0");
  if (promotion && k === 0) throw new RangeError("Hạng đích từ 2 đến 8");
  active.get(canvas)?.destroy();
  const ctx = canvas.getContext("2d");
  const d = Math.min(1024, Math.max(1, Math.round(size * Math.min(devicePixelRatio || 1, 2))));
  canvas.width = canvas.height = d;
  canvas.style.width = canvas.style.height = size + "px";
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  let paused = false, dead = false, visible = true, request = 0, time = 0, last = null, draw = null, ended = false;
  const still = light || media.matches;
  const abort = new AbortController();
  const signal = abort.signal;
  let resolveDone;
  const finished = new Promise((r) => resolveDone = r);
  function stop() {
    paused = true;
    cancelAnimationFrame(request);
    request = 0;
    last = null;
  }
  function destroy() {
    if (dead) return;
    stop();
    dead = true;
    abort.abort();
    observer?.disconnect();
    draw = null;
    active.delete(canvas);
    ctx.clearRect(0, 0, d, d);
    resolveDone("destroyed");
  }
  function settle(reason) {
    if (dead || ended) return;
    ended = true;
    stop();
    abort.abort();
    observer?.disconnect();
    if (draw) {
      draw(3e3);
      draw = null;
    }
    resolveDone(reason);
  }
  function tick(now) {
    request = 0;
    if (paused || dead || ended || !draw || !visible || document.hidden) return;
    if (last === null) last = now;
    if (now - last >= 1e3 / 30 - 1) {
      time += now - last;
      last = now;
      if (promotion && time >= 3e3) {
        settle("complete");
        return;
      }
      draw(time);
    }
    schedule();
  }
  function schedule() {
    if (!request && draw && !dead && !ended && !paused && visible && !document.hidden && !light && !media.matches)
      request = requestAnimationFrame(tick);
  }
  function resume() {
    if (!paused || dead || ended) return;
    paused = false;
    last = null;
    schedule();
  }
  const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
    visible = entries.at(-1).isIntersecting;
    last = null;
    schedule();
  }) : null;
  observer?.observe(canvas);
  document.addEventListener("visibilitychange", () => {
    last = null;
    schedule();
  }, { signal });
  media.addEventListener("change", () => {
    if (media.matches && promotion) settle("reduced");
    else {
      last = null;
      schedule();
    }
  }, { signal });
  function skip() {
    if (promotion) settle("skipped");
  }
  if (promotion) {
    canvas.addEventListener("click", skip, { signal });
    canvas.addEventListener("keydown", (e) => {
      if (["Enter", " ", "Escape"].includes(e.key)) {
        e.preventDefault();
        skip();
      }
    }, { signal });
  }
  async function init() {
    if (light) {
      const icon = await load("light", names[k]);
      if (dead) return;
      ctx.drawImage(icon, 0, 0, d, d);
      return;
    }
    const old = promotion && !still ? load("previous", names[k - 1]) : Promise.resolve(null);
    const images = [];
    const [previous] = await Promise.all([old, ...deps[k].map(async (i) => {
      images[i] = await load("layers", i);
    })]);
    if (dead) return;
    if (promotion) {
      const next = surface(d);
      renderer(next.getContext("2d"), images)(k, 1.47);
      const shards = surface(d);
      if (previous) {
        const sc = shards.getContext("2d");
        sc.drawImage(previous, 0, 0, d, d);
        sc.globalCompositeOperation = "source-atop";
        sc.fillStyle = colors[k];
        sc.fillRect(0, 0, d, d);
      }
      draw = (ms) => rise(ctx, d, k, previous, next, ms, shards);
      if (ended) {
        draw(3e3);
        draw = null;
        return;
      }
      if (still || media.matches) {
        settle("reduced");
        return;
      }
    } else {
      const frame = renderer(ctx, images);
      draw = (ms) => frame(k, (ms / 4e3 * T + 1.47) % T);
    }
    draw(0);
    schedule();
  }
  const handle = { stop, resume, destroy, skip, finished };
  active.set(canvas, handle);
  handle.ready = init().catch((err) => {
    if (!dead) {
      destroy();
      throw err;
    }
  });
  return handle;
}
function rise(ctx, d, k, old, next, ms, shards) {
  ctx.clearRect(0, 0, d, d);
  if (ms >= 3e3) {
    ctx.drawImage(next, 0, 0, d, d);
    return;
  }
  const clamp = (x) => min(1, max(0, x)), power = k / 7;
  const p = clamp((ms - 440) / 970), show = clamp((ms - 910) / 730);
  const flash = pow(max(0, 1 - abs(ms - 1010) / 620), 2), col = colors[k];
  ctx.save();
  ctx.translate(d / 2, d / 2);
  ctx.scale(d / 512, d / 512);
  function aura(x, y, r, alpha, c) {
    if (alpha <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.18, c);
    g.addColorStop(1, c + "00");
    ctx.globalAlpha = min(1, alpha);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }
  ctx.save();
  const scale = ms < 440 ? 1 - 0.12 * (ms / 440) ** 2 : 0.88;
  ctx.scale(scale, scale);
  if (ms < 440) ctx.drawImage(old, -256, -256, 512, 512);
  else if (p < 1) {
    for (let i = 0; i < 128; i++) {
      const x = -256 + (i >> 1) % 8 * 64, y = -256 + (i >> 4) * 64, sign = i % 2 ? 1 : -1;
      const a = Math.atan2(y + 32, x + 32) + 0.5 * sin(i * 43);
      const r = p * (75 + 170 * power + 100 * sin(i * 7));
      ctx.save();
      ctx.globalAlpha = 1 - p * p;
      ctx.translate(x + 32 + cos(a) * r, y + 32 + sin(a) * r + 60 * p * p);
      ctx.rotate(sign * p * (1 + 2 * sin(i)));
      ctx.scale(1 - 0.55 * p, 1 - 0.55 * p);
      ctx.beginPath();
      ctx.moveTo(-32, -32);
      ctx.lineTo(32, 32);
      ctx.lineTo(sign * 32, -sign * 32);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(old, -288 - x, -288 - y, 512, 512);
      ctx.globalAlpha = p * (1 - p) * 3;
      ctx.drawImage(shards, -288 - x, -288 - y, 512, 512);
      ctx.restore();
    }
  }
  ctx.restore();
  const tail = clamp((3e3 - ms) / 900);
  const wave = clamp((ms - 870) / 1150);
  if (wave > 0 && wave < 1) {
    ctx.save();
    for (let j = 0; j < 1 + Math.floor(power * 3); j++) {
      const r = 28 + (225 - 14 * j) * (1 - pow(1 - wave, 3));
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, T);
      ctx.globalAlpha = (1 - wave) * 0.7;
      ctx.strokeStyle = j % 2 ? col : "#ffeab7";
      ctx.lineWidth = j ? 1 : 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }
  aura(0, 0, 249, flash * (0.55 + power * 0.45), col);
  for (let i = 0; i < 36 + k * 13; i++) {
    const a = i * 2.39996 + 0.19 * p, r = clamp((ms - 440 - i % 9 * 36) / 1600) * (156 + 96 * sin(i * 21));
    const life = sin(PI * clamp((ms - 440 - i % 9 * 36) / 2140));
    if (life <= 0) continue;
    const x = r * cos(a), y = r * sin(a);
    ctx.globalAlpha = life;
    ctx.strokeStyle = i % 3 ? col : "#fffade";
    ctx.lineWidth = 1 + power;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + cos(a) * life * (5 + power * 21), y + sin(a) * life * (5 + power * 21));
    ctx.stroke();
    aura(x, y, 4 + power * 6, life, col);
  }
  ctx.globalAlpha = 1;
  if (show > 0) {
    const z = (1 - 0.88 * pow(1 - show, 3) + 0.085 * sin(show * PI)) * (1 + 0.02 * tail * sin(show * PI));
    ctx.save();
    ctx.scale(z, z);
    ctx.globalAlpha = min(1, show * 3);
    ctx.drawImage(next, -256, -256, 512, 512);
    ctx.restore();
  }
  aura(0, 0, 170 + power * 68, flash * 0.92, "#fff1bf");
  if (ms > 1200 && ms < 2800) {
    const u = (ms - 1200) / 1600;
    for (let i = 0; i < 4 + k; i++) {
      const a = T * i / (4 + k) + u * 1.1, r = 158 + 25 * sin(a * 3);
      aura(r * cos(a), r * sin(a), 15 + power * 14, sin(u * PI) * (0.6 + 0.4 * sin(i + u * 12)), col);
    }
  }
  ctx.restore();
}
const NhipRanks = {
  names,
  labels,
  mount: (canvas, rank, size = 128, light = false) => attach(canvas, rank, size, light, false),
  promote: (canvas, target, size = 320) => attach(canvas, target, size, false, true),
  destroy: (canvas) => active.get(canvas)?.destroy()
};
export {
  NhipRanks
};
