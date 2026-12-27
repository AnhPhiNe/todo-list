"""python dong_goi.py <thư mục Blender ra> <thư mục đích>: bốn ảnh sáng, mỗi kênh màu là một nhóm đèn (căn bậc hai, chia 2)"""
import sys, shutil, numpy as np
from PIL import Image
a, b = sys.argv[1:]
for n in range(5):
    co0 = np.load(f'{a}/sang{4 if n == 4 else 0}.npy')[::-1].sum(-1) > 0
    v = np.load(f'{a}/sang{n}.npy').astype('f4')[::-1].copy(); co = co0.copy()
    for _ in range(10):  # mảnh quá nhỏ không nướng tới: lấy sáng của điểm kề
        t = np.zeros_like(v); w = np.zeros(co.shape, 'f4')
        for s, x in ((1, 0), (-1, 0), (1, 1), (-1, 1)): t += np.roll(v * co[..., None], s, x); w += np.roll(co, s, x)
        m = ~co & (w > 0); v[m] = t[m] / w[m][:, None]; co = co | m
    Image.fromarray((np.sqrt(np.clip(v / 2, 0, 1)) * 255).round().astype('u1')).save(f'{b}/sang{n}.webp', quality=86, method=6)
for n in ('canh.bin', 'thu.bin', 'goc.bin'): shutil.copy(f'{a}/{n}', b)
