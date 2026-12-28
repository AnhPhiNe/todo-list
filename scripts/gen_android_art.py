"""Tranh cho thông báo và widget Android, dựng từ tranh hồ có sẵn trong public/.

Chạy lại khi đổi tranh: python scripts/gen_android_art.py
"""
from pathlib import Path

from PIL import Image

GOC = Path(__file__).resolve().parents[1]
RA = GOC / "android/app/src/main/res/drawable-nodpi"
CANH = ["dawn", "day", "sunset", "rain", "night"]
HANG = ["01-sat", "02-dong", "03-bac", "04-vang", "05-luc-bao", "06-thach-anh-tim", "07-hong-ngoc", "08-kim-cuong"]


def tranh(canh: str, w: int, h: int, y: float = 0.62, x: float = 0.5) -> Image.Image:
    im = Image.open(GOC / f"public/canh/{canh}-1600.webp").convert("RGB")
    k = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    l, t = round((im.width - w) * x), round((im.height - h) * y)
    return im.crop((l, t, l + w, t + h))


def vat(ten: str, khung: int, cao: int) -> Image.Image:
    im = Image.open(GOC / f"public/ho/{ten}.webp").convert("RGBA").crop((khung * 320, 0, khung * 320 + 320, 320))
    im = im.crop(im.getbbox())
    return im.resize((round(im.width * cao / im.height), cao), Image.LANCZOS)


def dan(im: Image.Image, v: Image.Image, x: int, y: int) -> None:
    im.paste(v, (x, y), v)


def luu(im: Image.Image, ten: str, q: int = 84) -> None:
    im.save(RA / f"{ten}.webp", quality=q, method=6)


def main() -> None:
    RA.mkdir(parents=True, exist_ok=True)
    for c in CANH:
        # tranh gốc cho widget: TranhHo.java tự cắt và ghép theo cỡ ô
        luu(tranh(c, 1000, 626), f"canh_{c}", 86)
    # vịt cười cho màn Xong hết: thân, cánh, đầu cười nằm ở ô 0, 1, 3 của ảnh cảnh mở app
    for c in CANH:
        to = Image.open(GOC / f"public/mo/vit-{c}.webp").convert("RGBA")
        vit = Image.new("RGBA", (400, 400))
        for o in (0, 1, 3):
            vit.alpha_composite(to.crop((o * 400, 0, o * 400 + 400, 400)))
        luu(vit.resize((300, 300), Image.LANCZOS), f"vit_{c}", 90)
    for i, h in enumerate(HANG):
        im = tranh("sunset", 900, 450, 0.45)
        huy = Image.open(GOC / f"public/ranks/the/{h}.webp").convert("RGBA").resize((430, 430), Image.LANCZOS)
        dan(im, huy, 235, 10)
        luu(im, f"hang_{i}")
        the = Image.open(GOC / f"public/ranks/the/{h}.webp").convert("RGBA")
        l, t, r, b = the.getbbox()
        x, y, n = (l + r) // 2, (t + b) // 2, max(r - l, b - t) // 2 + 4
        luu(the.crop((x - n, y - n, x + n, y + n)).resize((280, 280), Image.LANCZOS), f"the_{i}", 88)
    for ten in ("den", "thuyen"):
        luu(Image.open(GOC / f"public/ho/form-{ten}.webp").convert("RGBA").resize((1200, 200), Image.LANCZOS), f"dai_{ten}", 88)
    # vật nhỏ: biểu tượng lớn cạnh chữ và thuyền chạy trên thanh tiến độ
    for ten, v in (("vat_thuyen", vat("form-thuyen", 5, 150)), ("vat_den", vat("form-den", 5, 150))):
        o = Image.new("RGBA", (168, 168), (0, 0, 0, 0))
        v.thumbnail((164, 150), Image.LANCZOS)  # hạc và thuyền Vân Du rộng hơn cao
        o.paste(v, ((168 - v.width) // 2, 164 - v.height), v)
        o.save(RA / f"{ten}.webp", quality=90)


if __name__ == "__main__":
    main()
