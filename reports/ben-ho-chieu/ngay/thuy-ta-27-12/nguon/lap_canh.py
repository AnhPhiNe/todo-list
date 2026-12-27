"""chuyển thủy tạ từ tranh hồ sang bộ tranh có bãi hoa: python lap_canh.py <hồ cũ> <hồ mới> <public/canh> <ra>
Hai bộ cùng nét vẽ: chỗ nào hồ đổi thì chép sang; dưới nước chỉ chép chỗ tranh có bãi hoa còn là nước."""
import sys
import numpy as np
from PIL import Image, ImageFilter
CU, MOI, CA, RA = sys.argv[1:5]
def doc(f): return np.asarray(Image.open(f).convert('RGB')).astype(float) / 255
def mo(m, r): return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(float) / 255
yy, xx = np.mgrid[0:1001, 0:1600]
# khuôn hoa lấy từ cảnh ngày (hồng, trắng, xanh lá nổi rõ trên nước xanh), dùng chung cho mọi cảnh
G = doc(f'{CA}/day-1600.webp'); HOA = ((G[..., 0] > G[..., 2] + .04) | ((G[..., 0] > .62) & (np.abs(G - doc(f'{CU}/day.webp')).max(2) > .22)) | (G[..., 1] > G[..., 2] + .05)) & (yy > 672)
HOA = np.asarray(Image.fromarray(HOA.astype(np.uint8) * 255).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.MaxFilter(5))) > 0
for c in ('day', 'dawn', 'night', 'rain', 'sunset'):
    a, b, g = doc(f'{CU}/{c}.webp'), doc(f'{MOI}/{c}.webp'), doc(f'{CA}/{c}-1600.webp')
    doi = (np.abs(a - b).max(2) > .05) & (xx > 1200) & (yy > 480) & ~((xx < 1290) & (yy > 598)); tren = mo(np.asarray(Image.fromarray((doi & (yy < 664)).astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(7))) / 255., 1.5)
    # hoa và cỏ: xanh lá hoặc hồng, trắng khác hẳn mặt nước cùng chỗ của tranh hồ
    # nước = giống tranh hồ cũ, hoặc là vệt đèn cam của nhà cũ
    lech = np.abs(g - a).max(2); cam = (g[..., 0] - g[..., 2] > .08) & (g[..., 0] > g[..., 1]) & (g[..., 1] - g[..., 2] > -.02)
    nuoc = ((lech < .16) | (cam & (yy < 745) & (c != 'day'))) & (yy >= 660) & (yy < 780) & (xx > 1200) & (xx < 1530) & ~HOA
    k = nuoc.astype(np.uint8) * 255; duoi = mo(np.asarray(Image.fromarray(k).filter(ImageFilter.MedianFilter(5))) / 255., .8) * np.clip((780 - yy) / 40, 0, 1) * np.clip((1530 - xx) / 40, 0, 1) * np.clip((xx - 1200) / 30, 0, 1)
    m = np.maximum(tren * (yy < 668), duoi)[..., None]; im = Image.fromarray(((g * (1 - m) + b * m) * 255).round().astype(np.uint8))
    im.save(f'{RA}/{c}-1600.webp', quality=86, method=6); im.resize((900, 563), Image.LANCZOS).save(f'{RA}/{c}-900.webp', quality=84, method=6)
