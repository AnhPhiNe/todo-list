"""Mẫu cảnh mùa đông: chạy app thật với cảnh "rain", tráo tranh, cành hoa và hạt mưa thành tuyết ngay trên đường tải.
Không sửa mã app. Cần: npx vite --port 5341 --strictPort --host 127.0.0.1
python -X utf8 mau.py <rộng> <cao> <thư mục ảnh> [quay]"""
import io, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright
O = os.path.dirname(os.path.abspath(__file__)); w, h, ra = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; quay = len(sys.argv) > 4
from chung import CSS, gan
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=d3d11']); mb = w < 900
    c = b.new_context(viewport={'width': w, 'height': h}, has_touch=mb, is_mobile=mb, device_scale_factor=1.5 if not quay else 1, **({'record_video_dir': ra, 'record_video_size': {'width': w, 'height': h}} if quay else {}))
    c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1')")
    g = c.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:200])); g.on('console', lambda m: er.append(m.text[:160]) if m.type == 'error' else None)
    gan(g); g.add_init_script(f'window.__xong={os.environ.get("XONG","2")}')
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
