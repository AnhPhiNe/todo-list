"""python ghep.py <thư mục có bl/> <public/ho>: ra vat-moi.webp (hạc ở hai ô đèn, chiếc thứ hai ngả hồng) và thuyen-moi.webp (Vân Du) (cần GOC)"""
import os, sys
sys.path.insert(0, os.environ['GOC']); D, G = map(os.path.abspath, sys.argv[1:3]); os.chdir(os.environ['GOC'])
from atlas3 import bl, cell
import numpy as np
from PIL import Image
os.chdir(D)
def lon(a): return np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((768, 768), Image.LANCZOS)).astype(float) / 255
def hong(a): b = a.copy(); b[..., 1] = a[..., 1] * .91; b[..., 2] = np.clip(a[..., 2] * .86 + a[..., 0] * .13, 0, 1); return b
H = [lon(a) for a in bl('hac')]; T = [lon(a) for a in bl('thuyen')]
def sang(P, a, r):
    for i, (g, k) in enumerate((a, r)): P[i][..., :3] = np.clip(P[i][..., :3] ** g * k, 0, 1)
sang(T, (.78, 1.08), (.72, 1.2)); sang(H, (.82, 1.08), (.8, 1.1)); H[2][..., :3] = H[2][..., :3] ** 1.75 * .86
T[2][..., :3] = np.clip(T[2][..., :3] * 1.35, 0, 1)
def thay(goc, ra, ds):
    S = Image.open(f'{G}/{goc}').convert('RGB')
    for c, P in ds:
        for r, x in enumerate(cell(P, .06, 2, .10)): S.paste(Image.fromarray((x * 255).round().astype(np.uint8)), (c * 512, r * 512))
    S.save(ra, quality=88, method=6); print(ra, os.path.getsize(ra) // 1024, 'KB')
thay('vat.webp', 'vat-moi.webp', ((2, H), (5, [hong(a) for a in H]))); thay('thuyen.webp', 'thuyen-moi.webp', ((4, T), (5, T)))
