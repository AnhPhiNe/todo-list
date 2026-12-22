"""Sinh bộ logo Nhịp "sóng N": chữ N là một con sóng, mặt trời nằm trong lòng sóng, chân chữ ngả màu dưới mặt hồ.

Chạy từ gốc dự án:  python scripts/gen_brand_icons.py   (cần playwright + Edge hoặc Chrome, Pillow, có mạng để tải chữ Newsreader)
Ra: favicon.svg, brand/nhip-mark.svg, brand/nhip-mark-1024.png, icon-192/512, icon-maskable-512, apple-touch-icon, badge-96,
splash/ (ảnh khởi động iPhone), shortcuts/ (biểu tượng lối tắt).
Đổi hình thì sửa cả src/components/NhipMark.tsx, và tăng ?v=… trong index.html, manifest.webmanifest, sw.js.
"""

from __future__ import annotations

import io
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

N_PATH = "M17 77V44C17 19 37 17 44.5 38L53 62C60 82 83 80 83 55V25"
WATER = "M-62 60q14-6 28 0t28 0t28 0t28 0t28 0t28 0t28 0t28 0V170H-62z"

# (rộng, cao) theo pixel thật; media query tương ứng nằm trong index.html
SPLASH = [(1290, 2796), (1179, 2556), (1284, 2778), (1170, 2532), (1125, 2436), (1242, 2688), (828, 1792), (750, 1334)]

SHORTCUTS = {
    "today": '<circle cx="50" cy="42" r="15" fill="#ffd694"/><path d="M50 17v-5M30 24l-4-4M70 24l4-4M22 43h-6M78 43h6"/><path d="M18 67q8-5 16 0t16 0t16 0t16 0M32 81q6-4 12 0t12 0t12 0"/>',
    "add": '<path d="M50 26v48M26 50h48"/>',
    "focus": '<circle cx="50" cy="54" r="26"/><path d="M42 17h16M50 17v11"/><path d="M50 40v15h11" stroke="#ffd694"/>',
    "cal": '<rect x="22" y="26" width="56" height="52" rx="10"/><path d="M22 43h56M37 18v14M63 18v14"/><circle cx="50" cy="60" r="7" fill="#ffd694" stroke="none"/>',
}


def grad(gid: str, stops: list[tuple[float, str]], y2: float = 100, y1: float = 0) -> str:
    body = "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="0" y1="{y1}" x2="0" y2="{y2}">{body}</linearGradient>'


DEFS = (
    grad("t", [(0, "#2f2869"), (0.34, "#8f4a80"), (0.6, "#f6a878")])
    + grad("n", [(0, "#40388a"), (1, "#171a48")], y1=57)
    + f'<clipPath id="w"><path d="{WATER}"/></clipPath>'
)


def stroke(color: str, width: float = 12.5) -> str:
    return f'<path d="{N_PATH}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


LETTER = (
    '<circle cx="64" cy="32" r="17" fill="#ffd694" opacity=".22"/><circle cx="64" cy="32" r="9.5" fill="#ffd694"/>'
    + stroke("#fff6e8")
    + f'<g clip-path="url(#w)">{stroke("#ffc9a3")}</g>'
)


def mark(*, rounded: bool, pad: float = 0) -> str:
    """Logo đủ nền. `pad` nới nền ra quanh chữ (biểu tượng maskable: chữ phải nằm trong vòng tròn 80%)."""
    size = 100 + 2 * pad
    box = f'x="{-pad}" y="{-pad}" width="{size}" height="{size}"'
    clip = '<clipPath id="r"><rect width="100" height="100" rx="22.5"/></clipPath>' if rounded else ""
    scene = f'<rect {box} fill="url(#t)"/><path d="{WATER}" fill="url(#n)"/>'
    if rounded:
        scene = f'<g clip-path="url(#r)">{scene}</g>'
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {size} {size}">'
        f"<defs>{DEFS}{clip}</defs>{scene}{LETTER}</svg>\n"
    )


# hình đặc một màu cho huy hiệu thông báo Android (hệ thống chỉ dùng kênh alpha)
BADGE = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 5 92 92"><circle cx="64" cy="32" r="9.5" fill="#fff"/>{stroke("#fff", 13)}</svg>'


def shortcut(kind: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22.5" fill="#1c2350"/>'
        f'<g fill="none" stroke="#fff3e0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">{SHORTCUTS[kind]}</g></svg>'
    )


def splash_html(w: int, h: int) -> str:
    """Cả màn hình là hoàng hôn trên hồ, chữ N đứng giữa: khớp biểu tượng vừa chạm."""
    unit = 200  # bề ngang màn hình bằng 200 đơn vị vẽ, chữ N chiếm một nửa
    tall = unit * h / w
    top = 46 - tall * 0.44  # chữ N hơi cao hơn giữa màn hình
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="-50 {top} {unit} {tall}"><defs>'
        + grad("t", [(0, "#1a1a4b"), (0.45, "#4a3478"), (0.8, "#a9557f"), (1, "#f6a878")], y1=top, y2=60)
        + grad("n", [(0, "#40388a"), (0.4, "#1f2156"), (1, "#10133a")], y1=57, y2=top + tall)
        + f'<clipPath id="w"><path d="{WATER}"/></clipPath></defs>'
        + f'<rect x="-50" y="{top}" width="{unit}" height="{tall}" fill="url(#t)"/>'
        + f'<rect x="-50" y="80" width="{unit}" height="{tall}" fill="url(#n)"/><path d="{WATER.replace("170", "81")}" fill="url(#n)"/>'
        + LETTER
        + '<text x="50" y="121" text-anchor="middle" font-family="Newsreader, Georgia, serif" font-size="27" fill="#fff6e8">Nhịp</text></svg>'
    )
    font = '<link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400&display=block" rel="stylesheet">'
    return f'{font}<body style="margin:0"><div style="width:{w}px;height:{h}px">{svg}</div>'


def main() -> None:
    rounded, square = mark(rounded=True), mark(rounded=False)
    (PUBLIC / "favicon.svg").write_text(rounded, encoding="utf-8")
    (PUBLIC / "brand" / "nhip-mark.svg").write_text(rounded, encoding="utf-8")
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
        icon(mark(rounded=False, pad=15), 512, "icon-maskable-512.png")
        icon(square, 180, "apple-touch-icon.png")
        icon(rounded, 1024, "brand/nhip-mark-1024.png")
        icon(BADGE, 96, "badge-96.png")
        for kind in SHORTCUTS:
            icon(shortcut(kind), 96, f"shortcuts/{kind}-96.png")
        for w, h in SPLASH:
            save(splash_html(w, h), w, h, f"splash/splash-{w}x{h}.png")
        browser.close()


if __name__ == "__main__":
    main()
