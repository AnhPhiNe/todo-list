"""hình hạc và thuyền cho form, Trợ lý, Khép ngày, Xếp hạng, màn chào: python hinh_app.py <public/ho>  (đọc vat.webp, thuyen.webp đã ghép)
form-den: 6 khung hạc nến sáng dần; form-thuyen: 6 khung thuyền căng buồm, đèn đuôi sáng dần; khep-dem / khep-tat: hạc sáng / chưa thắp."""
import sys
import numpy as np
from PIL import Image
RA = sys.argv[1]
def doc(f, c): V = np.asarray(Image.open(f'{RA}/{f}').convert('RGB')).astype(float) / 255; return [V[r * 512:r * 512 + 512, c * 512:c * 512 + 512] for r in range(4)]
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def ve(o, sang, am, nang, nen):
    a, r, n = o[0], o[1], o[2] ** 2; L = a * a * am + r * r * nang + n / (n + .27) * nen * sang; c = np.clip(np.sqrt(L / (1 + .18 * L)), 0, 1)  # cùng công thức với cel() trong shaders.ts
    im = Image.fromarray((np.concatenate([c, ss(.18, .82, o[3][..., :1])], 2) * 255).round().astype(np.uint8), 'RGBA'); return im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())
H, T = doc('vat.webp', 2), doc('thuyen.webp', 5)
hac = lambda s, am=(.62, .58, .66), nang=(.30, .24, .24): ve(H, s, am, nang, (1.36, 1.02, .72))
thuyen = lambda s: ve(T, s, (1.25, 1.22, 1.20), (.95, .88, .78), (1.62, .98, .50))
for ten, f, rong in (('form-den', lambda i: hac(.25 + .15 * i), 240), ('form-thuyen', lambda i: thuyen(.15 + .15 * i), 262)):
    D = Image.new('RGBA', (1920, 320))
    for i in range(6): h = f(i); h = h.resize((rong, round(h.height * rong / h.width)), Image.LANCZOS); D.paste(h, (i * 320 + (320 - rong) // 2, 261 - h.height))
    D.save(f'{RA}/{ten}.webp', quality=80, method=6)
for ten, h in (('dem', hac(1.05)), ('tat', hac(0, (.34, .35, .46), (.10, .10, .14)))):
    h = h.resize((108, round(h.height * 108 / h.width)), Image.LANCZOS); q = Image.new('RGBA', (114, 114)); q.paste(h, (3, 102 - h.height)); q.save(f'{RA}/khep-{ten}.webp', quality=80, method=6)
