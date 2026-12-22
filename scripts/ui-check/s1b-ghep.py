"""Ghép ảnh mockup (trái) và app (phải) cho đợt S1b: python scripts/ui-check/s1b-ghep.py"""
from pathlib import Path
from PIL import Image, ImageDraw
D = Path('scripts/ui-check/out/s1b')
PAIRS = [('habit', 'moc-habit-{w}', 'app-habit-open-{w}'), ('habit-tuoi', 'moc-habit-{w}', 'app-habit-tuoi-{w}'), ('khuya', 'moc-khuya-{w}', 'app-base-khuya-{w}'),
         ('usual', 'moc-usual-{w}', 'app-base-usual-{w}'), ('account', 'moc-account-{w}', 'app-account-{w}'), ('nhap', 'moc-nhap-{w}', 'app-nhap-1-dai-hien-{w}')]
for name, a, b in PAIRS:
    for w in (1440, 390, 320):
        fa, fb = D / (a.format(w=w) + '.png'), D / (b.format(w=w) + '.png')
        if not (fa.exists() and fb.exists()): continue
        A, B = Image.open(fa).convert('RGB'), Image.open(fb).convert('RGB')
        H = max(A.height, B.height); out = Image.new('RGB', (A.width + B.width + 12, H + 22), (255, 255, 255))
        out.paste(A, (0, 22)); out.paste(B, (A.width + 12, 22))
        dr = ImageDraw.Draw(out); dr.text((4, 4), 'mockup', fill=(0, 0, 0)); dr.text((A.width + 16, 4), 'app', fill=(0, 0, 0))
        out.save(D / f'ghep-{name}-{w}.png')
