"""Mẫu cảnh mùa đông: chạy app thật với cảnh "rain", tráo tranh, cành hoa và hạt mưa thành tuyết ngay trên đường tải.
Không sửa mã app. Cần: npx vite --port 5341 --strictPort --host 127.0.0.1
python -X utf8 mau.py <rộng> <cao> <thư mục ảnh> [quay]"""
import io, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright
O = os.path.dirname(os.path.abspath(__file__)); w, h, ra = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; quay = len(sys.argv) > 4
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
def va(ma, a, b):
    assert ma.count(a) == 1, a[:60]
    return ma.replace(a, b)
def engine(route):
    r = route.fetch(); s = r.text()
    i = s.index('fg.strokeStyle = `rgba(214,232,236'); j = s.index('fg.stroke();', i) + len('fg.stroke();')
    s = s[:i] + TUYET + s[j:]
    import re
    s, n = re.subn(r'rain: \[\s*0\.502,[^\]]*\]', 'rain: [1,0,0,0,1,0,0,0,1,0,0,0]', s); assert n == 1
    s, n = re.subn(r'rain: \[\[\s*0\.7,\s*0\.84,\s*0\.84\],\s*\[0\.22,\s*0\.26,\s*0\.26\]\]', 'rain: [[0.74,0.80,1.02],[0.30,0.32,0.44]]', s); assert n == 1, n
    s = va(s, 'f("uRain", rn)' if 'f("uRain", rn)' in s else "f('uRain', rn)", 'f("uRain", 0)')
    route.fulfill(response=r, body=s)
CSS = ':root[data-canh=rain]{--panel:#232c52f0;--panelEdge:#dfe6ff2b;--scrim:#141a38}'
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=d3d11']); mb = w < 900
    c = b.new_context(viewport={'width': w, 'height': h}, has_touch=mb, is_mobile=mb, device_scale_factor=1.5 if not quay else 1, **({'record_video_dir': ra, 'record_video_size': {'width': w, 'height': h}} if quay else {}))
    c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1')")
    g = c.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:200])); g.on('console', lambda m: er.append(m.text[:160]) if m.type == 'error' else None)
    g.route('**/components/ho/engine.ts*', engine)
    for n in ('rain', 'rain-900'): g.route(f'**/ho/{n}.webp*', lambda r: r.fulfill(path=O + '/dong.webp'))
    g.route('**/ho/troi-rain.webp*', lambda r: r.fulfill(path=O + '/troi-dong.webp'))
    g.route('**/ho/hoa.webp*', lambda r: r.fulfill(body=b_.getvalue(), content_type='image/webp'))
    g.goto('http://127.0.0.1:5341/hom-nay?canh=rain&t=870'); g.add_style_tag(content=CSS); g.wait_for_timeout(9000)
    g.screenshot(path=f'{ra}/dong-{w}.png'); print(w, 'loi', er[:4])
    if quay: g.wait_for_timeout(6000)
    else:
        # độ rõ chữ: ẩn chữ, lấy phần nền sáng nhất (90%) dưới từng dòng chữ
        L = g.evaluate("""()=>{const a=[];const w=document.createTreeWalker(document.body,4);let n;while(n=w.nextNode()){const t=n.data.trim();if(!t)continue;const e=n.parentElement,c=getComputedStyle(e);if(!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();if(b.width<6||b.height<6||b.bottom>innerHeight||b.top<0||b.right>innerWidth||b.left<0)continue;const m=c.color.match(/[\\d.]+/g).map(Number);a.push([t.slice(0,24),b.x,b.y,b.width,b.height,m,parseFloat(c.fontSize)])}return a}""")
        g.add_style_tag(content='*{color:transparent!important;-webkit-text-fill-color:transparent!important}'); g.wait_for_timeout(500)
        import numpy as np
        A = np.asarray(Image.open(io.BytesIO(g.screenshot())).convert('RGB')).astype(float) / 255
        lin = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4) @ [.2126, .7152, .0722]
        K = []
        for t, x, y, ww, hh, m, f in L:
            q = lin(A[int(y * 1.5):int((y + hh) * 1.5), int(x * 1.5):int((x + ww) * 1.5)])
            if not q.size: continue
            c1 = float(lin(np.array(m[:3]) / 255)); d = float(np.percentile(q, 90 if c1 > .4 else 10)); K.append((round((max(c1, d) + .05) / (min(c1, d) + .05), 1), t, f))
        K.sort(); print(w, len(K), 'dong chu, thap nhat', K[:6])
    c.close(); b.close()
