"""S2n: Lịch desktop vừa khung nhìn, 3 ngày + dải tuần, Tháng có bảng việc.
Cần: npx vite --port 5336 --strictPort ; chạy: python scripts/ui-check/s2n.py [--port 5336]"""
import argparse, json
from pathlib import Path
from playwright.sync_api import sync_playwright

INIT = "try{localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-start','off')}catch(e){}"
OUT = Path('scripts/ui-check/out/s2n')
MEASURE = """() => { const p = document.querySelector('.pg-lich'); const de = document.documentElement;
 const cg = document.querySelector('.calGrid'), tr = document.querySelector('.lcTray .card');
 const r = e => e ? (b => [Math.round(b.top), Math.round(b.bottom)])(e.getBoundingClientRect()) : null;
 return { pageScroll: p ? [p.scrollHeight, p.clientHeight] : null, docScroll: [de.scrollHeight, de.clientHeight], hOver: [de.scrollWidth, de.clientWidth], pageH: p ? [p.scrollWidth, p.clientWidth] : null, grid: r(cg), tray: r(tr), vh: innerHeight }; }"""


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--port', default='5336'); a = ap.parse_args()
    base = f'http://127.0.0.1:{a.port}'; OUT.mkdir(parents=True, exist_ok=True); res = {}
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for (w, h) in [(1440, 900), (1536, 740), (1280, 680)]:
            ctx = b.new_context(viewport={'width': w, 'height': h}); ctx.add_init_script(INIT)
            pg = ctx.new_page(); errs = []
            pg.on('console', lambda m: errs.append(m.text[:120]) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
            for v in ['d', 'w', 'm']:
                pg.goto(f'{base}/lich?d=2026-12-16&t=427&reset=1&v={v}', wait_until='load'); pg.wait_for_timeout(1800)
                if v != 'm':
                    pg.locator('.trayTog').click(); pg.wait_for_timeout(300)
                if v == 'm':
                    pg.locator('.mCell:not(.out)').nth(17).click(); pg.wait_for_timeout(300)
                res[f'{w}x{h}-{v}'] = pg.evaluate(MEASURE)
                pg.screenshot(path=str(OUT / f'desk-{v}-{w}x{h}.png'))
            res[f'{w}x{h}-errors'] = errs
            ctx.close()
        for (w, h) in [(390, 844), (320, 640)]:
            ctx = b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True); ctx.add_init_script(INIT)
            pg = ctx.new_page(); errs = []
            pg.on('console', lambda m: errs.append(m.text[:120]) if m.type == 'error' else None)
            pg.goto(f'{base}/lich?d=2026-12-16&t=427&reset=1', wait_until='load'); pg.wait_for_timeout(1800)
            pg.screenshot(path=str(OUT / f'mob-ngay-{w}.png'))
            pg.get_by_role('tab', name='3 ngày').tap(); pg.wait_for_timeout(600)
            res[f'm{w}-3ngay-range'] = pg.locator('.range').inner_text() if pg.locator('.range').is_visible() else '(hidden)'
            pg.screenshot(path=str(OUT / f'mob-3ngay-{w}.png'))
            pg.screenshot(path=str(OUT / f'mob-strip-{w}.png'), clip={'x': 0, 'y': 0, 'width': w, 'height': 260})
            pg.get_by_role('tab', name='Tháng').tap(); pg.wait_for_timeout(600)
            res[f'm{w}-thang'] = pg.evaluate(MEASURE)
            res[f'm{w}-sum-today'] = pg.locator('.mSum').bounding_box()
            pg.screenshot(path=str(OUT / f'mob-thang-{w}.png'))
            pg.locator('.mCell:not(.out)').nth(17).tap(); pg.wait_for_timeout(400)
            pg.screenshot(path=str(OUT / f'mob-thang-sel-{w}.png'))
            res[f'm{w}-thang-sel'] = pg.evaluate(MEASURE)
            r = pg.locator('.mSum').bounding_box(); res[f'm{w}-sum-box'] = r
            res[f'm{w}-errors'] = errs
            ctx.close()
        b.close()
    print(json.dumps(res, ensure_ascii=False, indent=1))


main()
