"""Ghép ảnh mockup (trái) cạnh ảnh app (phải) để so bằng mắt.

Chạy:  python scripts/ui-check/ghep.py --in scripts/ui-check/out --out scripts/ui-check/out/ghep [--only hop-viec-1440-sunset,...]
Mockup được chụp ngay trong lúc chạy (cần máy chủ mockup: python -m http.server 5180 trong thư mục reports/).
Bảng ánh xạ: scripts/ui-check/anh-xa.json.
"""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
SCENES = ['dawn', 'day', 'sunset', 'rain', 'night']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='inp', default=str(HERE / 'out'))
    ap.add_argument('--out', default=str(HERE / 'out' / 'ghep'))
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    cfg = json.loads((HERE / 'anh-xa.json').read_text(encoding='utf8'))
    inp, out = Path(a.inp), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    only = [x for x in a.only.split(',') if x]
    jobs = []
    for key, url in cfg['map'].items():
        for sc in SCENES:
            name = key.replace('{canh}', sc)
            if only and name not in only:
                continue
            if (inp / f'{name}.png').exists():
                jobs.append((name, cfg['base'] + url.replace('{canh}', sc)))
    done = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        for name, url in jobs:
            w, h = (int(x) for x in {'1440': (1440, 900), '1024': (1024, 768), '390': (390, 844), '320': (320, 640)}[name.split('-')[-2]])
            pg = b.new_page(viewport={'width': w, 'height': h})
            pg.goto(url)
            pg.wait_for_timeout(1600)
            mk = out / f'_mk-{name}.png'
            pg.screenshot(path=str(mk))
            pg.close()
            L = Image.open(mk).convert('RGB')
            R = Image.open(inp / f'{name}.png').convert('RGB')
            H = max(L.height, R.height)
            sheet = Image.new('RGB', (L.width + R.width + 24, H + 28), (20, 20, 28))
            d = ImageDraw.Draw(sheet)
            d.text((6, 8), 'MOCKUP', fill=(255, 210, 161))
            d.text((L.width + 30, 8), 'APP  ' + name, fill=(255, 210, 161))
            sheet.paste(L, (0, 28))
            sheet.paste(R, (L.width + 24, 28))
            dest = out / f'{name}.png'
            sheet.save(dest)
            mk.unlink()
            done.append(str(dest))
        b.close()
    print('\n'.join(done))
    print(f'ghep: {len(done)} ảnh -> {out}')


if __name__ == '__main__':
    main()
