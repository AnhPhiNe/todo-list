"""Sinh ảnh khởi động iOS (public/splash/) và icon lối tắt 96x96 (public/shortcuts/).

Chạy từ gốc dự án:  python scripts/gen_pwa_assets.py
Cần Pillow. Ảnh splash: nền #0B1427, mầm cây từ public/icon-512.png ở giữa, chữ "Nhịp" nhỏ phía dưới.
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
BG = (11, 20, 39)  # #0B1427

# (rộng, cao, DPR) theo pixel thật; media query dùng rộng/DPR, cao/DPR
SPLASH = [
    (1290, 2796, 3),  # 14/15/16 Pro Max... (430x932)
    (1179, 2556, 3),  # 14/15/16 Pro (393x852)
    (1284, 2778, 3),  # 12/13/14 Pro Max, 14 Plus (428x926)
    (1170, 2532, 3),  # 12/13/14, 12 Pro (390x844)
    (1125, 2436, 3),  # X, XS, 11 Pro (375x812)
    (1242, 2688, 3),  # XS Max (414x896 @3)
    (828, 1792, 2),   # XR, 11 (414x896 @2)
    (750, 1334, 2),   # 8, SE (375x667)
]

FONT_CANDIDATES = [
    "C:/Windows/Fonts/segoeuib.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
]


def font(size: int) -> ImageFont.FreeTypeFont:
    for p in FONT_CANDIDATES:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def feathered_icon(size: int) -> Image.Image:
    """Icon 512 thu về `size`, viền mờ dần hình tròn để hòa vào nền splash."""
    icon = Image.open(PUBLIC / "icon-512.png").convert("RGBA").resize((size, size), Image.LANCZOS)
    # mặt nạ tròn mờ dần: giữ nguyên 70% bán kính trong, tắt hẳn ở 98%
    mask = Image.new("L", (size, size), 0)
    px = mask.load()
    c = (size - 1) / 2
    for yy in range(size):
        for xx in range(size):
            r = math.hypot(xx - c, yy - c) / (size / 2)
            t = min(1.0, max(0.0, (0.98 - r) / 0.28))
            px[xx, yy] = int(255 * t * t * (3 - 2 * t))
    icon.putalpha(mask)
    return icon


def make_splash(w: int, h: int) -> Image.Image:
    img = Image.new("RGB", (w, h), BG)
    s = int(min(w, h * 0.5) * 0.42)
    icon = feathered_icon(s)
    x = (w - s) // 2
    y = int(h * 0.5 - s * 0.62)
    img.paste(icon, (x, y), icon)
    d = ImageDraw.Draw(img)
    f = font(max(24, int(s * 0.17)))
    text = "Nhịp"
    bbox = d.textbbox((0, 0), text, font=f)
    tw = bbox[2] - bbox[0]
    d.text(((w - tw) / 2 - bbox[0], y + s + int(s * 0.04)), text, font=f, fill=(150, 170, 205))
    return img


def save_png(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)


# ---- icon lối tắt ----
def shortcut_icon(kind: str) -> Image.Image:
    S = 96 * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bg = Image.new("RGBA", (S, S), BG + (255,))
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((S * 0.15, S * 0.1, S * 0.85, S * 0.8), fill=(46, 94, 130, 150))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.18))
    bg.alpha_composite(glow)
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, S - 1, S - 1), radius=int(S * 0.22), fill=255)
    img.paste(bg, (0, 0), m)
    d = ImageDraw.Draw(img)
    green, gold = (110, 224, 170, 255), (255, 210, 122, 255)
    c = S / 2
    if kind == "today":  # mặt trời trên mầm cây nhỏ
        d.ellipse((c - 70, c - 150, c + 70, c - 10), fill=gold)
        d.rounded_rectangle((c - 14, c + 20, c + 14, c + 150), radius=14, fill=green)
        d.ellipse((c - 130, c - 10, c - 8, c + 60), fill=green)
        d.ellipse((c + 8, c - 30, c + 130, c + 50), fill=green)
    elif kind == "add":  # dấu cộng
        d.rounded_rectangle((c - 90, c - 16, c + 90, c + 16), radius=16, fill=green)
        d.rounded_rectangle((c - 16, c - 90, c + 16, c + 90), radius=16, fill=green)
    elif kind == "focus":  # đồng hồ hẹn giờ
        d.ellipse((c - 105, c - 90, c + 105, c + 120), outline=green, width=26)
        d.rounded_rectangle((c - 30, c - 140, c + 30, c - 112), radius=10, fill=green)
        d.rounded_rectangle((c - 11, c - 50, c + 11, c + 40), radius=10, fill=gold)
        d.rounded_rectangle((c - 11, c + 20, c + 60, c + 42), radius=10, fill=gold)
    elif kind == "cal":  # lịch
        d.rounded_rectangle((c - 110, c - 95, c + 110, c + 115), radius=34, outline=green, width=24)
        d.rectangle((c - 98, c - 50, c + 98, c - 26), fill=green)
        for i in range(3):
            for j in range(2):
                x0 = c - 70 + i * 58
                y0 = c - 5 + j * 52
                d.rounded_rectangle((x0, y0, x0 + 30, y0 + 30), radius=8, fill=gold if (i, j) == (1, 0) else green)
    return img.resize((96, 96), Image.LANCZOS)


def main() -> None:
    for w, h, _ in SPLASH:
        out = PUBLIC / "splash" / f"splash-{w}x{h}.png"
        save_png(make_splash(w, h), out)
        print(out.relative_to(ROOT), out.stat().st_size // 1024, "KB")
    for kind in ("today", "add", "focus", "cal"):
        out = PUBLIC / "shortcuts" / f"{kind}-96.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        shortcut_icon(kind).save(out, optimize=True)
        print(out.relative_to(ROOT), out.stat().st_size // 1024, "KB")
    # in sẵn các thẻ <link> để dán vào index.html
    print("\n--- link tags ---")
    for w, h, r in SPLASH:
        print(
            f'    <link rel="apple-touch-startup-image" href="/splash/splash-{w}x{h}.png" '
            f'media="(device-width: {w // r}px) and (device-height: {h // r}px) and '
            f'(-webkit-device-pixel-ratio: {r}) and (orientation: portrait)" />'
        )


if __name__ == "__main__":
    main()
