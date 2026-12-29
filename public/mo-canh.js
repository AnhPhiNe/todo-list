/* Cảnh mở app (mẫu mo-app-25-12-v8.html, duyệt 25/12/2026): vịt cõng mặt trời nhỏ bơi qua, chữ "Nhịp" sáng dần theo, vịt hất mặt trời lên
   chấm chữ ị, rồi bay xuyên qua mặt trời vào hồ thật đang nằm bên dưới. Dịp lễ (dat.le, do boot-sky.js chọn; mẫu ngay-le-25-12.html) thì thêm mũ, tuyết hoặc pháo hoa.
   Một tệp chạy ở hai nơi: trong trang (nhận chạm, báo cho src/lib/moCanh.ts) và trong luồng riêng (vẽ), nên trang bận tải tới đâu vịt vẫn bơi đều.
   Máy không cho vẽ ở luồng riêng thì vẽ ngay trong trang. */
(function () {
  'use strict';
  var trongLuong = typeof document === 'undefined';

  /* ---------- công thức chung ---------- */
  function kep(x, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return Math.min(b, Math.max(a, x)); }
  function D(t, a, b) { return kep((t - a) / (b - a)); }
  function em(x) { return x * x * (3 - 2 * x); }
  function L(a, b, x) { return a + (b - a) * x; }
  function ng(i) { var x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }
  /* mốc (giây): vịt tới nơi, nhún, mặt trời đáp, bắt đầu bay, qua khỏi mặt trời */
  var TOI_NOI = 1.75, TUNG = 1.97, THAP = 2.32, BAY = 2.6, QUA = 3.4;
  /* bản gọn (trang khác Hôm nay, hoặc chưa có hồ để bay vào): cùng cảnh, cùng nhịp, mặt trời đáp xuống chữ ị và sáng lên là xong */
  var XONG = THAP + 0.26;
  /* chạm sớm hơn chừng này (giây, tính từ lúc vịt hiện) là lỡ tay, không tính: tua ngay từ đầu thì cảnh vèo qua như bị lỗi */
  var LO_TAY = 0.8;

  /** Bố cục theo cỡ màn hình: chữ, mặt nước, vịt. */
  function boCuc(W, H) {
    var doc = W / H < 0.8;
    var F = doc ? Math.min(W / 390 * 1.36, H / 844 * 1.5, 2.3) : Math.min(1.95, H / 394, W / 330);
    var NY = Math.round(H * (doc ? 0.67 : 0.745)), LY = NY - 142 * F, LX = W / 2 - 113.5 * F, r0 = 10 * F, z = 110 * F;
    var SX = LX + 157 * F, SY = LY - 27 * F;
    return { W: W, H: H, F: F, NY: NY, HZ: NY - 34 * F, LX: LX, LY: LY, SX: SX, SY: SY, r0: r0, z: z, X0: doc ? z * 0.04 : Math.max(z * 0.04, LX - 98 * F), X1: SX + z * 0.045, doc: doc, kM: Math.log(Math.hypot(W, H) / 2 / r0) + 0.3 };
  }
  /** Ô cửa mặt trời lúc bay: tâm, bán kính, và cỡ của cảnh hồ nhìn qua đó. */
  function oCua(B, t) {
    var p = D(t, BAY, QUA), zz = Math.exp(B.kM * p * p * (3 - 2 * p)), e = em(kep(Math.log(zz) / Math.log(Math.min(B.W, B.H) * 0.42 / B.r0)));
    var r = B.r0 * zz, w = B.W / 2, h = B.H / 2;
    return { p: p, zz: zz, r: r, X: L(B.SX, w, e), Y: L(B.SY, h, e), s: Math.max(Math.min(r, w) / w, Math.min(r, h) / h) * L(1.14, 1.05, em(p)) };
  }

  /* nhịp bơi: lướt êm và chậm dần, chân đạp chỉ làm nhanh chậm nhẹ */
  var BUOC = 240, duong = [0], toc = [];
  for (var i = 0; i < BUOC; i++) {
    var bb = (i + 0.5) / BUOC;
    toc.push(Math.pow(1 - bb * bb, 1.6) * (1 + 0.13 * Math.sin(bb * 15 - 0.6) * (1 - bb)));
    duong.push(duong[i] + toc[i]);
  }
  for (var j = 0, mm = duong[BUOC]; j <= BUOC; j++) duong[j] /= mm;
  toc.push(0);
  function bang(a, b) { var i = kep(b) * BUOC, n = Math.min(BUOC - 1, Math.floor(i)); return L(a[n], a[n + 1], i - n); }

  var NET = ['M17 77V44C17 19 37 17 44.5 38L53 62C60 82 83 80 83 55V25', 'M109 17V77M109 57C109 35 141 35 141 57V77', 'M165 45V77', 'M189 43V101M189 60C189 37 226 37 226 60C226 83 189 83 189 60'];
  var NE = 26;
  var VS = '#version 300 es\nin vec2 a;out vec2 v;void main(){v=vec2(a.x,1.-a.y);gl_Position=vec4(a*2.-1.,0,1);}';
  /* mặt hồ: sóng cộng từ từng nhịp đạp, soi bóng chữ, vịt và mặt trời; `lo` là ô cửa nhìn xuống hồ thật */
  var FS = '#version 300 es\n' +
    'precision highp float;out vec4 o;in vec2 v;uniform sampler2D guong;uniform vec2 co,cam,neo;uniform float zz,t,HZ,NY,F,chop,lo,tuyet,ro;uniform vec3 c0,c1,c2,c3;uniform vec4 den;uniform vec3 e[' + NE + '];\n' +
    'float r1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n' +
    'vec3 troi(vec2 p){float y=clamp(p.y/HZ,0.,1.);vec3 c=mix(c0,c1,pow(y,1.7));float X=(p.x-co.x*.5)/F,h1=HZ-F*(17.+9.*sin(X*.017+1.)+5.*sin(X*.041+.4)),h2=HZ-F*(8.+5.*sin(X*.023+3.)+3.*sin(X*.071));c=mix(c,mix(c0,c1,.62),smoothstep(-1.2*F,1.2*F,p.y-h1));c+=tuyet*vec3(.17,.21,.28)*exp(-max(p.y-h1,0.)/(4.5*F))*smoothstep(-F,F,p.y-h1);c=mix(c,mix(c0,c1,.34),smoothstep(-F,F,p.y-h2));return c+tuyet*vec3(.27,.32,.42)*exp(-max(p.y-h2,0.)/(3.6*F))*smoothstep(-F,F,p.y-h2);}\n' +
    'void main(){vec2 fp=v*co;float ngoai=lo>0.?smoothstep(lo-.8,lo+.8,length(fp-cam)):1.;if(ngoai<=0.){o=vec4(0.);return;}\n' +
    'vec2 p=(fp-cam)/zz+neo;vec3 c;vec3 am=vec3(1.,.76,.45);float dl=length((p-den.xy)/F);\n' +
    'if(p.y<HZ){c=troi(p);}else{\n' +
    'float z=(NY-HZ)/max(p.y-HZ,.35);vec2 w=vec2((p.x-co.x*.5)*z,(z-1.)*230.*F)/F;vec2 G=.17*vec2(cos(w.x*.050+w.y*.021+t*1.3),cos(w.x*.017-w.y*.060+t*1.1));G+=.13*vec2(cos(w.x*.093-w.y*.050-t*1.9),cos(w.y*.105+w.x*.040+t*1.7));G+=.07*vec2(cos(w.x*.19+w.y*.11+t*2.7),cos(w.y*.21-w.x*.09-t*2.4));\n' +
    'for(int i=0;i<' + NE + ';i++){float a=t-e[i].y;if(a<=0.||a>3.||e[i].z<=0.)continue;vec2 d=vec2(w.x-e[i].x,w.y);float l=length(d)+.01,u=l-95.*a-6.,q=13.+8.*a;if(abs(u)>q*2.6)continue;G+=d/l*e[i].z*smoothstep(0.,.3,a)*exp(-a*1.05)/(1.+l*.006)*cos(u*.235)*exp(-u*u/(2.*q*q));}\n' +
    'G/=pow(max(z,1.),.85);float xa=clamp((p.y-HZ)/(co.y-HZ),0.,1.);\n' +
    'c=mix(c2,c3,pow(xa,.75))*.82+troi(vec2(p.x+G.x*30.*F,2.*HZ-p.y-abs(G.y)*26.*F))*mix(.42,.10,xa);c*=1.+.34*G.y;\n' +
    'float s=max(p.y-NY,0.);vec3 g=vec3(0.);for(int i=0;i<4;i++){float k=(float(i)-1.5+(r1(fp+3.)-.5))/1.5;vec2 q=vec2(p.x+G.x*(15.+s*.16)*F+k*s*.022,2.*NY-p.y+G.y*(20.+s*.30)*F+k*(1.5+s*.075));g+=textureLod(guong,vec2(q.x/co.x,q.y/NY),1.+min(3.6,s*.030/F)).rgb*step(0.,p.y-NY+1.);}\n' +
    'c+=g/4.*.58*exp(-s/(260.*F));\n' +
    'vec2 dw=vec2((den.x-co.x*.5)/F,0.)-w;float ld=length(dw*vec2(1.,.8)),f=exp(-ld*ld/15000.)*den.w,mat=max(0.,dot(G,dw/(ld+18.)));c+=am*f*(.05+.62*mat);c+=vec3(1.,.93,.78)*f*pow(clamp(mat*1.55,0.,1.),5.)*.75;c+=c1*.30*exp(-(p.y-HZ)/(5.*F));}\n' +
    'c+=am*den.w*(.30*exp(-dl*dl/2600.)+.085*exp(-dl/100.));c*=1.+vec3(.62,.46,.26)*chop;c=mix(c,1.-exp(-c*1.25),smoothstep(.45,1.,max(c.r,c.g)));c+=(r1(fp+t)-.5)/200.;ngoai*=ro;o=vec4(clamp(c,0.,1.)*ngoai,ngoai);}';

  /* ---------- bộ vẽ ---------- */
  function taoVe(gv, cv, dat, vit, bao) {
    var x = cv.getContext('2d'), gl = gv.getContext('webgl2', { alpha: true, antialias: false });
    if (!x) return bao({ k: 'hong' });
    var o2 = function (w, h) { var c; if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, h); else { c = document.createElement('canvas'); c.width = w; c.height = h; } return [c, c.getContext('2d')]; };
    var net = NET.map(function (d) { return new Path2D(d); }), mau = dat.mau.map(function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); });
    var guong = o2(4, 4), sg = guong[0], sx = guong[1], O = vit.height, u = {}, P = null;
    var dot = o2(256, 256), gd = dot[1].createRadialGradient(128, 128, 0, 128, 128, 128);
    [[0, '#ffedc4'], [0.2, '#ffd48aa0'], [0.5, '#ffb45f30'], [1, '#ffa04a00']].forEach(function (m) { gd.addColorStop(m[0], m[1]); });
    dot[1].fillStyle = gd; dot[1].fillRect(0, 0, 256, 256);

    if (gl) {
      var bong = function (loai, ma) { var s = gl.createShader(loai); gl.shaderSource(s, ma); gl.compileShader(s); gl.attachShader(P, s); };
      P = gl.createProgram(); bong(gl.VERTEX_SHADER, VS); bong(gl.FRAGMENT_SHADER, FS); gl.linkProgram(P);
      if (!gl.getProgramParameter(P, gl.LINK_STATUS)) gl = null;
      else {
        gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        var la = gl.getAttribLocation(P, 'a'); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
        ['co', 'cam', 'neo', 'zz', 't', 'HZ', 'NY', 'F', 'chop', 'lo', 'tuyet', 'ro', 'den', 'c0', 'c1', 'c2', 'c3', 'e'].forEach(function (n) { u[n] = gl.getUniformLocation(P, n); });
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (m) { gl.texParameteri(gl.TEXTURE_2D, m[0], m[1]); });
      }
    }

    /* ---------- ngày lễ ---------- */
    var noel = dat.le === 'noel', nm = dat.le === 'nammoi', bongTuyet = o2(32, 32), chuTuyet = null;
    (function (c) { var g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#f4f8ffd8'); g.addColorStop(1, '#dfeaff00'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); })(bongTuyet[1]);
    var MU = { than: new Path2D('M-84 -46C-92 -84 -112 -112 -152 -114C-134 -186 -62 -226 0 -204C46 -186 64 -132 62 -84Q-30 -118 -84 -46Z'), nep: new Path2D('M-104 -106C-72 -128 -44 -132 -16 -124M-30 -172C-6 -170 14 -158 26 -140'), vien: new Path2D('M-86 -38Q-44 -116 64 -80'), non: new Path2D('M-62 -78Q-8 -112 50 -88L-20 -236Z'), soc: new Path2D('M-50 -108Q-4 -138 42 -110M-39 -147Q-6 -166 25 -147M-29 -184Q-14 -194 6 -185'), chan: new Path2D('M-64 -74Q-8 -110 52 -84') };
    /** mũ trên đầu vịt; đơn vị: đầu là hình tròn bán kính 100 tâm (0, 0) */
    function veMu(c, lac) {
      var g; c.lineCap = c.lineJoin = 'round';
      c.save(); c.translate(-12, -80); c.rotate(lac); c.translate(12, 80);
      if (noel) {
        g = c.createLinearGradient(-60, -210, 20, -60); g.addColorStop(0, '#f2574a'); g.addColorStop(1, '#bd2a30'); c.fillStyle = g; c.fill(MU.than);
        c.strokeStyle = '#8f1d28'; c.globalAlpha *= 0.5; c.lineWidth = 7; c.stroke(MU.nep); c.globalAlpha *= 2;
        g = c.createRadialGradient(-164, -120, 3, -156, -110, 30); g.addColorStop(0, '#fff'); g.addColorStop(1, '#dfe6f4'); c.fillStyle = g; c.beginPath(); c.arc(-156, -110, 28, 0, 7); c.fill();
      } else {
        g = c.createLinearGradient(-60, 0, 50, 0); g.addColorStop(0, '#ff9a6a'); g.addColorStop(1, '#ee6a55'); c.fillStyle = g; c.fill(MU.non);
        c.save(); c.clip(MU.non); c.strokeStyle = '#fff3e0'; c.lineWidth = 13; c.stroke(MU.soc); c.restore();
        c.fillStyle = '#ffd98a'; for (var i = 0; i < 9; i++) { var w = i * 0.698 + 0.2; c.beginPath(); c.ellipse(-20 + Math.cos(w) * 15, -238 + Math.sin(w) * 15, 15, 8, w, 0, 7); c.fill(); }
      }
      c.restore();
      if (noel) { c.strokeStyle = '#d3dcee'; c.lineWidth = 38; c.stroke(MU.vien); c.save(); c.translate(0, -3); c.strokeStyle = '#fffdf8'; c.lineWidth = 32; c.stroke(MU.vien); c.restore(); }
      else { c.strokeStyle = '#ffd98a'; c.lineWidth = 15; c.stroke(MU.chan); }
    }
    /** tuyết đọng trên lưng chữ: lấy nét chữ trừ đi chính nó dời xuống */
    function lamTuyet() {
      if (!noel) return;
      var k = Math.min(B.F * d, 4), c = o2(Math.ceil(240 * k), Math.ceil(116 * k)), y = c[1], i; y.scale(k, k); y.lineCap = y.lineJoin = 'round';
      // lớp dưới xanh nhạt làm bóng, lớp trên trắng
      [['#a9c3ee', 5.4], ['#ffffff', 3.7]].forEach(function (m) {
        var q = o2(c[0].width, c[0].height), e = q[1]; e.scale(k, k); e.lineCap = e.lineJoin = 'round';
        e.lineWidth = 14; e.strokeStyle = m[0]; e.save(); e.translate(0, -2.6); for (i = 0; i < 4; i++) e.stroke(net[i]); e.restore();
        e.globalCompositeOperation = 'destination-out'; e.lineWidth = 15.8; e.save(); e.translate(0, m[1]); for (i = 0; i < 4; i++) e.stroke(net[i]); e.restore();
        y.save(); y.setTransform(1, 0, 0, 1, 0, 0); y.drawImage(q[0], 0, 0); y.restore();
      });
      chuTuyet = c[0];
    }
    function veTuyetChu(c, mep, a0) {
      var N = 30, w = chuTuyet.width / N, i;
      for (i = 0; i < N; i++) { c.globalAlpha = a0 * L(0.2, 1, em(kep((mep - (i + 0.5) * 8) / 50))); c.drawImage(chuTuyet, i * w, 0, w, chuTuyet.height, i * 8, 0, 8, 116); }
    }
    /** tuyết rơi; hạt gần thì to, nhanh và lùa ra ngoài khi bay vào mặt trời */
    function tuyetRoi(T, C, p) {
      var n = muc > 1 ? 0 : dat.nho ? 55 : B.doc ? 85 : 130, i, s = B.F / 1.36;
      for (i = 0; i < n; i++) {
        var k = Math.pow(ng(i + 500), 2.2), W2 = B.W * 1.3, y = (ng(i + 900) * B.H * 1.1 + T * L(20, 88, k) * s) % (B.H * 1.1) - B.H * 0.05, X = (ng(i + 700) * W2 + T * L(5, 24, k) * s + Math.sin(T * (0.7 + ng(i)) + i) * L(4, 14, k) * s) % W2 - B.W * 0.15;
        var day = k < 0.3 ? 1 - em(D(y, B.HZ, B.HZ + (B.NY - B.HZ) * (0.6 + k * 3))) : 1, z = 1 + (Math.min(C.zz, 60) - 1) * (0.25 + 0.55 * k), R = L(1.5, 5.6, k) * s * Math.sqrt(z);
        if (day <= 0) continue;
        x.globalAlpha = day * L(0.62, 0.9, k) * (1 - em(D(p, 0.45, 0.85))); X = C.X + (X - B.SX) * z; y = C.Y + (y - B.SY) * z; x.drawImage(bongTuyet[0], X - R, y - R, 2 * R, 2 * R);
      }
      x.globalAlpha = 1;
    }
    var MAU = [['#ffd98f', '#fff4d6'], ['#ff9a78', '#ffe0c8'], ['#ffa9bd', '#ffe6ea'], ['#a6e3d6', '#ecfff8']];
    /** một bông pháo: a là tuổi (giây), R là bán kính khi nở hết */
    function bong1(c, X, Y, a, R, m, h, n, day) {
      day = day || 1;
      var s = B.F / 1.36, i;
      if (a < 0) { if (a < -0.42) return; var q = 1 + a / 0.42, y = L(B.HZ, Y, 1 - (1 - q) * (1 - q)), y2 = L(B.HZ, Y, 1 - Math.pow(1 - kep(q - 0.16), 2)); c.globalAlpha = 0.8 * (1 - q * 0.6); c.strokeStyle = '#ffe2a6'; c.lineWidth = 1.7 * s; c.beginPath(); c.moveTo(X, y2); c.lineTo(X, y); c.stroke(); return; }
      if (a > 1.7) return;
      var g = c.globalCompositeOperation; c.globalCompositeOperation = 'lighter'; quang(c, X, Y, R * 2, 0.9 * Math.exp(-a * 3)); c.lineCap = 'round';
      var xa = function (b) { return 1 - Math.exp(-3.4 * b); };
      // gom tia thành ba nhóm nhấp nháy lệch nhau, mỗi nhóm chỉ vẽ một lần cho nhẹ máy
      var r1 = xa(a), tre = Math.max(0, a - 0.1 - 0.24 * Math.min(1, a)), r0 = xa(tre), roi = 26 * s * a * a, roi0 = 26 * s * tre * tre, mo = Math.pow(1 - a / 1.7, 1.4), R1 = 1.35 * s;
      c.strokeStyle = m[0]; c.fillStyle = m[1]; c.lineWidth = L(2.6, 1.3, a / 1.7) * s * day;
      for (var nhom = 0; nhom < 3; nhom++) {
        var al = mo * (a > 0.75 ? 0.45 + 0.55 * Math.abs(Math.sin(a * 17 + nhom * 2.1)) : 1), tia = new Path2D(), dau = new Path2D();
        for (i = nhom; i < n; i += 3) {
          var w = i / n * 6.2832 + ng(i + h) * 0.12, v = R * (0.38 + 0.62 * Math.sqrt(ng(i * 3 + h))) * (0.93 + 0.14 * ng(i + h + 50)), cx = Math.cos(w) * v, sy = Math.sin(w) * v, ex = X + cx * r1, ey = Y + sy * r1 + roi;
          tia.moveTo(X + cx * r0, Y + sy * r0 + roi0); tia.lineTo(ex, ey);
          if (day === 1) dau.rect(ex - R1, ey - R1, 2 * R1, 2 * R1);
        }
        c.globalAlpha = al * 0.8; c.stroke(tia); if (day === 1) { c.globalAlpha = al; c.fill(dau); }
      }
      c.globalAlpha = 1; c.globalCompositeOperation = g;
    }
    function phaoHoa(c, t, T, duoi) {
      // bóng dưới nước: kéo lại gần mặt hồ và vẽ đậm hơn để còn nhìn ra màu
      var F = B.F, dn = duoi ? 6 : 1, ha = duoi ? 0.55 * B.LY : 0, tren = B.LY - 62 * F, rong = Math.min(B.W * 0.5, 210 * F), P1 = [[0.5, -0.5, 0.55, 54, 1], [0.95, 0.46, 0.36, 72, 2], [1.4, -0.2, 0.7, 58, 3], [1.85, -0.6, 0.45, 76, 0], [2.12, 0.62, 0.6, 62, 1]], i;
      for (i = 0; i < P1.length; i++) bong1(c, B.W / 2 + P1[i][1] * rong, ha + tren * P1[i][2] * (duoi ? 0.6 : 1), T - P1[i][0], P1[i][3] * F, MAU[P1[i][4]], i * 100, 60, dn);
      // đang đợi trang thì thỉnh thoảng bắn thêm
      if (T > 2.7) for (var n = Math.floor((T - 2.7) / 0.85), j = Math.max(0, n - 2); j <= n + 1; j++) if (t <= TOI_NOI || 2.7 + j * 0.85 < T - t + TOI_NOI) bong1(c, B.W / 2 + (ng(j + 21) * 1.4 - 0.7) * rong, ha + tren * (0.25 + 0.5 * ng(j + 31)) * (duoi ? 0.6 : 1), T - 2.7 - j * 0.85, (54 + 20 * ng(j + 41)) * F, MAU[j % 4], j * 77, 60, dn);
      // mặt trời chạm chữ ị thì nở bông lớn nhất
      if (t >= THAP) bong1(c, B.SX, B.SY, t - THAP, 110 * F, MAU[0], 900, 84);
    }

    var B, A = new Float32Array(NE * 3), d = 1, ds = 1, nhe = 1, muc = 0, so = 0, mCu = null;
    function coNuoc() { if (!gl) return; var g = (B.doc ? Math.min(dat.d, dat.nho ? 0.9 : 1.2) : Math.min(0.8, Math.sqrt(8e5 / (B.W * B.H)))) * nhe; gv.width = B.W * g; gv.height = B.H * g; gl.viewport(0, 0, gv.width, gv.height); }
    function co(W, H, tl) {
      dat.d = tl; B = boCuc(W, H); d = Math.min(tl, dat.nho ? 1.6 : 2, Math.sqrt(4.2e6 / (W * H))); cv.width = Math.round(W * d); cv.height = Math.round(H * d);
      ds = Math.min(1, 800 / W) * (dat.nho ? 0.6 : 1); sg.width = Math.round(W * ds); sg.height = Math.ceil(B.NY * ds); coNuoc(); lamTuyet();
      for (var i = 0; i < 20; i++) { var b = i / 20; A.set([(L(B.X0, B.X1, bang(duong, b)) + B.z * 0.12 - W / 2) / B.F, b * TOI_NOI, 0.16 + 0.36 * bang(toc, b)], i * 3); }
    }
    co(dat.W, dat.H, dat.d);

    /** vịt ở thời điểm t; T chạy tiếp cả khi đang đợi trang */
    function dang(t, T) {
      var b = D(t, 0, TOI_NOI), v = bang(toc, b), yen = em(D(t, TOI_NOI * 0.55, TOI_NOI)), tho = Math.sin(T * 2.4), nhip = Math.sin(b * 15 - 1.5) * (1 - yen);
      var q = Math.sin(Math.PI * D(t, TOI_NOI - 0.02, TUNG + 0.05)), thu = q * q, nh = D(t, TUNG, TUNG + 0.34), cao = nh > 0 && nh < 1 ? 4 * nh * (1 - nh) : 0, sau = t - TUNG - 0.34, dap = sau > 0 ? Math.exp(-sau * 6) * Math.sin(sau * 15) : 0;
      return {
        x: L(B.X0, B.X1, bang(duong, b)), y: B.NY + (1.5 * tho * yen + 1.3 * nhip + 5 * thu - 24 * cao + 4 * dap) * B.F / 1.36,
        goc: -0.022 * v + 0.02 * nhip + tho * 0.014 * yen - 0.1 * cao + 0.05 * thu, ep: 0.1 * thu - 0.07 * cao + 0.09 * Math.max(0, dap),
        dx: 0.45 * nhip + 0.3 * v, dy: 0.3 * v - 0.45 * yen - 0.9 * cao + 0.9 * thu, gd: -0.026 * nhip - 0.18 * em(D(t, TOI_NOI - 0.5, TOI_NOI + 0.1)) - 0.07 * em(D(t, TUNG, TUNG + 0.2)) + 0.03 * tho * yen,
        canh: cao > 0 ? 0.25 + 0.95 * Math.abs(Math.sin(nh * Math.PI * 3)) : 0.04 * (1 + nhip) * (1 - yen) + 0.04 * (1 + tho) * yen, v: v,
      };
    }
    function lung(g) { var X = (21.2 - 27.5) / 64 * B.z, Y = (26.4 - 47) / 64 * B.z * (1 - g.ep), c = Math.cos(g.goc), s = Math.sin(g.goc); return [g.x + X * c - Y * s, g.y + X * s + Y * c]; }
    /** mặt trời nhỏ: trên lưng vịt, bay lên, rồi nằm ở chữ ị: [x, y, giãn ngang, giãn dọc] */
    function matTroi(t, T) {
      var q, p = D(t, TUNG + 0.04, THAP), a = t - THAP, n;
      if (t < TUNG + 0.04) { q = lung(dang(t, T)); return [q[0], q[1], 1, 1]; }
      if (p < 1) { q = lung(dang(TUNG + 0.04, TUNG + 0.04)); n = Math.sin(Math.PI * p); return [L(q[0], B.SX, em(p)) - n * 7 * B.F, L(q[1], B.SY, 1 - Math.pow(1 - p, 1.9)) - n * 9 * B.F, 1 - n * 0.06, 1 + n * 0.1]; }
      n = Math.exp(-a * 9) * Math.cos(a * 30) * 0.3; return [B.SX, B.SY, 1 + n, 1 - n];
    }
    function quang(c, X, Y, R, a) { if (a <= 0) return; c.globalAlpha = Math.min(1, a); c.drawImage(dot[0], X - R, Y - R, 2 * R, 2 * R); c.globalAlpha = 1; }
    function veVit(c, g, vui) {
      var z = B.z, k = z / 64, mieng = function (i) { c.drawImage(vit, i * O, 0, O, O, 0, 0, 64, 64); };
      c.save(); c.beginPath(); c.rect(g.x - z, B.NY - z * 2.5, 2 * z, z * 2.512); c.clip(); c.translate(g.x, g.y); c.rotate(g.goc); c.scale(k * (1 + g.ep), k * (1 - g.ep)); c.translate(-27.5, -47); mieng(0);
      c.save(); c.translate(29, 37); c.rotate(g.canh); c.scale(1 + g.canh * 0.25, 1 + g.canh * 0.25); c.translate(-29, -37); mieng(1); c.restore();
      c.translate(36 + g.dx, 33 + g.dy); c.rotate(g.gd); c.translate(-36, -33); mieng(vui ? 3 : 2);
      if (noel || nm) { c.translate(39, 26.3); c.scale(0.109, 0.109); veMu(c, kep(-0.05 * g.v + 2.2 * g.goc - 1.5 * g.ep, -0.35, 0.3)); }
      c.restore();
    }
    /** chữ, vịt, mặt trời; vẽ hai lần, một lần làm bóng dưới nước */
    function canhTren(c, t, T, doi, bongNuoc) {
      var F = B.F, g = dang(t, T), m = matTroi(t, T), da = D(t, THAP - 0.02, THAP + 0.12), hien = B.doc ? 1 : em(D(t, 0, 0.28)), i;
      var mep = (m[0] - B.LX) / F + 8 + L(4, 96, em(D(t, TOI_NOI - 0.55, TOI_NOI + 0.08))), sang = c.createLinearGradient(mep - 58, 0, mep + 16, 0);
      sang.addColorStop(0, '#fff3e0'); sang.addColorStop(0.62, '#ffdfaf'); sang.addColorStop(1, '#ffdfaf00');
      if (nm) phaoHoa(c, t, T, bongNuoc);
      c.save(); c.translate(B.LX - 8 * F, B.LY - 47 * F); c.scale(F, F); c.lineCap = c.lineJoin = 'round'; c.lineWidth = 12.5;
      if (!bongNuoc) { c.strokeStyle = '#fff'; c.globalAlpha = 0.055 * hien; for (i = 0; i < 4; i++) c.stroke(net[i]); c.beginPath(); c.arc(165, 20, 9, 0, 7); c.fillStyle = '#ffc685'; c.globalAlpha = (1 - da) * hien * (0.14 + (doi ? 0.1 * (1 + Math.sin((T - TOI_NOI) * 3.4)) : 0)); c.fill(); }
      c.globalAlpha = hien; c.strokeStyle = sang; for (i = 0; i < 4; i++) c.stroke(net[i]);
      if (noel) veTuyetChu(c, mep, hien * (bongNuoc ? 0.5 : 1));
      var b = em(D(t, THAP + 0.05, THAP + 0.3));
      if (b > 0 && !bongNuoc) { c.strokeStyle = '#ffc685'; c.globalAlpha = b; c.lineWidth = 5.5; c.beginPath(); c.moveTo(165 - 9 * b, 95); c.lineTo(165 + 9 * b, 95); c.stroke(); c.globalAlpha = b * 0.65; c.lineWidth = 4.5; c.beginPath(); c.moveTo(165 - 4.5 * b, 104.5); c.lineTo(165 + 4.5 * b, 104.5); c.stroke(); }
      c.restore(); c.globalAlpha = hien;
      var chop = T > TOI_NOI ? Math.abs(((T - TOI_NOI) % 2.1) - 0.9) < 0.05 && doi : Math.abs(t - 0.7) < 0.05 || Math.abs(t - 1.5) < 0.05;
      veVit(c, g, t > THAP - 0.06 || chop);
      quang(c, m[0], m[1], B.r0 * 3.1, 0.85 * hien); c.globalAlpha = hien; c.save(); c.translate(m[0], m[1]); c.scale(m[2], m[3]);
      var r0 = B.r0, s = c.createRadialGradient(-r0 * 0.25, -r0 * 0.3, r0 * 0.1, 0, 0, r0); s.addColorStop(0, '#fffbe9'); s.addColorStop(0.5, '#ffe9b5'); s.addColorStop(1, '#ffc774'); c.fillStyle = s; c.beginPath(); c.arc(0, 0, r0, 0, 7); c.fill(); c.restore(); c.globalAlpha = 1;
      return [g, m[0], m[1], hien];
    }
    function giot(t, t0, n, X, luc, h, rong) {
      var a = t - t0, k = B.F / 1.36; if (a <= 0 || a > 0.62) return;
      for (var i = 0; i < n; i++) {
        var w = -Math.PI / 2 + (ng(i + h) - 0.5) * rong, v = luc * (0.45 + 0.75 * ng(i + h + 30)) * k, px = X + (ng(i + h + 60) - 0.5) * B.z * 0.3 + Math.cos(w) * v * a, py = B.NY + Math.sin(w) * v * a + 520 * k * a * a;
        if (py > B.NY + 2) continue; var R = (0.8 + 1.7 * ng(i + h + 90)) * k;
        x.globalAlpha = 0.9 * (1 - a / 0.62); x.fillStyle = i % 3 ? '#ffe9c2' : '#fffaf0'; x.beginPath(); x.ellipse(px, py, R * 0.8, R * 1.25, 0, 0, 7); x.fill();
      }
    }

    /** cả cảnh hiện dần từ nền chờ trong khoảnh khắc đầu, không bật ra */
    function hienDan(T) { return em(D(T, 0, 0.3)); }
    /** T: giờ thật của cảnh; cho: đã đợi trang bao lâu; doi: đang đợi */
    function ve(T, cho, doi) {
      var t = doi ? TOI_NOI : T < TOI_NOI ? T : T - cho, W = B.W, H = B.H, F = B.F, z = B.z, NY = B.NY, SX = B.SX, SY = B.SY, r0 = B.r0, i;
      var C = oCua(B, t), p = C.p, bung = Math.exp(-Math.pow((t - THAP - 0.03) / 0.13, 2)), mo = em(D(p, 0.05, 0.4));
      x.setTransform(d, 0, 0, d, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, W, H);
      // điện thoại: bóng dưới nước vốn nhòe, vẽ cách khung là đủ
      var guongMoi = !dat.nho || so++ % (muc > 1 ? 3 : 2) === 0 || !mCu;
      if (gl) {
        if (guongMoi) { sx.setTransform(ds, 0, 0, ds, 0, 0); sx.clearRect(0, 0, W, H); mCu = canhTren(sx, t, T, doi, true); }
        var m = mCu, xl = (m[0].x - W / 2) / F;
        A.set([xl, TUNG - 0.02 + cho, 1.15, xl, TUNG + 0.33 + cho, 1.5], 60);
        // đứng đợi thì thỉnh thoảng gợn nhẹ một vòng
        for (i = 0; i < 4; i++) { var t1 = TOI_NOI + 0.35 + Math.floor((T - TOI_NOI - 0.35) / 3.2 - i / 4 + 1) * 3.2 - 3.2 + i * 0.8; A.set([xl, t1, T > TOI_NOI + 0.35 && t1 >= TOI_NOI + 0.34 ? 0.34 : 0], 66 + i * 3); }
        if (guongMoi) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sg); gl.generateMipmap(gl.TEXTURE_2D); }
        gl.uniform2f(u.co, W, H); gl.uniform2f(u.cam, C.X, C.Y); gl.uniform2f(u.neo, SX, SY); gl.uniform1f(u.zz, C.zz); gl.uniform1f(u.t, T); gl.uniform1f(u.HZ, B.HZ); gl.uniform1f(u.NY, NY); gl.uniform1f(u.F, F); gl.uniform1f(u.chop, bung); gl.uniform1f(u.tuyet, noel ? 1 : 0); gl.uniform1f(u.lo, p > 0 ? C.r : 0); gl.uniform1f(u.ro, hienDan(T));
        for (i = 0; i < 4; i++) gl.uniform3fv(u['c' + i], mau[i]);
        gl.uniform4f(u.den, m[1], m[2], 0, m[3] * (1 + 0.55 * bung + 0.35 * em(D(t, THAP, THAP + 0.2))) * (1 - 0.75 * em(D(p, 0.1, 0.6)))); gl.uniform3fv(u.e, A); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        // máy không có WebGL2: nước phẳng
        var n = x.createLinearGradient(0, 0, 0, H), q = kep(B.HZ / H); n.addColorStop(0, dat.mau[0]); n.addColorStop(q, dat.mau[1]); n.addColorStop(kep(q + 0.004), dat.mau[2]); n.addColorStop(1, dat.mau[3]); x.fillStyle = n; x.fillRect(0, 0, W, H);
      }
      if (C.zz < 26) {
        x.save(); x.translate(C.X, C.Y); x.scale(C.zz, C.zz); x.translate(-SX, -SY);
        var c = canhTren(x, t, T, doi, false), g = c[0], hien = c[3], cham = 1 - kep((NY - g.y) / (10 * F));
        x.strokeStyle = '#fff1d6'; x.lineCap = 'round'; x.lineWidth = 1.5 * F / 1.36; x.globalAlpha = 0.55 * cham * hien; x.beginPath(); x.ellipse(g.x + z * 0.004, NY - z * 0.008, z * 0.262, z * 0.036, 0, 0.12, Math.PI - 0.12); x.stroke();
        x.lineWidth = 2.4 * F / 1.36; x.globalAlpha = 0.75 * kep(g.v) * cham * hien; x.beginPath(); x.ellipse(g.x + z * 0.01, NY, z * 0.275, z * 0.045, 0, -0.25, 0.95); x.stroke();
        giot(t, TUNG, 16, g.x, 185, 300, 2.2); giot(t, TUNG + 0.33, 18, g.x, 165, 400, 2.5);
        // mặt trời đáp xuống làm tuyết trên chữ rơi lả tả
        if (noel) for (i = 0; i < 34; i++) { var ta = t - THAP - 0.02 - 0.12 * ng(i + 210); if (ta <= 0 || ta > 1) continue; var tR = L(1, 2.6, ng(i + 250)) * F / 1.36; x.globalAlpha = 0.95 * (1 - ta); x.drawImage(bongTuyet[0], B.LX + (6 + 216 * ng(i + 220)) * F + (ng(i + 230) - 0.5) * 34 * F * ta - 2 * tR, B.LY + (-34 + 26 * ng(i + 240)) * F + 120 * F * ta * ta - 2 * tR, 4 * tR, 4 * tR); }
        // tàn sáng rơi lại sau mặt trời
        for (i = 0; i < 22; i++) { var t0 = i < 12 ? 0.08 + i * 0.12 : TUNG + 0.05 + (i - 12) * 0.032, a = t - t0; if (a <= 0 || a > 0.75) continue; var k = matTroi(t0, t0); x.globalAlpha = (1 - a / 0.75) * 0.85 * hien; x.fillStyle = '#ffe2a6'; x.beginPath(); x.arc(k[0] + (ng(i + 7) - 0.5) * 22 * F * a, k[1] - r0 * 0.4 - (i < 12 ? 26 : -24) * F * a + Math.sin(a * 7 + i) * 2, (1.5 - 1.2 * a) * (0.6 + 0.8 * ng(i + 40)) * F / 1.36, 0, 7); x.fill(); }
        x.globalAlpha = 1; x.restore();
      }
      if (noel) tuyetRoi(T, C, p);
      if (t < THAP) return;
      quang(x, C.X, C.Y, C.r * L(5, 2.2, em(D(p, 0.1, 0.6))) + bung * 62 * F, (0.75 + 0.25 * bung) * em(D(t, THAP, THAP + 0.06)));
      if (p > 0) {
        // khoét ô cửa cho thấy hồ thật bên dưới
        x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000'; x.beginPath(); x.arc(C.X, C.Y, C.r, 0, 7); x.fill(); x.globalCompositeOperation = 'source-over';
        if (mo < 1) { x.globalAlpha = 1 - mo; x.fillStyle = '#ffdfa6'; x.beginPath(); x.arc(C.X, C.Y, C.r, 0, 7); x.fill(); }
        var vien = (1 - em(D(p, 0.5, 0.92))) * mo; if (vien > 0) { x.globalAlpha = vien * 0.9; x.strokeStyle = '#ffe3b8'; x.lineWidth = Math.min(9, 2 + C.r * 0.02); x.beginPath(); x.arc(C.X, C.Y, C.r, 0, 7); x.stroke(); }
        x.globalAlpha = 1;
      } else { var e = matTroi(t, T); x.fillStyle = '#ffdfa6'; x.beginPath(); x.ellipse(SX, SY, r0 * e[2], r0 * e[3], 0, 0, 7); x.fill(); }
    }

    /* ---------- chạy ---------- */
    var T = 0, cho = 0, truoc = 0, tre = 0, nhanh = 0, san = false, thay = !dat.giu, boQua = false, bay = false, het = false, dau = true, hen = 0, daXong = false, daNoi = false;
    var ke = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (f) { return setTimeout(function () { f(performance.now()); }, 16); };
    function khung(n) {
      if (het) return;
      var ms = truoc ? n - truoc : 0; truoc = n;
      // máy vẽ không kịp thì hạ dần: nước trước, rồi tới chữ và vịt, bỏ tuyết
      if (ms > 24 && ms < 400 && ++tre >= 5 && muc < 2) {
        tre = 0; muc++; nhe = muc > 1 ? 0.4 : 0.6; coNuoc();
        if (muc > 1 && dat.nho) { d = Math.min(d, 1.1); cv.width = Math.round(B.W * d); cv.height = Math.round(B.H * d); }
      }
      var buoc = Math.min(ms, dat.nho ? 50 : 34) / 1000, t = T - cho, doi = false;
      // chạm lúc trang đã sẵn: tua nhanh phần còn lại trong 0,35 giây rồi bay, không nhảy cóc
      if (san && boQua && !bay && t < BAY) buoc *= nhanh = nhanh || Math.max(1, (BAY - t) / 0.35);
      if (thay || dau) T += buoc; // màn khởi động của Android còn che thì vịt đứng đợi, kẻo bơi mất một đoạn mà không ai thấy
      if (!san && T - cho >= TOI_NOI) { cho = T - TOI_NOI; doi = true; if (!daNoi) { daNoi = true; bao({ k: 'noi' }); } }
      // bản ngắn: báo trang tan màn, vịt còn nhấp nhô tới lúc đó
      if (dat.ngan && T - cho >= XONG) { cho = T - XONG; if (!daXong) { daXong = true; bao({ k: 'xong' }); } }
      t = T - cho;
      if (!bay && t >= BAY) {
        bay = true; bao({ k: 'bay', luc: performance.timeOrigin + performance.now() - (t - BAY) * 1000 });
        // đang phóng to thì hình vốn nhòe, hạ độ nét của nước để nhường card hình cho hồ thật
        if (nhe === 1 && (!B.doc || dat.nho)) { nhe = 0.6; coNuoc(); }
      }
      if (t >= QUA) { het = true; bao({ k: 'het' }); return; }
      ve(T, cho, doi);
      if (T < 0.3) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = hienDan(T); x.globalCompositeOperation = 'destination-in'; x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; }
      if (dau) { dau = false; bao({ k: 'hien' }); }
      hen = ke(khung);
    }
    hen = ke(khung);
    return function (m) {
      if (m.k === 'san') san = true;
      else if (m.k === 'thay') thay = true;
      else if (m.k === 'cham') { if (!boQua && T >= LO_TAY) { boQua = true; bao({ k: 'voi' }); } }
      else if (m.k === 'gon') { if (!bay) dat.ngan = true; }
      else if (m.k === 'co' && !bay) co(m.W, m.H, m.d);
      else if (m.k === 'dung') het = true;
    };
  }

  /** Mạng chập chờn thì thử lại, kẻo hụt một lần là mất cả cảnh. */
  function layVit(duong, lan) { lan = lan || 0; return layVit1(duong).catch(function (e) { if (lan > 2) throw e; return new Promise(function (r) { setTimeout(r, [150, 500, 1200][lan]); }).then(function () { return layVit(duong, lan + 1); }); }); }
  function layVit1(duong) { return fetch(duong, { priority: 'high' }).then(function (r) { if (!r.ok) throw Error(duong); return r.blob(); }).then(function (b) { return createImageBitmap(b); }); }

  if (trongLuong) {
    var nhan = null, choNhan = [];
    self.onmessage = function (ev) {
      var m = ev.data;
      if (m.k !== 'mo') return nhan ? nhan(m) : choNhan.push(m);
      var bao = function (b) { self.postMessage(b); };
      layVit(m.vit).then(function (v) { nhan = taoVe(m.nen, m.ve, m, v, bao); if (nhan) choNhan.forEach(nhan); }).catch(function () { bao({ k: 'hong' }); });
    };
    return;
  }

  /* ---------- phần trong trang ---------- */
  var goc = document.documentElement, mo = document.getElementById('mo');
  var M = window.NhipMo = { TOI_NOI: TOI_NOI, XONG: XONG, BAY: BAY, QUA: QUA, LO_TAY: LO_TAY, gon: function () { gui({ k: 'gon' }); }, boCuc: boCuc, oCua: oCua, trang: 'cho', khi: null, phimQua: function (e) { return !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && /^(Enter|Escape| )$/.test(e.key); }, san: function () { gui({ k: 'san' }); }, dung: function () { clearTimeout(henCham); removeEventListener('resize', doiCo); gui({ k: 'dung' }); if (luong) luong.terminate(); luong = null; } };
  var luong = null, taiCho = null, doiGui = [], henCham = 0;
  function gui(m) { if (luong) { luong.postMessage(m); if (M.trang === 'cho' && m.k !== 'dung') doiGui.push(m); } else if (taiCho) taiCho(m); else doiGui.push(m); }
  /** App Android gọi khi màn khởi động đã tan hẳn (MainActivity.java). */
  M.thay = function () { gui({ k: 'thay' }); };
  function doiCo() { gui({ k: 'co', W: innerWidth, H: innerHeight, d: devicePixelRatio || 1 }); }
  /** tin từ bộ vẽ: hien (đã có hình), bay, het, hong. Hai tin bên lề không đổi trạng thái: noi (vịt đã tới dưới chữ ị, đang nhấp nhô đợi), voi (người dùng chạm muốn vào ngay) */
  function nghe(m) {
    if (m.k === 'noi' || m.k === 'voi') { M[m.k] = true; if (M.khiBen) M.khiBen(m.k); return; }
    if (m.k === 'bay') { clearTimeout(henCham); if (mo) { mo.classList.remove('cham'); mo.classList.add('bay'); } }
    M.trang = m.k;
    if (M.khi) M.khi(m.k, m.luc);
  }
  if (!mo || !/^(du|ngan)$/.test(goc.getAttribute('data-mo'))) { M.trang = 'hong'; return; }
  try {
    var c = mo.querySelectorAll('canvas'), dat = { k: 'mo', W: innerWidth, H: innerHeight, d: devicePixelRatio || 1, mau: window.NhipMau, vit: new URL('/mo/vit-' + (window.NhipLe ? 'day' : goc.getAttribute('data-mo-canh')) + '.webp?v=2', location.href).href, le: window.NhipLe, ngan: goc.getAttribute('data-mo') === 'ngan', nho: !!(window.matchMedia && matchMedia('(pointer: coarse)').matches), giu: /NhipMo\//.test(navigator.userAgent) && !window.__nhipThay };
    if (dat.giu) setTimeout(M.thay, 2600); // phòng khi app Android không gọi
    var veTaiCho = function () { c = mo.querySelectorAll('canvas'); layVit(dat.vit).then(function (v) { taiCho = taoVe(c[0], c[1], dat, v, nghe) || function () {}; doiGui.forEach(taiCho); }).catch(function () { nghe({ k: 'hong' }); }); };
    if (typeof Worker === 'function' && c[0].transferControlToOffscreen && typeof OffscreenCanvas !== 'undefined') {
      var w = new Worker(document.currentScript.src);
      w.onmessage = function (e) { nghe(e.data); };
      // luồng riêng không dậy được (hụt mạng, bị chặn): thay hai khung vẽ mới rồi vẽ ngay trong trang
      w.onerror = function () {
        if (M.trang !== 'cho' || !luong) return nghe({ k: 'hong' });
        w.terminate(); luong = null;
        c.forEach(function (k) { k.replaceWith(document.createElement('canvas')); });
        veTaiCho();
      };
      dat.nen = c[0].transferControlToOffscreen(); dat.ve = c[1].transferControlToOffscreen();
      w.postMessage(dat, [dat.nen, dat.ve]); luong = w;
    } else veTaiCho();
    addEventListener('resize', doiCo);
    // chạm hoặc bấm Enter, phím cách, Esc là vào ngay; phím khác thì không, vì Ctrl còn giữ sau Ctrl+R cũng gửi phím vào trang mới
    // vịt chưa lên hình mà lỡ chạm thì không tính, kẻo cảnh lướt vèo qua như bị lỗi
    var cham = function () { if (M.trang === 'hien') gui({ k: 'cham' }); };
    mo.addEventListener('pointerdown', cham);
    addEventListener('keydown', function (e) { if (M.phimQua(e)) cham(); });
    henCham = setTimeout(function () { mo.classList.add('cham'); }, 5500);
  } catch (e) { nghe({ k: 'hong' }); }
})();
