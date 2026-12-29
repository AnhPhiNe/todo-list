"""Phần dùng chung của mẫu mùa đông: các chỗ tráo tranh, tráo mã trên đường tải. Không sửa mã app."""
import io, os, re
from PIL import Image
O = os.path.dirname(os.path.abspath(__file__))
HOA = Image.open(O + '/hoa-dong.webp').convert('RGBA'); b_ = io.BytesIO(); HOA.save(b_, 'WEBP', quality=90)
TUYET = '''
      // tuyết: ba lớp gần xa, hạt gần to và mờ, lượn theo gió
      const ds = RN.slice(0, Math.round((nar() ? 44 : 84) * it));
      fg.fillStyle = '#f4f8ff';
      for (const p of ds) {
        p.y += dt * (0.028 + 0.05 * p.z * p.z) * (nar() ? 1 : 1.15);
        p.x += dt * (0.012 * Math.sin(T * 0.6 + p.z * 40) - 0.010 * p.z * gio);
        if (p.y > 1.03) { p.y = -0.03; p.x = Math.random() * 1.12; }
        if (p.x < -0.05) p.x = 1.06;
        const R = p.z > 0.93 ? 3.4 : 0.8 + 1.9 * p.z * p.z;
        fg.globalAlpha = (p.z > 0.93 ? 0.22 : 0.42 + 0.42 * p.z) * S.rain;
        fg.beginPath();
        fg.arc(p.x * VW, p.y * VH, R, 0, 6.3);
        fg.fill();
      }
      fg.globalAlpha = 1;'''
NGUOI = '''
      // người tuyết bên bờ: ghép dần theo phần việc đã xong hôm nay, 1..6 = thân, bụng, đầu, mặt, khăn và tay, nón lá
      {
        const n = (globalThis as any).__xong ?? 0, z = map.w / 1600;
        if (n > 0) {
          const [X, Y] = toPx(1252 / 1600, 665 / 1001, 0.35);
          fg.save(); fg.translate(X, Y); fg.scale(z * 1.3, z * 1.3);
          const cau = (y: number, r: number) => { const g = fg.createRadialGradient(r * 0.25, y - r * 0.4, r * 0.2, 0, y, r * 1.05); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#dfe8f8'); g.addColorStop(1, '#8fa0c8'); fg.fillStyle = g; fg.beginPath(); fg.arc(0, y, r, 0, 6.3); fg.fill(); };
          fg.fillStyle = 'rgba(40,54,98,.35)'; fg.beginPath(); fg.ellipse(2, 0, 17, 3, 0, 0, 6.3); fg.fill();
          cau(-11, 13);
          if (n > 1) cau(-28.5, 9.6);
          fg.lineCap = 'round';
          if (n > 4) { fg.strokeStyle = '#4a3430'; fg.lineWidth = 1.5; fg.beginPath(); fg.moveTo(-8, -30); fg.lineTo(-17, -37); fg.moveTo(-14, -35); fg.lineTo(-17.5, -33); fg.moveTo(8, -30); fg.lineTo(17, -36); fg.moveTo(14, -34); fg.lineTo(17, -31.5); fg.stroke(); }
          if (n > 2) cau(-42, 7.4);
          if (n > 3) { fg.fillStyle = '#26202c'; for (const [a, b, r] of [[-2.7, -43.5, 1], [2.7, -43.5, 1], [0, -31, 0.9], [0, -26.5, 0.9]]) { fg.beginPath(); fg.arc(a, b, r, 0, 6.3); fg.fill(); } fg.fillStyle = '#f08a3c'; fg.beginPath(); fg.moveTo(-1, -42.2); fg.lineTo(6, -40.6); fg.lineTo(-0.6, -39.9); fg.fill(); }
          if (n > 4) { fg.strokeStyle = '#d4503a'; fg.lineWidth = 3.4; fg.beginPath(); fg.moveTo(-6.4, -36.4); fg.quadraticCurveTo(0, -33.4, 6.4, -36.4); fg.stroke(); fg.lineWidth = 2.9; fg.beginPath(); fg.moveTo(-4, -35); fg.quadraticCurveTo(-6.2, -30, -5, -25.5); fg.stroke(); }
          if (n > 5) { fg.fillStyle = '#e2c083'; fg.beginPath(); fg.moveTo(0, -57.5); fg.quadraticCurveTo(6, -50.5, 13, -46.4); fg.quadraticCurveTo(0, -43.6, -13, -46.4); fg.quadraticCurveTo(-6, -50.5, 0, -57.5); fg.fill(); fg.strokeStyle = 'rgba(140,100,52,.6)'; fg.lineWidth = 0.6; fg.beginPath(); fg.moveTo(-4.2, -52.4); fg.quadraticCurveTo(0, -51.4, 4.2, -52.4); fg.moveTo(-8, -49); fg.quadraticCurveTo(0, -47, 8, -49); fg.stroke(); }
          fg.restore();
        }
      }'''
def va(ma, a, b):
    assert ma.count(a) == 1, a[:60]
    return ma.replace(a, b)
def engine(route):
    r = route.fetch(); s = r.text()
    i = s.index('fg.strokeStyle = `rgba(214,232,236'); j = s.index('fg.stroke();', i) + len('fg.stroke();')
    s = s[:i] + NGUOI.replace('globalThis as any','globalThis').replace('(X: number','(X').replace('(y: number, r: number)','(y, r)') + TUYET + s[j:]
    s, n = re.subn(r'rain: \[\s*0\.502,[^\]]*\]', 'rain: [1,0,0,0,1,0,0,0,1,0,0,0]', s); assert n == 1
    s, n = re.subn(r'rain: \[\[\s*0\.7,\s*0\.84,\s*0\.84\],\s*\[0\.22,\s*0\.26,\s*0\.26\]\]', 'rain: [[0.74,0.80,1.02],[0.30,0.32,0.44]]', s); assert n == 1, n
    s = va(s, 'f("uRain", rn)' if 'f("uRain", rn)' in s else "f('uRain', rn)", 'f("uRain", 0)')
    route.fulfill(response=r, body=s)
CSS = ':root[data-canh=rain]{--panel:#232c52f0;--panelEdge:#dfe6ff2b;--scrim:#141a38}'
CSS = """:root[data-canh=rain]{--panel:#232c52f0;--panelEdge:#dfe6ff2b;--scrim:#141a38;--glass:linear-gradient(160deg,#2c3868,#1d264c);--glass-solid:#26315c;--glass-edge:#dbe6ff38;--g-mute:#c5cfea;--tro-glass:#1d2650e6;--tro-card:#2b3767}
:root[data-canh=rain] .xh{--tam:#232c52;--tam2:#38457a}
.ho[data-trang=lam]::after{content:'';position:absolute;inset:0 0 auto 0;height:260px;z-index:2;background:linear-gradient(#141a38c9 50%,#141a3800)}
.sa::before,.ho[data-trang=lam]::before{content:'';position:absolute;inset:0;z-index:3;opacity:.62;pointer-events:none;--c:clamp(230px,44vw,620px);background:url(/mau/bang-1.webp) 0 0/var(--c) auto no-repeat,url(/mau/bang-2r.webp) 100% 100%/var(--c) auto no-repeat,url(/mau/bang-1b.webp) 0 100%/calc(var(--c)*.8) auto no-repeat,url(/mau/bang-2t.webp) 100% 0/calc(var(--c)*.7) auto no-repeat}
"""
def gui(im):
    b = io.BytesIO(); im.save(b, 'WEBP', quality=84); return b.getvalue()
B1, B2 = (Image.open(O + f'/bang-{i}.webp') for i in (1, 2))
BANG = {'bang-1': gui(B1), 'bang-2r': gui(B2.transpose(Image.ROTATE_180)), 'bang-1b': gui(B1.transpose(Image.FLIP_TOP_BOTTOM)), 'bang-2t': gui(B2.transpose(Image.FLIP_LEFT_RIGHT))}
def sub(*ds):
    def f(route):
        r = route.fetch(); s = r.text()
        for a, c in ds:
            s, n = re.subn(a, lambda m: c, s, flags=re.S); assert n >= 1, a
        route.fulfill(response=r, body=s)
    return f
LEN = """rain:{noTuft:1,head:'<path d="M29.6 20.2C28 11.2 33 7.6 38.9 7.6C44.9 7.6 49.3 11.4 48.5 19.2Q39 22.8 29.6 20.2z" fill="#d4503a"/><path d="M33.6 9.8Q32.4 15 33.2 20M38.8 7.8Q38.6 14 38.9 20.6M44 9.4Q45.4 14.4 44.8 19.8" stroke="#b23c2a" stroke-width="1" fill="none"/><path d="M29.8 20.2Q38.8 23.4 48.4 19.2" stroke="#fff3e0" stroke-width="3.8" fill="none" stroke-linecap="round"/><circle cx="38.6" cy="6.6" r="3.3" fill="#fff8ec"/><path d="M36.4 7.6q2 1.6 4.4.2" stroke="#e2d3c0" stroke-width=".6" fill="none"/><path d="M34 36q-3 4.6-1.4 9" stroke="#b23c2a" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M31 33.8Q38 40 46.6 35.4" stroke="#d4503a" stroke-width="4.4" fill="none" stroke-linecap="round"/><path d="M34.6 34.8l-1.4 3.4M39 36.2l-.4 3.6M43.2 35.6l.8 3.4M31.2 41.4l3.4.6" stroke="#fff3e0" stroke-width="1" stroke-linecap="round"/>',water:'<circle class="drop" cx="8" cy="20" r="1" fill="#f4f8ff"/><circle class="drop b" cx="56" cy="28" r=".9" fill="#f4f8ff"/><circle class="drop c" cx="18" cy="12" r=".8" fill="#f4f8ff"/>'}"""
def gan(g):
    """Gắn mọi chỗ tráo vào trang `g`."""
    g.route('**/components/ho/engine.ts*', engine)
    for n in ('rain', 'rain-900'): g.route(f'**/ho/{n}.webp*', lambda r: r.fulfill(path=O + '/dong.webp'))
    for n in ('rain-1600', 'rain-900'): g.route(f'**/canh/{n}.webp*', lambda r: r.fulfill(path=O + '/nen-trang.webp'))
    g.route('**/ho/troi-rain.webp*', lambda r: r.fulfill(path=O + '/troi-dong.webp'))
    g.route('**/ho/hoa.webp*', lambda r: r.fulfill(body=b_.getvalue(), content_type='image/webp'))
    g.route('**/mau/*.webp', lambda r: r.fulfill(body=BANG[r.request.url.split('/')[-1][:-5]], content_type='image/webp'))
    g.route('**/components/duck/duckSvg.ts*', sub((r'rain:\s*\{\s*noTuft.*?stroke-linecap="round"/>\'\s*\}(?=\s*\})', LEN)))
    g.route('**/lib/canh.ts*', sub(('Chiều mưa', 'Mùa đông')))
    g.route('**/components/SceneFx.tsx*', sub((r'if \(canh === "rain"\) \{\s*for.*?(?=if \(canh === "sunset" \|\| canh === "night"\))', '''if (canh === "rain") {
        g.fillStyle = "#f4f8ff";
        for (const [u, v, z, q] of pts.slice(0, n1)) {
          const y = ((v + time * (0.022 + q * 0.035)) % 1) * h, x = ((u + Math.sin(time * 0.5 + v * 40) * 0.012 - y / h * 0.05 + 1) % 1) * w;
          g.globalAlpha = 0.35 + z * 0.4; g.beginPath(); g.arc(x, y, 0.8 + q * 1.7, 0, 6.3); g.fill();
        }
      }
      ''')))
    # bàn học: cùng cửa sổ, tuyết thay cho vệt mưa
    g.route('**/thuvien/ban.ts*', sub((r'vec2 g=vec2\(p\.x\*620\..*?\*\.24;', 'for(int j=0;j<3;j++){float e=float(j),m=26.+e*16.;vec2 g=vec2(p.x*m*1.6+sin(t*.5+e*2.)*.35+p.y*.8,p.y*m-t*(1.5-e*.25));vec2 i=floor(g),f=fract(g)-.5;float r=bam(i+e*31.);vec2 k=(vec2(bam(i+3.7),bam(i+8.1))-.5)*.6;H+=mua*vec3(.80,.86,.96)*step(.66,r)*smoothstep(.13-e*.02,.03,length(f-k))*(.75-e*.16);}')))
    g.route('**/thuvien/canh.ts*', sub((r'x \+ 0\.05, y \+ 0\.55, z', 'x + 0.035, y, z'), (r'p\.y-t\*9\.', 'p.y-t*.8'), (r'\.75,\.84,\.9,\.20\*mua', '.95,.97,1.,.85*mua'), (r'mua:\s*\{\s*dinh:.*?mua:\s*1,?\s*\}', "mua: { dinh: '#33406e', giua: '#6b7cb0', chan: '#c3c2dc', nuiXa: '#93a3cc', nuiGan: '#56668f', anh: '#a4aed0', nang: '#a3b1da', den: 1.2, sao: 0, tam: [0, -0.5], cau: '#c9c6e0', mua: 1 }")))
