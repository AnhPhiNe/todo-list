"""Tranh cho thông báo và widget Android, dựng từ tranh hồ có sẵn trong public/.

Chạy lại khi đổi tranh: python scripts/gen_android_art.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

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


def vat_theo_canh(canh: str, cao: int, sang: bool = True) -> Image.Image:
    if canh in ("sunset", "night"):
        return vat("form-den", 5 if sang else 0, cao)
    return vat("form-thuyen", 5, cao)


def phu(im: Image.Image, trai: int, phai: int) -> Image.Image:
    """Lớp tối nhạt dần từ trái sang phải để chữ trắng đọc rõ."""
    lop = Image.new("L", (256, 1))
    lop.putdata([round(trai + (phai - trai) * min(1, i / 190)) for i in range(256)])
    return Image.composite(Image.new("RGB", im.size, "#0b1230"), im, lop.resize(im.size))


def dan(im: Image.Image, v: Image.Image, x: int, y: int) -> None:
    im.paste(v, (x, y), v)


def luu(im: Image.Image, ten: str, q: int = 84) -> None:
    im.save(RA / f"{ten}.webp", quality=q, method=6)


def den_troi(im: Image.Image) -> None:
    den = Image.open(GOC / "public/ho/den-troi.webp").convert("RGBA")
    for x, y, w in [(70, 120, 74), (220, 30, 46), (330, 170, 98), (478, 44, 56), (600, 130, 80), (715, 22, 40), (790, 118, 62)]:
        d = den.resize((w, round(w * 1.25)), Image.LANCZOS)
        quang = Image.new("L", im.size, 0)
        ImageDraw.Draw(quang).ellipse((x - 14, y - 6, x + w + 14, y + d.height + 18), fill=95)
        im.paste("#ffb05c", (0, 0), quang.filter(ImageFilter.GaussianBlur(18)))
        dan(im, d, x, y)


def main() -> None:
    RA.mkdir(parents=True, exist_ok=True)
    for c in CANH:
        im = tranh(c, 900, 450)
        dan(im, vat_theo_canh(c, 150), 130, 212)
        luu(im, f"tb_{c}")
        # tranh gốc cho widget: TranhHo.java tự cắt và ghép theo cỡ ô
        luu(tranh(c, 1000, 626), f"canh_{c}", 86)
        im = phu(tranh(c, 1080, 420, 0.60), 190, 0)
        dan(im, vat_theo_canh(c, 230, sang=False), 640, 150)
        luu(im, f"tiep_{c}")
    im = tranh("night", 900, 450)
    den_troi(im)
    luu(im, "tb_xong")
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
    luu(Image.open(GOC / "public/ho/den-troi.webp").convert("RGBA").resize((64, 80), Image.LANCZOS), "den_troi", 90)
    # vật nhỏ: biểu tượng lớn cạnh chữ và thuyền chạy trên thanh tiến độ
    for ten, v in (("vat_thuyen", vat("form-thuyen", 5, 150)), ("vat_den", vat("form-den", 5, 150))):
        o = Image.new("RGBA", (168, 168), (0, 0, 0, 0))
        v.thumbnail((164, 150), Image.LANCZOS)  # hạc và thuyền Vân Du rộng hơn cao
        o.paste(v, ((168 - v.width) // 2, 164 - v.height), v)
        o.save(RA / f"{ten}.webp", quality=90)


if __name__ == "__main__":
    main()
