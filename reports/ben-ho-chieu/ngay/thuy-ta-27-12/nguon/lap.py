"""lắp thủy tạ vào tranh nền: python lap.py <thư mục ảnh blender> <public/ho> <thư mục ra>
đêm ra bốn mức sáng (0..3), ngày ra một. Rừng, núi, nước che chỗ nhà cũ mượn từ phần bên trái cùng độ cao."""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
B, HO, RA = sys.argv[1:4]
def doc(f): return np.asarray(Image.open(f).convert('RGB')).astype(float) / 255
W, CAO = 1600, 1001; yy, xx = np.mgrid[0:CAO, 0:W].astype(float)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
L = {k: np.asarray(Image.open(f'{B}/{k}.png').convert('RGBA')).astype(float) / 255 for k in ('a', 'r', 'c1', 'c2', 'c3')}
# khung hình 3.8 đơn vị, mặt nước z=0 ở hàng 0.5+1.3*cos7/3.8
RONG, CX, NUOC = 246, 1388, 662; HN = .5 + 1.30 * .9925 / 3.8
CANH = {'night': dict(am=(.10, .11, .27), nang=(.05, .06, .12), den=1.), 'day': dict(am=(.62, .68, .74), nang=(.62, .54, .40), den=0)}
def xoa(g):
    """bỏ căn nhà: rừng núi mượn từ bên trái, giữ cây thông, cầu gỗ và bờ cỏ"""
    k = Image.new('L', (W, CAO), 0); v = ImageDraw.Draw(k)  # chỉ đúng hình căn nhà, ống khói, dây đèn trên mái
    v.polygon([(1347, 525), (1288, 598), (1290, 612), (1300, 614), (1300, 656), (1466, 656), (1468, 610), (1476, 606), (1470, 596), (1440, 525)], fill=255); v.rectangle((1380, 500, 1418, 540), fill=255)
    m = np.asarray(k.filter(ImageFilter.GaussianBlur(3))).astype(float) / 255; m = np.clip(m * 1.6, 0, 1); o = np.roll(g, 300, 1)
    g = g * (1 - m[..., None]) + o * m[..., None]
    b = ss(1292, 1300, xx) * (1 - ss(1462, 1472, xx)) * ss(626, 634, yy) * (1 - ss(648, 653, yy)); co = np.roll(g, -170, 1); return g * (1 - b[..., None]) + co * b[..., None] * .42
def nuoc(g):
    m = ss(1290, 1330, xx) * (1 - ss(1450, 1540, xx)) * ss(664, 676, yy) * (1 - ss(840, 960, yy)); o = np.roll(g, 560, 1); return g * (1 - m[..., None]) + o * m[..., None]
def lop(c, sang):
    k = CANH[c]; f = lambda a: a[..., :3] ** 2.2; x = f(L['a']) * k['am'] * 1.25 + f(L['r']) * k['nang'] * 1.5
    for i, q in enumerate(('c1', 'c2', 'c3')): x = x + f(L[q]) * np.array((1.5, .84, .40)) * (1.35 if i < 2 else 1.7) * np.clip(sang - i, 0, 1) * k['den']
    x = x / (1 + .15 * x); im = np.concatenate([np.clip(x, 0, 1) ** (1 / 2.2), L['a'][..., 3:]], 2)
    im = Image.fromarray((im * 255).round().astype(np.uint8), 'RGBA').resize((RONG, RONG), Image.LANCZOS); return np.asarray(im).astype(float) / 255
def ghep(c, sang):
    g = nuoc(xoa(doc(f'{HO}/{c}.webp'))); t = lop(c, sang); y0 = round(NUOC - RONG * HN); x0 = CX - RONG // 2; h = NUOC - y0
    # bóng trên nước: lật, kéo dài, gợn ngang; đèn thành vệt dọc
    rg = np.random.RandomState(5); lat = np.zeros((CAO, W, 4))
    for d in range(1, 190):
        sy = h - 2 - d * .95
        if sy < 0: break
        lx = 2.6 * np.sin(d * .55 + 2 * np.sin(d * .13)) * min(1, .3 + d / 60); r = t[int(sy)]; r = np.roll(r, int(round(lx)), 0); lat[NUOC + d - 3, x0:x0 + RONG] = r
    lm = Image.fromarray((np.clip(lat, 0, 1) * 255).astype(np.uint8), 'RGBA').filter(ImageFilter.GaussianBlur((1.6, 5))); lat = np.asarray(lm).astype(float) / 255
    a = lat[..., 3:] * (.55 if c == 'night' else .40) * ((.72 + .28 * np.sin(yy * 1.15 + 1.5 * np.sin(xx * .05))) * (1 - ss(NUOC + 25, NUOC + 135, yy)))[..., None]; g = g * (1 - a) + lat[..., :3] * a
    if CANH[c]['den']:
        nh = rg.rand(CAO, W); nh = np.asarray(Image.fromarray((nh * 255).astype(np.uint8)).resize((W // 9, CAO)).resize((W, CAO), Image.BICUBIC)).astype(float) / 255; nh = ss(.42, .68, nh) * .85 + .15
        SC = RONG / 640 / 1.28
        for i, (px, w) in enumerate(((-98, .7), (-36, 1), (61, 1), (97, .7), (0, 1.5))):
            on = np.clip(sang - (0 if i < 2 else 1 if i < 4 else 2), 0, 1)
            if not on: continue
            d = yy - NUOC; v = np.exp(-((xx - CX - px) / (5 + np.maximum(d, 0) * .045 + (4 if i == 4 else 0))) ** 2) * ss(2, 14, d) * np.exp(-np.maximum(d, 0) / 85) * nh * w * on; g = g + v[..., None] * np.array((.95, .52, .16)) * .75
            # quầng ấm quanh đèn
            cy = NUOC - (88 if i < 4 else 70); g = g + (np.exp(-((xx - CX - px) ** 2 + (yy - cy) ** 2) / (2 * 26 ** 2)) * .16 * w * on)[..., None] * np.array((1, .55, .22))
    k = np.zeros((CAO, W, 4)); k[y0:y0 + RONG, x0:x0 + RONG] = t; cat = 1 - ss(NUOC - 1, NUOC + 1, yy); a = (k[..., 3] * cat)[..., None]; g = g * (1 - a) + k[..., :3] * a
    return Image.fromarray((np.clip(g, 0, 1) * 255).round().astype(np.uint8))
os.makedirs(RA, exist_ok=True)
for i in range(4): ghep('night', i).save(f'{RA}/dem-{i}.webp', quality=90, method=5)
ghep('day', 0).save(f'{RA}/ngay.webp', quality=90, method=5)
# mặt nạ: thủy tạ thành vật đứng yên phía trước (mây không kéo méo mái), bỏ khói bếp
M = np.asarray(Image.open(f'{HO}/mat-na-2.webp').convert('RGB')).copy(); H2 = M.shape[0] // 2; y0 = round(NUOC - RONG * HN)
al = np.zeros((CAO, W)); al[y0:y0 + RONG, CX - RONG // 2:CX - RONG // 2 + RONG] = lop('day', 0)[..., 3]; al *= yy < NUOC
al = np.asarray(Image.fromarray((al * 255).astype(np.uint8)).resize((M.shape[1], H2), Image.BILINEAR)) > 90
tren, duoi = M[:H2], M[H2:]; tren[al] = np.maximum(tren[al], (86, 0, 0)); tren[al, 1] = 0; duoi[al, 0] = 255; duoi[al, 1] = 0
X = np.linspace(0, W, M.shape[1])[None]; Y = np.linspace(0, CAO, H2)[:, None]; duoi[(X > 1340) & (X < 1470) & (Y > 330) & (Y < 520), 2] = 255
Image.fromarray(M).save(f'{RA}/mat-na.webp', quality=92, method=5)
