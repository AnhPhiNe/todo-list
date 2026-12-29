"""Chụp các trang ở cảnh mùa đông. python -X utf8 cac_trang.py <rộng> <cao> <thư mục ảnh> (cần vite cổng 5341)"""
import sys
from playwright.sync_api import sync_playwright
from chung import CSS, gan
w, h, ra = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; mb = w < 900
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=d3d11', '--mute-audio'])
    c = b.new_context(viewport={'width': w, 'height': h}, has_touch=mb, is_mobile=mb, device_scale_factor=1.25)
    c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1');window.__xong=2")
    g = c.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); g.on('console', lambda m: er.append(m.text[:300]) if m.type == 'error' else None); gan(g)
    for t in sys.argv[4:] or ['lich', 'hop-viec', 'tro-ly', 'nhin-lai', 'phong']:
        g.goto(f'http://127.0.0.1:5341/{t}?canh=rain&t=870' + ('&phongthu=1' if t == 'phong' else '')); g.add_style_tag(content=CSS); g.wait_for_timeout(9000 if t == 'phong' else 3800)
        g.screenshot(path=f'{ra}/t-{t}-{w}.png'); print(w, t, g.url[-40:], er[:3]); er.clear()
        if t == 'phong':
            g.get_by_role('button', name='Ra ngoài').first.click(); g.wait_for_timeout(3500); print(g.url[-30:], [x.strip()[:30] for x in g.locator('button').all_inner_texts() if x.strip()][:14])
            g.screenshot(path=f'{ra}/t-ngoai-{w}.png')
            q = g.get_by_text('bàn mình', exact=False)
            if q.count(): q.first.click(); g.wait_for_timeout(6000); g.screenshot(path=f'{ra}/t-ban-{w}.png'); print('ban', er[:3])
    b.close()
