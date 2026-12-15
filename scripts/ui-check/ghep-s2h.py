"""Ghép ảnh so sánh mockup | app cho 7 bảng đợt A: tong-<bảng>.jpg (trái mockup, phải app, 390x844, tên dài).
Cần đã chạy s2h.py cho các trạng thái khep,nhe,chon,don,doi,menuhop,menulap ở 390x844 (tên dài).
Chạy:  python scripts/ui-check/ghep-s2h.py [--out scripts/ui-check/out/s2h]
"""
import argparse
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

MOCK = Path(r'C:/Users/A Fee/Desktop/Workspace/nhip-app/reports/ben-ho-chieu/ngay/mobile-goi.html')
PAIRS = ['khep', 'nhe', 'chon', 'don', 'doi', 'menuhop', 'menulap']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='scripts/ui-check/out/s2h')
    a = ap.parse_args()
    out = Path(a.out)
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge')
        pg = b.new_page(viewport={'width': 390, 'height': 844})
        for s in PAIRS:
            pg.goto(f'{MOCK.as_uri()}?s={s}')
            pg.wait_for_timeout(700)
            pg.screenshot(path=str(out / f'mock-{s}.png'))
        b.close()
    for s in PAIRS:
        l = Image.open(out / f'mock-{s}.png').convert('RGB')
        r = Image.open(out / f'{s}-dai-390.png').convert('RGB')
        im = Image.new('RGB', (l.width + r.width + 20, max(l.height, r.height)), (16, 22, 46))
        im.paste(l, (0, 0))
        im.paste(r, (l.width + 20, 0))
        im.save(out / f'tong-{s}.jpg', quality=88)
        print('tong-' + s)


if __name__ == '__main__':
    main()
