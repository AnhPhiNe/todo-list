"""Sinh bộ icon Nhịp (bản C1 "mầm trắng": chữ N xanh đậm mọc hai lá trắng trên nền bạc hà) từ SVG gốc.

Chạy từ gốc dự án:  python scripts/gen_brand_icons.py   (cần playwright + chromium, Pillow)
Ra: public/favicon.svg, public/brand/nhip-mark.svg, icon-192/512, icon-maskable-512, apple-touch-icon, badge-96.
Sau đó chạy scripts/gen_pwa_assets.py để dựng lại ảnh khởi động iOS.
"""

from __future__ import annotations

from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

N_PATH = "M26 82 L26 40 L64 78 L64 42"
BG = (
    '<rect width="100" height="100" fill="#22C58B"/>'
    '<circle cx="14" cy="10" r="46" fill="#36D29B"/>'
    '<circle cx="96" cy="100" r="34" fill="#1BB07B"/>'
)
FG = (
    f'<path d="{N_PATH}" transform="translate(2 3)" stroke="#139E6D" stroke-width="12" fill="none" '
    'stroke-linecap="round" stroke-linejoin="round"/>'
    f'<path d="{N_PATH}" stroke="#0F2A3D" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    '<path d="M64 38 C55 38 46 31 45 20 C55 20 63 27 64 38Z" fill="#E6FFF3"/>'
    '<path d="M64 38 C64 25 72 15 86 14 C86 28 77 37 64 38Z" fill="#FFFFFF"/>'
    '<path d="M64 37 L80 20 M63 37 L51 25" stroke="#9BE8C6" stroke-width="1.6" stroke-linecap="round" fill="none"/>'
)
# hình đặc một màu cho huy hiệu thông báo Android (hệ thống chỉ dùng kênh alpha)
FG_MONO = (
    f'<path d="{N_PATH}" stroke="#fff" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    '<path d="M64 38 C55 38 46 31 45 20 C55 20 63 27 64 38Z" fill="#fff"/>'
    '<path d="M64 38 C64 25 72 15 86 14 C86 28 77 37 64 38Z" fill="#fff"/>'
)


def svg(body: str, *, rounded: bool) -> str:
    body = f'<g transform="translate(-3 -1)">{body}</g>'  # cân tâm thị giác (lá kéo hình lệch phải)
    clip = '<clipPath id="r"><rect width="100" height="100" rx="22"/></clipPath>' if rounded else ""
    bg = f'<g clip-path="url(#r)">{BG}</g>' if rounded else BG
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>{clip}</defs>{bg}{body}</svg>\n'


def scaled(body: str, k: float) -> str:
    """Thu phần hình vào giữa (vùng an toàn của icon maskable là hình tròn 80%)."""
    off = 50 * (1 - k)
    return f'<g transform="translate({off} {off}) scale({k})">{body}</g>'


def render(page, markup: str, size: int, out: Path) -> None:
    sized = markup.replace("<svg ", f'<svg width="{size}" height="{size}" ', 1)
    html = f"<html><body style='margin:0;background:transparent'><div style='width:{size}px;height:{size}px'>{sized}</div></body></html>"
    page.set_viewport_size({"width": size, "height": size})
    page.set_content(html)
    page.locator("div").screenshot(path=str(out), omit_background=True)
    print(out.relative_to(ROOT), out.stat().st_size // 1024, "KB")


def main() -> None:
    rounded = svg(FG, rounded=True)
    square = svg(FG, rounded=False)
    (PUBLIC / "favicon.svg").write_text(rounded, encoding="utf-8")
    (PUBLIC / "brand" / "nhip-mark.svg").write_text(rounded, encoding="utf-8")
    mono = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{scaled(FG_MONO, 0.92)}</svg>'
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(device_scale_factor=1)
        render(page, square, 192, PUBLIC / "icon-192.png")
        render(page, square, 512, PUBLIC / "icon-512.png")
        render(page, svg(scaled(FG, 0.78), rounded=False), 512, PUBLIC / "icon-maskable-512.png")
        render(page, square, 180, PUBLIC / "apple-touch-icon.png")
        render(page, rounded, 1024, PUBLIC / "brand" / "nhip-mark-1024.png")
        render(page, mono, 96, PUBLIC / "badge-96.png")
        browser.close()


if __name__ == "__main__":
    main()
