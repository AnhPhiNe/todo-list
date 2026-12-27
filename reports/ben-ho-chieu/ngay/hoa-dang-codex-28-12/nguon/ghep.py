"""python ghep.py <thư mục có bl/> <vat.webp gốc> <ra>: thay hai ô đèn bằng Nguyệt Liên; ô thứ hai ngả hồng (cần GOC)"""
import os, sys, colorsys
sys.path.insert(0, os.environ['GOC']); D, G, RA = map(os.path.abspath, sys.argv[1:4])
os.chdir(os.environ['GOC'])
from atlas3 import bl, cell
import numpy as np
from PIL import Image
os.chdir(D)
def lon(a): return np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((768, 768), Image.LANCZOS)).astype(float) / 255
def hong(a): b = a.copy(); b[..., 1] = a[..., 1] * .74; b[..., 2] = np.clip(a[..., 2] * .8 + a[..., 0] * .20, 0, 1); return b
P = [lon(a) for a in bl('k0')]; S = Image.open(G).convert('RGB')
for c, Q in ((2, P), (5, [hong(a) for a in P])):
    for r, x in enumerate(cell(Q, .1, 2, .12)): S.paste(Image.fromarray((x * 255).round().astype(np.uint8)), (c * 512, r * 512))
S.save(RA, quality=88, method=6); print(os.path.getsize(RA) // 1024, 'KB')
