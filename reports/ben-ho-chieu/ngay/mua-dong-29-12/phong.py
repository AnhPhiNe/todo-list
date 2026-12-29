"""Chụp Tập trung, phòng học và bàn mình ở cảnh mùa đông. python -X utf8 phong.py <rộng> <cao> <thư mục ảnh>"""
import sys
from playwright.sync_api import sync_playwright
from chung import CSS, gan
w, h, ra = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; mb = w < 900
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-angle=d3d11', '--mute-audio'])
    c = b.new_context(viewport={'width': w, 'height': h}, has_touch=mb, is_mobile=mb, device_scale_factor=1.25)
    c.add_init_script("for(const k of ['nhip-welcomed','nhip-install-dismissed','nhip-nhac-hoi'])localStorage.setItem(k,'1');window.__xong=2")
    g = c.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); g.on('console', lambda m: er.append(m.text[:300]) if m.type == 'error' else None); gan(g)
    B = 'http://127.0.0.1:5341'; g.goto(B + '/tap-trung?canh=rain&t=870'); g.add_style_tag(content=CSS); g.wait_for_timeout(4000); g.screenshot(path=f'{ra}/t-tap-trung-{w}.png')
    g.goto(B + '/phong?canh=rain&t=870&phongthu=1'); g.add_style_tag(content=CSS); g.wait_for_timeout(3000)
    g.evaluate("import('/src/store/store.ts').then(m=>m.useStore.getState().change('x',d=>({...d,settings:{...d.settings,canh:'rain'}})))")
    g.get_by_role('button', name='Vào học').first.click(); g.wait_for_timeout(7000)
    N = lambda: [x.strip()[:26] for x in g.locator('button').all_inner_texts() if x.strip()][:18]
    print(g.url[-40:], N(), er[:3]); g.screenshot(path=f'{ra}/t-trong-{w}.png')
    g.get_by_role('button', name='Bắt đầu').first.click(); g.wait_for_timeout(3500)
    q = g.get_by_text('Về bàn mình')
    if q.count(): q.first.click()
    g.wait_for_timeout(6000); print(N(), er[:3]); g.screenshot(path=f'{ra}/t-ban-{w}.png'); b.close()
