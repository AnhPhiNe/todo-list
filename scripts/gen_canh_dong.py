"""Tranh cảnh Mùa đông: phủ tuyết lên tranh Chiều mưa (public/ho/rain.webp) và cành hoa (public/ho/hoa.webp), giữ nguyên bố cục.

Chạy từ gốc dự án:  python scripts/gen_canh_dong.py   (cần numpy, scipy, Pillow)
Ghi public/ho/: snow.webp, snow-900.webp, troi-snow.webp (miếng trời không hoa), hoa-snow.webp (cành hoa mận trắng), bang-*.webp (băng hoa bốn góc);
public/canh/snow-1600.webp cho cửa sổ phòng học.
"""
import math, random
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
O = 'public/ho/'
rng = np.random.default_rng(7)
doc = lambda p, m='RGB': np.asarray(Image.open(p).convert(m)).astype(float) / 255
G = nd.gaussian_filter
ss = lambda a, b, v: (lambda x: x * x * (3 - 2 * x))(np.clip((v - a) / (b - a), 0, 1))
def nhieu(h, w, *s):
    n = G(rng.standard_normal((h, w)), s); return n / n.std()
def doi(L, bac):
    xs, cs = zip(*bac); return np.stack([np.interp(L, xs, [c[i] / 255 for c in cs]) for i in range(3)], -1)
def tron(a, b, k): return a + (b - a) * k[..., None]

im = doc(O + 'rain.webp'); H, W = im.shape[:2]
im[:440, 992:] = doc(O + 'troi-rain.webp')  # bỏ cành hoa cũ, cành mới vẽ đè sau
r, g, b = np.moveaxis(im, -1, 0); L = im @ [.3, .59, .11]
m = Image.open('public/ho/mat-na-3.webp').convert('RGB').resize((W, H * 2), Image.LANCZOS); m = np.asarray(m).astype(float) / 255
nuoc = m[:H, :, 1]; truoc = m[H:, :, 0]; troi = m[H:, :, 1]
Y, X = np.mgrid[:H, :W].astype(float)
# 1. lam lạnh, phần ấm (nhà, đèn, vệt đèn trên nước) giữ màu
am = ss(.03, .16, r - b) * (X > 1230) * (Y > 480)
la = truoc * (g > r - .02) * (g > b); am = am * (1 - la)
o = doi(L, [(0, (16, 22, 46)), (.2, (38, 50, 88)), (.35, (74, 92, 138)), (.5, (124, 142, 186)), (.62, (170, 184, 216)), (.8, (214, 222, 240)), (1, (240, 244, 252))])
# hửng ấm nhẹ sát chân trời
o = tron(o, np.array([.86, .74, .80]), .30 * np.exp(-((Y - 540) / 95) ** 2) * troi)
nui = (1 - troi) * (1 - nuoc) * (1 - truoc) * (Y < 660)
# 2. núi: phủ trắng xanh, sáng ở sống núi, giữ vân cây
min_l = G(L, 9); van = L - G(L, 5)
tuyet_nui = nui * ss(.26, .40, min_l)
mau_nui = doi(np.clip(.62 + van * 3.2 + .05 * nhieu(H, W, 2, 5) - .10 * ss(480, 640, Y), 0, 1), [(.3, (118, 134, 178)), (.6, (172, 186, 218)), (.9, (222, 230, 246))])
o = tron(o, mau_nui, .62 * tuyet_nui)
# 3. rừng xa: tuyết đọng trên ngọn, chỗ tối nằm ngay dưới chỗ sáng
def dinh(L, d, k): return ss(k * .25, k, G(np.roll(L, d, 0), .7) - G(np.roll(L, -1, 0), .7))
rung = nui * (1 - ss(.26, .36, min_l))
ngon = np.clip(dinh(L, 4, .07) + .55 * ss(.012, .05, van), 0, 1)
o = tron(o, np.array([.80, .86, .96]), .72 * ngon * nui * ss(.4, 0, min_l - .02))
o = tron(o, np.array([.56, .64, .82]), .30 * rung)
# 4. thông gần: cành nào hứng sáng thì đọng tuyết
xanh = truoc * (1 - ss(.02, .10, r - g)) * (Y < 668)
dat = xanh * ss(626, 648, Y + 5 * nhieu(H, W, 1, 9))
# gầm cầu gỗ là nước, chỉ bụi cây xanh lá mới là bờ; nhìn xuyên qua cột nhà thì là rừng xa trong sương
bui = ss(.0, .05, G(g - b, 1.2))
trai = 1 - ss(1236, 1250, X)
xanh = xanh * (1 - trai * (Y > 646)) + trai * (Y > 640) * bui * truoc
dat = np.where(X < 1250, np.minimum(xanh, trai * (Y > 640) * bui + (1 - trai) * dat), dat)
cua = ss(1301, 1305, X) * (1 - ss(1442, 1446, X)) * ss(582, 588, Y) * (1 - ss(640, 646, Y))
thong = xanh * (1 - dat) * (1 - cua)
o = tron(o, np.array([.52, .59, .77]), .45 * cua * xanh * (1 - dat))
hs = L - G(L, 6)
o = tron(o, doi(np.clip(L * 1.1, 0, 1), [(0, (18, 30, 50)), (.3, (44, 66, 92)), (.6, (104, 128, 160))]), thong * .9)
o = tron(o, doi(np.clip(.8 + hs * 1.5, 0, 1), [(.5, (150, 168, 206)), (.9, (236, 241, 252))]), np.clip(ss(-.005, .06, hs) + .8 * dinh(L, 3, .10), 0, 1) * thong * .92)
# 5. bờ đất và bụi cây thành gò tuyết
o = tron(o, doi(np.clip(.66 + G(hs, .8) * 1.7 + .05 * nhieu(H, W, 2, 7) - .26 * ss(648, 664, Y), 0, 1), [(.2, (92, 108, 156)), (.55, (166, 180, 216)), (.85, (234, 239, 251))]), dat * .97)
# 6. giữ màu ấm của nhà và đèn, hắt vàng lên tuyết quanh nhà
o = tron(o, np.clip(im * [1.06, 1.0, 1.0], 0, 1), am)
# 7. mái nhà: hai lớp tuyết, chừa viền ngói
def da(ds, tr=3):
    k = 4; i = Image.new('L', (470 * k, 220 * k)); ImageDraw.Draw(i).polygon(ds, 255)
    a = np.zeros((H, W)); a[470:690, 1130:1600] = ss(.32, .68, G(np.asarray(i).astype(float) / 255, tr))[k // 2::k, k // 2::k]; return a
tren = da([(975,104),(955,150),(915,196),(850,232),(795,246),(728,240),(752,262),(790,280),(838,274),(880,290),(925,280),(975,296),(1020,281),(1068,292),(1112,276),(1165,280),(1205,260),(1228,232),(1130,226),(1060,206),(1010,166),(988,140)], 7)
duoi = da([(536,364),(600,376),(680,376),(760,356),(836,322),(880,342),(975,346),(1072,340),(1118,322),(1200,356),(1290,374),(1370,370),(1420,346),(1388,378),(1330,404),(1275,408),(1240,424),(1180,414),(1130,436),(1080,428),(1030,446),(975,434),(920,447),(868,428),(815,436),(770,412),(715,418),(660,404),(600,396)], 7)
for a, y0, y1 in ((tren, 498, 543), (duoi, 552, 581)):
    s = 1 - .34 * ss(y0, y1, Y) + 1.3 * (G(L, .6) - G(L, 4)) - .10 * ss(1376, 1440, X)
    o = tron(o, doi(np.clip(s, 0, 1), [(.4, (134, 148, 192)), (.7, (196, 207, 233)), (1, (246, 249, 255))]), np.clip(a, 0, 1))
# lan can, cầu gỗ
cau = da([(78,700),(430,700),(430,710),(78,711)]) + da([(715,612),(870,630),(870,638),(715,620)]) + da([(1140,630),(1245,604),(1245,611),(1140,638)]) + da([(890,634),(1140,634),(1140,641),(890,641)])
o = tron(o, np.array([.92, .95, 1.]), np.clip(cau, 0, 1) * .92)
quang = np.exp(-(((X - 1374) / 105) ** 2 + ((Y - 640) / 34) ** 2))
o = np.clip(o + quang[..., None] * dat[..., None] * np.array([.22, .06, -.12]), 0, 1)
# 8. nước: sẫm xanh, viền băng mỏng sát bờ
o = tron(o, np.array([.10, .15, .32]), .30 * nuoc * ss(645, 800, Y) * (1 - am))
bg = nuoc * np.exp(-(np.clip(Y - 668 - 3 * nhieu(1, W, 0, 22)[0], 0, None) / 6) ** 2) * ss(1190, 1235, X) * (Y > 664)
o = tron(o, np.array([.72, .80, .94]), .55 * bg * (1 - .4 * am))
nen = np.clip(o, 0, 1)

# cành: hoa hồng thành hoa mận trắng, sống cành đọng tuyết
h = doc('public/ho/hoa.webp', 'RGBA'); c, al = h[..., :3], h[..., 3]
r, g, b = np.moveaxis(c, -1, 0); mx, mn = c.max(-1), c.min(-1)
nhuy = ss(.10, .28, g - b) * ss(.5, .75, r)
canh = ss(.42, .62, r) * ss(-.12, .02, b - g) * (1 - nhuy)
canh = G(canh, 1.2)
Lh = .25 * r + .55 * g + .2 * b
q = doi(np.clip(Lh, 0, 1), [(.15, (92, 104, 152)), (.34, (146, 158, 200)), (.55, (206, 214, 236)), (.8, (246, 248, 254))])
e = np.clip(c * [.62, .68, .92] * .95, 0, 1)
e = tron(e, q, canh); e = tron(e, c * [.92, .86, .72], nhuy)
trong = al > .5; go = G((trong & (canh < .3) & (nhuy < .3)).astype(float), 1.2)
di = np.zeros_like(al); acc = np.zeros_like(al)
dem = nd.distance_transform_edt(np.pad(trong, ((1, 0), (0, 0))))[1:]
tren_ = np.zeros_like(al, bool)
for k in range(1, 12): tren_ |= trong & ~np.roll(trong, k, 0) & (k <= 6 + 3 * np.clip(nhieu(*al.shape, 6, 9), -1, 1.5))
mong = nd.binary_opening(trong, iterations=5)
o2 = tron(e, np.array([.93, .955, 1.]), np.clip(G(tren_ * 1., 1) * go * 1.25, 0, 1) * (G(mong * 1., 4) * .7 + .3))
# mép trên là chỗ các nút của trang: hoa chìm vào bóng tối để chữ trắng còn đọc được
yh = np.mgrid[:al.shape[0], :al.shape[1]][0]
o2 = tron(o2, o2 * [.36, .40, .54], .92 * (1 - ss(70, 250, yh)))
anh = lambda a, m='RGB': Image.fromarray((a * 255 + .5).astype('uint8'), m)
canh_hoa = anh(np.dstack([np.clip(o2, 0, 1), al]), 'RGBA'); canh_hoa.save(O + 'hoa-snow.webp', quality=88, alpha_quality=95, method=6)
nen = anh(nen); nen.crop((992, 0, 1600, 440)).save(O + 'troi-snow.webp', quality=88, method=6)
nho = canh_hoa.resize((608, 440), Image.LANCZOS); nen.paste(nho, (992, 0), nho)
nen.save(O + 'snow.webp', quality=90, method=6); nen.save('public/canh/snow-1600.webp', quality=84, method=6)
nen.resize((900, 563), Image.LANCZOS).save(O + 'snow-900.webp', quality=86, method=6)

# băng hoa trên kính: nhánh mọc từ mép vào, mỗi nhánh đâm nhánh con lệch chừng 60 độ như tinh thể nước đá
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
    mo = np.clip(G(a, 9) * 1.7, 0, 1)
    rng = np.random.default_rng(seed); hat = G(rng.standard_normal((H, W)), 1.1); hat = np.clip(hat * 6 - 1.2, 0, 1)
    vien = np.exp(-np.minimum(X, Y * 1.0) / 26) * .5 + np.exp(-g * 5) * .55
    al = np.clip(a * .82 + mo * .36 + vien * (.55 + .45 * hat), 0, .92) * (1 - np.clip((np.maximum(X / W, Y / H) - .78) / .22, 0, 1) ** 1.5)
    c = np.dstack([np.full((H, W), v) for v in (226, 236, 252)] + [al * 255]).round().astype('uint8')
    return Image.fromarray(c, 'RGBA')

B1, B2 = (ve(k).resize((760, 622), Image.LANCZOS) for k in (11, 29)); T = Image.Transpose
for ten, b in (('tt', B1), ('dt', B1.transpose(T.FLIP_TOP_BOTTOM)), ('tp', B2.transpose(T.FLIP_LEFT_RIGHT)), ('dp', B2.transpose(T.ROTATE_180))):
    b.save(O + f'bang-{ten}.webp', quality=70, alpha_quality=80, method=6)
