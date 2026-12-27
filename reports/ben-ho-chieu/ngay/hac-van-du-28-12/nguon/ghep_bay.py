"""python ghep_bay.py <thư mục có bay/> <public/ho>: đặt 16 nhịp vỗ cánh (256px) vào bốn ô trống đầu của thuyen.webp (cần GOC)"""
import os, sys
sys.path.insert(0, os.environ['GOC']); D, G = map(os.path.abspath, sys.argv[1:3]); os.chdir(os.environ['GOC'])
from atlas3 import cell
import numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
def lop(f, p, g, k):
    a = np.asarray(Image.open(f'{D}/bay/bay{f:02d}_{p}.png').convert('RGBA').resize((768, 768), Image.LANCZOS)).astype(float) / 255; a[..., :3] = np.clip(a[..., :3] ** g * k, 0, 1); return a
def mot(f): return cell([lop(f, 'a', .82, 1.08), lop(f, 'r', .8, 1.1), lop(f, 'c', 1.75, .86)], .06, 2, .10)
S = Image.open(f'{G}/thuyen.webp').convert('RGB')
with ThreadPoolExecutor(4) as P:
    for f, o in enumerate(P.map(mot, range(16))):
        for r, x in enumerate(o): S.paste(Image.fromarray((x * 255).round().astype(np.uint8)).resize((256, 256), Image.LANCZOS), (f // 4 * 512 + f % 2 * 256, r * 512 + f % 4 // 2 * 256))
S.save(f'{D}/thuyen-bay.webp', quality=80, method=6); print(os.path.getsize(f'{D}/thuyen-bay.webp') // 1024, 'KB')
