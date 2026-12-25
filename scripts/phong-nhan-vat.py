"""Đóng gói nhân vật phòng học cho app: mỗi món của mỗi con là một cặp tấm ghép.

python -X utf8 scripts/phong-nhan-vat.py <thư mục có vit, meo, gau, raica, tho, cao>

Ảnh vào do nhan_vat_bl.py dựng (320x320, mỗi hình ba lớp: _a sáng phòng, _d sáng đèn, _m chỗ nhuộm màu).
Tấm "0" gồm sáu dáng chính, luôn tải; tấm "1" gồm các bước trung gian, chỉ tải khi nhân vật sắp cử động.
Ba lớp của một tấm xếp y hệt nhau nên dùng chung một bảng vị trí (src/pages/phong/hinh.json).
"""
import io, json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image

GOC = Path(__file__).resolve().parents[1]
RA = GOC / 'public/phong/nv2'  # dựng lại hình thì tăng số: máy còn nhớ ảnh cũ sẽ ghép sai với bảng vị trí mới
CHINH = ['dung', 'dung0', 'doc', 'doc0', 'nghi', 'vay']
BUOC = [f'{g}{i}' for g, n in (('doc', 4), ('nghi', 4), ('vay', 4), ('den', 4)) for i in range(1, n)] + ['den']
RONG, HO = 1400, 4


def goi(viec):
    nguon, loai, mon, phan, dang = viec
    o, x, y, cao = [], 0, 0, 0
    for d in dang:
        f = Path(nguon) / loai / f'{d}-{mon}_a.png'
        a = Image.open(f).convert('RGBA')
        h = a.getchannel('A').point(lambda v: 255 if v > 2 else 0).getbbox()
        if not h or (h[2] - h[0]) * (h[3] - h[1]) < 9:
            o.append(None)
            continue
        w, c = h[2] - h[0], h[3] - h[1]
        if x + w > RONG:
            x, y, cao = 0, y + cao + HO, 0
        o.append((x, y, w, c, h[0], h[1], f))
        x, cao = x + w + HO, max(cao, c)
    co = [v for v in o if v]
    if not co:
        return loai, mon, phan, None, 0
    W, H = max(v[0] + v[2] for v in co), y + cao
    nang = 0
    for lop, k, q in (('a', 1, 80), ('d', .6, 50), ('m', .7, 60)):
        tam = Image.new('RGBA' if lop != 'm' else 'RGB', (W, H))
        for X, Y, w, c, x0, y0, f in co:
            tam.paste(Image.open(f.with_name(f.name[:-5] + lop + '.png')).convert(tam.mode).crop((x0, y0, x0 + w, y0 + c)), (X, Y))
        if lop == 'm' and max(e[1] for e in tam.getextrema()) < 8:
            continue
        if k < 1:
            tam = tam.resize((round(W * k), round(H * k)), Image.LANCZOS)
        b = io.BytesIO()
        tam.save(b, 'WEBP', quality=q, alpha_quality=80, method=6)
        (RA / loai / f'{mon}-{phan}{lop}.webp').write_bytes(b.getvalue())
        nang += len(b.getvalue())
    return loai, mon, phan, [W, H, int((RA / loai / f'{mon}-{phan}m.webp').exists()), [list(v[:6]) if v else 0 for v in o]], nang


if __name__ == '__main__':
    nguon = Path(sys.argv[1])
    viec = []
    for loai in ('vit', 'meo', 'gau', 'raica', 'tho', 'cao'):
        (RA / loai).mkdir(parents=True, exist_ok=True)
        for mon in sorted(f.name[5:-6] for f in (nguon / loai).glob('dung-*_a.png')):
            viec += [(str(nguon), loai, mon, i, d) for i, d in enumerate((CHINH, BUOC))]
    bang, tong = {}, {}
    with ProcessPoolExecutor(6) as p:
        for loai, mon, phan, b, nang in p.map(goi, viec):
            if b:
                bang.setdefault(loai, {}).setdefault(mon, [0, 0])[phan] = b
                tong[loai, mon, phan] = nang // 1024
    s = json.dumps({'dang': [CHINH, BUOC], 'hinh': bang}, separators=(',', ':'))
    (GOC / 'src/pages/phong/hinh.json').write_text(s + '\n', encoding='utf-8')
    print(len(s) // 1024, 'KB bảng;', sum(tong.values()), 'KB ảnh')
    for k, v in tong.items():
        if k[0] == 'meo':
            print(k, v, 'KB')
