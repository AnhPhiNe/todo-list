"""Sáu nấc người tuyết, cắt từ trang Hôm nay chạy thật. python -X utf8 nguoi_tuyet.py <tệp ảnh>"""
import io, sys
from PIL import Image
from playwright.sync_api import sync_playwright
from chung import CSS, gan
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=d3d11']); c = b.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=2)
    c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1')")
    g = c.new_page(); gan(g); g.goto('http://127.0.0.1:5341/hom-nay?canh=rain&t=870'); g.add_style_tag(content=CSS); g.wait_for_timeout(8500); o = Image.new('RGB', (6 * 400 + 50, 420), '#141a38')
    for n in range(1, 7):
        g.evaluate(f'window.__xong={n}'); g.wait_for_timeout(350)
        o.paste(Image.open(io.BytesIO(g.screenshot(clip={'x': 900, 'y': 370, 'width': 190, 'height': 200}))).convert('RGB').resize((399, 420)), ((n - 1) * 410, 0))
    o.save(sys.argv[1], quality=90); b.close()
