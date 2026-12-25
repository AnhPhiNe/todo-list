"""Chụp ảnh giới thiệu của app: public/screenshots/ (hộp cài trên Android, Chrome) và public/og-image.jpg (ảnh khi dán link).

Chạy: npm run dev rồi `python scripts/gen_store_screenshots.py [địa chỉ]` (mặc định http://localhost:5173).
Cần playwright với Edge, và Pillow. Dùng dữ liệu mẫu, giờ cố định để ảnh ổn định. Chạy lại mỗi khi logo hay giao diện chính đổi.
"""

from __future__ import annotations

import base64
import datetime
import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import Browser, Page, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
PUBLIC = Path(__file__).resolve().parent.parent / "public"
OUT = PUBLIC / "screenshots"
MORNING = datetime.datetime(2026, 12, 7, 9, 40)
DUSK = datetime.datetime(2026, 12, 7, 17, 40)

OG = """<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@500&family=Newsreader:opsz,wght@6..72,400&display=block" rel="stylesheet">
<style>body{margin:0;width:1200px;height:630px;position:relative;color:#fff6e8;font-family:"DM Sans",sans-serif;overflow:hidden}
.n{position:absolute;inset:0;background:url(%s) center/cover}
.t{position:absolute;inset:0;background:linear-gradient(90deg,#120f2ef2 0,#120f2ed0 34%%,#120f2e00 66%%)}
.c{position:absolute;left:72px;top:0;height:100%%;width:600px;display:flex;flex-direction:column;justify-content:center;gap:26px}
.l{display:flex;align-items:center;gap:26px;color:#ffd2a1}.l svg:first-child{width:112px;height:112px}.l svg:last-child{width:214px;height:96px}
p{margin:0;font:400 50px/1.18 Newsreader,serif}small{font-size:27px;line-height:1.4;color:#ffe0bd}</style>
<div class="n"></div><div class="t"></div><div class="c"><div class="l">%s<svg viewBox="8 8 227 102"><g fill="none" stroke="#fff3e0" stroke-width="12.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 77V44C17 19 37 17 44.5 38L53 62C60 82 83 80 83 55V25M109 17V77M109 57C109 35 141 35 141 57V77M165 45V77M189 43V101M189 60C189 37 226 37 226 60C226 83 189 83 189 60"/></g><circle cx="165" cy="20" r="10" fill="currentColor"/><path d="M156 95H174M160.5 104.5H169.5" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg></div>
<p>Việc, lịch và thói quen<br>bên hồ</p><small>Nhắn một câu, Trợ lý lo xếp lịch</small></div>"""


def start(page: Page, when: datetime.datetime) -> None:
    page.set_default_timeout(8000)
    page.clock.install(time=when)
    page.goto(f"{BASE}/hom-nay")
    page.locator("form .cta").first.click()  # bước hỏi tên: để trống
    page.get_by_text("Xem thử dữ liệu mẫu").click()
    # ảnh giới thiệu không cần lời mời, dải hướng dẫn hay thông báo
    page.add_style_tag(content=".hn-inst,.toast,.bd-strip,.rail-install,[class*='bat-dau']{display:none!important}")
    page.wait_for_timeout(3500)


def save(page: Page, name: str) -> None:
    Image.open(io.BytesIO(page.screenshot())).convert("RGB").save(OUT / name, "WEBP", quality=82, method=6)
    print("ghi", name)


def phone(browser: Browser) -> None:
    # 390x844 @3 = 1170x2532, khớp "sizes" trong manifest
    page = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True).new_page()
    start(page, MORNING)
    save(page, "hom-nay-mobile.webp")
    page.locator(".m-tab", has_text="Tất cả").click()
    page.get_by_role("button", name="Trợ lý Nhịp").first.click()
    page.wait_for_timeout(2500)
    save(page, "tro-ly-mobile.webp")


def desktop(browser: Browser) -> None:
    page = browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
    start(page, MORNING)
    save(page, "hom-nay-desktop.webp")


def link_image(browser: Browser) -> None:
    page = browser.new_context(viewport={"width": 1200, "height": 630}).new_page()
    start(page, DUSK)
    page.add_style_tag(content="body *:not(:has(canvas)):not(canvas){visibility:hidden!important}canvas{visibility:visible!important}")
    page.wait_for_timeout(500)
    scene = "data:image/png;base64," + base64.b64encode(page.screenshot()).decode()
    card = browser.new_page(viewport={"width": 1200, "height": 630})
    card.set_content(OG % (scene, (PUBLIC / "brand" / "nhip-mark.svg").read_text(encoding="utf-8")))
    card.evaluate("document.fonts.ready")
    card.wait_for_timeout(400)
    Image.open(io.BytesIO(card.screenshot())).convert("RGB").save(PUBLIC / "og-image.jpg", quality=88, optimize=True)
    print("ghi og-image.jpg", (PUBLIC / "og-image.jpg").stat().st_size // 1024, "KB")


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        phone(browser)
        desktop(browser)
        link_image(browser)
        browser.close()


if __name__ == "__main__":
    main()
