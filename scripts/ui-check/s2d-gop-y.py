"""Chụp thanh bên mới và nút khóa (đợt S2d). Cần: npx vite --port 5311 --strictPort"""
import re, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT = Path('scripts/ui-check/out/s2d'); OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://localhost:5311'
FLAGS = "localStorage.setItem('nhip-welcomed','1');localStorage.setItem('nhip-agent-consent','1');localStorage.setItem('nhip-nudge-off','x');localStorage.setItem('nhip-start','off')"
errs = []
def url(path, t=1065, canh=None, extra=''):
    return f"{BASE}{path}?d=2026-12-13&t={t}&reset=1" + (f'&canh={canh}' if canh else '') + extra
with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge')
    for w, h in [(1440, 900), (1024, 768)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}); ctx.add_init_script(f"try{{{FLAGS}}}catch(e){{}}")
        pg = ctx.new_page()
        pg.on('console', lambda m: errs.append(f'{w} {m.text[:160]}') if m.type == 'error' and 'font' not in m.text.lower() and 'favicon' not in m.text else None)
        pg.on('pageerror', lambda e: errs.append(f'{w} pageerror {e}'))
        for name, path, t, canh in [('today', '/hom-nay', 1065, 'sunset'), ('hop-viec', '/hop-viec', 1065, 'sunset'), ('lich', '/lich', 1065, 'sunset'), ('today-day', '/hom-nay', 600, 'day'), ('today-night', '/hom-nay', 1230, 'night')]:
            pg.goto(url(path, t, canh), wait_until='load'); pg.wait_for_timeout(1500)
            pg.screenshot(path=str(OUT / f'{name}-{w}.png'))
        # thu gọn
        pg.goto(url('/hom-nay', 1065, 'sunset'), wait_until='load'); pg.wait_for_timeout(800)
        pg.get_by_label('Thu gọn thanh bên').click(); pg.wait_for_timeout(600)
        pg.screenshot(path=str(OUT / f'gon-{w}.png'))
        if w == 1440:
            pg.goto(url('/hop-viec', 1065, 'sunset'), wait_until='load'); pg.wait_for_timeout(800)
            pg.keyboard.press('Escape')
            btn = pg.get_by_role('button', name=re.compile('nhãn', re.I))
            print('nut nhan:', btn.count())
            pg.goto(url('/lich', 1065, 'sunset'), wait_until='load'); pg.wait_for_timeout(1200)
        ctx.close()
    b.close()
print('\n'.join(errs) or 'không lỗi console')
