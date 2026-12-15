"""Chụp dòng Bắt đầu và bảng 4 bước (đợt S2d). Cần: npx vite --port 5311 --strictPort"""
from playwright.sync_api import sync_playwright
SEED = """() => { const k = Object.keys(localStorage).find(x => x.startsWith('nhip-v2')); const j = JSON.parse(localStorage.getItem(k)); const d = j.state.data; d.tasks = [{id:'z1',title:'Việc thử',labelId:'hoc',duration:30,status:'inbox',createdAt:'2026-12-13'}]; localStorage.setItem(k, JSON.stringify(j)); }"""
with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge'); errs = []
    for w, h in [(1440, 900), (390, 844), (320, 640)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}); ctx.add_init_script("localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-start','on')")
        pg = ctx.new_page(); pg.on('console', lambda m: errs.append(f'{w} {m.text[:150]}') if m.type == 'error' and 'font' not in m.text.lower() else None)
        pg.goto('http://localhost:5311/hom-nay?d=2026-12-13&t=1065&reset=1&canh=sunset'); pg.wait_for_timeout(1200)
        pg.evaluate(SEED)
        pg.goto('http://localhost:5311/hom-nay?d=2026-12-13&t=1065&canh=sunset'); pg.wait_for_timeout(1500)
        pg.screenshot(path=f'scripts/ui-check/out/s2d/bd-dong-{w}.png')
        print(w, pg.evaluate("[...document.querySelectorAll('.bdLine button')].map(e=>{const r=e.getBoundingClientRect();return [e.className,Math.round(r.width),Math.round(r.height)]})"))
        pg.locator('.bdOpen').click(); pg.wait_for_timeout(700)
        pg.screenshot(path=f'scripts/ui-check/out/s2d/bd-bang-{w}.png')
        ctx.close()
    print(errs)
