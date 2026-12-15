"""Ghép ảnh mockup form-viec (trái) với ảnh app (phải) cùng cỡ. Desktop chỉ cắt phần ngăn kéo phải để đọc chữ.

Chạy:  python scripts/ui-check/ghep-form-viec.py [--mock <thư mục anh-form-viec>] [--app scripts/ui-check/out/form-viec]
"""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw

PAIRS = {'moi': 'moi', 'da-dien': 'go', 'da-dien-chi-tiet': 'go', 'sua': 'sua', 'sua-cuon': 'sua-cuon', 'dai': 'day', 'dai-cuon': 'day-cuon',
         'lap': 'lap', 'lap-q': 'lap-q', 'lich': 'chon-ngay', 'hop': 'sua', 'homnay': 'sua'}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mock', default=r'C:/Users/A Fee/Desktop/Workspace/nhip-app/reports/ben-ho-chieu/ngay/anh-form-viec')
    ap.add_argument('--app', default='scripts/ui-check/out/form-viec')
    a = ap.parse_args()
    app, mock = Path(a.app), Path(a.mock)
    out = app / 'ghep'
    out.mkdir(exist_ok=True)
    n = 0
    for name, mk in PAIRS.items():
        for w in (1440, 390, 320):
            ap_p, mk_p = app / f'app-{name}-{w}.png', mock / f'{mk}-{w}.png'
            if not ap_p.exists() or not mk_p.exists():
                continue
            l, r = Image.open(mk_p).convert('RGB'), Image.open(ap_p).convert('RGB')
            if w == 1440:
                box = (940, 0, 1440, min(l.height, r.height))
                l, r = l.crop(box), r.crop((940, 0, 1440, r.height))
            h = min(l.height, r.height)
            l, r = l.crop((0, 0, l.width, h)), r.crop((0, 0, r.width, h))
            canvas = Image.new('RGB', (l.width + r.width + 8, h + 22), (255, 255, 255))
            canvas.paste(l, (0, 22)); canvas.paste(r, (l.width + 8, 22))
            d = ImageDraw.Draw(canvas)
            d.text((4, 4), f'MOCKUP {mk}', fill=(0, 0, 0)); d.text((l.width + 12, 4), f'APP {name}', fill=(0, 0, 0))
            canvas.save(out / f'{name}-{w}.png')
            n += 1
    print(n, 'ảnh ghép ->', out)


if __name__ == '__main__':
    main()
