"""Chuyển 5 tranh cảnh (PNG) sang WebP: public/canh/<cảnh>-1600.webp (<= 260 KB) và -900.webp (<= 120 KB).

Chạy: python scripts/ui-check/tranh.py [thư-mục-mockup]
Mặc định đọc từ checkout chính: C:/Users/A Fee/Desktop/Workspace/nhip-app/reports/ben-ho-chieu
"""
import io
import sys
from pathlib import Path

from PIL import Image

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else 'C:/Users/A Fee/Desktop/Workspace/nhip-app/reports/ben-ho-chieu')
OUT = Path(__file__).resolve().parents[2] / 'public' / 'canh'
FILES = {
    'sunset': SRC / 'ngang.png',
    'dawn': SRC / 'ngay' / 'dawn.png',
    'day': SRC / 'ngay' / 'day.png',
    'rain': SRC / 'ngay' / 'rain.png',
    'night': SRC / 'ngay' / 'night.png',
}
# (hậu tố, chiều rộng, giới hạn byte)
SIZES = [('1600', 1600, 260 * 1024), ('900', 900, 120 * 1024)]


def encode(img: Image.Image, limit: int) -> bytes:
    """Chọn chất lượng cao nhất mà vẫn nằm trong giới hạn dung lượng."""
    lo, hi, best = 20, 90, b''
    while lo <= hi:
        q = (lo + hi) // 2
        buf = io.BytesIO()
        img.save(buf, 'WEBP', quality=q, method=6)
        if buf.tell() <= limit:
            best, lo = buf.getvalue(), q + 1
        else:
            hi = q - 1
    if not best:
        raise SystemExit('không nén được trong giới hạn')
    return best


OUT.mkdir(parents=True, exist_ok=True)
for name, path in FILES.items():
    im = Image.open(path).convert('RGB')
    for suf, w, limit in SIZES:
        h = round(im.height * w / im.width)
        data = encode(im.resize((w, h), Image.LANCZOS), limit)
        (OUT / f'{name}-{suf}.webp').write_bytes(data)
        print(f'{name}-{suf}.webp {w}x{h} {len(data) // 1024} KB')
