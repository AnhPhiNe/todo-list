"""Sinh biểu tượng cho app Android từ cùng logo "sóng N".

Chạy từ gốc dự án:  python scripts/gen_android_icons.py   (cần playwright + Edge, Pillow)
Ra trong android/app/src/main/res: hai lớp của biểu tượng (nền, chữ), lớp một màu cho chủ đề Android 13, biểu tượng thông báo.
"""

from __future__ import annotations

import io

from gen_brand_icons import BADGE, DEFS, LETTER, ROOT, WATER, stroke
from PIL import Image
from playwright.sync_api import sync_playwright

RES = ROOT / "android/app/src/main/res"
DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
# Lớp rộng 108dp nhưng máy có thể cắt còn vòng tròn 66dp: nới lề để chữ N nằm trọn trong vòng đó
PAD = 31
SIZE = 100 + 2 * PAD
BOX = f'x="{-PAD}" y="{-PAD}" width="{SIZE}" height="{SIZE}"'


def svg(body: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-PAD} {-PAD} {SIZE} {SIZE}"><defs>{DEFS}</defs>{body}</svg>'


LAYERS = {
    "ic_launcher_background": svg(f'<rect {BOX} fill="url(#t)"/><path d="{WATER}" fill="url(#n)"/>'),
    "ic_launcher_foreground": svg(LETTER),
    "ic_launcher_mono": svg(f'<circle cx="64" cy="32" r="9.5" fill="#fff"/>{stroke("#fff")}'),
}


def main() -> None:
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        g = b.new_page(viewport={"width": 432, "height": 432})

        def ve(ma: str, ten: str, thu: str, dp: int) -> None:
            g.set_content(f'<style>*{{margin:0}}svg{{display:block;width:432px;height:432px}}</style>{ma}')
            to = Image.open(io.BytesIO(g.screenshot(omit_background=True))).convert("RGBA")
            for d, k in DENS.items():
                ra = RES / f"{thu}-{d}"
                ra.mkdir(parents=True, exist_ok=True)
                to.resize((round(dp * k),) * 2, Image.LANCZOS).save(ra / f"{ten}.png", optimize=True)

        for ten, ma in LAYERS.items():
            ve(ma, ten, "mipmap", 108)
        ve(BADGE, "ic_stat_nhip", "drawable", 24)
        b.close()


if __name__ == "__main__":
    main()
