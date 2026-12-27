"""thay hai ô đèn (cột 3 và 6) trong public/ho/vat.webp bằng dáng mới: python ghep.py <thư mục có bl/> <vat.webp gốc> <các dáng, vd htlnc>"""
import os, sys
sys.path.insert(0, os.environ['GOC'])
from atlas3 import bl, cell
from PIL import Image
import numpy as np
from concurrent.futures import ProcessPoolExecutor
def f(k): return cell([np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((768, 768), Image.LANCZOS)).astype(float) / 255 for a in bl(k)], .22, 2, .28)
if __name__ == '__main__':
    os.chdir(sys.argv[1]); D = sys.argv[3]; K = [a + b for a in D for b in '01']
    with ProcessPoolExecutor(3) as e: R = dict(zip(K, e.map(f, K)))
    for a in D:
        S = Image.open(sys.argv[2]).convert('RGB')
        for c, b in ((2, '0'), (5, '1')):
            for r in range(4): S.paste(Image.fromarray((R[a + b][r] * 255).round().astype(np.uint8)), (c * 512, r * 512))
        S.save(f'vat-{a}.webp', quality=88, method=6); print(a, os.path.getsize(f'vat-{a}.webp') // 1024, 'KB')
