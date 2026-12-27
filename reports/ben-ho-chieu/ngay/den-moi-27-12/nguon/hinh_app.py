"""hình hoa đăng cho app từ tập ảnh đã ghép: python hinh_app.py <vat-s.webp> <public/ho>
form-den: 6 khung nến sáng dần (đáy hoa ở .815 chiều cao khung như đèn cũ), khep-dem / khep-tat: hoa sáng / chưa thắp."""
import sys, shutil
import numpy as np
from PIL import Image
V = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float) / 255; RA = sys.argv[2]
def o(r): return V[r * 512:r * 512 + 512, 1024:1536]
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def hoa(sang, am=(.50, .46, .52), nang=(.26, .20, .20)):
    a, r, n = o(0), o(1), o(2); lua = (ss(.62, 1, n[..., 2]) * min(1, sang / .3))[..., None]; n = n * n  # cùng công thức với cel() trong shaders.ts
    L = a * a * am + r * r * nang + n / (n + .27) * (1.42, .76, .34) * sang + lua * ((.9, .42, .08) * (1 - lua) + np.array((1.55, 1.02, .48)) * lua)
    c = np.clip(np.sqrt(L / (1 + .18 * L)), 0, 1); al = ss(.18, .82, o(3)[..., :1])
    im = Image.fromarray((np.concatenate([c, al], 2) * 255).round().astype(np.uint8), 'RGBA'); return im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())
D = Image.new('RGBA', (1920, 320))
for i in range(6):
    h = hoa(.25 + .19 * i); h = h.resize((236, round(h.height * 236 / h.width)), Image.LANCZOS); D.paste(h, (i * 320 + 42, 261 - h.height))
D.save(RA + '/form-den.webp', quality=88, method=6)
for t, s, k in (('dem', 1.2, {}), ('tat', 0, dict(am=(.30, .32, .44), nang=(.08, .08, .12)))):
    h = hoa(s, **k); h = h.resize((110, round(h.height * 110 / h.width)), Image.LANCZOS); q = Image.new('RGBA', (114, 114)); q.paste(h, (2, 100 - h.height)); q.save(f'{RA}/khep-{t}.webp', quality=90, method=6)
shutil.copy(sys.argv[1], RA + '/vat.webp')
