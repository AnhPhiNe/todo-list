"""Sinh bộ logo Nhịp (duyệt 28/12/2026): vịt con nhìn thẳng trên hồ hoàng hôn, hình vẽ ở logo_vit.py. Dùng quanh năm, dịp lễ không đổi.

Chạy từ gốc dự án:  python scripts/gen_brand_icons.py   (cần playwright + Edge hoặc Chrome, Pillow)
Ra: favicon.svg, brand/nhip-mark.svg, brand/nhip-mark-1024.png, icon-192/512, icon-maskable-512, apple-touch-icon, badge-96,
splash/ (ảnh khởi động iPhone), shortcuts/ (biểu tượng lối tắt).
Đổi hình thì tăng ?v=… trong index.html, manifest.webmanifest, sw.js.
"""

from __future__ import annotations

import io
from pathlib import Path

from logo_vit import BUOI, MOT_MAU, vit
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

# (rộng, cao) theo pixel thật; media query tương ứng nằm trong index.html
SPLASH = [(1290, 2796), (1179, 2556), (1284, 2778), (1170, 2532), (1125, 2436), (1242, 2688), (828, 1792), (750, 1334)]

SHORTCUTS = {
    "today": '<circle cx="50" cy="42" r="15" fill="#ffd694"/><path d="M50 17v-5M30 24l-4-4M70 24l4-4M22 43h-6M78 43h6"/><path d="M18 67q8-5 16 0t16 0t16 0t16 0M32 81q6-4 12 0t12 0t12 0"/>',
    "add": '<path d="M50 26v48M26 50h48"/>',
    "focus": '<circle cx="50" cy="54" r="26"/><path d="M42 17h16M50 17v11"/><path d="M50 40v15h11" stroke="#ffd694"/>',
    "cal": '<rect x="22" y="26" width="56" height="52" rx="10"/><path d="M22 43h56M37 18v14M63 18v14"/><circle cx="50" cy="60" r="7" fill="#ffd694" stroke="none"/>',
}


BADGE = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 34 432 432">{MOT_MAU}</svg>'


def shortcut(kind: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22.5" fill="#1c2350"/>'
        f'<g fill="none" stroke="#fff3e0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">{SHORTCUTS[kind]}</g></svg>'
    )


def splash(w: int, h: int, name: str) -> None:
    """Ảnh khởi động iPhone: nền trời trơn, không logo, để vào thẳng cảnh mặt trời hoặc trăng. Cùng màu với màn khởi động Android."""
    Image.new("RGB", (w, h), "#101A38").save(PUBLIC / name, optimize=True)


def main() -> None:
    rounded, square = vit(), vit(bo=False)
    (PUBLIC / "favicon.svg").write_text(vit(nho=True), encoding="utf-8")
    (PUBLIC / "brand" / "nhip-mark.svg").write_text(rounded, encoding="utf-8")
    (PUBLIC / "logo").mkdir(exist_ok=True)
    for buoi in BUOI:  # logo trong app và trên tab trình duyệt hiện rất nhỏ nên dùng bản giản lược
        (PUBLIC / "logo" / f"{buoi}.svg").write_text(vit(nho=True, buoi=buoi), encoding="utf-8")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        page = browser.new_page(device_scale_factor=1)

        def save(html: str, w: int, h: int, out: str, colors: int = 0) -> None:
            page.set_viewport_size({"width": w, "height": h})
            page.set_content(html, wait_until="load")
            page.evaluate("document.fonts.ready")
            img = Image.open(io.BytesIO(page.locator("div").first.screenshot(omit_background=True)))
            if colors:
                img = img.convert("RGB").quantize(colors, dither=Image.Dither.FLOYDSTEINBERG)
            path = PUBLIC / out
            img.save(path, optimize=True)
            print(out, path.stat().st_size // 1024, "KB")

        def icon(markup: str, size: int, out: str) -> None:
            body = markup.replace("<svg ", f'<svg width="{size}" height="{size}" style="display:block" ', 1)
            save(f'<body style="margin:0;background:transparent"><div style="width:{size}px;height:{size}px">{body}</div>', size, size, out)

        icon(square, 192, "icon-192.png")
        icon(square, 512, "icon-512.png")
        icon(vit(bo=False, pad=64), 512, "icon-maskable-512.png")
        icon(square, 180, "apple-touch-icon.png")
        icon(rounded, 1024, "brand/nhip-mark-1024.png")
        icon(BADGE, 96, "badge-96.png")
        for kind in SHORTCUTS:
            icon(shortcut(kind), 96, f"shortcuts/{kind}-96.png")
        for w, h in SPLASH:
            splash(w, h, f"splash/splash-{w}x{h}.png")
        browser.close()


if __name__ == "__main__":
    main()
