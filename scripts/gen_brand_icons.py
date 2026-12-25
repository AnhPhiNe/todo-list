"""Sinh bộ logo Nhịp (duyệt 25/12/2026): vịt con trước mặt trời, nổi trên con sóng.

Chạy từ gốc dự án:  python scripts/gen_brand_icons.py   (cần playwright + Edge hoặc Chrome, Pillow)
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

# hình vẽ trong hệ 512×512; mép nước kéo dài hai bên để nới nền ra vẫn liền
SONG = "M-384 380C-344 352 -300 352 -256 380S-168 408 -128 380S-40 352 0 380S88 408 128 380S216 352 256 380S344 408 384 380S472 352 512 380S600 408 640 380S728 352 768 380S856 408 896 380"
VIT = '''<path fill="#fff6d8" d="M96 246C120 274 152 288 190 284C214 281 232 274 240 262C226 244 220 226 222 204C226 156 264 126 310 126C360 126 396 162 394 210C393 238 380 260 368 276C382 296 388 318 386 342C382 390 334 424 246 424C152 424 74 346 96 246Z"/><path d="M384 200C404 188 432 192 451 208C459 215 456 227 445 230C424 237 402 238 384 233C391 222 391 211 384 200Z" fill="#ff8a3c"/><ellipse cx="346" cy="240" rx="19" ry="12" fill="#ffab8a" opacity=".75"/><circle cx="345" cy="197" r="14.5" fill="#17305c"/><circle cx="350" cy="192" r="4.6" fill="#fff"/><path d="M166 336C186 308 216 308 233 333S278 354 298 322" fill="none" stroke="#ffbd6e" stroke-width="18" stroke-linecap="round"/>'''

# (rộng, cao) theo pixel thật; media query tương ứng nằm trong index.html
SPLASH = [(1290, 2796), (1179, 2556), (1284, 2778), (1170, 2532), (1125, 2436), (1242, 2688), (828, 1792), (750, 1334)]

SHORTCUTS = {
    "today": '<circle cx="50" cy="42" r="15" fill="#ffd694"/><path d="M50 17v-5M30 24l-4-4M70 24l4-4M22 43h-6M78 43h6"/><path d="M18 67q8-5 16 0t16 0t16 0t16 0M32 81q6-4 12 0t12 0t12 0"/>',
    "add": '<path d="M50 26v48M26 50h48"/>',
    "focus": '<circle cx="50" cy="54" r="26"/><path d="M42 17h16M50 17v11"/><path d="M50 40v15h11" stroke="#ffd694"/>',
    "cal": '<rect x="22" y="26" width="56" height="52" rx="10"/><path d="M22 43h56M37 18v14M63 18v14"/><circle cx="50" cy="60" r="7" fill="#ffd694" stroke="none"/>',
}


def grad(gid: str, stops: list[tuple[float, str]]) -> str:
    body = "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return f'<linearGradient id="{gid}" x2="0" y2="1">{body}</linearGradient>'


DEFS = grad("t", [(0, "#2a63ad"), (0.72, "#6fb1df")]) + grad("m", [(0, "#ffcf7a"), (1, "#ff9d4c")]) + grad("n", [(0, "#2b78b8"), (1, "#123a74")])
TROI = '<circle cx="250" cy="238" r="168" fill="url(#m)"/>'
CON_VIT = f'<g transform="translate(-14 6) scale(.98)">{VIT}</g>'


def nuoc(day: float) -> str:
    """Mặt nước từ mép sóng xuống tới `day`, kèm hai vạch bóng nắng."""
    return (
        f'<path d="{SONG}V{day}H-384Z" fill="url(#n)"/><path d="{SONG}" fill="none" stroke="#fff4dc" stroke-width="17"/>'
        '<g stroke="#ffcf94" stroke-width="15" stroke-linecap="round"><path d="M204 436H300"/><path d="M228 470H276" opacity=".6"/></g>'
    )


def mark(*, rounded: bool, pad: float = 0) -> str:
    """Logo đủ nền. `pad` nới nền ra quanh hình (biểu tượng maskable: vịt phải nằm trong vòng tròn 80%)."""
    size = 512 + 2 * pad
    clip = '<clipPath id="r"><rect width="512" height="512" rx="115"/></clipPath>' if rounded else ""
    scene = f'<rect x="{-pad}" y="{-pad}" width="{size}" height="{size}" fill="url(#t)"/>{TROI}{CON_VIT}{nuoc(512 + pad)}'
    if rounded:
        scene = f'<g clip-path="url(#r)">{scene}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {size} {size}"><defs>{DEFS}{clip}</defs>{scene}</svg>\n'


# hình đặc một màu cho huy hiệu thông báo Android (hệ thống chỉ dùng kênh alpha): dáng vịt khoét mắt, một nét sóng bên dưới
MOT_MAU = (
    '<mask id="k"><path d="M0 0H512V512H0Z" fill="#fff"/><circle cx="345" cy="197" r="19" fill="#000"/>'
    '<path d="M160 330C182 300 214 300 233 328S282 350 304 316" fill="none" stroke="#000" stroke-width="24" stroke-linecap="round"/></mask>'
    '<g mask="url(#k)" fill="#fff"><path d="M96 246C120 274 152 288 190 284C214 281 232 274 240 262C226 244 220 226 222 204C226 156 264 126 310 126C360 126 396 162 394 210C393 238 380 260 368 276C382 296 388 318 386 342C382 390 334 424 246 424C152 424 74 346 96 246Z"/>'
    '<path d="M396 196C414 188 436 194 451 208C459 215 456 227 445 230C428 236 412 238 398 236Z"/></g>'
)
BADGE = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="62 66 408 408">{MOT_MAU}</svg>'


# logo trong app và trên tab trình duyệt, đổi theo buổi: trời, mặt trời (tối là mặt trăng), nước
BUOI = {
    "ngay": (("#2a63ad", "#6fb1df"), ("#ffcf7a", "#ff9d4c"), ("#2b78b8", "#123a74")),
    "chieu": (("#3a2058", "#e2705c"), ("#ffc65c", "#ff7f3f"), ("#7a3a68", "#2a1440")),
    "toi": (("#0d1440", "#3b3f8f"), ("#b9c3ff", "#7f8ae0"), ("#27327a", "#0b1238")),
}
# mũ: đầu vịt là hình tròn bán kính 100, tâm (0, 0); khớp veMu trong public/mo-canh.js
MU = {
    "noel": '<path d="M-84 -46C-92 -84 -112 -112 -152 -114C-134 -186 -62 -226 0 -204C46 -186 64 -132 62 -84Q-30 -118 -84 -46Z" fill="#dc3b3c"/>'
    '<path d="M-104 -106C-72 -128 -44 -132 -16 -124M-30 -172C-6 -170 14 -158 26 -140" fill="none" stroke="#8f1d28" stroke-opacity=".5" stroke-width="7" stroke-linecap="round"/>'
    '<circle cx="-156" cy="-110" r="28" fill="#fff"/><path d="M-86 -38Q-44 -116 64 -80" fill="none" stroke="#fffdf8" stroke-width="36" stroke-linecap="round"/>',
    "nammoi": '<clipPath id="u"><path d="M-62 -78Q-8 -112 50 -88L-20 -236Z"/></clipPath><path d="M-62 -78Q-8 -112 50 -88L-20 -236Z" fill="#f77d5c" stroke="#f77d5c" stroke-width="6" stroke-linejoin="round"/>'
    '<path clip-path="url(#u)" d="M-50 -108Q-4 -138 42 -110M-39 -147Q-6 -166 25 -147M-29 -184Q-14 -194 6 -185" fill="none" stroke="#fff3e0" stroke-width="13"/>'
    + "".join(f'<ellipse cx="17" rx="16" ry="8" fill="#ffd98a" transform="translate(-20 -238) rotate({i * 45})"/>' for i in range(8))
    + '<path d="M-64 -74Q-8 -110 52 -84" fill="none" stroke="#ffd98a" stroke-width="16" stroke-linecap="round"/>',
}
TROI_LE = {
    "noel": "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff"/>' for x, y, r in ((70, 92, 9), (132, 48, 7), (440, 120, 9), (392, 56, 7), (60, 232, 7), (452, 268, 7))),
    "nammoi": "".join(
        f'<g transform="translate({x} {y}) scale({s})" stroke="{m}" stroke-width="11" stroke-linecap="round">' + "".join(f'<path d="M22 0H50" transform="rotate({i * 45 + 22})"/>' for i in range(8)) + "</g>"
        for x, y, m, s in ((92, 104, "#ffb08f", 1), (430, 92, "#ffc0cf", 1.1))
    ),
}


def logo_app(buoi: str, le: str) -> str:
    t, m, n = BUOI[buoi]
    defs = grad("t", [(0, t[0]), (0.72, t[1])]) + grad("m", [(0, m[0]), (1, m[1])]) + grad("n", [(0, n[0]), (1, n[1])])
    # dịp lễ thì vịt nhỏ lại và thấp xuống một chút để còn chỗ cho mũ
    vit = f'<g transform="translate(6 48) scale(.9)">{VIT}<g transform="translate(308 212) scale(.86)">{MU[le]}</g></g>' if le else CON_VIT
    troi = TROI.replace('cy="238"', 'cy="252"') if le else TROI
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>{defs}<clipPath id="r"><rect width="512" height="512" rx="115"/></clipPath></defs>'
        f'<g clip-path="url(#r)"><rect width="512" height="512" fill="url(#t)"/>{TROI_LE.get(le, "")}{troi}{vit}{nuoc(512)}</g></svg>\n'
    )


def shortcut(kind: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22.5" fill="#1c2350"/>'
        f'<g fill="none" stroke="#fff3e0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">{SHORTCUTS[kind]}</g></svg>'
    )


def splash(w: int, h: int, name: str) -> None:
    """Ảnh khởi động iPhone: nền trời trơn, không logo, để vào thẳng cảnh mặt trời hoặc trăng. Cùng màu với màn khởi động Android."""
    Image.new("RGB", (w, h), "#101A38").save(PUBLIC / name, optimize=True)


def main() -> None:
    rounded, square = mark(rounded=True), mark(rounded=False)
    (PUBLIC / "favicon.svg").write_text(rounded, encoding="utf-8")
    (PUBLIC / "brand" / "nhip-mark.svg").write_text(rounded, encoding="utf-8")
    (PUBLIC / "logo").mkdir(exist_ok=True)
    for buoi in BUOI:
        for le in ("", *MU):
            (PUBLIC / "logo" / f"{buoi}{'-' + le if le else ''}.svg").write_text(logo_app(buoi, le), encoding="utf-8")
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
        icon(mark(rounded=False, pad=64), 512, "icon-maskable-512.png")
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
