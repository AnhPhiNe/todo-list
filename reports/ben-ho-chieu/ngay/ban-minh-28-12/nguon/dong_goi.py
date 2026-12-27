"""python dong_goi.py <thư mục ảnh Blender> <public/phong/tv> <ban-so.json>: mỗi nhóm đèn một ảnh, lưu căn bậc hai của v / mức"""
import sys, json, os, numpy as np
from PIL import Image
D, RA, SO = sys.argv[1:]; so = json.load(open(f'{D}/so.json')); lay = lambda k: np.load(f'{D}/{k}.npy').astype('f4')
muc = dict(troi=1.6, den=2.6, hat=.7, day=.4); so['muc'] = muc
def ma(v, m, a=None):
    o = (np.sqrt(np.clip(v[..., :3] / m, 0, 1)) * 255).round().astype('u1')
    return Image.fromarray(o if a is None else np.dstack([o, (np.clip(a, 0, 1) * 255).round().astype('u1')]))
W = None
for k in ('troi', 'den', 'hat', 'day'):
    v = lay(k); H, W = v.shape[:2]; im = ma(v, muc[k], v[..., 3] if k == 'troi' else None); print(k, 'phân vị', np.percentile(v[..., :3], [50, 99, 99.9]).round(2), im.size)
    x0, x1 = round(W * .27), round(W * .69); so['nho'] = [x0 / W, x1 / W]; phu = k in ('hat', 'day')
    lon = im.resize((W // 2, H // 2), Image.LANCZOS) if phu else im; nho = im.crop((x0, 0, x1, H)); h = 700 if phu else 1440; nho = nho.resize((round(nho.width * h / H), h), Image.LANCZOS)
    # RGB dưới chỗ trong suốt giữ nguyên để mép khung cửa không bị viền
    lon.save(f'{RA}/ban-{k}.webp', quality=90, method=6, alpha_quality=90, exact=True); nho.save(f'{RA}/ban-{k}-nho.webp', quality=88, method=6, alpha_quality=90, exact=True)
for k in ('troi', 'den', 'hat'):
    o = [lay(f'{k}-{n}') for n in range(1, 9)]; h, w = o[0].shape[:2]; t = np.zeros((h * 2, w * 4, 3), 'f4')
    for i, v in enumerate(o): t[i // 4 * h:i // 4 * h + h, i % 4 * w:i % 4 * w + w] = v[..., :3]
    ma(t, muc[k]).save(f'{RA}/ban-chong-{k}.webp', quality=92, method=6); print('ô', w, h)
json.dump(so, open(SO, 'w'), indent=1); print({f: os.path.getsize(f'{RA}/{f}') // 1024 for f in sorted(os.listdir(RA)) if f.startswith('ban-')})
