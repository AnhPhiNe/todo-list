"""Chup mockup + app Hom nay cho dot S1b. Dung: python scripts/ui-check/s1b-moc.py"""
import sys
from playwright.sync_api import sync_playwright
OUT='scripts/ui-check/out/s1b/'
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge')
    for (w,h) in [(1440,900),(390,844),(320,640)]:
        ctx=b.new_context(viewport={'width':w,'height':h})
        pg=ctx.new_page()
        pg.goto('http://localhost:5180/ben-ho-chieu/ngay/khung.html#usual'); pg.wait_for_timeout(1500)
        pg.screenshot(path=f'{OUT}moc-usual-{w}.png')
        pg.evaluate("habitList()"); pg.wait_for_timeout(500)
        pg.screenshot(path=f'{OUT}moc-habit-{w}.png')
        pg.goto('http://localhost:5180/ben-ho-chieu/ngay/khung.html#khuya'); pg.wait_for_timeout(1500)
        pg.screenshot(path=f'{OUT}moc-khuya-{w}.png')
        pg.evaluate("account()"); pg.wait_for_timeout(500)
        pg.screenshot(path=f'{OUT}moc-account-{w}.png')
        pg.goto('http://localhost:5180/ben-ho-chieu/ngay/khung.html?bd=1&nhap=1'); pg.wait_for_timeout(1500)
        pg.screenshot(path=f'{OUT}moc-nhap-{w}.png')
        ctx.close()
    b.close()
