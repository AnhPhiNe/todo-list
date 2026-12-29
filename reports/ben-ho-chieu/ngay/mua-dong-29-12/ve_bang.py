"""Băng hoa trên kính: nhánh dương xỉ mọc từ mép vào, mỗi nhánh lại đâm nhánh con lệch chừng 60 độ như tinh thể nước đá.
Ghi bang-1.webp, bang-2.webp (góc trên trái) nền trong."""
import math, os, random
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
O = os.path.dirname(os.path.abspath(__file__)) + '/'
def ve(seed, W=1100, H=900):
    R = random.Random(seed); k = 2
    im = Image.new('L', (W * k, H * k)); d = ImageDraw.Draw(im)
    def nhanh(x, y, a, dai, bac, cong, dam):
        n = max(3, int(dai / 5)); ds = [(x, y)]
        for i in range(n):
            a += cong + R.gauss(0, .012); x += 5 * math.cos(a); y += 5 * math.sin(a); ds.append((x, y))
            t = i / n
            if bac < 2 and i > 0 and i % 2 == 0:
                L = dai * (.46 if bac == 0 else .40) * (1 - t) ** .8 * R.uniform(.75, 1.1) * (min(1, t * 5 + .35))
                if L > 7:
                    for s in (-1, 1): nhanh(x, y, a + s * R.uniform(.86, 1.04), L, bac + 1, -s * R.uniform(.002, .012), dam * .8)
        for i in range(n):
            w = max(1, round((3.4 - bac) * (1 - i / n * .7))); d.line([ds[i][0] * k, ds[i][1] * k, ds[i + 1][0] * k, ds[i + 1][1] * k], fill=int(dam * 255), width=w)
    # nhánh dài nhất ở góc, ngắn dần ra xa
    for i in range(17):
        t = R.random() ** 1.25
        if i % 2: x, y, a = t * W * .92, -4, R.uniform(.55, 1.5)
        else: x, y, a = -4, t * H * .92, R.uniform(.05, 1.0)
        nhanh(x, y, a, (430 * (1 - t) ** 1.3 + 60) * R.uniform(.75, 1.1), 0, R.uniform(-.03, .03), R.uniform(.62, 1))
    a = np.asarray(im.resize((W, H), Image.LANCZOS)).astype(float) / 255
    Y, X = np.mgrid[:H, :W]; g = np.hypot(X / W, Y / H)
    mo = np.clip(nd.gaussian_filter(a, 9) * 1.7, 0, 1)
    rng = np.random.default_rng(seed); hat = nd.gaussian_filter(rng.standard_normal((H, W)), 1.1); hat = np.clip(hat * 6 - 1.2, 0, 1)
    vien = np.exp(-np.minimum(X, Y * 1.0) / 26) * .5 + np.exp(-g * 5) * .55
    al = np.clip(a * .82 + mo * .36 + vien * (.55 + .45 * hat), 0, .92) * (1 - np.clip((np.maximum(X / W, Y / H) - .78) / .22, 0, 1) ** 1.5)
    c = np.dstack([np.full((H, W), v) for v in (226, 236, 252)] + [al * 255]).round().astype('uint8')
    return Image.fromarray(c, 'RGBA')
for i, s in ((1, 11), (2, 29)): ve(s).save(O + f'bang-{i}.webp', quality=80, alpha_quality=85, method=6)
# nền các trang: hồ mùa đông nhìn qua kính, hơi nhòe vì ở xa sau kính
a = Image.open(O + 'dong.webp').convert('RGB'); h = Image.open(O + 'hoa-dong.webp').convert('RGBA').resize((608, 440), Image.LANCZOS)
a.paste(h, (992, 0), h); v = np.asarray(a).astype(float); v = nd.gaussian_filter(v, (1.6, 1.6, 0))
Image.fromarray(v.round().astype('uint8')).save(O + 'nen-trang.webp', quality=84, method=6)
