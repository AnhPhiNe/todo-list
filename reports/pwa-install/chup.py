"""Chụp màn hình lời mời cài Nhịp (PWA). Chạy: python reports/pwa-install/chup.py http://localhost:5173 reports/pwa-install"""
import os
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)

IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
THREADS = IPHONE + ' Barcelona 330.0.0'
DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
# bỏ qua màn chào, giả như đã mở Nhịp từ hôm trước (khoảnh khắc tích cực)
INIT = "localStorage.setItem('nhip-welcomed','1'); if(!localStorage.getItem('nhip.install.firstSeen')) localStorage.setItem('nhip.install.firstSeen','2026-01-01');"
FAKE_PROMPT = """() => { const e = new Event('beforeinstallprompt'); e.prompt = () => Promise.resolve(); e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); }"""


def context(browser, ua, mobile=True, w=390, h=844, motion='no-preference'):
    c = browser.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile, user_agent=ua,
                            device_scale_factor=2, reduced_motion=motion, locale='vi-VN')
    c.add_init_script(INIT)
    return c


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')

    c = context(b, IPHONE)
    pg = c.new_page()
    pg.goto(BASE + '/hom-nay')
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{OUT}/01-ios-the-moi.png')
    pg.get_by_role('button', name='Xem cách thêm').click()
    pg.wait_for_timeout(700)
    pg.screenshot(path=f'{OUT}/02-ios-bang-huong-dan.png')
    c.close()

    c = context(b, ANDROID)
    pg = c.new_page()
    pg.goto(BASE + '/hom-nay')
    pg.wait_for_timeout(1200)
    pg.evaluate(FAKE_PROMPT)
    pg.wait_for_timeout(600)
    pg.screenshot(path=f'{OUT}/03-android-the-cai.png')
    c.close()

    c = context(b, THREADS)
    pg = c.new_page()
    pg.goto(BASE + '/hom-nay')
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{OUT}/04-threads-nhac-mo-safari.png')
    c.close()

    c = context(b, IPHONE)
    pg = c.new_page()
    pg.goto(BASE + '/hom-nay')
    pg.wait_for_timeout(1200)
    pg.get_by_role('button', name='Để sau').click()
    pg.get_by_role('button', name='Menu').click()
    pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Cài đặt').click()
    pg.wait_for_timeout(700)
    pg.get_by_role('button', name='Thông báo').first.click()
    pg.wait_for_timeout(400)
    btn = pg.get_by_role('button', name='Xem cách thêm vào Màn hình chính')
    btn.scroll_into_view_if_needed()
    pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/05-cai-dat-nut-huong-dan.png')
    btn.click()
    pg.wait_for_timeout(700)
    pg.screenshot(path=f'{OUT}/06-cai-dat-bang-huong-dan.png')
    c.close()

    c = context(b, DESKTOP, mobile=False, w=1366, h=820)
    pg = c.new_page()
    pg.goto(BASE + '/hom-nay')
    pg.wait_for_timeout(1500)
    pg.evaluate(FAKE_PROMPT)
    pg.wait_for_timeout(600)
    pg.screenshot(path=f'{OUT}/07-may-tinh-thanh-ben.png')
    c.close()

    b.close()
print('xong')
